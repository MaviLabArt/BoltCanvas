import React, { useEffect, useId, useRef } from "react";
import { Link } from "react-router-dom";

export default function ArtworkSearch({
  language, hint,
  query,
  onQueryChange,
  results,
  onClose,
  loading = false,
  loadError = false
}) {
  const inputId = useId();
  const inputRef = useRef(null);
  const tx = (en, it) => language === "it" ? it : en;

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section
      className="search-panel catalog-search-panel"
      role="search"
      aria-label={tx(
        "Search paintings by title",
        "Cerca dipinti per titolo"
      )}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <div className="search-panel-inner">
        <label htmlFor={inputId}>
          {tx(
            "Search by artwork title",
            "Cerca per titolo del dipinto"
          )}
        </label>

        <div className="search-input-wrap">
          <input
            ref={inputRef}
            id={inputId}
            type="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder={hint || tx(
              "Type an artwork name…",
              "Scrivi il titolo di un dipinto…"
            )}
            autoComplete="off"
          />

          <button
            type="button"
            onClick={onClose}
            aria-label={tx("Close search", "Chiudi ricerca")}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        {query.trim() && (
          <div className="search-suggestions">
            {loading ? (
              <p role="status">
                {tx("Loading paintings…", "Caricamento dipinti…")}
              </p>
            ) : loadError ? (
              <p role="status">
                {tx(
                  "Unable to load paintings.",
                  "Impossibile caricare i dipinti."
                )}
              </p>
            ) : results.length ? (
              results.slice(0, 5).map((work) => (
                <Link
                  key={work.id}
                  to={`/product/${encodeURIComponent(work.id)}`}
                  className="bc-search-result"
                >
                  <span>{work.title}</span>
                  <small>
                    {tx("View artwork", "Apri dipinto")}
                  </small>
                </Link>
              ))
            ) : (
              <p role="status">
                {tx(
                  "No matching paintings. Try another word.",
                  "Nessun dipinto trovato. Prova un’altra parola."
                )}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
