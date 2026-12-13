import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from "react";
import { inFrame } from "./atelier.js";
import api from "../services/api.js";

export const SettingsContext = createContext({
  settings: null,
  loading: true,
  error: null,
  refresh: () => {}
});

const CACHE_KEY = "ls-public-settings";

const GOOGLE_FONT_FAMILIES = {
  "space-grotesk": { family: "Space Grotesk", query: "Space+Grotesk:wght@400;500;600;700" },
  fraunces: { family: "Fraunces", query: "Fraunces:opsz,wght@9..144,300..700" },
  "playfair-display": { family: "Playfair Display", query: "Playfair+Display:wght@400;500;600;700" },
  "cormorant-garamond": { family: "Cormorant Garamond", query: "Cormorant+Garamond:wght@400;500;600;700" },
  lora: { family: "Lora", query: "Lora:wght@400;500;600;700" },
  inter: { family: "Inter", query: "Inter:wght@400;500;600;700" },
  "dm-sans": { family: "DM Sans", query: "DM+Sans:wght@400;500;600;700" },
  lato: { family: "Lato", query: "Lato:wght@400;700" },
  manrope: { family: "Manrope", query: "Manrope:wght@400;500;600;700" },
  "source-sans-3": { family: "Source Sans 3", query: "Source+Sans+3:wght@400;500;600;700" }
};

const FONT_FALLBACK = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

function applySelectedFonts(displayFont, bodyFont) {
  if (typeof document === "undefined") return;

  const display = GOOGLE_FONT_FAMILIES[displayFont] || GOOGLE_FONT_FAMILIES["space-grotesk"];
  const body = GOOGLE_FONT_FAMILIES[bodyFont] || GOOGLE_FONT_FAMILIES.inter;
  const families = [...new Map([display, body].map((font) => [font.family, font])).values()];
  const href = `https://fonts.googleapis.com/css2?${families.map((font) => `family=${font.query}`).join("&")}&display=swap`;

  document.documentElement.style.setProperty("--font-display", `"${display.family}", ${FONT_FALLBACK}`);
  document.documentElement.style.setProperty("--font-body", `"${body.family}", ${FONT_FALLBACK}`);

  let link = document.querySelector('link[data-managed="ls-google-fonts"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "stylesheet";
    link.setAttribute("data-managed", "ls-google-fonts");
    document.head.appendChild(link);
  }
  if (link.href !== href) link.href = href;
}

function loadCachedSettings() {
  if (inFrame || import.meta.env.VITE_PREVIEW_MODE === "true") return null;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const DEFAULT_THEME_TOKENS = {
  accent: "#6366f1",
  accentSoft: "rgba(99, 102, 241, 0.16)",
  surface: "#0f172a",
  surfaceAlt: "#111827",
  text: "#e5e7eb",
  muted: "#94a3b8",
  border: "rgba(255, 255, 255, 0.08)"
};

function persistCachedSettings(val) {
  if (inFrame || import.meta.env.VITE_PREVIEW_MODE === "true") return;
  if (typeof window === "undefined") return;
  try {
    // Resolve public alias visibility afresh on every visit.
    const cache = { ...val };
    delete cache.aboutNostrProfiles;
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore storage errors
  }
}

export function SettingsProvider({ children }) {
  const [draft, setDraft] = useState(null);
  useEffect(() => {
    if (!inFrame) return;
    const receive = event => {
      if (event.origin === location.origin && event.source === window.parent &&
          event.data?.type === "atelier-draft" && event.data.changes &&
          typeof event.data.changes === "object") setDraft(event.data);
    };
    window.addEventListener("message", receive);
    window.parent.postMessage({ type: "atelier-ready" }, location.origin);
    return () => window.removeEventListener("message", receive);
  }, []);
  const initialCacheRaw = loadCachedSettings();
  const mergeThemeTokens = useCallback((raw) => {
    const base = { ...DEFAULT_THEME_TOKENS };
    if (raw && typeof raw === "object") {
      Object.entries(raw).forEach(([k, v]) => {
        if (typeof v === "string" && v.trim() !== "") {
          base[k] = v;
        }
      });
    }
    return base;
  }, []);
  const initialCache = initialCacheRaw ? { ...initialCacheRaw, themeTokens: mergeThemeTokens(initialCacheRaw.themeTokens) } : null;
  const [settings, setSettings] = useState(initialCache);
  const [loading, setLoading] = useState(!initialCache);
  const [error, setError] = useState(null);
  const fallbackTitle = typeof document !== "undefined" ? document.title : "Lightning Shop";

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const r = await api.get("/public-settings");
      const data = r.data || {};
      const merged = { ...data, ...(inFrame ? {embedCode: "", nostrCommentsEnabled: false, nostrCommentsReadOnly: true} : {}), themeTokens: mergeThemeTokens(data.themeTokens) };
      setSettings(merged);
      persistCachedSettings(merged);
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [mergeThemeTokens]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    applySelectedFonts(draft?.changes.displayFont || settings?.displayFont, draft?.changes.bodyFont || settings?.bodyFont);
  }, [draft?.changes.displayFont, draft?.changes.bodyFont, settings?.displayFont, settings?.bodyFont]);

  useEffect(() => {
    try {
      const nextTitle = String(settings?.storeName || fallbackTitle).trim() || fallbackTitle;
      if (typeof document !== "undefined" && document.title !== nextTitle) {
        document.title = nextTitle;
      }
    } catch {
      // ignore title update errors
    }
  }, [settings?.storeName]);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    const rels = ["icon", "shortcut icon"];
    const selector = rels.map((rel) => `link[rel="${rel}"][data-managed="ls-favicon"]`).join(",");
    const clearManagedIcons = () => {
      document.querySelectorAll(selector).forEach((el) => {
        try { el.remove(); } catch {}
      });
    };

    const href = typeof settings?.favicon === "string" ? settings.favicon.trim() : "";
    if (!href) {
      clearManagedIcons();
      return;
    }

    const ensureLink = (rel) => {
      const existing = document.querySelector(`link[rel="${rel}"][data-managed="ls-favicon"]`);
      if (existing) return existing;
      const el = document.createElement("link");
      el.setAttribute("rel", rel);
      el.setAttribute("data-managed", "ls-favicon");
      document.head.appendChild(el);
      return el;
    };

    try {
      rels.forEach((rel) => {
        const link = ensureLink(rel);
        if (link.getAttribute("href") !== href) {
          link.setAttribute("href", href);
        }
      });
    } catch {
      // ignore favicon update errors
    }
  }, [settings?.favicon]);

  const visible = useMemo(() => {
    if (!draft || !settings) return settings;
    const result = { ...settings };
    for (const key of Object.keys(settings)) {
      if (Object.hasOwn(draft.changes, key)) result[key] = draft.changes[key];
    }
    return { ...result, embedCode: "" };
  }, [draft, settings]);
  const value = useMemo(
    () => ({
      settings: visible, draft,
      loading,
      error,
      refresh: load
    }),
    [visible, draft, loading, error, load]
  );

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}
