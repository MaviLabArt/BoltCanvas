import React from "react";
import { useStorefrontLanguage } from "../store/storefrontLanguage.jsx";
import { Link, useNavigate } from "react-router-dom";
import PriceNotice, {useCartReview} from "../components/PriceNotice.jsx";
import { useCart } from "../store/cart.jsx";
import { formatSats } from "../utils/format.js";
import { absoluteApiUrl } from "../services/api.js";

export default function Cart() {
  const { items, remove, updateQty, subtotal } = useCart();
  const pricing = useCartReview();
  const nav = useNavigate();
  const { language } = useStorefrontLanguage();
  const tx = (en, it) => language === "it" ? it : en;

  const handleChange = (id, next, max) => {
    const safeMax = Number.isFinite(max) && max > 0 ? max : undefined;
    const clamped = Math.max(1, Math.floor(Number(next) || 1));
    updateQty(id, safeMax ? Math.min(clamped, safeMax) : clamped);
  };

  return (
    <section className="subpage bc-cart-page">
      <div className="mb-4">
        <button
          className="back-link"
          onClick={() => nav(-1)}
        >
          ← {tx("Back", "Indietro")}
        </button>
      </div>
      <span className="eyebrow">
        {tx("Your selection", "La tua selezione")}
      </span>
      <h1 className="page-title">
        {tx("Your Cart", "Il tuo carrello")}
      </h1>
      <PriceNotice {...pricing} tx={tx}/>
      {items.length === 0 ? (
        <div className="empty-cart">
          {tx("Your selection is waiting.", "La tua selezione ti aspetta.")}{" "}
          <Link to="/gallery" className="text-action">
            {tx("Browse paintings", "Sfoglia i dipinti")} →
          </Link>
        </div>
      ) : (
        <>
          <div className="cart-list">
            {items.map(it => {
              const img = absoluteApiUrl(
                it.product.previewImage ||
                it.product.mainImageThumbAbsoluteUrl ||
                it.product.mainImageThumbUrl ||
                it.product.mainImageAbsoluteUrl ||
                it.product.mainImageUrl ||
                it.product.imageUrls?.[0] ||
                it.product.thumbUrls?.[0] ||
                (Array.isArray(it.product.images) ? it.product.images[0] : null)
              );
              const maxQty = Number.isFinite(it.product.maxQuantity) ? it.product.maxQuantity : undefined;
              const lineTotal = it.product.priceSats * it.qty;
              const showQtyControls = !it.product.isUnique && (maxQty === undefined || maxQty > 1);
              return (
                <div key={it.product.id} className="cart-row">
                  <div className="bc-cart-image">
                    {img ? (
                      <img src={img} alt="" className="w-full h-full object-contain" loading="lazy" />
                    ) : (
                      <div className="bc-cart-placeholder">{tx("Artwork", "Opera")}</div>
                    )}
                  </div>
                  <div className="bc-cart-description">
                    <strong>{it.product.title}</strong>
                    <small>{formatSats(it.product.priceSats)} sats</small>
                    {showQtyControls ? (
                      <div className="bc-cart-quantity">
                        <button
                          className="bc-cart-quantity-button"
                          onClick={() => handleChange(it.product.id, it.qty - 1, maxQty)}
                          aria-label={tx("Decrease quantity", "Diminuisci quantità")}
                          disabled={it.qty <= 1}
                        >
                          −
                        </button>
                        <span className="min-w-[2ch] text-center">{it.qty}</span>
                        <button
                          className="bc-cart-quantity-button"
                          onClick={() => handleChange(it.product.id, it.qty + 1, maxQty)}
                          aria-label={tx("Increase quantity", "Aumenta quantità")}
                          disabled={maxQty !== undefined && it.qty >= maxQty}
                        >
                          +
                        </button>
                        {maxQty !== undefined && (
                          <span className="bc-cart-muted">
                            {maxQty === 1 ? tx("One available", "Uno disponibile") : `Max ${maxQty}`}
                          </span>
                        )}
                      </div>
                    ) : (
                      <small>{it.product.isUnique ? tx("Unique artwork", "Opera unica") : tx("Quantity", "Quantità") + ": " + it.qty}</small>
                    )}
                  </div>
                  <div className="bc-cart-line-total">
                    <div>{tx("Qty", "Qtà")}: {it.qty}</div>
                    <div className="font-semibold">{formatSats(lineTotal)} sats</div>
                  </div>
                  <button className="bc-cart-remove" onClick={()=>remove(it.product.id)}>
                    {tx("Remove", "Rimuovi")}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="bc-cart-subtotal">
            <span>{tx("Subtotal", "Subtotale")}</span>
            <div className="font-medium">{formatSats(subtotal())} sats</div>
          </div>
          <div className="bc-cart-actions">
            <button className="button-dark"
              onClick={()=>nav("/checkout")}>
                {tx("Continue to checkout", "Procedi al checkout")} →
              </button>
          </div>
        </>
      )}
    </section>
  );
}
