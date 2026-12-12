import ScrollReveal from "./ScrollReveal.jsx";
import { useStorefrontLanguage } from "../store/storefrontLanguage.jsx";
import React, { useEffect, useMemo, useState } from "react";
import { fetchRecentProductComments } from "../nostr/read-comments.js";
import { fetchProfilesForEvents } from "../nostr/profiles.js";
import { normalizeComments } from "../nostr/normalize.js";
import { useSettings } from "../store/settings.jsx";
import api from "../services/api.js";

const PREVIEW_MODE = import.meta.env.VITE_PREVIEW_MODE === "true";
import { Link } from "react-router-dom";
import { isEventBlocked, makeBlockedSets, nostrCommentsEnabled } from "../nostr/config.js";

export default function RecentCommentsStrip({ products }) {
  const { language } = useStorefrontLanguage();
  const tx = (en, it) => language === "it" ? it : en;
  const { settings: storefrontSettings } = useSettings();
  const [previewSettings, setPreviewSettings] = useState(null);

  useEffect(() => {
    if (!PREVIEW_MODE) return;

    let active = true;

    api.get("/public/preview-comments-settings")
      .then(response => {
        if (active) setPreviewSettings(response.data);
      })
      .catch(() => {
        if (active) setPreviewSettings(null);
      });

    return () => { active = false; };
  }, []);

  const settings = PREVIEW_MODE
    ? previewSettings
    : storefrontSettings;
  const relays = useMemo(() => settings?.nostrRelays, [settings]);
  const storePubkey = useMemo(() => String(settings?.nostrShopPubkey || "").toLowerCase(), [settings]);
  const enabled = nostrCommentsEnabled(settings) && !!storePubkey;
  const [comments, setComments] = useState([]);
  const blocked = useMemo(() => makeBlockedSets(settings), [settings]);



  useEffect(() => {
    let cancelled = false;
    if (!settings) {
      return () => {};
    }
    if (!enabled) {
      setComments([]);
      return () => {};
    }
    async function load() {
      try {
        const events = await fetchRecentProductComments({ relays, storePubkey, limit: 12 });
        const filtered = events.filter((ev) => !isEventBlocked(ev, blocked));
        const profiles = await fetchProfilesForEvents(filtered, relays);
        const normalized = normalizeComments(filtered, profiles).filter((c) => c.productId);
        if (!cancelled) setComments(normalized);
      } catch (err) {
        console.warn("[comments strip] load failed", err);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [relays, storePubkey, enabled, blocked, settings]);

  const productMap = useMemo(() => {
    const map = new Map();
    (products || []).forEach((p) => {
      if (p?.id) map.set(String(p.id), p);
    });
    return map;
  }, [products]);

  const visibleComments = comments.filter(comment => {
    const product = productMap.get(String(comment.productId));
    return product && product.artworkStatus !== "hidden";
  });

  if (!enabled || !visibleComments.length) return null;

  return (
    <section className="thoughts-section bc-nostr-content" id="thoughts" aria-labelledby="nostr-thoughts-heading">
      <ScrollReveal variant="editorial">
      <div className="section-heading">
        <div>
          <span className="eyebrow">
            {tx("A space for conversation", "Uno spazio per dialogare")}
          </span>
          <h2 id="nostr-thoughts-heading">
            {language === "it"
              ? <>I tuoi <em>pensieri!</em></>
              : <>Your <em>thoughts!</em></>}
          </h2>
        </div>
        <span className="bc-nostr-source">
          {tx("Live from Nostr", "In diretta da Nostr")}
        </span>
      </div>
      <div className="thoughts-grid horizontal-card-track">
        {visibleComments.map((c) => {
          const product = productMap.get(String(c.productId));
          if (!product || product.artworkStatus === "hidden") return null;
          const thumb = product?.mainImageThumbUrl || product?.mainImageThumbAbsoluteUrl || product?.mainImageUrl || product?.mainImageAbsoluteUrl || "";
          return (
            <div
              key={c.id}
              className="thought-card bc-nostr-card"
            >
              <div className="flex items-start gap-3">
                <a
                  href={`https://njump.me/${c.npub || ""}`}
                  target="_blank"
                  rel="noreferrer"
                  className="h-8 w-8 rounded-full overflow-hidden bc-nostr-surface ring-1 bc-nostr-ring flex-shrink-0"
                  title="View on njump"
                >
                  {c.profile?.picture ? (
                    <img src={c.profile.picture} referrerPolicy="no-referrer" alt="" className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <div className="h-full w-full grid place-items-center text-[11px] bc-nostr-muted">
                      {(c.profile?.name || c.shortNpub || "??").slice(0, 2)}
                    </div>
                  )}
                </a>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="text-xs bc-nostr-muted flex justify-between gap-2">
                    <span className="truncate">{c.profile?.name || c.shortNpub}</span>
                    <span>{new Date((c.createdAt || 0) * 1000).toLocaleDateString()}</span>
                  </div>
                  <div className="text-sm bc-nostr-text line-clamp-3 whitespace-pre-wrap break-words">
                    {c.content}
                  </div>
                </div>
              </div>
              <div className="mt-auto">
                {product ? (
                  <Link
                    to={`/product/${product.id}`}
                    className="text-xs font-medium bc-nostr-link flex items-center gap-3 hover:opacity-75"
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt=""
                        className="h-10 w-10 rounded-lg object-cover ring-1 bc-nostr-ring"
                        loading="lazy"
                      />
                    ) : null}
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="truncate max-w-[120px]">{product.title || "View item"}</span>
                      <span aria-hidden>→</span>
                    </div>
                  </Link>
                ) : (
                  <span className="text-xs bc-nostr-muted">Product</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      </ScrollReveal>
    </section>
  );
}
