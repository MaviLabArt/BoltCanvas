import { inFrame } from "../store/atelier.js";
import { useStorefrontLanguage } from "../store/storefrontLanguage.jsx";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { nip19 } from "nostr-tools";
import api from "../services/api.js";
import { fetchProfilesForEvents } from "../nostr/profiles.js";
import { resolveRelays } from "../nostr/config.js";
import { useSettings } from "../store/settings.jsx";

function formatDate(timestamp) {
  const seconds = Number(timestamp || 0);
  if (!Number.isFinite(seconds) || seconds <= 0) return "";

  try {
    return new Date(seconds * 1000).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric"
    });
  } catch {
    return "";
  }
}

function getReferencedPubkey(identifier) {
  try {
    const decoded = nip19.decode(identifier);

    if (decoded.type === "npub" && typeof decoded.data === "string") {
      return decoded.data;
    }

    if (
      decoded.type === "nprofile" &&
      decoded.data &&
      typeof decoded.data.pubkey === "string"
    ) {
      return decoded.data.pubkey;
    }
  } catch {
    // Keep the original identifier visible if it cannot be decoded.
  }

  return "";
}

function shortIdentifier(identifier) {
  if (!identifier || identifier.length <= 24) return identifier || "";
  return `${identifier.slice(0, 10)}…${identifier.slice(-6)}`;
}

function getReferences(content) {
  const pattern = /nostr:(npub1[023456789acdefghjklmnpqrstuvwxyz]+|nprofile1[023456789acdefghjklmnpqrstuvwxyz]+)/gi;
  return [...new Set(
    [...String(content || "").matchAll(pattern)].map((match) => match[1])
  )];
}

function renderContent(content, profiles) {
  const text = String(content || "");
  const pattern = /nostr:(npub1[023456789acdefghjklmnpqrstuvwxyz]+|nprofile1[023456789acdefghjklmnpqrstuvwxyz]+)/gi;
  const parts = [];
  let lastIndex = 0;
  let match;
  let index = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const identifier = match[1];
    const pubkey = getReferencedPubkey(identifier);
    const profile = pubkey ? profiles[pubkey] : null;
    const name = String(profile?.display_name || profile?.name || "").trim();
    const label = name || shortIdentifier(identifier);

    parts.push(
      <a
        key={`${identifier}-${index++}`}
        href={`https://njump.me/${identifier}`}
        target="_blank"
        rel="noopener noreferrer"
        title={identifier}
        className="font-medium underline decoration-current/30 underline-offset-4 hover:opacity-75"
      >
        {label}
      </a>
    );

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

export default function NostrTestimonials() {
  const { language } = useStorefrontLanguage();
  const tx = (en, it) => language === "it" ? it : en;
  const [items, setItems] = useState([]);
  const [referencedProfiles, setReferencedProfiles] = useState({});
  const scrollRef = useRef(null);
  const { settings } = useSettings();

  const relays = useMemo(
    () => resolveRelays(settings?.nostrRelays),
    [settings?.nostrRelays]
  );

  useEffect(() => {
    let active = true;

    api.get("/public/nostr-testimonials")
      .then((response) => {
        const data = response?.data?.testimonials;
        if (active && Array.isArray(data)) setItems(data);
      })
      .catch(() => {
        if (active) setItems([]);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadReferencedProfiles() {
      if (inFrame || import.meta.env.VITE_PREVIEW_MODE === "true") return;

      const identifiers = [...new Set(items.flatMap((item) => getReferences(item.content)))];
      const pubkeys = [...new Set(
        identifiers.map(getReferencedPubkey).filter(Boolean)
      )];

      if (!pubkeys.length) {
        setReferencedProfiles({});
        return;
      }

      try {
        const profiles = await fetchProfilesForEvents(
          pubkeys.map((pubkey) => ({ pubkey })),
          relays
        );

        if (active) setReferencedProfiles(profiles || {});
      } catch {
        if (active) setReferencedProfiles({});
      }
    }

    loadReferencedProfiles();

    return () => {
      active = false;
    };
  }, [items, relays]);


  if (!items.length) return null;

  return (
    <section
      aria-labelledby="nostr-testimonials-heading"
      className="bc-nostr-content"
    >
      <div className="section-heading">
        <div>
          <span className="eyebrow">
            {tx("Words from collectors", "Parole dei collezionisti")}
          </span>
          <h2 id="nostr-testimonials-heading">
            {language === "it"
              ? <>A loro <em>è piaciuto!</em></>
              : <>They <em>loved it!</em></>}
          </h2>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="text-xs bc-nostr-muted">
            {items.length} {items.length === 1 ? "post" : "posts"}
          </span>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="testimonial-grid horizontal-card-track"
        tabIndex={0}
        role="region"
        aria-label={tx(
          "Nostr testimonials. Scroll horizontally to read more.",
          "Testimonianze Nostr. Scorri orizzontalmente per leggere gli altri post."
        )}
      >
        {items.map((item) => {
          const offline = import.meta.env.VITE_PREVIEW_MODE === "true" && item.studio;
          const author = item.author || {};
          const date = formatDate(item.createdAt);
          const timestamp = Number(item.createdAt);
          const validDate = Number.isFinite(timestamp) && timestamp > 0;
          const images = Array.isArray(item.images) ? item.images : [];

          return (
            <article
              key={item.id || item.identifier}
              className="testimonial-card bc-nostr-card"
            >
              <div className="mb-3 flex min-w-0 items-center gap-2">
                {author.picture ? (
                  <img
                    src={author.picture}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 shrink-0 rounded-full bc-nostr-surface object-cover"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bc-nostr-surface text-xs bc-nostr-text"
                  >
                    N
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium bc-nostr-author">
                    {author.name || "Nostr user"}
                  </div>
                  {date && validDate ? (
                    <time
                      dateTime={new Date(timestamp * 1000).toISOString()}
                      className="text-xs bc-nostr-muted"
                    >
                      {date}
                    </time>
                  ) : null}
                </div>
              </div>

              <p
                className="whitespace-pre-wrap break-words text-sm leading-relaxed bc-nostr-text"
                style={{
                  display: "-webkit-box",
                  WebkitBoxOrient: "vertical",
                  WebkitLineClamp: 5,
                  overflow: "hidden",
                  overflowWrap: "anywhere"
                }}
              >
                {offline === "reference" ? tx("Reference saved. Studio is offline. Paste the signed public note in Preferences to display the text.",
                  "Riferimento salvato. Studio è offline. Incolla la nota pubblica firmata in Preferenze per vedere il testo.")
                  : offline ? item.content : renderContent(item.content, referencedProfiles)}
              </p>

              {images.length > 0 ? (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {images.slice(0, 2).map((url) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Open testimonial image"
                      className="block overflow-hidden rounded-xl bc-nostr-surface"
                    >
                      <img
                        src={url}
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="h-24 w-full object-cover"
                      />
                    </a>
                  ))}
                </div>
              ) : null}

              <div className="mt-auto border-t bc-nostr-border pt-3">
                {offline ? <span className="text-xs bc-nostr-muted">
                  {offline === "signed" ? tx("Studio · Verified signature","Studio · Firma verificata") : tx("Studio · Preview","Studio · Anteprima")}
                </span> : <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs bc-nostr-muted underline decoration-current/30 underline-offset-4 transition hover:opacity-75"
                >
                  {tx("Read original on Nostr ↗", "Leggi su Nostr ↗")}
                </a>}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
