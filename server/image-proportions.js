import sharp from "sharp";
import { createHash } from "node:crypto";

const cache = new Map();
const MAX_ENTRIES = 1024;

async function getRatio(record) {
  if (!record?.data) return null;

  const key = createHash("sha256")
    .update(record.data)
    .digest("hex");

  if (cache.has(key)) return cache.get(key);

  const pending = (async () => {
    try {
      const match = record.data.match(
        /^data:image\/[^;]+;base64,(.+)$/
      );

      if (!match) return null;

      const metadata = await sharp(
        Buffer.from(match[1], "base64")
      ).metadata();

      const rotated = [5, 6, 7, 8].includes(
        metadata.orientation
      );

      const w = rotated ? metadata.height : metadata.width;
      const h = rotated ? metadata.width : metadata.height;

      if (!Number.isFinite(w) || !Number.isFinite(h)
          || w <= 0 || h <= 0) return null;

      return Number((w / h).toFixed(6));
    } catch {
      return null;
    }
  })();

  cache.set(key, pending);

  while (cache.size > MAX_ENTRIES) {
    cache.delete(cache.keys().next().value);
  }

  return pending;
}

export async function addImageProportions(products) {
  const result = [];

  for (const product of products) {
    const { imageRecord, ...rest } = product;
    const imageAspectRatio = await getRatio(imageRecord);

    result.push({
      ...rest,
      imageAspectRatio,
      cacheTag: `${rest.cacheTag}:${imageAspectRatio ?? ""}`
    });
  }

  return result;
}
