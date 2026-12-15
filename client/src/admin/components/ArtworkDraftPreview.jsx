import React, { useState } from "react";
import { useAdminI18n } from "../i18n.jsx";
import { languages } from "../../store/atelier.js";
import { localizedArtworkSubtitle, localizedArtworkDescription } from "../../utils/artworkDescription.js";
import { formatSats } from "../../utils/format.js";

// Read-only visual draft: no storefront requests, checkout, or publishing.
export default function ArtworkDraftPreview({ product, image, secondaryLanguage, settings }) {
  const { t } = useAdminI18n();
  const [selectedLanguage, setLanguage] = useState("en");
  const [selectedTheme, setTheme] = useState(null);
  const [mobile, setMobile] = useState(false);
  const bilingual = !!secondaryLanguage && secondaryLanguage !== "en";
  const language = bilingual && selectedLanguage === secondaryLanguage ? secondaryLanguage : "en";
  const theme = selectedTheme || settings?.atelier?.theme || "dark";
  const tx = (en, it) => language === "it" ? it : en;
  const subtitle = localizedArtworkSubtitle(product, language);
  const description = localizedArtworkDescription(product, language);
  const forSale = !product.hidden && product.artworkStatus === "for_sale" && product.available;
  const labels = {
    sold: tx("Sold", "Venduto"), gifted: tx("Gifted", "Donato"),
    personal_collection: tx("Personal collection", "Collezione personale"),
    unclassified: tx("Unclassified", "Non classificato"),
    for_sale: tx("Not available", "Non disponibile")
  };
  const dimensions = product.showDimensions && (product.widthCm || product.heightCm || product.depthCm)
    ? [product.widthCm || "?", product.heightCm || "?", ...(product.depthCm ? [product.depthCm] : [])].join("×") + " cm" : "";
  return (
    <aside className="artwork-draft-preview" aria-label={t("Anteprima opera", "Artwork preview")}>
      <div className="artwork-draft-toolbar">
        <strong>{t("Anteprima in tempo reale", "Live preview")}</strong>
        <div className="flex flex-wrap gap-2">
          {bilingual && <select aria-label={t("Lingua anteprima", "Preview language")} value={language} onChange={e => setLanguage(e.target.value)}>
            <option value="en">English</option>
            <option value={secondaryLanguage}>{languages[secondaryLanguage] || secondaryLanguage.toUpperCase()}</option>
          </select>}
          <button type="button" className="desk-secondary" aria-pressed={mobile} onClick={() => setMobile(!mobile)}>{mobile ? "Desktop" : "Mobile"}</button>
          <button type="button" className="desk-secondary" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? t("Chiaro","Light") : t("Scuro","Dark")}</button>
        </div>
      </div>
      <p className="text-sm mb-3">{t("Bozza locale, non pubblicata. Nessun acquisto possibile.", "Local draft, not published. No purchases possible.")}</p>
      <div className={"bancarella-storefront site-shell artwork-draft-sheet" + (mobile ? " is-mobile" : "")}
        data-theme={theme} lang={language} style={settings?.atelier?.accent ? {"--copper":settings.atelier.accent} : undefined}>
        <div className="artwork-draft-layout">
          <div className="artwork-draft-image">
            {image ? <img src={image} alt={product.title || tx("Artwork", "Opera")} /> : <div className="art-no-image">{tx("No image", "Immagine non disponibile")}</div>}
          </div>
          <div className="artwork-draft-copy">
            <span className="eyebrow">{settings?.storeName || "ISOLABELLART"}</span>
            <h2>{product.title || tx("Untitled", "Senza titolo")}</h2>
            {subtitle && <div className="bc-detail-subtitle">{subtitle}</div>}
            {forSale ? <div className="artwork-draft-price">{formatSats(Number(product.priceSats) || 0)} sats</div> :
              <div className="artwork-draft-status">{product.hidden ? tx("Hidden", "Nascosto") : labels[product.artworkStatus] || labels.unclassified}</div>}
            {dimensions && <div className="bc-detail-dimensions">{tx("Dimensions:", "Dimensioni:")} {dimensions}</div>}
            <p className="bc-detail-description whitespace-pre-wrap">{description}</p>
            {forSale && <span className="button-dark full-button" aria-disabled="true">{tx(settings?.purchaseArtworkLabel || "Purchase artwork", settings?.purchaseArtworkLabelIt || "Acquista l'opera")}</span>}
          </div>
        </div>
      </div>
    </aside>
  );
}
