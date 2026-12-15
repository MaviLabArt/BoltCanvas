import { getArtworkShape } from "../artworkShape.js";
import { label, inFrame } from "../store/atelier.js";
import ArtworkSearch from "../components/ArtworkSearch.jsx";
import React, { useEffect, useMemo, useState } from "react";
import ProductCard from "../components/ProductCard.jsx";
import api, { absoluteApiUrl } from "../services/api.js";
import { formatSats } from "../utils/format.js";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useSettings } from "../store/settings.jsx";
import { localizedArtworkSubtitle, localizedArtworkDescription } from "../utils/artworkDescription.js";
import { useStorefrontLanguage } from "../store/storefrontLanguage.jsx";
import { stripMarkdown } from "../utils/markdown.js";
import RecentCommentsStrip from "../components/RecentCommentsStrip.jsx";
import NostrTestimonials from "../components/NostrTestimonials.jsx";
import HtmlEmbed from "../components/HtmlEmbed.jsx";
import ScrollReveal from "../components/ScrollReveal.jsx";
import { motion, useReducedMotion } from "framer-motion";

const DEFAULT_SETTINGS = {
  logo: "",
  logoDark: "",
  logoLight: "",
  storeName: "Your Shop Name",
  heroLine: "Quality pieces made for you and shipped with care.",
  radiusScale: "3xl",
  productsHeading: "Featured Products",
  featuredProductId: "",
  // new editable settings used by the hero / teaser / story arc
  aboutTitle: "About Us",
  aboutBody: "Use this space to introduce who you are, what you create, and how you work. Update it with your story and what customers can expect.",
  aboutImage: "",
  heroCtaLabel: "Learn more",
  heroCtaHref: "/about",
  shippingTitle: "How shipping works",
  shippingBullet1: "Ships worldwide from Italy.",
  shippingBullet2: "Europe typically 3–7 days.",
  shippingBullet3: "Carefully packaged. Tracking provided.",
  commissionTitle: "Commissions & Contact",
  commissionBody: "Open to custom requests - share your idea and I will reply with options.",
  commissionCtaLabel: "Write to me",
  commissionCtaHref: "/about",
  embedCode: ""
};

const PREVIEW_MODE = inFrame || import.meta.env.VITE_PREVIEW_MODE === "true";

