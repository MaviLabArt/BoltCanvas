import { describe, it, expect } from "vitest";
import { localizedArtworkSubtitle, localizedArtworkDescription } from "./artworkDescription.js";

describe("Localized artwork text", () => {
  const product = { title: "Titolo originale", subtitle: "Oil on paper", longDescription: "English description",
    subtitleTranslations: { it: "Olio su carta", fr: " " }, descriptionTranslations: { fr: "Texte français" } };
  it("uses configured translations with independent English fallbacks", () => {
    expect(localizedArtworkSubtitle(product, "it")).toBe("Olio su carta");
    expect(localizedArtworkDescription(product, "it")).toBe("English description");
    expect(localizedArtworkSubtitle(product, "fr")).toBe("Oil on paper");
    expect(localizedArtworkDescription(product, "fr")).toBe("Texte français");
    expect(localizedArtworkSubtitle(product, "en")).toBe("Oil on paper");
    expect(localizedArtworkDescription(product, "en")).toBe("English description");
    expect(localizedArtworkDescription({ description: "Legacy text" }, "it")).toBe("Legacy text");
    expect(product.title).toBe("Titolo originale");
  });
});
