import React from "react";
import "./TipPreview.css";

export default function TipPreview({ address, language }) {
  const it = language === "it";
  if (!address?.trim()) return null;

  return (
    <section className="tip-preview" aria-label={it ? "Anteprima mance" : "Tip preview"}>
      <h3>{it ? "Lascia una mancia in sats" : "Leave a tip in sats"} <span aria-hidden="true">⚡</span></h3>
      <p className="tip-address" dir="ltr">{address.trim()}</p>
      <div>
        <button type="button" disabled>{it ? "Fattura del negozio" : "Shop invoice"}</button>
        <button type="button" disabled>{it ? "Apri nel wallet" : "Open in wallet"}</button>
      </div>
      <p>{it ? "Solo anteprima. Pagamenti e codice QR disattivati." : "Preview only. Payments and QR code disabled."}</p>
    </section>
  );
}
