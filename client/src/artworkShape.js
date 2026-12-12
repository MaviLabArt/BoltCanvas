export const PANORAMA_RATIO = 1.7;

export function getArtworkShape(product) {
  let ratio = Number(product?.imageAspectRatio);

  if (!Number.isFinite(ratio) || ratio <= 0) {
    const w = Number(product?.widthCm);
    const h = Number(product?.heightCm);

    if (!Number.isFinite(w) || !Number.isFinite(h)
        || w <= 0 || h <= 0) {
      return "unknown";
    }

    ratio = w / h;
  }

  if (ratio >= PANORAMA_RATIO) return "panorama";

  if (Math.abs(ratio - 1) / Math.max(ratio, 1) <= 0.1) {
    return "square";
  }

  return ratio > 1 ? "landscape" : "portrait";
}
