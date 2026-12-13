import { inFrame } from "../store/atelier.js";
import { useStorefrontLanguage } from "../store/storefrontLanguage.jsx";
import React, { useState, useRef } from "react";
import api from "../services/api.js";

const PREVIEW_MODE = inFrame || import.meta.env.VITE_PREVIEW_MODE === "true";
import { useSettings } from "../store/settings.jsx";
import { renderMarkdown } from "../utils/markdown.js";

const DEFAULTS = {
  commissionTitle: "Commissions & Contact",
  commissionBody: "",
  commissionCtaLabel: "Contact me",
  commissionCtaHref: "/about",
};

export default function Commissions() {
  const { language } = useStorefrontLanguage();
  const tx = (en, it) => language === "it" ? it : en;
  const { settings } = useSettings();

  const [sending, setSending] = useState(false);
  const [result, setResult] = useState("");
  const inFlight = useRef(false);

  async function submitCommission(event) {
    event.preventDefault();

    if (inFlight.current) return;

    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));

    for (const key of ["name", "email", "message"]) {
      data[key] = String(data[key] || "").trim();
    }

    if (!data.name || !data.email || !data.message || data.website) {
      setResult("invalid");
      return;
    }

    if (PREVIEW_MODE) {
      setResult("preview");
      form.reset();
      return;
    }

    inFlight.current = true;
    setSending(true);
    setResult("");

    try {
      const response = await api.post("/public/commissions", data);

      if (response.data?.ok !== true) {
        throw new Error("Delivery unavailable");
      }

      form.reset();
      setResult("success");
    } catch (error) {
      const status = error?.response?.status;
      setResult(
        status === 429 ? "limited" :
        status === 400 ? "invalid" : "error"
      );
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }


  if (!settings) {
    return (
      <section className="py-8" aria-busy="true">
        <div className="h-8 w-64 rounded bg-slate-800 animate-pulse" />
        <div className="mt-5 h-24 max-w-3xl rounded bg-slate-800/70 animate-pulse" />
      </section>
    );
  }

  const current = { ...DEFAULTS, ...settings };
  return (
    <section className="subpage bc-commissions-page">
      <span className="eyebrow">
        {tx(
          current.commissionEyebrow ?? "A conversation begins here",
          current.commissionEyebrowIt ?? "Qui inizia una conversazione"
        )}
      </span>
      <h1 className="page-title">
        {tx(
          current.commissionTitle || "Commissions & Contact",
          current.commissionTitleIt || "Commissioni e contatti"
        )}
      </h1>
      <p className="page-intro">
        {tx(
          current.commissionIntro ?? "A direct, personal way to ask about a work or a possible commission.",
          current.commissionIntroIt ?? "Un modo diretto e personale per chiedere informazioni su un’opera o una possibile commissione."
        )}
      </p>

      <div className="bc-commission-layout">
        {tx(current.commissionBody, current.commissionBodyIt || current.commissionBody) && (
          <div className="bc-commission-copy markdown-content bc-about-markdown"
            dangerouslySetInnerHTML={{
              __html: renderMarkdown(tx(current.commissionBody, current.commissionBodyIt || current.commissionBody))
            }}
          />
        )}

        <form className="contact-form" onSubmit={submitCommission}>
        <p>
          {PREVIEW_MODE
            ? tx(
                "Preview only — no message will be sent.",
                "Solo anteprima — nessun messaggio verrà inviato."
              )
            : tx(
                "Tell me what you have in mind. All fields are required.",
                "Raccontami cosa hai in mente. Tutti i campi sono obbligatori."
              )}
        </p>

        <label>
          {tx("Your name", "Nome")}
          <input
            name="name"
            autoComplete="name"
            placeholder={tx("Name", "Nome")}
            maxLength={120}
            required
            disabled={sending}
          />
        </label>

        <label>
          {tx("Email address", "Indirizzo email")}
          <input
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            maxLength={254}
            required
            disabled={sending}
          />
        </label>

        <label>
          {tx("A few words", "Raccontami la tua idea")}
          <textarea
            name="message"
            rows={5}
            maxLength={5000}
            placeholder={tx(
              "Tell me what you have in mind…",
              "Raccontami cosa hai in mente…"
            )}
            required
            disabled={sending}
          />
        </label>

        <div hidden aria-hidden="true">
          <input
            name="website"
            tabIndex={-1}
            autoComplete="off"
          />
        </div>

        <button
          type="submit"
          className="button-dark"
          disabled={sending}
        >
          {sending
            ? tx("Sending…", "Invio in corso…")
            : tx(
                current.commissionFormButton || "Send your request",
                current.commissionFormButtonIt || "Invia la tua richiesta"
              )}

          <svg width="16" height="16" viewBox="0 0 24 24"
            fill="none" stroke="currentColor"
            strokeWidth="1.5" aria-hidden="true">
            <path d="M7 17L17 7M7 7h10v10"/>
          </svg>
        </button>

        <div role="status" aria-live="polite">
          {result && (
            <p style={{ marginTop: 18, color: "var(--ink)" }}>
              {{
                preview: tx(
                  "Preview only — no message was sent.",
                  "Solo anteprima — nessun messaggio è stato inviato."
                ),
                success: tx(
                  "Thank you. Your message has been sent.",
                  "Grazie. Il tuo messaggio è stato inviato."
                ),
                invalid: tx(
                  "Please check all fields.",
                  "Controlla tutti i campi."
                ),
                limited: tx(
                  "Too many requests. Please try again later.",
                  "Troppe richieste. Riprova più tardi."
                ),
                error: tx(
                  "Unable to send your message. Please try again later.",
                  "Impossibile inviare il messaggio. Riprova più tardi."
                )
              }[result]}
            </p>
          )}
        </div>
      </form>
      </div>

      </section>
  );
}
