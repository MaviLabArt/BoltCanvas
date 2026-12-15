import { useCart } from "../store/cart.jsx";
import { useEffect } from "react";
import React from "react";
import { formatSats } from "../utils/format.js";

export default function PriceNotice({changes,acceptPrices,tx}) {
  if (!changes.length) return null;
  return <aside role="alert" className="my-4 p-4 border rounded">
    <strong>{tx("Prices have changed","I prezzi sono cambiati")}</strong>
    {changes.map(({title,old,price},i) => <div key={i}>{title} · {formatSats(old)} → {formatSats(price)} sats</div>)}
    <button type="button" className="text-action" onClick={acceptPrices}>
      {tx("Accept new prices","Accetta i nuovi prezzi")}
    </button>
  </aside>;
}

export function useCartReview(active = true) {
  const {review, changes = [], acceptPrices, items} = useCart();
  const ids = items.map(i => i.product.id).join(",");
  useEffect(() => {
    if (!active || !ids || !review) return;
    const check = () => review().catch(() => {});
    check();
    window.addEventListener("focus",check);
    return () => window.removeEventListener("focus",check);
  },[ids,review,active]);
  return {changes,acceptPrices,review};
}