export default function Home() {
  const navigate = useNavigate();
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const { language } = useStorefrontLanguage();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [catalogSection, setCatalogSection] = useState("available");
  const [showCatalogFilters, setShowCatalogFilters] = useState(false);
  const [priceSort, setPriceSort] = useState("default");
  const [shapeFilter, setShapeFilter] = useState("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    if (new URLSearchParams(location.search).get("search") === "1") {
      setSearchOpen(true);
    }
  }, [location.key, location.search]);

  const closeSearch = () => {
    setSearchOpen(false);
    setSearchQuery("");
  };
  const [shippingAlertCount, setShippingAlertCount] = useState(0);
  const [shippingAlertLanguage, setShippingAlertLanguage] = useState("it");
  const { settings: remoteSettings } = useSettings();
  const settings = useMemo(() => {
    if (!remoteSettings) return null;
    return { ...DEFAULT_SETTINGS, ...(remoteSettings || {}) };
  }, [remoteSettings]);

  useEffect(() => {
    api.get("/products")
      .then(r => { setProducts(r.data); setLoadError(false); })
      .catch(()=>{ setProducts([]); setLoadError(true); })
      .finally(()=> setLoading(false));
  }, []);

  // Refresh the private shipping alert whenever the Nostr session changes.
  useEffect(() => {
    let active = true;
    let requestId = 0;

    const refreshShippingAlert = async () => {
      if (PREVIEW_MODE) return;
      const currentRequest = ++requestId;
      setShippingAlertCount(0);

      try {
        const me = await api.get("/nostr/me");
        if (!active || currentRequest !== requestId || !me.data?.isOwner) return;

        const alert = await api.get("/nostr/shipping-alert");
        if (!active || currentRequest !== requestId) return;

        setShippingAlertCount(Math.max(0, Number(alert.data?.count) || 0));
        setShippingAlertLanguage(alert.data?.language === "en" ? "en" : "it");
      } catch {
        if (active && currentRequest === requestId) {
          setShippingAlertCount(0);
        }
      }
    };

    const handleNostrSession = () => {
      void refreshShippingAlert();
    };

    window.addEventListener("nostr:session", handleNostrSession);
    void refreshShippingAlert();

    return () => {
      active = false;
      window.removeEventListener("nostr:session", handleNostrSession);
    };
  }, []);

  // Preserve server-provided order (already respects availability + manual displayOrder)
  const ordered = useMemo(() => products.slice(), [products]);
  const available = useMemo(
    () => ordered.filter((p) => p.artworkStatus === "for_sale" && p.available),
    [ordered]
  );
  const sold = useMemo(
    () => ordered.filter((p) => p.artworkStatus === "sold"),
    [ordered]
  );
  const archived = useMemo(
    () => ordered.filter(
      (p) => p.artworkStatus !== "hidden" &&
        (p.artworkStatus !== "for_sale" || !p.available)
    ),
    [ordered]
  );

  const visibleWorks = useMemo(() => {
    let list = catalogSection === "available"
      ? available
      : catalogSection === "sold"
        ? sold
        : archived;

    if (catalogSection === "available" && shapeFilter !== "all") {
      list = list.filter((p) => {
        const w = Number(p.widthCm);
        const h = Number(p.heightCm);
        if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return false;
        if (shapeFilter === "panorama") return w > h;
        if (shapeFilter === "square") return Math.abs(w - h) / Math.max(w, h) <= 0.1;
        return h > w && Math.abs(w - h) / Math.max(w, h) > 0.1;
      });
    }

    if (catalogSection === "available" && priceSort !== "default") {
      list = [...list].sort((a, b) => {
        const difference = (Number(a.priceSats) || 0) - (Number(b.priceSats) || 0);
        return priceSort === "asc" ? difference : -difference;
      });
    }
    return list;
  }, [available, sold, archived, catalogSection, shapeFilter, priceSort]);

  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase(language === "it" ? "it-IT" : "en-US");
    if (!query) return [];
    return ordered
      .filter((p) => p.artworkStatus !== "hidden" &&
        String(p.title || "").toLocaleLowerCase(language === "it" ? "it-IT" : "en-US").includes(query))
      .slice(0, 5);
  }, [ordered, searchQuery, language]);

  const featuredProducts = useMemo(() => {
    const ids = [...new Set([
      settings?.featuredProductId,
      settings?.featuredProductId2
    ].filter(Boolean).map(String))];

    return ids.map((id) =>
      ordered.find((p) =>
        String(p.id) === id &&
        p.artworkStatus === "for_sale" &&
        p.available
      )
    ).filter(Boolean);
  }, [ordered, settings]);

  const teaserText = useMemo(() => {
    if (!settings) return "";
    const body = stripMarkdown(
      (language === "it" ? settings.aboutBodyIt : settings.aboutBody)
      || settings.aboutBody || ""
    );
    if (!body) return "";
    const words = body.split(/\s+/);
    const short = words.slice(0, 28).join(" ");
    return words.length > 28 ? `${short}…` : short;
  }, [settings, language]);

  const heroLogo = useMemo(() => {
    if (!settings) return "";
    const logoDark = settings.logoDark || settings.logo;
    const logoLight = settings.logoLight;
    const choice = settings.themeChoice || "dark";

    // Resolve effective theme similar to Header (auto -> system preference)
    let effective = choice;
    if (choice === "auto") {
      if (typeof window !== "undefined" && window.matchMedia) {
        effective = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      } else {
        effective = "dark";
      }
    }

    if (effective === "light" || effective === "enhanced-light") {
      return logoLight || logoDark || "";
    }
    // Dark Ink + Ember Night both use the dark logo
    return logoDark || logoLight || "";
  }, [settings]);

  if (!settings) {
    return (
      <section className="pt-8" data-scroll-restoration-ready="false">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="h-6 w-32 bg-slate-800 rounded mb-2" />
          <div className="h-4 w-48 bg-slate-800/80 rounded" />
        </div>
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-5">
          {Array.from({length:8}).map((_,i)=>(
            <div key={i} className="skel">
              <div className="skel-img skel-anim" />
              <div className="p-4 grid gap-2">
                <div className="skel-line skel-anim w-3/4" />
                <div className="skel-line skel-anim w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="pt-8" data-scroll-restoration-ready={loading ? "false" : "true"}>
      {searchOpen && (
        <div className="bc-home-search" id="artwork-search-panel">
          <ArtworkSearch hint={label(settings?.atelier,language,"searchHint")}
            language={language}
            query={searchQuery}
            onQueryChange={setSearchQuery}
            results={searchResults}
            onClose={closeSearch}
            loading={loading}
            loadError={loadError}
          />
        </div>
      )}
      {shippingAlertCount > 0 && (
        <div
          role="status"
          className="mx-auto mb-6 max-w-3xl rounded-xl border border-amber-500/40 bg-amber-950/50 px-4 py-3 text-center text-amber-100 shadow-sm"
        >
          <div className="font-semibold tracking-wide">
            {shippingAlertLanguage === "en" ? "NEW ORDER TO SHIP" : "NUOVO ORDINE DA SPEDIRE"}
          </div>
          <div className="mt-1 text-sm text-amber-100/80">
            {shippingAlertLanguage === "en"
              ? `${shippingAlertCount} order${shippingAlertCount === 1 ? "" : "s"} awaiting shipment`
              : `${shippingAlertCount} ${shippingAlertCount === 1 ? "ordine da spedire" : "ordini da spedire"}`}
          </div>
        </div>
      )}
      {/* Bancarella — Atelier masthead */}
      <section className="hero">
        <ScrollReveal variant="editorial" className="hero-copy">
          <span className="eyebrow">
            {language === "it"
              ? settings.heroEyebrowIt || "Un modo più intimo di collezionare"
              : settings.heroEyebrow || "A quieter kind of collecting"}
          </span>

          <h1>
            {language === "it"
              ? settings.heroTitleLineIt || "L’arte che custodisce"
              : settings.heroTitleLine || "Art that holds"}
            <br />
            <em>
              {language === "it"
                ? settings.heroTitleAccentIt || "la luce."
                : settings.heroTitleAccent || "the light."}
            </em>
          </h1>

          <p>
            {language === "it"
              ? settings.heroDescriptionIt || "Dipinti ad olio originali, realizzati con cura e proposti direttamente. Ogni opera è un pezzo unico, dal mio studio fino a casa tua."
              : settings.heroDescription || "Original oil paintings, made with care and offered directly. Each artwork is one of a kind, from my studio to your home."}
          </p>

          <div className="hero-actions">
            <Link
              to={settings.heroPrimaryCtaHref || "/gallery"}
              className="button-dark"
            >
              {language === "it"
                ? settings.heroPrimaryCtaLabelIt || "Esplora i dipinti"
                : settings.heroPrimaryCtaLabel || "Explore paintings"}
              <span aria-hidden="true">↗</span>
            </Link>

            <Link
              to={settings.heroSecondaryCtaHref || "/about"}
              className="text-action"
            >
              {language === "it"
                ? settings.heroSecondaryCtaLabelIt || "Una nota dell’artista"
                : settings.heroSecondaryCtaLabel || "A note from the artist"}
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </ScrollReveal>

        <ScrollReveal variant="editorial" className="hero-art">
          <img
            src={settings.coverPhoto || `${import.meta.env.BASE_URL}bancarella/studio-atelier.webp`}
            alt={settings.coverPhoto ? (language==="it" ? settings.heroPhotoCaptionIt : settings.heroPhotoCaption) : language === "it"
              ? "L’artista nel suo atelier"
              : "The artist in his atelier"}
            fetchPriority="high"
          />
          <div className="hero-art-caption">
            <span>{language === "it"
              ? (settings.heroPhotoCaptionIt ?? "Nell’atelier · Genova")
              : (settings.heroPhotoCaption ?? "In the atelier · Genoa")}</span>
            <span>{language === "it"
              ? (settings.heroPhotoSignatureIt ?? "ISOLABELLART")
              : (settings.heroPhotoSignature ?? "ISOLABELLART")}</span>
          </div>
        </ScrollReveal>
      </section>

      {featuredProducts.length > 0 && !loading && !loadError && (
        <section className="selected-section">
          <div className="section-heading">
            <ScrollReveal variant="editorial">
              <div>
                <span className="eyebrow">
                  {language === "it"
                    ? "Una selezione, fatta con cura"
                    : "A selection, chosen with care"}
                </span>
                <h2>
                  {label(settings?.atelier,language,"selected") || (language === "it"
                    ? <>Opere <em>selezionate</em></>
                    : <>Selected <em>artwork</em></>)}
                </h2>
              </div>
            </ScrollReveal>
            <motion.p
              initial={reduceMotion ? false : { opacity: 0, y: 18 }}
              whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.12 }}
              transition={reduceMotion
                ? { duration: 0 }
                : { duration: 0.7, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
            >
              {language === "it"
                ? "Uno sguardo più vicino alle opere, prima di entrare nella collezione."
                : "A closer look at the artworks before entering the collection."}
            </motion.p>
          </div>

          <div className={
              "bc-selected-grid" +
              (featuredProducts.length === 1
                ? " bc-selected-single"
                : featuredProducts.some((p) => getArtworkShape(p) === "panorama")
                  ? " bc-selected-stacked"
                  : "")
            }>
          {featuredProducts.map((featuredProduct) => (
          <article className="selected-work bc-selected-item" key={featuredProduct.id}>
            <ScrollReveal variant="editorial" className="selected-image">
              <Link
                className="selected-image-trigger"
                to={`/product/${featuredProduct.id}`}
                data-product-card-id={String(featuredProduct.id)}
              >
                <img
                  src={absoluteApiUrl(
                    featuredProduct.mainImageAbsoluteUrl ||
                    featuredProduct.mainImageUrl ||
                    featuredProduct.mainImage ||
                    featuredProduct.images?.[featuredProduct.mainImageIndex || 0] ||
                    featuredProduct.images?.[0]
                  )}
                  alt={featuredProduct.title || ""}
                  loading="lazy"
                  decoding="async"
                />
              </Link>
            </ScrollReveal>

            <ScrollReveal variant="editorial" className="selected-copy" delay={0.12}>
              <span className="eyebrow">
                {language === "it" ? "Dalla collezione" : "From the collection"}
              </span>

              <Link
                className="selected-title-link"
                to={`/product/${featuredProduct.id}`}
              >
                <h3>{featuredProduct.title || featuredProduct.name}</h3>
              </Link>

              <p>{stripMarkdown(
                localizedArtworkDescription(featuredProduct, language) ||
                localizedArtworkSubtitle(featuredProduct, language)
              )}</p>

              <div className="selected-art-facts">
                <span className="art-badge production-status available">
                  {language === "it" ? "Disponibile" : "Available"}
                </span>

                {featuredProduct.showDimensions !== false &&
                  Number(featuredProduct.widthCm) > 0 &&
                  Number(featuredProduct.heightCm) > 0 && (
                    <span>
                      {featuredProduct.widthCm} × {featuredProduct.heightCm} cm
                    </span>
                  )}

                <strong>{formatSats(featuredProduct.priceSats)} sats</strong>
              </div>

              <Link
                className="button-dark"
                to={`/product/${featuredProduct.id}`}
              >
                {language === "it"
                  ? settings?.purchaseArtworkLabelIt || "Acquista l'opera"
                  : settings?.purchaseArtworkLabel || "Purchase artwork"}
                <svg width="16" height="16" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor"
                  strokeWidth="1.6" aria-hidden="true">
                  <path d="M5 7h14l2 14H3L5 7Z"/>
                  <path d="M9 9V5a3 3 0 0 1 6 0v4"/>
                </svg>
              </Link>
            </ScrollReveal>
          </article>
          ))}
          </div>
        </section>
      )}



      {settings && (() => {
        const it = language === "it";
        const suffix = it ? "It" : "";

        const eyebrow = settings["shippingEyebrow" + suffix] ?? (
          it ? "Dal mio studio a casa tua" : "From my studio to your home"
        );

        const title = settings["shippingTitle" + suffix] ?? (
          it ? "Come funziona la spedizione" : "How shipping works"
        );

        const steps = [1, 2, 3].map(n => ({
          title: settings["shippingStepTitle" + n + suffix] ?? "",
          body: settings["shippingBullet" + n + suffix] ?? ""
        }));

        if (!steps.some(step => step.title || step.body)) return null;

        return (
          <section className="shipping-section" id="shipping">
            <ScrollReveal variant="editorial">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">{eyebrow}</span>
                  <h2>
                    {title === "How shipping works"
                      ? <>How shipping <em>works</em></>
                      : title === "Come funziona la spedizione"
                        ? <>Come funziona la <em>spedizione</em></>
                        : title}
                  </h2>
                </div>
              </div>
            </ScrollReveal>

            <div className="shipping-steps">
              {steps.map((step, i) => (
                step.title || step.body ? (
                  <ScrollReveal variant="editorial" key={i} delay={i * 0.08}>
                    <span>{String(i + 1).padStart(2, "0")}</span>
                    {step.title && <h3>{step.title}</h3>}
                    {step.body && <p>{step.body}</p>}
                  </ScrollReveal>
                ) : null
              ))}
            </div>
          </section>
        );
      })()}

      {/* --- Embedded Code Section --- */}
      {!inFrame && settings && settings.embedCode && (
        <HtmlEmbed
          html={settings.embedCode}
          className="mt-6 rounded-3xl p-6 bg-slate-900 ring-1 ring-white/10 max-w-6xl mx-auto"
        />
      )}
      {/* Add custom styles to ensure the Moonstr iframe has proper height */}
      {!inFrame && settings && settings.embedCode && (
        <style dangerouslySetInnerHTML={{
          __html: `
            #moonstr-npub17nd4yu9anyd3004pumgrtazaacujjxwzj36thtqsxskjy0r5urgqf6950x {
              min-height: 1000px !important;
              height: 1000px !important;
            }
          `
        }} />
      )}

      <section className="testimonials-section" id="testimonials">
        <ScrollReveal variant="editorial">
          <NostrTestimonials />
        </ScrollReveal>
      </section>
      {settings?.homepageThoughtsEnabled === true && (
        (inFrame || (PREVIEW_MODE && settings.studioLocal === true))
          ? <section id="thoughts" className="thoughts-section">
              <h2>{language === "it" ? "I tuoi pensieri!" : "Your thoughts!"}</h2>
              <p>{language === "it" ? "Anteprima · Commenti Nostr non caricati." : "Preview · Nostr comments are not loaded."}</p>
            </section>
          : <RecentCommentsStrip products={ordered} />
      )}
      {(() => {
        if (!settings || settings.manifestoEnabled === false) return null;

        const it = language === "it";
        const quote = it
          ? (settings.manifestoQuoteIt || "")
          : (settings.manifestoQuote || "");

        const signature = it
          ? (settings.manifestoSignatureIt ?? "ISOLABELLART")
          : (settings.manifestoSignature ?? "ISOLABELLART");

        return quote.trim() ? (
          <section className="manifesto">
            <ScrollReveal variant="editorial">
              <blockquote>“{quote.trim()}”</blockquote>
            </ScrollReveal>
            <span className="manifesto-rule" aria-hidden="true"/>
            {signature.trim() && <small>{signature.trim()}</small>}
          </section>
        ) : null;
      })()}

      <ScrollReveal variant="editorial" className="contact-band">
        <div>
          <h2>
            {language === "it"
              ? "Hai qualcosa in mente?"
              : "Something on your mind?"}
          </h2>
        </div>

        <Link className="button-light" to="/commissions">
          {language === "it" ? "Contattami" : "Get in touch"}
          <svg width="16" height="16" viewBox="0 0 24 24"
            fill="none" stroke="currentColor"
            strokeWidth="1.7" strokeLinecap="round"
            aria-hidden="true">
            <path d="M7 17 17 7M7 7h10v10"/>
          </svg>
        </Link>
      </ScrollReveal>

    </section>
  );
}
