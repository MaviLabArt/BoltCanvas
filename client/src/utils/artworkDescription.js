// Never translate the title. Each editorial field falls back independently.
export function localizedArtworkSubtitle(product, language) {
  return (language !== "en" && product?.subtitleTranslations?.[language]?.trim()
    ? product.subtitleTranslations[language] : product?.subtitle) || "";
}
export function localizedArtworkDescription(product, language) {
  return (language !== "en" && product?.descriptionTranslations?.[language]?.trim()
    ? product.descriptionTranslations[language] : product?.longDescription || product?.description) || "";
}
