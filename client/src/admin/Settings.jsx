import TipPreview from "../components/TipPreview.jsx";
// client/src/admin/Settings.jsx
import React, { useEffect, useMemo, useState } from "react";
import { studioTestimonials } from "../nostr/studioTestimonials.js";
import { useLocation } from "react-router-dom";
import { settingsChanges } from "./settingsChanges.js";
import { Editor, LiveView, preferencesList } from "./StudioEditor.jsx";
import { studioNavigation } from "./studioNavigation.js";
import { useSettings } from "../store/settings.jsx";
import api from "../services/api.js";
import AsyncButton from "../components/AsyncButton.jsx";

import { useAdminI18n } from "./i18n.jsx";
import { COUNTRIES } from "../constants/countries.js";
import { CONTINENT_GROUPS } from "../constants/continents.js";
import { normalizeShippingZones } from "../utils/shipping.js";


const DEFAULT_THEME_TOKENS = {
  accent: "#6366f1",
  accentSoft: "rgba(99, 102, 241, 0.16)",
  surface: "#0f172a",
  surfaceAlt: "#111827",
  text: "#e5e7eb",
  muted: "#94a3b8",
  border: "rgba(255, 255, 255, 0.08)"
};

async function fileToDataUrl(file) {
  const r = new FileReader();
  return new Promise((resolve, reject) => {
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

function HelpBox({ children }) {
  return (
    <div className="text-xs text-white/70 bg-slate-950 ring-1 ring-white/10 rounded-2xl p-3 leading-relaxed">
      {children}
    </div>
  );
}

function parseListInput(raw) {
  return String(raw || "")
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function joinList(val) {
  if (Array.isArray(val)) return val.join("\n");
  return String(val || "");
}

function mergeThemeTokens(raw) {
  const base = { ...DEFAULT_THEME_TOKENS };
  if (raw && typeof raw === "object") {
    Object.entries(raw).forEach(([k, v]) => {
      if (typeof v === "string" && v.trim() !== "") base[k] = v;
    });
  }
  return base;
}

export default function Settings({ preferences=false }) {
  const { t } = useAdminI18n();
  const { refresh, settings: publicSettings } = useSettings();
  const studio = import.meta.env.VITE_PREVIEW_MODE === "true" && publicSettings?.studioLocal === true;
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState(null);
  const [featuredProducts, setFeaturedProducts] = useState(null);
  const [catalogError, setCatalogError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function loadChoices() {
      const choices = [];
      for (let page = 1; ; page++) {
        const { data } = await api.get("/admin/products", {
          params: { page, pageSize: 100 }, signal: controller.signal
        });
        if (!Array.isArray(data.items) || !Number.isInteger(data.totalPages)) throw new Error();
        choices.push(...data.items.filter(p => !p.hidden && p.available && p.artworkStatus === "for_sale"));
        if (page >= data.totalPages) break;
      }
      if (!controller.signal.aborted) setFeaturedProducts(choices);
    }
    if (!preferences) loadChoices().catch(() => { if (!controller.signal.aborted) setCatalogError(true); });
    return () => controller.abort();
  }, [preferences]);
  const [s, setS] = useState({
    storeName: "Your Shop Name",
    contactNote: "",
    logo: "",
    logoDark: "",
    logoLight: "",
    logoWidthDesktop: 220,
    logoWidthMobile: 160,
    favicon: "",
    // New/extended fields
    heroLine: "Quality pieces made for you and shipped with care.",
    heroEyebrow: "",
    heroEyebrowIt: "",
    heroTitleLine: "",
    heroTitleLineIt: "",
    heroTitleAccent: "",
    heroTitleAccentIt: "",
    heroDescription: "",
    heroDescriptionIt: "",
    heroPrimaryCtaLabel: "",
    heroPrimaryCtaLabelIt: "",
    heroPrimaryCtaHref: "",
    heroSecondaryCtaLabel: "",
    heroSecondaryCtaLabelIt: "",
    heroSecondaryCtaHref: "",
    manifestoQuote: "",
    manifestoQuoteIt: "",
    brandCaption: "",
    brandCaptionIt: "",

    productsHeading: "Featured Products",
    purchaseArtworkLabel: "Purchase artwork",
    purchaseArtworkLabelIt: "Acquista l'opera",
    featuredProductId: "",
    radiusScale: "3xl",
    displayFont: "space-grotesk",
    bodyFont: "inter",

    // --- NEW editable content ---
    aboutTitle: "About Us",
    aboutBody: "Use this space to introduce who you are, what you create, and how you work. Update it with your story and what customers can expect.",
    aboutImage: "",
    heroCtaLabel: "Learn more",
    heroCtaHref: "/about",

    shippingTitle: "How shipping works",
    shippingBullet1: "Ships worldwide from HQ.",
    shippingBullet2: "Typical delivery 3–7 days in region.",
    shippingBullet3: "Packed securely with tracking.",
    shippingZones: [],
    shippingMode: "simple",
    shippingDomesticCountry: "IT",
    shippingDomesticPriceSats: 0,
    shippingContinentPrices: { EU: 0, AS: 0, NA: 0, SA: 0, OC: 0, AF: 0, ME: 0 },
    shippingOverrides: [],

    commissionTitle: "Commissions & Contact",
    commissionBody: "Open to custom requests - share your idea and I will reply with options.",
    commissionCtaLabel: "Write to me",
    commissionCtaHref: "/about",

    // --- NEW: Embedded Code ---
    embedCode: "",

    // --- Nostr Testimonials ---
    nostrTestimonials: "",

    // --- NEW: Nostr & Lightning ---
    nostrNpub: "",
    nostrNip05: "",
    nostrAdditionalNip05Identities: [],
    nostrRelays: ["wss://relay.damus.io", "wss://nos.lol"],
    nostrDefaultHashtags: "#shop #lightning #bitcoin",
    nostrCommentsEnabled: true,
    homepageThoughtsEnabled: false,
    nostrBlockedPubkeys: [],
    lightningAddress: "",

    // --- NEW: Theme selector ---
    themeChoice: "dark",
    themeTokens: {
      accent: "#6366f1",
      accentSoft: "rgba(99, 102, 241, 0.16)",
      surface: "#0f172a",
      surfaceAlt: "#111827",
      text: "#e5e7eb",
      muted: "#94a3b8",
      border: "rgba(255, 255, 255, 0.08)"
    },

    // --- EMAIL: only signature stays editable (credentials come from .env) ---
    smtpSignature: "Thanks for your support,\nYour Shop Name",

    // --- Notification templates (DM + Email subject/body per status) ---
    notifyDmTemplate_PAID: "",
    notifyDmTemplate_PREPARATION: "",
    notifyDmTemplate_SHIPPED: "",

    notifyEmailSubject_PAID: "",
    notifyEmailSubject_PREPARATION: "",
    notifyEmailSubject_SHIPPED: "",

    notifyEmailBody_PAID: "",
    notifyEmailBody_PREPARATION: "",
    notifyEmailBody_SHIPPED: "",
  });
  const continentPrices = (s.shippingContinentPrices && typeof s.shippingContinentPrices === "object")
    ? s.shippingContinentPrices
    : { EU: 0, AS: 0, NA: 0, SA: 0, OC: 0, AF: 0, ME: 0 };
  const overrides = Array.isArray(s.shippingOverrides) ? s.shippingOverrides : [];
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const { search } = useLocation();
  const target = new URLSearchParams(search).get("section");
  const [requested, requestSection] = useState(preferences
    ? (Object.hasOwn(preferencesList,target) ? target : "languages")
    : "intro");
  const [selected, setSelected] = useState("");
  function setSection(id) {
    setSelected("");
    requestSection(id);
  }
  const [language, setLanguage] = useState("en");
  const secondary = s.atelier?.secondary ?? "it";
  const lang = secondary && language===secondary ? secondary : "en";
  const { sections, pages } = studioNavigation(s,lang);
  const options = preferences ? preferencesList : sections;
  const section = Object.hasOwn(options,requested) ? requested : "navigation";
  function selectPage(id) {
    const page = pages.find(row=>row.id === id);
    if (!page) return;
    requestSection(page.section);
    setSelected(id);
    if (page.section==="navigation") requestAnimationFrame(()=>{
      document.getElementById("menu-"+id)?.scrollIntoView({block:"center"});
    });
  }
  const live = !preferences && import.meta.env.VITE_PREVIEW_MODE === "true";
  const notes = useMemo(() => studio ? studioTestimonials(s.nostrTestimonials) : null, [studio,s.nostrTestimonials]);
  const validation = useMemo(() => {
    const errors = {
      domesticPrice: "",
      continentPrices: {},
      overrides: []
    };
    let hasErrors = false;

    const parsePrice = (raw) => {
      if (raw === "" || raw === null || raw === undefined) return 0;
      const num = Number(raw);
      return Number.isFinite(num) ? num : NaN;
    };

    const domestic = parsePrice(s.shippingDomesticPriceSats);
    if (!Number.isFinite(domestic) || domestic < 0) {
      errors.domesticPrice = t("Inserisci un numero maggiore o uguale a 0.", "Enter a number greater than or equal to 0.");
      hasErrors = true;
    }

    CONTINENT_GROUPS.forEach((group) => {
      const val = parsePrice(continentPrices?.[group.key]);
      if (!Number.isFinite(val) || val < 0) {
        errors.continentPrices[group.key] = t("Prezzo non valido.", "Invalid price.");
        hasErrors = true;
      }
    });

    const seenCountries = new Set();
    overrides.forEach((ov, idx) => {
      const entry = { country: "", price: "" };
      const country = String(ov.country || "").trim();
      const hasPriceInput = ov.priceSats !== "" && ov.priceSats !== null && ov.priceSats !== undefined;
      const priceNum = parsePrice(ov.priceSats);

      if (!country) {
        entry.country = t("Scegli un paese o rimuovi questa riga.", "Pick a country or remove this row.");
      } else {
        const upper = country.toUpperCase();
        if (seenCountries.has(upper)) {
          entry.country = t("Paese duplicato.", "Duplicate country.");
        }
        seenCountries.add(upper);
      }

      if (!hasPriceInput || !Number.isFinite(priceNum) || priceNum < 0) {
        entry.price = t("Inserisci un numero maggiore o uguale a 0.", "Enter a number greater than or equal to 0.");
      }

      if (entry.country || entry.price) hasErrors = true;
      errors.overrides[idx] = entry;
    });

    return { errors, hasErrors };
  }, [continentPrices, overrides, s.shippingDomesticPriceSats, t]);

  useEffect(() => {
    const controller = new AbortController();
    api.get("/admin/settings", { signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      if (!data || typeof data.storeName !== "string") throw new Error();
      const { nostrBlockedHashtags: ignored, ...rest } = hydrateSimplePresetFromZones(data);
      const initial = { ...s, ...rest, themeTokens: mergeThemeTokens(rest.themeTokens), shippingMode: "simple" };
      setS(initial);
      setSaved(initial);
      setReady(true);
    }).catch(() => {
      if (!controller.signal.aborted) setError("load");
    });
    return () => controller.abort();
  }, []);

  const dirty = saved !== null && saved !== s;
  useEffect(() => {
    if (!dirty) return;
    const warn = event => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    const guard = event => {
      const link = event.target.closest?.(".admin-shell a[href]");
      if (!link || link.target === "_blank" || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.altKey || event.button !== 0 || event.defaultPrevented) return;
      if (!window.confirm(t("Uscire senza salvare le modifiche?", "Leave without saving changes?"))) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener("click", guard, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", guard, true);
    };
  }, [dirty, t]);

  const addOverride = () => {
    setS((prev) => ({
      ...prev,
      shippingOverrides: [...(Array.isArray(prev.shippingOverrides) ? prev.shippingOverrides : []), {
        country: "",
        priceSats: 0
      }]
    }));
  };
  const updateOverride = (idx, patch) => {
    setS((prev) => {
      const list = Array.isArray(prev.shippingOverrides) ? prev.shippingOverrides.slice() : [];
      if (!list[idx]) return prev;
      list[idx] = { ...list[idx], ...patch };
      return { ...prev, shippingOverrides: list };
    });
  };
  const removeOverride = (idx) => {
    setS((prev) => {
      const list = Array.isArray(prev.shippingOverrides) ? prev.shippingOverrides.slice() : [];
      return { ...prev, shippingOverrides: list.filter((_, i) => i !== idx) };
    });
  };

  const buildSimpleZones = (state) => {
    const domesticCountry = String(state.shippingDomesticCountry || "IT").toUpperCase();
    const priceMap = (state.shippingContinentPrices && typeof state.shippingContinentPrices === "object")
      ? state.shippingContinentPrices
      : {};
    const overridesList = Array.isArray(state.shippingOverrides) ? state.shippingOverrides : [];
    const zonesOut = [];
    const pushZone = (zone) => {
      const countries = Array.from(new Set((zone.countries || []).map((c) => String(c || "").toUpperCase()).filter(Boolean)));
      if (!countries.length) return;
      const priceSats = Math.max(0, Number(zone.priceSats || 0));
      zonesOut.push({
        id: zone.id || `zone-${zonesOut.length}`,
        name: zone.name || "Zone",
        countries,
        priceSats
      });
    };

    overridesList.forEach((ov, idx) => {
      const country = String(ov?.country || "").toUpperCase();
      if (!country) return;
      pushZone({
        id: `ovr-${idx}`,
        name: `${t("Override", "Override")} ${country}`,
        countries: [country],
        priceSats: Math.max(0, Number(ov.priceSats || 0))
      });
    });

    pushZone({
      id: "domestic",
      name: t("Nazionale", "Domestic"),
      countries: [domesticCountry],
      priceSats: Math.max(0, Number(state.shippingDomesticPriceSats || 0))
    });

    CONTINENT_GROUPS.forEach((group) => {
      const price = Math.max(0, Number(priceMap[group.key] || 0));
      pushZone({
        id: `ct-${group.key}`,
        name: group.label,
        countries: group.countries,
        priceSats: price
      });
    });

    // Fallback: ensure every destination has a price by adding ALL with the max configured
    const maxPrice = zonesOut.reduce((m, z) => Math.max(m, Number(z.priceSats || 0)), 0);
    pushZone({
      id: "all",
      name: t("Resto del mondo", "Rest of world"),
      countries: ["ALL"],
      priceSats: maxPrice
    });

    return zonesOut;
  };

  async function pickAboutImage(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    const dataUrl = await fileToDataUrl(f);
    setS((prev) => ({ ...prev, aboutImage: dataUrl }));
  }

  async function pickLogoImage(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    const dataUrl = await fileToDataUrl(f);
    setS((prev) => ({ ...prev, logo: dataUrl, logoDark: dataUrl }));
  }

  async function pickLogoLightImage(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    const dataUrl = await fileToDataUrl(f);
    setS((prev) => ({ ...prev, logoLight: dataUrl }));
  }

  async function pickFaviconImage(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    const dataUrl = await fileToDataUrl(f);
    setS((prev) => ({ ...prev, favicon: dataUrl }));
  }

  async function save() {
    if (!ready || saving) return;
    if (preferences && validation.hasErrors) {
      if (preferences) setSection("shipping-rates");
      setMessage("");
      setError(t("Correggi i campi evidenziati prima di salvare.", "Fix the highlighted fields before saving."));
      return;
    }
    try {
      setSaving(true);
      setMessage("");
      setError("");
      const normalizedOverrides = overrides
        .map((ov, idx) => ({
          id: ov.id || `ovr-${idx}`,
          country: String(ov.country || "").toUpperCase(),
          priceSats: Math.max(0, Number(ov.priceSats || 0))
        }))
        .filter((ov) => ov.country);
      const normalizedContinentPrices = CONTINENT_GROUPS.reduce((acc, g) => {
        acc[g.key] = Math.max(0, Number(continentPrices?.[g.key] || 0));
        return acc;
      }, {});
      const zonesToSend = buildSimpleZones({
        ...s,
        shippingContinentPrices: normalizedContinentPrices,
        shippingOverrides: normalizedOverrides
      });
      const { nostrBlockedHashtags: _dropBlockedHashtags, ...stateWithoutBlockedHashtags } = s;

      const normalizedNip05Aliases = (
        s.nostrAdditionalNip05Identities || []
      ).map(row => ({
        name: String(row.name || "").split("@")[0].trim().toLowerCase(),
        npub: String(row.npub || "").trim()
      })).filter(row => row.name || row.npub);

      const nip05Names = new Set([
        String(s.nostrNip05 || "").split("@")[0].trim().toLowerCase()
      ]);

      if (normalizedNip05Aliases.length > 25) {
        throw new Error(t(
          "Massimo 25 identità NIP-05 aggiuntive.",
          "Maximum 25 additional NIP-05 identities."
        ));
      }

      for (const row of normalizedNip05Aliases) {
        if (
          !/^[a-z0-9._-]{1,64}$/.test(row.name) ||
          !/^(?:npub1[023456789acdefghjklmnpqrstuvwxyz]{58}|[a-fA-F0-9]{64})$/.test(row.npub)
        ) {
          throw new Error(t(
            "Nome NIP-05 o chiave pubblica non validi.",
            "Invalid NIP-05 name or public key."
          ));
        }

        if (nip05Names.has(row.name)) {
          throw new Error(t(
            "Nome NIP-05 duplicato: ",
            "Duplicate NIP-05 name: "
          ) + row.name);
        }

        nip05Names.add(row.name);
      }

      const payload = {
        ...stateWithoutBlockedHashtags,
        nostrAdditionalNip05Identities: normalizedNip05Aliases,
        // ensure relays are serialized correctly (server accepts string/array)
        nostrRelays: Array.isArray(s.nostrRelays)
          ? s.nostrRelays
          : String(s.nostrRelays || ""),
        nostrBlockedPubkeys: Array.isArray(s.nostrBlockedPubkeys)
          ? s.nostrBlockedPubkeys
          : parseListInput(s.nostrBlockedPubkeys),
        shippingZones: zonesToSend,
        shippingMode: "simple",
        shippingDomesticCountry: s.shippingDomesticCountry || "IT",
        shippingDomesticPriceSats: Math.max(0, Number(s.shippingDomesticPriceSats || 0)),
        shippingContinentPrices: normalizedContinentPrices,
        shippingOverrides: normalizedOverrides,
        themeTokens: mergeThemeTokens(s.themeTokens)
      };
      if (notes?.invalid.length && saved.nostrTestimonials !== s.nostrTestimonials) {
        setSection("advanced");
        throw Error(t("Controlla le righe delle testimonianze","Check testimonial lines")+" "+notes.invalid.join(", "));
      }
      const changes = settingsChanges(saved, s, payload);
      const urls = [...(s.atelier?.menu || []).filter(r=>r.id.startsWith("link")).map(r=>r.href),
        ...[s.atelier?.footerLink, changes.heroPrimaryCtaHref, changes.heroSecondaryCtaHref].filter(Boolean)];
      if (urls.some(url=>!/^\/(?![\/\\])|^https:\/\//i.test(url) || /\s/.test(url))) {
        throw new Error(t("Usa un percorso come /gallery oppure un link https://", "Use a path like /gallery or an https:// link"));
      }
      const r = await api.put("/admin/settings", changes);
      const hydrated = hydrateSimplePresetFromZones(r.data || {});
      const next = { ...s, ...hydrated, themeTokens: mergeThemeTokens(hydrated.themeTokens) };
      setS(next);
      setSaved(next);
      void refresh();
      setMessage(t("Impostazioni salvate.", "Settings saved."));
    } catch (e) {
      const msg =
        e?.response?.data?.error ||
        e?.message ||
        t("Errore durante il salvataggio delle impostazioni.", "Error while saving settings.");
      setError(msg);
    } finally {
      setSaving(false);
    }
  }

  if (!ready) return error
    ? <p role="alert">{t("Impostazioni non disponibili. Ricarica la pagina.", "Settings unavailable. Reload the page.")}</p>
    : <p role="status">{t("Caricamento…", "Loading…")}</p>;

  return (
    <div className="atelier-settings">
      <div className="atelier-save">
        <h1>{preferences?t("Preferenze","Preferences"):t("La vetrina","Storefront")}</h1>
        {!preferences && secondary && (section.startsWith("link") || ["intro","identity","navigation","catalogue","delivery","bio","commissions","footer"].includes(section)) &&
          <div className="desk-tools">{["en",secondary].map(code=><button type="button" key={code}
            aria-pressed={lang===code} onClick={()=>setLanguage(code)}>{code.toUpperCase()}</button>)}</div>}
        <button type="button" disabled={!dirty || saving} onClick={()=>{
          setS(saved); setMessage(""); setError("");
        }}>{t("Annulla","Cancel")}</button>
        <AsyncButton onClick={save} loading={saving} disabled={!dirty}
          busyText={t("Salvo…", "Saving…")}>{t("Salva", "Save")}</AsyncButton>
        {error ? <p role="alert">{error}</p> : <p role="status">{dirty
          ? t("Modifiche da salvare", "Unsaved changes") : message}</p>}
      </div>
      <div className={live?"workspace-split":""}>
      <fieldset disabled={saving} className="workspace-fields">
        {preferences ? <div className="preference-choices" role="group" aria-label={t("Preferenze","Preferences")}>
          {Object.entries(options).map(([id,names]) =>
            <button type="button" key={id} aria-pressed={section===id} onClick={()=>setSection(id)}>{t(...names)}</button>)}
        </div> : <select aria-label={t("Sezione","Section")} value={section} onChange={event=>setSection(event.target.value)}>
          {Object.entries(options).map(([id, names])=><option key={id} value={id}>{t(...names)}</option>)}
        </select>}
        <div className="desk-fields">
          <Editor s={s} pickCover={async event=>{
            const file = event.target.files?.[0];
            if (!file) return;
            if (file.size>3000000 || !["image/jpeg","image/png","image/webp"].includes(file.type)) {
              setError(t("Scegli JPEG, PNG o WebP fino a 3 MB.","Choose JPEG, PNG or WebP up to 3 MB.")); return;
            }
            const coverPhoto = await fileToDataUrl(file);
            setError("");
            setS(prev=>({...prev,coverPhoto}));
          }} setS={setS} section={section} lang={lang} pickAbout={pickAboutImage}/>
        </div>
        {section==="home" && (
        <div>
          <label className="block text-sm text-white/70 mb-2">
            {t("Opere selezionate", "Selected artwork")}
          </label>

          {catalogError && <p role="alert">{t("Catalogo non disponibile", "Catalogue unavailable")}</p>}
          {["featuredProductId", "featuredProductId2"].map((field, index) => {
            const otherField = index === 0
              ? "featuredProductId2"
              : "featuredProductId";

            const current = String(s[field] || "");

            const choices = (featuredProducts || []).filter((p) =>
              p.available &&
              p.artworkStatus === "for_sale" &&
              String(p.id) !== String(s[otherField] || "")
            );

            return (
              <div key={field} className="mb-3">
                <label
                  htmlFor={field}
                  className="block text-xs text-white/60 mb-1"
                >
                  {t("Opera", "Artwork")} {index + 1}
                </label>

                <select
                  disabled={!featuredProducts}
                  id={field}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
                  value={current}
                  onChange={(e) => {
                    const value = e.target.value;
                    setS((prev) => {
                      if (value && value === String(prev[otherField] || "")) {
                        return prev;
                      }
                      return { ...prev, [field]: value };
                    });
                  }}
                >
                  <option value="">
                    {t("Nessuna opera selezionata", "No featured artwork")}
                  </option>

                  {current && !choices.some((p) => String(p.id) === current) && (
                    <option value={current} disabled>
                      {t("Selezione non disponibile", "Selection unavailable")}
                    </option>
                  )}

                  {choices.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.title || p.name || p.id}
                    </option>
                  ))}
                </select>
                {choices.filter(p => String(p.id) === current && p.mainImageThumbUrl).map(p =>
                  <img key={p.id} src={p.mainImageThumbUrl} alt={p.title} className="mt-2 max-h-36 max-w-full object-contain" />
                )}
              </div>
            );
          })}

          <p className="mt-1 text-xs text-white/60">
            {t(
              "Puoi selezionare una o due opere. Rimangono anche nella galleria. Le opere non più acquistabili vengono escluse automaticamente dalla selezione pubblica.",
              "Choose one or two artworks. They remain in the gallery. Artworks no longer available for purchase are automatically excluded from the public selection."
            )}
          </p>
        </div>

        )}
      {section==="logo" && (
        <section id="logo" className="admin-settings-section">
      {/* Logo */}
      <div className="mt-6 flex flex-col gap-3">
        <div className="text-sm text-white/70">
          {t(
            "Puoi caricare un logo per i temi scuri e uno per il tema chiaro. Se manca il logo, verrà usato il Nome negozio come titolo.",
            "You can upload one logo for dark themes and one for the light theme. If no logo is uploaded, the Store name will be used as the title."
          )}
        </div>
        <div className="flex items-center gap-3">
        <label className="px-3 py-2 rounded-2xl bg-slate-950 ring-1 ring-white/10 cursor-pointer">
          {t("Carica logo", "Upload logo")}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={pickLogoImage}
          />
        </label>
        {s.logoDark || s.logo ? (
          <>
            <img
              src={s.logoDark || s.logo}
              alt="Logo preview"
              className="h-10 w-auto rounded-xl object-contain ring-1 ring-white/10 bg-black/20"
            />
            <button
              type="button"
              className="px-3 py-2 rounded-2xl bg-slate-950 ring-1 ring-white/10"
              onClick={() => setS((prev) => ({ ...prev, logo: "", logoDark: "" }))}
            >
              {t("Rimuovi", "Remove")}
            </button>
          </>
        ) : (
          <div className="text-xs text-white/50 space-y-1">
            <div>
              {t(
                "Consigliato: PNG orizzontale con sfondo trasparente.",
                "Recommended: horizontal PNG with transparent background."
              )}
            </div>
            <div>
              {t(
                "Se non carichi un logo, verrà usato il Nome negozio come titolo principale in homepage.",
                "If you don't upload a logo, the Store name will be used as the main hero title on the homepage."
              )}
            </div>
          </div>
        )}
        </div>

        <div className="flex items-center gap-3">
          <label className="px-3 py-2 rounded-2xl bg-slate-950 ring-1 ring-white/10 cursor-pointer">
            {t("Carica logo per tema chiaro", "Upload logo for light theme")}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={pickLogoLightImage}
            />
          </label>
          {s.logoLight ? (
            <>
              <img
                src={s.logoLight}
                alt="Light logo preview"
                className="h-10 w-auto rounded-xl object-contain ring-1 ring-white/10 bg-black/20"
              />
              <button
                type="button"
                className="px-3 py-2 rounded-2xl bg-slate-950 ring-1 ring-white/10"
                onClick={() => setS((prev) => ({ ...prev, logoLight: "" }))}
              >
                {t("Rimuovi", "Remove")}
              </button>
            </>
          ) : (
            <div className="text-xs text-white/50">
              {t(
                "Opzionale: logo alternativo da usare sul tema chiaro.",
                "Optional: alternate logo to be used on the light theme."
              )}
            </div>
          )}
        </div>
      </div>

      {/* Logo dimensions */}
      <div className="mt-6 space-y-5 rounded-xl border border-white/10 p-4">
        <h3 className="text-sm font-semibold">
          {t("Dimensioni del logo", "Logo dimensions")}
        </h3>

        <p className="text-xs text-white/60">
          {t(
            "Consigliato: PNG trasparente, circa 800 × 400 px per un logo 2:1. Le proporzioni originali vengono mantenute.",
            "Recommended: transparent PNG, approximately 800 × 400 px for a 2:1 logo. Original proportions are preserved."
          )}
        </p>

        {[
          {
            key: "logoWidthDesktop",
            label: t("Desktop", "Desktop"),
            min: 120, max: 300, fallback: 220
          },
          {
            key: "logoWidthMobile",
            label: t("Smartphone", "Mobile"),
            min: 80, max: 220, fallback: 160
          }
        ].map(({ key, label, min, max, fallback }) => {
          const width = Math.max(min, Math.min(max, Number(s[key]) || fallback));
          return (
            <div key={key} className="space-y-3">
              <label className="block text-sm">
                <span className="flex justify-between">
                  <span>{label}</span>
                  <span>{width} px</span>
                </span>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={10}
                  value={width}
                  onChange={(e) => setS(prev => ({
                    ...prev, [key]: Number(e.target.value)
                  }))}
                  className="mt-2 w-full accent-[#B8734F]"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  {
                    theme: "Light",
                    bg: "#F5F0E6",
                    color: "#292B2A",
                    logo: s.logoLight || s.logo || s.logoDark
                  },
                  {
                    theme: "Dark",
                    bg: "#171918",
                    color: "#F1EADF",
                    logo: s.logoDark || s.logo || s.logoLight
                  }
                ].map(({ theme, bg, color, logo }) => (
                  <div
                    key={theme}
                    className="min-w-0 rounded-lg p-4"
                    style={{ background: bg, color }}
                  >
                    <div className="mb-3 text-xs opacity-70">
                      {theme}
                    </div>
                    {logo ? (
                      <img
                        src={logo}
                        alt={s.storeName || "Logo"}
                        style={{
                          width: width + "px",
                          maxWidth: "100%",
                          height: "auto",
                          objectFit: "contain",
                          margin: "0 auto"
                        }}
                      />
                    ) : (
                      <div className="text-center">
                        {s.storeName || "Bancarella"}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}

        <button
          type="button"
          className="rounded-xl border border-white/10 px-4 py-2 text-sm"
          onClick={() => setS(prev => ({
            ...prev,
            logoWidthDesktop: 220,
            logoWidthMobile: 160
          }))}
        >
          {t("Ripristina dimensioni predefinite", "Restore default dimensions")}
        </button>
      </div>

      {/* Favicon */}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="px-3 py-2 rounded-2xl bg-slate-950 ring-1 ring-white/10 cursor-pointer">
          {t("Carica favicon", "Upload favicon")}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={pickFaviconImage}
          />
        </label>
        {s.favicon ? (
          <>
            <img
              src={s.favicon}
              alt="Favicon preview"
              className="h-8 w-8 rounded-lg object-contain ring-1 ring-white/10 bg-black/20"
            />
            <button
              type="button"
              className="px-3 py-2 rounded-2xl bg-slate-950 ring-1 ring-white/10"
              onClick={() => setS((prev) => ({ ...prev, favicon: "" }))}
            >
              {t("Rimuovi", "Remove")}
            </button>
          </>
        ) : (
          <div className="text-xs text-white/50">
            {t("Consigliato: PNG quadrato (32–64px).", "Recommended: square PNG (32–64px).")}
          </div>
        )}
      </div>

        </section>
      )}
      {section==="advanced" && (
        <details open id="panel-thoughts" className="admin-settings-section thoughts-panel">
          <summary>Your thoughts!</summary>
          <p>{s.homepageThoughtsEnabled ? t("Sezione abilitata in homepage","Enabled on homepage") : t("Sezione nascosta in homepage","Hidden on homepage")}</p>
          <button type="button" className="desk-secondary" onClick={()=>setSection("nostr")}>
            {t("Gestisci in Preferenze → Nostr e mance","Manage in Preferences → Nostr and tips")} ↗
          </button>
        </details>
      )}
      {section==="advanced" && (
      <details id="embed" className="admin-settings-section"><summary>{t("Embed avanzato", "Advanced embed")}</summary>
      {/* --- EMBEDDED CODE --- */}
      <div className="mt-8">
        <div className="text-lg font-semibold mb-2">
          {t("Codice Embed", "Embedded Code")}
        </div>
        <div className="mb-3 text-sm text-white/60">
          {t("Aggiungi codice embed personalizzato (es. widget social, form contatto, etc.). Verrà mostrato tra 'Commissioni & Contatti' e 'Cosa dicono i nostri clienti'.", "Add custom embed code (e.g. social widget, contact form, etc.). It will be displayed between 'Commissions & Contact' and 'What our customers say'.")}
        </div>
        <textarea
          rows={8}
          className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10 font-mono text-sm"
          placeholder={t("Incolla qui il tuo codice embed...", "Paste your embed code here...")}
          value={s.embedCode}
          onChange={(e) =>
            setS({ ...s, embedCode: e.target.value })
          }
        />
        <HelpBox>
          {t("Il codice inserito verrà renderizzato così com'è. Assicurati che sia sicuro e proveniente da fonti attendibili.", "The inserted code will be rendered as-is. Make sure it's secure and from trusted sources.")}
        </HelpBox>
      </div>

      </details>
      )}
      {section==="advanced" && (
      <details open id="panel-testimonials" className="admin-settings-section"><summary>{t("Testimonianze", "Testimonials")}</summary>
      {/* --- NOSTR TESTIMONIALS --- */}
      <div className="mt-8">
        <div className="text-lg font-semibold mb-2">
          {t("Testimonianze Nostr", "Nostr Testimonials")}
        </div>
        <div className="mb-3 text-sm text-white/60">
          {studio ? t("Studio è offline. Con un nevent1 vedrai la scheda in home. Per leggere anche il testo, incolla il JSON firmato della nota pubblica (kind 1).",
            "Studio is offline. A nevent1 shows a card on the homepage. Paste the signed public note JSON (kind 1) to see its text too.") : t(
            "Inserisci un identificativo nevent1 per riga. Le testimonianze verranno recuperate da Nostr e mostrate nella sezione dedicata della homepage.",
            "Enter one nevent1 identifier per line. Testimonials will be fetched from Nostr and displayed in a dedicated homepage section."
          )}
        </div>
        <textarea
          rows={5}
          className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10 font-mono text-sm"
          placeholder={"nevent1...\nnevent1..."}
          onPaste={studio ? e => {
            const text = e.clipboardData.getData("text").trim();
            if (!text.startsWith("{")) return;
            try {
              const line = JSON.stringify(JSON.parse(text));
              const field = e.currentTarget;
              e.preventDefault();
              setS({...s,nostrTestimonials:field.value.slice(0,field.selectionStart)+line+field.value.slice(field.selectionEnd)});
            } catch { /* Invalid lines are reported below. */ }
          } : undefined}
          value={s.nostrTestimonials}
          onChange={(e) =>
            setS({ ...s, nostrTestimonials: e.target.value })
          }
        />
        {notes ? <div role="status" className="text-sm">
          {notes.invalid.length ? t("Righe non valide","Invalid lines")+" "+notes.invalid.join(", ") :
            t("Schede in anteprima","Preview cards")+" · "+notes.testimonials.length}
          <p>{t("Una voce per riga. Salva e ricarica la home. Studio non scarica immagini o profili.",
            "One entry per line. Save and reload the homepage. Studio does not fetch pictures or profiles.")}</p>
        </div> : <HelpBox>
          {t(
            "Incolla gli identificativi nevent1 originali, non gli URL njump.me. Usa una riga per ogni testimonianza; puoi riordinarle spostando le righe.",
            "Paste the original nevent1 identifiers, not njump.me URLs. Use one line per testimonial; reorder them by moving the lines."
          )}
        </HelpBox>}
      </div>

      </details>
      )}
      {section==="shipping-rates" && (
        <section id="shipping-rates" className="admin-settings-section">
      {/* --- SHIPPING PRESET --- */}
      <div className="mt-8 rounded-3xl bg-slate-950 ring-1 ring-white/10 p-4 space-y-4">
        <div className="flex flex-col gap-2 md:flex-row md:items-start md:gap-4">
          <div className="flex-1">
            <div className="text-lg font-semibold">{t("Preset spedizione", "Shipping preset")}</div>
            <div className="text-sm text-white/60">
              {t("Tre livelli: domestico, continenti, override per singoli paesi. Generiamo le zone automaticamente.", "Three tiers: domestic, continents, overrides for single countries. We generate the zones for you.")}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm text-white/70 mb-1">{t("Paese domestico", "Domestic country")}</label>
              <select
                className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
                value={s.shippingDomesticCountry}
                onChange={(e) => setS({ ...s, shippingDomesticCountry: e.target.value })}
              >
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm text-white/70 mb-1">{t("Prezzo domestico (sats)", "Domestic price (sats)")}</label>
              <input
                type="number"
                min={0}
                step="1"
                className={`w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ${
                  validation.errors.domesticPrice ? "ring-rose-400/70 bg-rose-950/20" : "ring-white/10"
                }`}
                value={s.shippingDomesticPriceSats}
                onChange={(e) => setS({ ...s, shippingDomesticPriceSats: e.target.value })}
                placeholder="0"
              />
              {validation.errors.domesticPrice ? (
                <div className="text-xs text-amber-300 mt-1">{validation.errors.domesticPrice}</div>
              ) : null}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
            {CONTINENT_GROUPS.map((g) => (
              <div key={g.key}>
                <label className="block text-sm text-white/70 mb-1">{g.label}</label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  className={`w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ${
                    validation.errors.continentPrices?.[g.key]
                      ? "ring-rose-400/70 bg-rose-950/20"
                      : "ring-white/10"
                  }`}
                  value={continentPrices?.[g.key] ?? 0}
                  onChange={(e) =>
                    setS((prev) => ({
                      ...prev,
                      shippingContinentPrices: { ...(prev.shippingContinentPrices || {}), [g.key]: e.target.value }
                    }))
                  }
                  placeholder="0"
                />
                {validation.errors.continentPrices?.[g.key] ? (
                  <div className="text-xs text-amber-300 mt-1">
                    {validation.errors.continentPrices[g.key]}
                  </div>
                ) : null}
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-slate-900 ring-1 ring-white/10 p-3 space-y-3">
            <div className="flex items-center gap-3">
              <div className="font-semibold">{t("Override per paese", "Country overrides")}</div>
              <div className="flex-1" />
              <button
                type="button"
                className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10"
                onClick={addOverride}
              >
                {t("Aggiungi override", "Add override")}
              </button>
            </div>
            {overrides.length === 0 && (
              <div className="text-white/60 text-sm">
                {t("Nessun override. Useremo domestico/continente.", "No overrides. We’ll use domestic/continent pricing.")}
              </div>
            )}
            <div className="grid gap-3">
              {overrides.map((ov, idx) => (
                <div key={idx} className="grid md:grid-cols-3 gap-2 items-end">
                  <div>
                    <label className="block text-xs text-white/60 mb-1">{t("Paese", "Country")}</label>
                    <select
                      className={`w-full px-3 py-2 rounded-xl bg-slate-950 ring-1 ${
                        validation.errors.overrides[idx]?.country
                          ? "ring-rose-400/70 bg-rose-950/20"
                          : "ring-white/10"
                      }`}
                      value={ov.country || ""}
                      onChange={(e) => updateOverride(idx, { country: e.target.value })}
                    >
                      <option value="">{t("Seleziona", "Select")}</option>
                      {COUNTRIES.map((c) => (
                        <option key={c.code} value={c.code}>{c.name}</option>
                      ))}
                    </select>
                    {validation.errors.overrides[idx]?.country ? (
                      <div className="text-xs text-amber-300 mt-1">
                        {validation.errors.overrides[idx].country}
                      </div>
                    ) : null}
                  </div>
                  <div>
                    <label className="block text-xs text-white/60 mb-1">{t("Prezzo (sats)", "Price (sats)")}</label>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      className={`w-full px-3 py-2 rounded-xl bg-slate-950 ring-1 ${
                        validation.errors.overrides[idx]?.price
                          ? "ring-rose-400/70 bg-rose-950/20"
                          : "ring-white/10"
                      }`}
                      value={ov.priceSats ?? 0}
                      onChange={(e) => updateOverride(idx, { priceSats: e.target.value })}
                    />
                    {validation.errors.overrides[idx]?.price ? (
                      <div className="text-xs text-amber-300 mt-1">
                        {validation.errors.overrides[idx].price}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10 h-[42px]"
                      onClick={() => removeOverride(idx)}
                    >
                      {t("Rimuovi", "Remove")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900 ring-1 ring-white/10 p-3">
            <div className="font-semibold mb-2">{t("Anteprima zone generate", "Generated zones preview")}</div>
            <div className="grid gap-2 md:grid-cols-2">
              {buildSimpleZones({
                ...s,
                shippingContinentPrices: continentPrices,
                shippingOverrides: overrides
              }).map((z, idx) => (
                <div key={idx} className="rounded-xl bg-slate-950 ring-1 ring-white/10 p-2 text-sm">
                  <div className="font-medium">{z.name}</div>
                  <div className="text-white/60 truncate">{(z.countries || []).join(",")}</div>
                  <div className="text-white/80 mt-1">{t("Prezzo", "Price")}: {z.priceSats} sats</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

        </section>
      )}
      {section==="nostr" && (
        <section id="nostr">
        <details open id="panel-thoughts" className="admin-settings-section thoughts-panel">
          <summary>Your thoughts!</summary>
          <label>
            <input type="checkbox" checked={s.homepageThoughtsEnabled === true}
              onChange={e => setS({...s, homepageThoughtsEnabled:e.target.checked})}/>
            {t("Mostra i pensieri recenti in homepage", "Show recent thoughts on the homepage")}
          </label>
          <p>{t("Disattivando questa voce nascondi anche il collegamento nel menu. I commenti esistenti restano conservati.",
            "Turning this off also hides the menu link. Existing comments are preserved.")}</p>
          <label>
            <input type="checkbox" checked={!!s.nostrCommentsEnabled}
              onChange={e => setS({...s, nostrCommentsEnabled:e.target.checked})}/>
            {t("Abilita i commenti Nostr sui prodotti", "Enable Nostr comments on products")}
          </label>
          <p>{t("Il sito mostra i pensieri quando i commenti sono attivi e disponibili. Studio non contatta i relay.",
            "Thoughts appear when comments are enabled and available. Studio does not contact relays.")}</p>
        </details>
          <div className="admin-settings-section desk-fields">
          <label htmlFor="tip-address">{t("Indirizzo Lightning per le mance", "Lightning address for tips")}</label>
          <p>{t("Visibile nella pagina About. Il link al wallet e il QR usano questo indirizzo. Le fatture usano il provider del server.", "Shown on About. The wallet link and QR use this address. Invoices use the server provider.")}</p>
          <input id="tip-address" className="px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10"
            placeholder="artist@example.invalid"
            value={s.lightningAddress || ""}
            onChange={(e) =>
              setS({ ...s, lightningAddress: e.target.value })
            }
          />
          <div aria-live="polite">
            {s.lightningAddress?.trim() ? (
              <TipPreview address={s.lightningAddress} language={t("it","en")} />
            ) : <p>{t("Senza indirizzo, About non mostra le mance.", "Without an address, About hides tips.")}</p>}
          </div>
          </div>
          <details className="admin-settings-section">
            <summary>{t("Identità Nostr, relay e moderazione","Nostr identity, relays and moderation")}</summary>
        <div className="grid gap-3">
          <input
            className="px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10"
            placeholder="Shop npub (public identity)"
            value={s.nostrNpub || ""}
            onChange={(e) => setS({ ...s, nostrNpub: e.target.value })}
          />
          <input
            className="px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10"
            placeholder="NIP-05 (name@domain), optional"
            value={s.nostrNip05 || ""}
            onChange={(e) => setS({ ...s, nostrNip05: e.target.value })}
          />

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <span className="font-medium">
                {t("Identità NIP-05 aggiuntive", "Additional NIP-05 identities")}
              </span>
              <button
                type="button"
                disabled={(s.nostrAdditionalNip05Identities || []).length >= 25}
                className="px-3 py-2 rounded-xl ring-1 ring-white/10 disabled:opacity-50"
                onClick={() => setS(prev => ({
                  ...prev,
                  nostrAdditionalNip05Identities: [
                    ...(prev.nostrAdditionalNip05Identities || []),
                    { name: "", npub: "" }
                  ]
                }))}
              >
                + {t("Aggiungi identità", "Add identity")}
              </button>
            </div>

            <p className="text-sm opacity-70">
              {t(
                "Associa altri nomi NIP-05 a chiavi pubbliche Nostr. Massimo 25 identità.",
                "Associate additional NIP-05 names with Nostr public keys. Maximum 25 identities."
              )}
            </p>

            {(s.nostrAdditionalNip05Identities || []).map((identity, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
                <input
                  className="min-w-0 px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10"
                  aria-label={t("Nome NIP-05", "NIP-05 name")}
                  placeholder="name"
                  value={identity.name || ""}
                  onChange={e => {
                    const value = e.target.value;
                    setS(prev => ({
                      ...prev,
                      nostrAdditionalNip05Identities:
                        prev.nostrAdditionalNip05Identities.map((row, i) =>
                          i === index ? { ...row, name: value } : row
                        )
                    }));
                  }}
                />
                <input
                  className="min-w-0 px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10"
                  aria-label={t("Chiave pubblica", "Public key")}
                  placeholder="npub1... / hex"
                  value={identity.npub || ""}
                  onChange={e => {
                    const value = e.target.value;
                    setS(prev => ({
                      ...prev,
                      nostrAdditionalNip05Identities:
                        prev.nostrAdditionalNip05Identities.map((row, i) =>
                          i === index ? { ...row, npub: value } : row
                        )
                    }));
                  }}
                />
                <button
                  type="button"
                  className="px-3 py-2 rounded-xl ring-1 ring-white/10"
                  onClick={() => setS(prev => ({
                    ...prev,
                    nostrAdditionalNip05Identities:
                      prev.nostrAdditionalNip05Identities.filter((_, i) => i !== index)
                  }))}
                >
                  {t("Rimuovi", "Remove")}
                </button>
              </div>
            ))}
          </div>

          <input
            className="px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10"
            placeholder='Relays (JSON array or CSV), e.g. ["wss://relay.damus.io","wss://nos.lol"]'
            value={
              Array.isArray(s.nostrRelays)
                ? JSON.stringify(s.nostrRelays)
                : s.nostrRelays || ""
            }
            onChange={(e) =>
              setS({ ...s, nostrRelays: e.target.value })
            }
          />
          <input
            className="px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10"
            placeholder={t("Hashtag predefiniti teaser, es. #shop #lightning #bitcoin", "Default teaser hashtags, e.g. #shop #lightning #bitcoin")}
            value={s.nostrDefaultHashtags || ""}
            onChange={(e) =>
              setS({ ...s, nostrDefaultHashtags: e.target.value })
            }
          />
          <textarea
            rows={3}
            className="px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10"
            placeholder={t(
              "Per evitare spam visibile nei commenti Nostr, blocca pubkey (hex o npub), una per riga",
              "To avoid spam shown in Nostr comments, block pubkeys (hex or npub), one per line"
            )}
            value={joinList(s.nostrBlockedPubkeys)}
            onChange={(e) =>
              setS({ ...s, nostrBlockedPubkeys: parseListInput(e.target.value) })
            }
          />
          <div className="text-xs text-white/60">
            {t("Nota: la chiave privata del negozio per inviare DM Nostr è", "Note: the shop private key for Nostr DMs is")}{" "}
            {t("configurata solo lato server via env:", "configured server-side via env:")}{" "}
            <code>SHOP_NOSTR_NSEC</code> o{" "}
            <code>SHOP_NOSTR_SECRET_HEX</code>.
          </div>
        </div>
          </details>
        </section>
      )}
      {section==="email" && (
        <section id="email" className="admin-settings-section">
      {/* --- EMAIL: Signature only (credentials from .env) --- */}
      <div className="mt-10 rounded-3xl p-4 bg-slate-950 ring-1 ring-white/10">
        <div className="text-lg font-semibold mb-2">{t("Email", "Email")}</div>
        <div className="text-sm text-white/70 mb-1">
          {t("Firma (verrà aggiunta in fondo a tutte le email)", "Signature (appended to every email)")}
        </div>
        <textarea
          rows={3}
          className="w-full px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10"
          value={s.smtpSignature}
          onChange={(e) =>
            setS({ ...s, smtpSignature: e.target.value })
          }
        />
        <div className="text-xs text-white/60 mt-2">
          {t("Le credenziali/parametri SMTP e IMAP sono letti dal file", "SMTP/IMAP credentials are read from the")} <code>.env</code>{" "}
          {t("sul server e non sono modificabili da qui.", "on the server and cannot be edited here.")}
        </div>
      </div>

        </section>
      )}
      {section==="notifications" && (
        <section id="notifications" className="admin-settings-section">
      {/* --- NOTIFICATION TEMPLATES --- */}
      <div className="mt-10 rounded-3xl p-4 bg-slate-950 ring-1 ring-white/10">
        <div className="text-lg font-semibold mb-2">
          {t("Notification Templates (DM + Email)", "Notification Templates (DM + Email)")}
        </div>

        <HelpBox>
          <div className="font-semibold mb-1">{t("Placeholders disponibili:", "Available placeholders:")}</div>
          <div className="grid sm:grid-cols-2 gap-x-6">
            <ul className="list-disc ml-5 space-y-1">
              <li><code>{`{{storeName}}`}</code></li>
              <li><code>{`{{orderId}}`}</code></li>
              <li><code>{`{{status}}`}</code> / <code>{`{{statusLabel}}`}</code></li>
              <li><code>{`{{totalSats}}`}</code>, <code>{`{{subtotalSats}}`}</code>, <code>{`{{shippingSats}}`}</code></li>
              <li><code>{`{{courier}}`}</code>, <code>{`{{tracking}}`}</code></li>
            </ul>
            <ul className="list-disc ml-5 space-y-1">
              <li><code>{`{{productTitle}}`}</code></li>
              <li><code>{`{{customerName}}`}</code></li>
              <li><code>{`{{address}}`}</code></li>
              <li><code>{`{{createdAt}}`}</code></li>
              <li><code>{`{{paymentHash}}`}</code></li>
            </ul>
          </div>
          <div className="mt-2">
            {t(
              "I corpi email supportano testo semplice (verrà creato anche HTML semplice). La firma configurata sopra verrà aggiunta in coda.",
              "Email bodies support plain text (simple HTML will be generated). The signature above will be appended."
            )}
          </div>
        </HelpBox>

        {/* DM Templates */}
        <div className="mt-5">
          <div className="text-sm font-semibold mb-2">
            {t("Direct Message (Nostr) - Testi", "Direct Message (Nostr) - Texts")}
          </div>

          <div className="grid gap-3">
            <div>
              <label className="block text-sm text-white/70 mb-1">PAID</label>
              <textarea
                rows={4}
                className="w-full px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10"
                placeholder={t("Testo DM quando l'ordine è pagato", "DM text when the order is paid")}
                value={s.notifyDmTemplate_PAID}
                onChange={(e) =>
                  setS({ ...s, notifyDmTemplate_PAID: e.target.value })
                }
              />
            </div>
            <div>
              <label className="block text-sm text-white/70 mb-1">PREPARATION</label>
              <textarea
                rows={4}
                className="w-full px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10"
                placeholder={t("Testo DM quando l'ordine è in preparazione", "DM text when the order is in preparation")}
                value={s.notifyDmTemplate_PREPARATION}
                onChange={(e) =>
                  setS({
                    ...s,
                    notifyDmTemplate_PREPARATION: e.target.value,
                  })
                }
              />
            </div>
            <div>
              <label className="block text-sm text-white/70 mb-1">SHIPPED</label>
              <textarea
                rows={4}
                className="w-full px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10"
                placeholder={t("Testo DM quando l'ordine è spedito", "DM text when the order is shipped")}
                value={s.notifyDmTemplate_SHIPPED}
                onChange={(e) =>
                  setS({
                    ...s,
                    notifyDmTemplate_SHIPPED: e.target.value,
                  })
                }
              />
            </div>
          </div>
        </div>

        {/* Email Templates */}
        <div className="mt-8">
          <div className="text-sm font-semibold mb-2">
            {t("Email - Oggetto & Corpo", "Email - Subject & Body")}
          </div>

          {/* PAID */}
          <div className="rounded-2xl bg-slate-900 ring-1 ring-white/10 p-3 mb-3">
            <div className="text-sm font-semibold mb-2">PAID</div>
            <input
              className="mb-2 w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
              placeholder={t("Oggetto (es. `[{{storeName}}] Order {{orderId}}, {{statusLabel}}`)", "Subject (e.g. `[{{storeName}}] Order {{orderId}}, {{statusLabel}}`)")}
              value={s.notifyEmailSubject_PAID}
              onChange={(e) =>
                setS({ ...s, notifyEmailSubject_PAID: e.target.value })
              }
            />
            <textarea
              rows={6}
              className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
              placeholder={t("Corpo email per PAID", "Email body for PAID")}
              value={s.notifyEmailBody_PAID}
              onChange={(e) =>
                setS({ ...s, notifyEmailBody_PAID: e.target.value })
              }
            />
          </div>

          {/* PREPARATION */}
          <div className="rounded-2xl bg-slate-900 ring-1 ring-white/10 p-3 mb-3">
            <div className="text-sm font-semibold mb-2">PREPARATION</div>
            <input
              className="mb-2 w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
              placeholder={t("Oggetto (es. `[{{storeName}}] Order {{orderId}}, {{statusLabel}}`)", "Subject (e.g. `[{{storeName}}] Order {{orderId}}, {{statusLabel}}`)")}
              value={s.notifyEmailSubject_PREPARATION}
              onChange={(e) =>
                setS({
                  ...s,
                  notifyEmailSubject_PREPARATION: e.target.value,
                })
              }
            />
            <textarea
              rows={6}
              className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
              placeholder={t("Corpo email per PREPARATION", "Email body for PREPARATION")}
              value={s.notifyEmailBody_PREPARATION}
              onChange={(e) =>
                setS({
                  ...s,
                  notifyEmailBody_PREPARATION: e.target.value,
                })
              }
            />
          </div>

          {/* SHIPPED */}
          <div className="rounded-2xl bg-slate-900 ring-1 ring-white/10 p-3">
            <div className="text-sm font-semibold mb-2">SHIPPED</div>
            <input
              className="mb-2 w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
              placeholder={t("Oggetto (es. `[{{storeName}}] Order {{orderId}}, {{statusLabel}}`)", "Subject (e.g. `[{{storeName}}] Order {{orderId}}, {{statusLabel}}`)")}
              value={s.notifyEmailSubject_SHIPPED}
              onChange={(e) =>
                setS({
                  ...s,
                  notifyEmailSubject_SHIPPED: e.target.value,
                })
              }
            />
            <textarea
              rows={6}
              className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
              placeholder={t("Corpo email per SHIPPED (puoi includere {{courier}} e {{tracking}})", "Email body for SHIPPED (you can include {{courier}} and {{tracking}})")}
              value={s.notifyEmailBody_SHIPPED}
              onChange={(e) =>
                setS({
                  ...s,
                  notifyEmailBody_SHIPPED: e.target.value,
                })
              }
            />
          </div>
        </div>
      </div>

        </section>
      )}
      </fieldset>
      {live && <LiveView pages={pages} selected={selected} selectPage={selectPage} s={s} language={lang} section={section}/>}
      </div>
    </div>
  );
}

function hydrateSimplePresetFromZones(settings) {
  const data = { ...settings };
  const zones = normalizeShippingZones(settings?.shippingZones);
  if (!zones.length) return data;
  const domesticCountry = String(data.shippingDomesticCountry || "IT").toUpperCase();
  let derivedDomestic = null;
  const derivedContinentPrices = {};
  const derivedOverrides = [];
  const continentGroups = CONTINENT_GROUPS.map((group) => ({
    key: group.key,
    countries: group.countries.map((c) => String(c || "").toUpperCase()).sort()
  }));
  const normalizeList = (arr = []) =>
    arr
      .map((c) => String(c || "").toUpperCase())
      .filter(Boolean)
      .sort();
  const sameCountries = (a = [], b = []) => {
    if (a.length !== b.length) return false;
    return a.every((c, idx) => c === b[idx]);
  };
  zones.forEach((zone) => {
    const countries = normalizeList(zone?.countries || []);
    if (!countries.length) return;
    const price = Math.max(0, Number(zone?.priceSats || 0));
    if (countries.length === 1 && countries[0] === domesticCountry) {
      derivedDomestic = price;
      return;
    }
    const groupMatch = continentGroups.find((group) => sameCountries(group.countries, countries));
    if (groupMatch) {
      derivedContinentPrices[groupMatch.key] = price;
      return;
    }
    if (
      countries.length === 1 &&
      countries[0] !== "ALL" &&
      countries[0] !== "*" &&
      countries[0] !== domesticCountry
    ) {
      derivedOverrides.push({
        id: zone?.id || `zone-${countries[0]}`,
        country: countries[0],
        priceSats: price
      });
    }
  });

  if (derivedDomestic !== null && !Number(data.shippingDomesticPriceSats)) {
    data.shippingDomesticPriceSats = derivedDomestic;
  }
  const baseContinentPrices =
    data.shippingContinentPrices && typeof data.shippingContinentPrices === "object"
      ? { ...data.shippingContinentPrices }
      : {};
  CONTINENT_GROUPS.forEach((group) => {
    const existing = Number(baseContinentPrices?.[group.key] || 0);
    if (!existing && derivedContinentPrices[group.key] !== undefined) {
      baseContinentPrices[group.key] = derivedContinentPrices[group.key];
    } else if (existing) {
      baseContinentPrices[group.key] = baseContinentPrices[group.key];
    } else {
      baseContinentPrices[group.key] = 0;
    }
  });
  data.shippingContinentPrices = baseContinentPrices;
  if ((!Array.isArray(data.shippingOverrides) || !data.shippingOverrides.length) && derivedOverrides.length) {
    data.shippingOverrides = derivedOverrides;
  }
  return data;
}
