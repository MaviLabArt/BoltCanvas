import sharp from "sharp";
import { mkdtemp, readFile, stat, rm } from "node:fs/promises";
import { join } from "node:path";

export const ARTWORK_IMAGE_LIMITS = Object.freeze({
  inputBytes: 32 * 1024 * 1024,
  inputPixels: 80_000_000,
  outputBytes: 64 * 1024 * 1024,
  detailSide: 1800,
  thumbSide: 480,
  zoomSide: 6000,
  tileSize: 512,
  overlap: 1,
});

const L = ARTWORK_IMAGE_LIMITS;
const formats = new Set(["jpeg", "png", "webp", "tiff"]);
let busy = false;
sharp.concurrency(Math.min(2, sharp.concurrency()));

function pipeline(input, side) {
  return sharp(input, { limitInputPixels: L.inputPixels, failOn: "warning" })
    .autoOrient()
    .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true, fastShrinkOnLoad: false })
    .toColourspace("srgb")
    .timeout({ seconds: 90 });
}

async function verifyBundle(directory, sourceWidth, sourceHeight) {
  const descriptor = await readFile(join(directory, "zoom.dzi"), "utf8");
  const width = Number(descriptor.match(/\bWidth="(\d+)"/)?.[1]);
  const height = Number(descriptor.match(/\bHeight="(\d+)"/)?.[1]);
  if (!width || !height || Math.max(width, height) !== Math.min(L.zoomSide, Math.max(sourceWidth, sourceHeight)) ||
      Math.abs(width - height * sourceWidth / sourceHeight) > Math.max(1, sourceWidth / sourceHeight) + 1 ||
      !descriptor.includes('Format="webp"') || !descriptor.includes('TileSize="512"') || !descriptor.includes('Overlap="1"')) {
    throw new Error("Invalid zoom descriptor");
  }
  let bytes = Buffer.byteLength(descriptor);
  let tileCount = 0;
  async function checkFile(path) {
    const file = await stat(path);
    if (!file.isFile() || !file.size) throw new Error("Incomplete artwork bundle");
    bytes += file.size;
    if (bytes > L.outputBytes) throw new Error("Artwork bundle exceeds size limit");
  }
  await checkFile(join(directory, "detail.webp"));
  await checkFile(join(directory, "thumb.webp"));
  const maxLevel = Math.ceil(Math.log2(Math.max(width, height)));
  for (let level = 0; level <= maxLevel; level++) {
    const divisor = 2 ** (maxLevel - level);
    const cols = Math.ceil(Math.ceil(width / divisor) / L.tileSize);
    const rows = Math.ceil(Math.ceil(height / divisor) / L.tileSize);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        await checkFile(join(directory, "zoom_files", String(level), x + "_" + y + ".webp"));
        tileCount++;
      }
    }
  }
  return { width, height, bytes, tileCount, maxLevel };
}

/**
 * Prepare a private, uncommitted artwork bundle from an in-memory upload.
 * privateRoot MUST be a pre-existing, service-owned directory outside web roots.
 * Never writes the source upload to disk. Caller owns the returned directory and
 * must atomically publish it with the product revision or remove it on failure.
 * Not an HTTP handler: authentication, request limits, queueing, durable commit,
 * storage quotas, visibility and cleanup of superseded versions belong upstream.
 */
export async function prepareArtworkBundle(input, privateRoot) {
  if (!Buffer.isBuffer(input) || !input.length || input.length > L.inputBytes) {
    throw new Error("Invalid artwork upload size");
  }
  if (typeof privateRoot !== "string" || !privateRoot) throw new Error("Private staging root required");
  const signature = input.subarray(0,12).toString("hex");
  if (!/^(ffd8ff|89504e470d0a1a0a|52494646.{8}57454250|49492a00|4d4d002a)/.test(signature)) {
    throw new Error("Unsupported artwork image");
  }
  if (busy) throw new Error("Artwork processing busy");
  busy = true;
  let directory;
  try {
    const metadata = await sharp(input, { limitInputPixels: L.inputPixels, failOn: "warning" }).metadata();
    if (!formats.has(metadata.format) || (metadata.pages || 1) !== 1 ||
        !metadata.width || !metadata.height || metadata.width * metadata.height > L.inputPixels) {
      throw new Error("Unsupported artwork image");
    }
    const rotated = [5, 6, 7, 8].includes(metadata.orientation);
    const width = rotated ? metadata.height : metadata.width;
    const height = rotated ? metadata.width : metadata.height;
    directory = await mkdtemp(join(privateRoot, "artwork-"));
    await pipeline(input, L.thumbSide).webp({ quality: 84 }).toFile(join(directory, "thumb.webp"));
    await pipeline(input, L.detailSide).webp({ quality: 90 }).toFile(join(directory, "detail.webp"));
    await pipeline(input, L.zoomSide).webp({ quality: 94, effort: 4 })
      .tile({ size: L.tileSize, overlap: L.overlap, layout: "dz", depth: "onepixel", container: "fs", skipBlanks: -1 })
      .toFile(join(directory, "zoom.dz"));
    const manifest = await verifyBundle(directory, width, height);
    return { directory, ...manifest };
  } catch (error) {
    if (directory) await rm(directory, { recursive: true, force: true });
    throw error;
  } finally {
    busy = false;
  }
}
