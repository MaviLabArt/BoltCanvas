import { getArtworkShape } from "../artworkShape.js";
import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Link } from "react-router-dom";
import { formatSats } from "../utils/format.js";
import { absoluteApiUrl } from "../services/api.js";
import { localizedArtworkSubtitle } from "../utils/artworkDescription.js";
import { useStorefrontLanguage } from "../store/storefrontLanguage.jsx";

export default function ProductCard({ p }) {
  const reduce = useReducedMotion();
  const { language } = useStorefrontLanguage();
  const tx = (en, it) => language === "it" ? it : en;

  const artworkStatus = p.artworkStatus || "unclassified";
  const isForSale = artworkStatus === "for_sale" && !!p.available;

  const labels = {
    sold: tx("Sold", "Venduto"),
    gifted: tx("Gifted", "Donato"),
    personal_collection: tx("Personal collection", "Collezione personale"),
    unclassified: tx("Unclassified", "Non classificato"),
    for_sale: tx("Not available", "Non disponibile")
  };

  const statusText = isForSale
    ? tx("Available", "Disponibile")
    : labels[artworkStatus] || labels.unclassified;

  const statusClass = isForSale
    ? "available"
    : artworkStatus === "sold" ? "sold" : "archived";

  const mainRaw =
    p.mainImageThumbAbsoluteUrl ||
    p.mainImageThumbUrl ||
    p.mainImageThumb ||
    p.mainImageAbsoluteUrl ||
    p.mainImageUrl ||
    p.mainImage ||
    p.images?.[p.mainImageIndex || 0] ||
    p.images?.[0];

  const main = mainRaw ? absoluteApiUrl(mainRaw) : "";

  const w = Number(p.widthCm);
  const h = Number(p.heightCm);
  const d = Number(p.depthCm);

  const valid = value => Number.isFinite(value) && value > 0;
  const hasDimensions = valid(w) && valid(h);

  const dimensions = p.showDimensions !== false && hasDimensions
    ? `${w} × ${h}${valid(d) ? ` × ${d}` : ""} cm`
    : "";

  const shape = getArtworkShape(p);

  const title = p.title || tx("Untitled", "Senza titolo");

  if (artworkStatus === "hidden") return null;

  return (
    <motion.div
      className="bancarella-card-reveal"
      initial={reduce ? false : { opacity: 0, y: 22 }}
      whileInView={reduce ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.08 }}
      transition={reduce ? { duration: 0 } : { duration: 0.65 }}
      whileHover={reduce ? undefined : { y: -5 }}
    >
      <Link
        className={`art-card shape-${shape}`}
        to={`/product/${p.id}`}
        data-product-card-id={String(p.id)}
        aria-label={`${tx("Open", "Apri")} ${title}, ${statusText}`}
      >
        <span className="art-image-wrap">
          {main ? (
            <img
              src={main}
              alt={title}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <span className="art-no-image">
              {tx("No image", "Immagine non disponibile")}
            </span>
          )}

          <span className={`art-badge production-status ${statusClass}`}>
            {statusText}
          </span>

          <span className="art-open" aria-hidden="true">
            <svg width="19" height="19" viewBox="0 0 24 24"
              fill="none" stroke="currentColor"
              strokeWidth="1.7" strokeLinecap="round"
              strokeLinejoin="round">
              <path d="M7 17 17 7M7 7h10v10"/>
            </svg>
          </span>
        </span>

        <span className="art-meta">
          <strong>{title}</strong>

          {localizedArtworkSubtitle(p, language) && <small>{localizedArtworkSubtitle(p, language)}</small>}

          <span className="art-meta-bottom">
            <span>{dimensions}</span>
            {isForSale && (
              <em>{formatSats(p.priceSats)} sats</em>
            )}
          </span>
        </span>
      </Link>
    </motion.div>
  );
}
