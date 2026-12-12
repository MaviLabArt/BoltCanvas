import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "ls-storefront-language";
const StorefrontLanguageContext = createContext(null);

function readLanguage() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === "it" || saved === "en" ? saved : "en";
  } catch {
    return "en";
  }
}

export function StorefrontLanguageProvider({ children }) {
  const [language, setLanguageState] = useState(readLanguage);

  const setLanguage = (next) => {
    if (next !== "en" && next !== "it") return;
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

  const value = useMemo(() => ({ language, setLanguage }), [language]);

  return (
    <StorefrontLanguageContext.Provider value={value}>
      {children}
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
