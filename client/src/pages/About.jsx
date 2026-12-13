import api from "../services/api.js";
import { useStorefrontLanguage } from "../store/storefrontLanguage.jsx";
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import QR from "../components/QR.jsx";
import { renderMarkdown } from "../utils/markdown.js";
import { useSettings } from "../store/settings.jsx";

const PREVIEW_MODE = import.meta.env.VITE_PREVIEW_MODE === "true";

export default function About() {
  const { language } = useStorefrontLanguage();
  const tx = (en, it) => language === "it" ? it : en;
  const { settings: remoteSettings } = useSettings();
  const [s, setS] = useState(null);

  // Zap modal state
  const [zapOpen, setZapOpen] = useState(false);
  const [zapSats, setZapSats] = useState(1000);
  const [zapNote, setZapNote] = useState("");
  const [creating, setCreating] = useState(false);
  const [zapInvoice, setZapInvoice] = useState(null);
  const [zapError, setZapError] = useState("");
  const [copied, setCopied] = useState(false);
  const nav = useNavigate();

  useEffect(() => {
    if (remoteSettings) {
      setS(remoteSettings);
    }
  }, [remoteSettings]);

  function lightningHrefFromAddress(addr) {
    const a = String(addr || "").trim();
    if (!a) return "";
    // Many wallets accept "lightning:you@domain.tld"
    return `lightning:${a}`;
  }

  async function openZap() {
    setZapOpen(true);
    setZapInvoice(null);
    setZapError("");
    setCopied(false);
  }

  async function createZapInvoice() {
    if (PREVIEW_MODE) return;
    const sats = Math.max(1, Math.floor(Number(zapSats || 0)));
    if (!Number.isFinite(sats) || sats <= 0) {
      setZapError(tx("Amount must be at least 1 sat.", "L’importo deve essere di almeno 1 sat."));
      return;
    }

    try {
      setCreating(true);
      setZapInvoice(null);
      setZapError("");
      setCopied(false);

      const { data } = await api.post("/zaps/create-invoice", {
        amount: sats,
        note: zapNote || ""
      });

      const noteForInvoice = String(zapNote || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 120);
      const satoshis = data?.satoshis ?? sats;
      setZapInvoice(data ? { ...data, note: noteForInvoice, satoshis } : null);
    } catch (err) {
      const msg = err?.response?.data?.error || tx("Failed to create zap invoice", "Impossibile creare la fattura Zap");
      setZapError(msg);
    } finally {
      setCreating(false);
    }
  }

  async function copyInvoice() {
    if (!zapInvoice?.paymentRequest) return;
    try {
      await navigator.clipboard.writeText(zapInvoice.paymentRequest);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setZapError(tx("Unable to copy invoice. Please copy it manually.", "Impossibile copiare la fattura. Copiala manualmente."));
    }
  }

  const hasInvoice = !!zapInvoice?.paymentRequest;
  const invoiceAmount = hasInvoice
    ? Number(zapInvoice?.satoshis || zapSats || 0)
    : Number(zapSats || 0);
  const invoiceNote = hasInvoice ? zapInvoice?.note : "";

  if (!s) {
    return null;
  }

  return (
    <section className="subpage bc-about-page">
      <div className="mb-4">
        <button type="button" className="text-action"
          onClick={() => nav(-1)}>
          {tx("← Back", "← Indietro")}
        </button>
      </div>

      <span className="eyebrow">
        {tx(
          s.aboutEyebrow ?? "Behind the work",
          s.aboutEyebrowIt ?? "Dietro le opere"
        )}
      </span>

      <h1 className="page-title">
        {tx(
          s.aboutTitle && s.aboutTitle !== "About Us"
            ? s.aboutTitle
            : "About me...",
          s.aboutTitleIt || "Qualcosa di me..."
        )}
      </h1>

      <p className="page-intro">
        {tx(
          s.aboutIntro ?? "A personal space for the story, practice and point of view behind IsolabellArt.",
          s.aboutIntroIt ?? "Uno spazio personale per raccontare la storia, la ricerca e lo sguardo dietro IsolabellArt."
        )}
      </p>

      <div className="bc-about-content">
        <div className={s.aboutImage
          ? "about-layout" : "about-layout bc-about-no-image"}>

          {s.aboutImage && (
            <div className="about-image">
              <img src={s.aboutImage}
                alt={tx("Portrait of the artist", "Ritratto dell’artista")}
                loading="lazy" decoding="async"/>
            </div>
          )}

          <div className="about-copy">
            <span className="eyebrow">
              {tx(
                s.aboutNoteHeading ?? "A note from the studio",
                s.aboutNoteHeadingIt ?? "Una nota dallo studio"
              )}
            </span>

            {tx(s.aboutBody, s.aboutBodyIt || s.aboutBody) && (
              <div className="markdown-content bc-about-markdown"
                dangerouslySetInnerHTML={{
                  __html: renderMarkdown(tx(s.aboutBody, s.aboutBodyIt || s.aboutBody))
                }}
              />
            )}

            {tx(s.contactNote, s.contactNoteIt ?? s.contactNote) && (
              <p>{tx(s.contactNote, s.contactNoteIt ?? s.contactNote)}</p>
            )}

            {(s.nostrNpub || s.nostrNip05) && (
              <div className="bc-about-identity">
                {s.nostrNip05 && <div>NIP-05: {s.nostrNip05}</div>}
                {s.nostrNpub && (
                  <div>npub: <span className="break-all">{s.nostrNpub}</span></div>
                )}
              </div>
            )}

            <button type="button" className="text-action"
              onClick={() => nav("/commissions")}>
              {tx("Start a conversation", "Inizia una conversazione")} ↗
            </button>
          </div>
        </div>

        {/* --- Lightning Zaps --- */}
        {s.lightningAddress?.trim() ? (
          <details className="bc-about-zap">
            <summary className="cursor-pointer">{tx("Leave a tip in sats", "Lascia una mancia in sats")} ⚡</summary>
            {PREVIEW_MODE ? (
              <p>{tx("Preview only. Payments are disabled.", "Solo anteprima. Pagamenti disattivati.")}</p>
            ) : <>
            <div className="mt-2 text-white/80">
              {tx("Lightning Address:", "Indirizzo Lightning:")} <span className="font-semibold">{s.lightningAddress}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={openZap}
                className="button-dark"
              >
                {tx("Shop invoice", "Fattura del negozio")}
              </button>
              {/* Basic deep link for wallets that support lightning:you@domain */}
              <a
                href={lightningHrefFromAddress(s.lightningAddress)}
                className="text-action"
              >
                {tx("Open in wallet", "Apri nel wallet")}
              </a>
            </div>

            {/* Optional: QR as a convenience (just the lightning address) */}
            <div className="mt-4">
              <QR value={s.lightningAddress} size={180} className="inline-block" />
            </div>
            </>}
          </details>
        ) : null}
      </div>

      {/* Zap modal */}
      {!PREVIEW_MODE && zapOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center px-4 py-6">
          <div className="absolute inset-0 bg-black/70" onClick={()=>setZapOpen(false)} />
          <div className="relative w-full max-w-lg sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-slate-900 ring-1 ring-white/10 overflow-hidden">
            <div className="absolute right-4 top-4 sm:hidden">
              <button
                type="button"
                className="px-2 py-1 rounded-none bg-white/10 text-xs text-white/70"
                onClick={()=>setZapOpen(false)}
              >
                {tx("Close", "Chiudi")}
              </button>
            </div>
            <div className="max-h-[85vh] overflow-y-auto p-6 sm:p-6">
              <div className="text-lg font-semibold">{tx("Send a Zap", "Invia uno Zap")} ⚡</div>
              {!hasInvoice ? (
                <>
                  <div className="mt-2 text-white/70">
                    {tx("Choose amount and optionally include a note. We’ll generate a Lightning invoice for you.", "Scegli l’importo e aggiungi una nota, se vuoi. Genereremo una fattura Lightning.")}
                  </div>
                  <div className="mt-4 grid gap-3">
                    <label className="text-sm text-white/70">{tx("Amount (sats)", "Importo (sats)")}</label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
                      value={zapSats}
                      onChange={(e) => setZapSats(e.target.value)}
                    />
                    <label className="text-sm text-white/70">{tx("Note (optional)", "Nota (facoltativa)")}</label>
                    <textarea
                      rows={3}
                      className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
                      value={zapNote}
                      onChange={(e) => setZapNote(e.target.value)}
                      placeholder={tx("Say thanks or include your npub", "Scrivi un ringraziamento o inserisci il tuo npub")}
                    />
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      className="w-full sm:w-auto px-3 py-2 rounded-2xl bg-slate-800 ring-1 ring-white/10"
                      onClick={() => setZapOpen(false)}
                    >
                      {tx("Close", "Chiudi")}
                    </button>
                    <button
                      className="w-full sm:w-auto px-3 py-2 rounded-2xl bg-indigo-500/90 hover:bg-indigo-500"
                      onClick={createZapInvoice}
                      disabled={creating}
                      title={tx("Create Lightning invoice", "Crea fattura Lightning")}
                    >
                      {creating ? tx("Creating…", "Creazione…") : tx("Create invoice", "Crea fattura")}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="mt-2 text-white/70">
                    {tx("Invoice ready. Scan or open it in your wallet to complete the zap.", "Fattura pronta. Scansionala o aprila nel wallet per completare lo Zap.")}
                  </div>
                  <div className="mt-4 rounded-2xl bg-slate-950 ring-1 ring-white/10 p-4 space-y-2">
                    <div className="flex items-center justify-between text-sm text-white/60">
                      <span>{tx("Amount", "Importo")}</span>
                      <span className="font-semibold text-white/80">
                        {invoiceAmount.toLocaleString(language === "it" ? "it-IT" : "en-US")} sats
                      </span>
                    </div>
                    {invoiceNote && (
                      <div className="text-xs text-white/50">
                        {tx("Note:", "Nota:")} <span className="text-white/80 break-words">{invoiceNote}</span>
                      </div>
                    )}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <a
                      className="w-full sm:w-auto px-3 py-2 rounded-2xl bg-green-600/80 hover:bg-green-600 text-center"
                      href={`lightning:${zapInvoice.paymentRequest}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {tx("Open in wallet", "Apri nel wallet")}
                    </a>
                    <button
                      className="w-full sm:w-auto px-3 py-2 rounded-2xl bg-slate-800 ring-1 ring-white/10"
                      onClick={copyInvoice}
                    >
                      {copied ? tx("Copied!", "Copiata!") : tx("Copy invoice", "Copia fattura")}
                    </button>
                    <button
                      className="w-full sm:w-auto px-3 py-2 rounded-2xl bg-slate-800 ring-1 ring-white/10"
                      onClick={() => {
                        setZapInvoice(null);
                        setZapError("");
                        setCopied(false);
                      }}
                    >
                      {tx("Create another", "Crea un’altra fattura")}
                    </button>
                    <button
                      className="w-full sm:w-auto px-3 py-2 rounded-2xl bg-slate-800 ring-1 ring-white/10"
                      onClick={() => setZapOpen(false)}
                    >
                      {tx("Close", "Chiudi")}
                    </button>
                  </div>
                  <div className="mt-5 flex flex-col items-center gap-3">
                    <QR
                      value={zapInvoice.paymentRequest}
                      asLink
                      size={220}
                      className="rounded-2xl"
                    />
                    <div className="text-xs text-white/60 break-all text-center px-2">
                      {zapInvoice.paymentRequest}
                    </div>
                  </div>
                </>
              )}
              {zapError && (
                <div className="mt-3 text-sm text-rose-400">
                  {zapError}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
