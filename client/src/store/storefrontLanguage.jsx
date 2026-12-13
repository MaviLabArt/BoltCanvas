import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

import { SettingsContext, useSettings } from "./settings.jsx";
import { inFrame, localize } from "./atelier.js";

const STORAGE_KEY = "ls-storefront-language";
const StorefrontLanguageContext = createContext(null);

function readLanguage() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved || "en";
  } catch {
    return "en";
  }
}

export function StorefrontLanguageProvider({ children }) {
  const context = useSettings();
  const secondary = context.settings?.atelier?.secondary ?? "it";
  const [selected, setLanguageState] = useState(readLanguage);
  const language = context.draft?.language || (secondary && selected === secondary ? secondary : "en");
  const localized = useMemo(() => ({ ...context, settings: localize(context.settings, language) }), [context, language]);

  const setLanguage = (next) => {
    if (next !== "en" && next !== secondary) return;
    if (inFrame) return;
    setLanguageState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // La lingua resta selezionata nella sessione corrente.
    }
  };

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const value = useMemo(() => ({ language, setLanguage }), [language, secondary]);

  return (
    <StorefrontLanguageContext.Provider value={value}>
      <SettingsContext.Provider value={localized}>{children}</SettingsContext.Provider>
    </StorefrontLanguageContext.Provider>
  );
}

export function useStorefrontLanguage() {
  const context = useContext(StorefrontLanguageContext);
  if (!context) {
    throw new Error("useStorefrontLanguage must be used inside StorefrontLanguageProvider");
  }
  return context;
}
