import { afterEach, beforeEach, describe, expect, it } from "vitest";
import sharp from "sharp";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ARTWORK_IMAGE_LIMITS, prepareArtworkBundle } from "../artwork-deep-zoom.js";

describe("private artwork Deep Zoom preparation", () => {
  let root;
  beforeEach(async () => { root = await mkdtemp(join(tmpdir(), "artwork-test-")); });
  afterEach(async () => { await rm(root, { recursive: true, force: true }); });

  it("creates a complete non-cropped pyramid and smaller images without persisting the upload", async () => {
    const input = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#b8734f" } }).png().toBuffer();
    const result = await prepareArtworkBundle(input, root);
    expect([result.width, result.height]).toEqual([1200, 800]);
    expect(result.tileCount).toBeGreaterThan(6);
    expect(result.bytes).toBeGreaterThan(0);
    expect(result.bytes).toBeLessThan(ARTWORK_IMAGE_LIMITS.outputBytes);
    expect((await readdir(result.directory)).sort()).toEqual(["detail.webp", "thumb.webp", "zoom.dzi", "zoom_files"]);
    const thumb = await sharp(join(result.directory, "thumb.webp")).metadata();
    expect([thumb.width, thumb.height]).toEqual([480, 320]);
    const detail = await sharp(join(result.directory, "detail.webp")).metadata();
    expect([detail.width, detail.height]).toEqual([1200, 800]);
    const tile = await sharp(join(result.directory, "zoom_files", String(result.maxLevel), "2_1.webp")).metadata();
    expect(tile.format).toBe("webp");
    expect([tile.width, tile.height]).toEqual([177, 289]);
    expect(await readFile(join(result.directory, "zoom.dzi"), "utf8")).toContain('Format="webp"');
  }, 30000);

  it("honours EXIF orientation without enlarging a small original", async () => {
    const input = await sharp({ create: { width: 96, height: 64, channels: 3, background: "#123456" } })
      .jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const result = await prepareArtworkBundle(input, root);
    expect([result.width, result.height]).toEqual([64, 96]);
    const detail = await sharp(join(result.directory, "detail.webp")).metadata();
    expect([detail.width, detail.height]).toEqual([64, 96]);
    expect(detail.exif).toBeUndefined();
  }, 30000);

  it("rejects malformed, oversized and SVG inputs without staging files", async () => {
    for (const input of [
      Buffer.from("not an image"),
      Buffer.alloc(ARTWORK_IMAGE_LIMITS.inputBytes + 1),
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>'),
    ]) {
      await expect(prepareArtworkBundle(input, root)).rejects.toThrow();
      expect(await readdir(root)).toEqual([]);
    }
  });
});
