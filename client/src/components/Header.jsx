import React, { useEffect, useMemo, useState, useRef } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useCart } from "../store/cart.jsx";
import api from "../services/api.js";
import { useSettings } from "../store/settings.jsx";
import { loadNip19 } from "../utils/loadNip19.js";
import { fetchProfilesForEvents } from "../nostr/profiles.js";
import { useNostr } from "../providers/NostrProvider.jsx";
import { useStorefrontLanguage } from "../store/storefrontLanguage.jsx";

const PREVIEW_MODE = import.meta.env.VITE_PREVIEW_MODE === "true";

export default function Header({ theme, setTheme }) {
  const nav = useNavigate();
  const loc = useLocation();
  const { count } = useCart();
  const { pubkey: nostrPk, startLogin, logout } = useNostr();

  const { settings: rawSettings } = useSettings();
  const { language, setLanguage } = useStorefrontLanguage();
  const baseTitle = typeof document !== "undefined" ? document.title : "";
  const s = {
    storeName: "",
    logo: "",
    logoDark: "",
    logoLight: "",
    ...(rawSettings || {})
  };
  const storeLabel = s.storeName || baseTitle || "";
  const [hasOrders, setHasOrders] = useState(false);
  const [isOwner, setIsOwner] = useState(false);

  const [npubState, setNpubState] = useState({ npubFull: "", npubShort: "" });
  const [nostrProfile, setNostrProfile] = useState(null);
  const [mobileNostrMenuOpen, setMobileNostrMenuOpen] = useState(false);
  const reduceMotion = useReducedMotion();

  // TOUCH HAPTIC FEEDBACK — ISOLABELLART
  // Risposta aptica breve per le interazioni effettuate con il dito.
  // Se il browser non supporta la Vibration API, non cambia nulla.
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return undefined;
    }

    const handleTouchActivation = (event) => {
      if (event.pointerType !== "touch" || event.isPrimary === false) {
        return;
      }

      const target = event.target;
      const element =
        target?.nodeType === 1 ? target : target?.parentElement;

      if (!element) return;

      if (element.closest?.('[data-haptic="off"]')) return;

      const control = element.closest?.(
        'button:not(:disabled), a[href], [role="button"], [role="menuitem"], [role="option"], summary, select, [data-haptic]'
      );

      if (!control) return;

      if (
        control.matches(":disabled") ||
        control.getAttribute("aria-disabled") === "true"
      ) {
        return;
      }

      // L'aggiunta al carrello riceve un impulso appena più percettibile.
      const duration = control.matches(
        '[data-haptic="strong"], .product-add-to-cart'
      )
        ? 14
        : 10;

      const vibrate = window.navigator?.vibrate;

      if (typeof vibrate !== "function") return;

      try {
        vibrate.call(window.navigator, duration);
      } catch {
        // Il feedback aptico non deve mai interferire con la navigazione.
      }
    };

    document.addEventListener(
      "pointerup",
      handleTouchActivation,
      true
    );

    return () => {
      document.removeEventListener(
        "pointerup",
        handleTouchActivation,
        true
      );
    };
  }, []);
  const nostrMenuCloseTimerRef = useRef(null);

  const clearNostrMenuCloseTimer = () => {
    if (nostrMenuCloseTimerRef.current !== null) {
      window.clearTimeout(nostrMenuCloseTimerRef.current);
      nostrMenuCloseTimerRef.current = null;
    }
  };

  const openNostrMenu = () => {
    clearNostrMenuCloseTimer();
    setMobileNostrMenuOpen(true);
  };

  const scheduleNostrMenuClose = () => {
    clearNostrMenuCloseTimer();
    nostrMenuCloseTimerRef.current = window.setTimeout(() => {
      setMobileNostrMenuOpen(false);
      nostrMenuCloseTimerRef.current = null;
    }, 400);
  };

  useEffect(() => {
    return () => clearNostrMenuCloseTimer();
  }, []);

  // Close the Nostr account popover on outside interaction or Escape.
  useEffect(() => {
    if (!mobileNostrMenuOpen) return undefined;

    const handlePointerDown = (event) => {
      if (event.target?.closest?.("[data-nostr-account-menu]")) return;
      clearNostrMenuCloseTimer();
      setMobileNostrMenuOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        clearNostrMenuCloseTimer();
        setMobileNostrMenuOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileNostrMenuOpen]);

  useEffect(() => {
    let cancelled = false;
    let checkVersion = 0;
    setIsOwner(false);

    const checkOwner = () => {
      if (!nostrPk) {
        setIsOwner(false);
        return;
      }

      const version = ++checkVersion;
      api.get("/nostr/me")
        .then((r) => {
          if (!cancelled && version === checkVersion) {
            setIsOwner(r.data?.isOwner === true);
          }
        })
        .catch(() => {
          if (!cancelled && version === checkVersion) {
            setIsOwner(false);
          }
        });
    };

    const onSessionBound = (event) => {
      const boundPubkey = event.detail?.pubkey;
      if (!boundPubkey || boundPubkey === nostrPk) checkOwner();
    };

    checkOwner();
    window.addEventListener("nostr:session-bound", onSessionBound);

    return () => {
      cancelled = true;
      window.removeEventListener("nostr:session-bound", onSessionBound);
    };
  }, [nostrPk]);

  // For cart “flash” animation when an item is added
  const [flashCart, setFlashCart] = useState(false);
  const prevCountRef = useRef(count);
  useEffect(() => {
    const previous = prevCountRef.current;
    prevCountRef.current = count;
    if (count > previous) {
      setFlashCart(true);
      const t = setTimeout(() => setFlashCart(false), 2200);
      return () => clearTimeout(t);
    }
  }, [count]);

  useEffect(() => {
    try {
      const root = document.documentElement;
      const displayFonts = {
        "space-grotesk": '"Space Grotesk", sans-serif',
        "fraunces": '"Fraunces", serif',
        "playfair-display": '"Playfair Display", serif',
        "cormorant-garamond": '"Cormorant Garamond", serif',
        "lora": '"Lora", serif'
      };
      const bodyFonts = {
        "inter": '"Inter", sans-serif',
        "dm-sans": '"DM Sans", sans-serif',
        "lato": '"Lato", sans-serif',
        "manrope": '"Manrope", sans-serif',
        "source-sans-3": '"Source Sans 3", sans-serif'
      };
      root.style.setProperty(
        "--font-display",
        displayFonts[s.displayFont] || displayFonts["space-grotesk"]
      );
      root.style.setProperty(
        "--font-body",
        bodyFonts[s.bodyFont] || bodyFonts["inter"]
      );
    } catch {}
  }, [s.displayFont, s.bodyFont]);

  useEffect(() => {
    let cleanup = () => {};
    try {
      const tokens = (() => {
        const defaults = {
          accent: "#6366f1",
          accentSoft: "rgba(99, 102, 241, 0.16)",
          surface: "#0f172a",
          surfaceAlt: "#111827",
          text: "#e5e7eb",
          muted: "#94a3b8",
          border: "rgba(255, 255, 255, 0.08)"
        };
        const t = s.themeTokens && typeof s.themeTokens === "object" ? s.themeTokens : {};
        return { ...defaults, ...t };
      })();
      Object.entries(tokens).forEach(([k, v]) => {
        document.documentElement.style.setProperty(`--ct-${k}`, v);
      });

      const applyTheme = (choice) => {
        const resolved =
          choice === "auto"
            ? (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
            : (choice || "dark");
        document.documentElement.setAttribute("data-theme", resolved);
      };
      applyTheme(s.themeChoice === "custom" ? "custom" : (s.themeChoice || "dark"));

      if ((s.themeChoice || "dark") === "auto" && window.matchMedia) {
        const mq = window.matchMedia("(prefers-color-scheme: dark)");
        const handler = () => applyTheme("auto");
        mq.addEventListener?.("change", handler);
        cleanup = () => mq.removeEventListener?.("change", handler);
      }
    } catch {}
    return () => cleanup();
  }, [s.themeChoice, s.themeTokens]);

  useEffect(() => {
    // Preview: non interrogare gli ordini.
    if (PREVIEW_MODE) return;
    // Show "Orders" only if there is at least one order for this session (or linked nostr)
    api.get("/orders/mine")
      .then(r => {
        const arr = Array.isArray(r.data) ? r.data : [];
        setHasOrders(arr.length > 0);
      })
      .catch(() => {
        setHasOrders(false);
      });
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!nostrPk) {
      setNpubState({ npubFull: "", npubShort: "" });
      setNostrProfile(null);
      return () => {
        cancelled = true;
      };
    }
    (async () => {
      try {
        const { npubEncode } = await loadNip19();
        const full = nostrPk.startsWith("npub1") ? nostrPk : npubEncode(nostrPk);
        const short = full.length <= 16 ? full : `${full.slice(0, 8)}…${full.slice(-6)}`;
        if (!cancelled) setNpubState({ npubFull: full, npubShort: short });
      } catch {
        const hex = String(nostrPk);
        const short = `npub…${hex.slice(-6)}`;
        if (!cancelled) setNpubState({ npubFull: hex, npubShort: short });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [nostrPk]);

  const relays = useMemo(() => s?.nostrRelays, [s?.nostrRelays]);

  // Fetch Nostr profile for greeting/avatar
  useEffect(() => {
    let cancelled = false;
    if (!nostrPk) {
      setNostrProfile(null);
      return () => { cancelled = true; };
    }
    (async () => {
      try {
        const profiles = await fetchProfilesForEvents([{ pubkey: nostrPk }], relays);
        const profile = profiles?.[nostrPk];
        if (!cancelled) {
          setNostrProfile(profile ? {
            name: profile.display_name || profile.name || "",
            picture: profile.picture || ""
          } : null);
        }
      } catch {
        if (!cancelled) setNostrProfile(null);
      }
    })();
    return () => { cancelled = true; };
  }, [nostrPk, relays]);

  async function signInWithNostr() {
    startLogin();
  }

  async function signOutNostr() {
    try {
      await logout();
    } catch {
      alert("Logout failed");
    }
  }

  // Render a short npub derived from the hex pubkey (or show the existing npub if provided)
  const { npubFull, npubShort } = npubState;
  const hideHomeButton =
    loc.pathname.startsWith("/product/") ||
    loc.pathname === "/cart" ||
    loc.pathname === "/checkout" ||
    loc.pathname === "/orders" ||
    loc.pathname === "/";

  return (
    <>
      <BancarellaHeader
        theme={theme}
        setTheme={setTheme}
        language={language}
        setLanguage={setLanguage}
        settings={s}
        pathname={loc.pathname}
        count={count}
        flashCart={flashCart}
        hasOrders={hasOrders}
        nostrPk={nostrPk}
        nostrProfile={nostrProfile}
        npubShort={npubShort}
        isOwner={isOwner}
        signIn={signInWithNostr}
        signOut={signOutNostr}
      />

    </>
  );
}


function BancarellaHeader({
  theme, setTheme,
  language, setLanguage, settings, pathname,
  count, flashCart, hasOrders, nostrPk,
  nostrProfile, npubShort, isOwner, signIn, signOut
}) {
  const routerNavigate = useNavigate();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [accountOpen, setAccountOpen] = React.useState(false);
  const [progress, setProgress] = React.useState(1);



  const tx = (en, it) => language === "it" ? it : en;



  React.useEffect(() => {
    setMenuOpen(false);
    setAccountOpen(false);
  }, [pathname]);

  React.useEffect(() => {
    const update = () => {
      const total = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(total > 0
        ? Math.max(0, Math.min(1, 1 - window.scrollY / total))
        : 1);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  React.useEffect(() => {
    const close = (event) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setAccountOpen(false);
      }
    };
    const outside = (event) => {
      if (!event.target.closest(".menu-button, .nav-desktop, .nav-mobile")) setMenuOpen(false);
      if (!event.target.closest("[data-nostr-account-menu]")) {
        setAccountOpen(false);
      }
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", outside);
    };
  }, []);


  const activeNav = ({
    "/": "home",
    "/gallery": "gallery",
    "/about": "about",
    "/commissions": "commissions"
  })[pathname] || "";

  const navigate = (item) => {
    setMenuOpen(false);
    const paths = {
      home: "/",
      gallery: "/gallery",
      search: "/?search=1",
      about: "/about",
      commissions: "/commissions",
      shipping: "/#shipping",
      testimonials: "/#testimonials",
      thoughts: "/#thoughts"
    };
    if (paths[item]) routerNavigate(paths[item]);
  };

  const brandLogo =
    theme === "light" || theme === "enhanced-light"
      ? (settings.logoLight || settings.logo || settings.logoDark)
      : (settings.logoDark || settings.logo || settings.logoLight);

  return (
    <header
      className="header"
      style={{
        "--bc-logo-desktop": Math.max(120, Math.min(300, Number(settings.logoWidthDesktop) || 220)) + "px",
        "--bc-logo-mobile": Math.max(80, Math.min(220, Number(settings.logoWidthMobile) || 160)) + "px"
      }}
    >
      <Link to="/" className="brand">
        {brandLogo ? (
          <img
            className="brand-logo"
            src={brandLogo}
            alt={settings.storeName || "Bancarella"}
          />
        ) : (
          <span className="brand-name">
            {settings.storeName || "Bancarella"}
          </span>
        )}
        <span className="brand-caption">
          {tx(
            settings.brandCaption || "Original oil paintings",
            settings.brandCaptionIt || "Dipinti ad olio originali"
          )}
        </span>
      </Link>

      <nav className={menuOpen ? "nav nav-desktop open" : "nav nav-desktop"} aria-label={tx("Main navigation","Navigazione principale")}>
        <div className="primary-nav">
          {["home", "gallery", "about", "commissions", "search"].map((item) => <button type="button" key={item}
      aria-label={item === "search" ? tx("Search","Ricerca") : undefined}
      className={(activeNav === item ? "nav-active " : "") + (item === "search" ? "nav-search-item" : "")}
      onClick={() => navigate(item)}>{item === "home" ? tx("Home","Home") : item === "gallery" ? tx("Paintings","Dipinti") : item === "about" ? tx("About","L’artista") : item === "search" ? (
      <svg width="24" height="24" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round"
        aria-hidden="true">
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.35-4.35" />
      </svg>
    ) : tx("Commissions","Commissioni")}</button>)}
        </div>
        <div className="menu-drawer" id="site-menu" aria-label={tx("More navigation and preferences","Altra navigazione e preferenze")}>
          {["shipping", "testimonials", "thoughts"].filter(
            item => item !== "thoughts" ||
              settings?.homepageThoughtsEnabled === true
          ).map((item) => <button type="button" key={item}
      aria-label={item === "search" ? tx("Search","Ricerca") : undefined}
      className={(activeNav === item ? "nav-active " : "") + (item === "search" ? "nav-search-item" : "")}
      onClick={() => navigate(item)}>{item === "shipping" ? tx("How shipping works","Come funziona la spedizione") : item === "testimonials" ? tx("They loved it!","A loro è piaciuto!") : tx("Your thoughts!","I vostri pensieri!")}</button>)}
          <div className="menu-preferences">
            <div className="menu-preference-row">
              <span className="menu-preference-label">{tx("Language","Lingua")}</span>
              <div className="language-switch" role="group" aria-label={tx("Choose language","Scegli la lingua")}><button className={language==="en"?"active":""} onClick={()=>{setLanguage("en");setMenuOpen(false);}} aria-pressed={language==="en"}>EN</button><button className={language==="it"?"active":""} onClick={()=>{setLanguage("it");setMenuOpen(false);}} aria-pressed={language==="it"}>IT</button></div>
            </div>
            <div className="menu-preference-row">
              <span className="menu-preference-label">{tx("Appearance","Aspetto")}</span>
              <div className="theme-switch" role="group" aria-label={tx("Choose appearance","Scegli la grafica")}><button className={theme==="dark"?"active":""} onClick={()=>{setTheme("dark");setMenuOpen(false);}} aria-pressed={theme==="dark"}>Dark</button><button className={theme==="light"?"active":""} onClick={()=>{setTheme("light");setMenuOpen(false);}} aria-pressed={theme==="light"}>Light</button></div>
            </div>
          </div>
        </div>
      </nav>
      <nav className={menuOpen ? "nav nav-mobile open" : "nav nav-mobile"} aria-label={tx("Main navigation","Navigazione principale")} id="site-menu-mobile">
        {["home", "gallery", "about", "commissions", "search", "shipping", "testimonials", "thoughts"].filter(
            item => item !== "thoughts" ||
              settings?.homepageThoughtsEnabled === true
          ).map((item) => <button type="button" key={item}
      aria-label={item === "search" ? tx("Search","Ricerca") : undefined}
      className={(item === "search" ? "nav-search-item " : "") + (activeNav === item ? "nav-active " : "") + (item === "shipping" || item === "testimonials" || item === "thoughts" ? "nav-mobile-section-link" : "")} onClick={() => navigate(item)}>{item === "home" ? tx("Home","Home") : item === "gallery" ? tx("Paintings","Dipinti") : item === "about" ? tx("About","L’artista") : item === "commissions" ? tx("Commissions","Commissioni") : item === "search" ? (
      <svg width="24" height="24" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round"
        aria-hidden="true">
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.35-4.35" />
      </svg>
    ) : item === "shipping" ? tx("How shipping works","Come funziona la spedizione") : item === "testimonials" ? tx("They loved it!","A loro è piaciuto!") : tx("Your thoughts!","I vostri pensieri!")}</button>)}
        <div className="mobile-menu-controls">
          <div className="language-switch" role="group" aria-label={tx("Choose language","Scegli la lingua")}><button className={language==="en"?"active":""} onClick={()=>{setLanguage("en");setMenuOpen(false);}} aria-pressed={language==="en"}>EN</button><button className={language==="it"?"active":""} onClick={()=>{setLanguage("it");setMenuOpen(false);}} aria-pressed={language==="it"}>IT</button></div>
          <div className="theme-switch" role="group" aria-label={tx("Choose appearance","Scegli la grafica")}><button className={theme==="dark"?"active":""} onClick={()=>{setTheme("dark");setMenuOpen(false);}} aria-pressed={theme==="dark"}>Dark</button><button className={theme==="light"?"active":""} onClick={()=>{setTheme("light");setMenuOpen(false);}} aria-pressed={theme==="light"}>Light</button></div>
        </div>
      </nav>
      <div className="header-actions">
        {nostrPk ? (
          <div className="bc-account" data-nostr-account-menu>
            <button type="button"
              className="bc-account-avatar"
              aria-label={tx("Account menu", "Menu account")}
              aria-expanded={accountOpen}
              onClick={() => {
                setMenuOpen(false);
                setAccountOpen(v => !v);
              }}>
              {nostrProfile?.picture
                ? <img src={nostrProfile.picture} alt="" />
                : <span>{(nostrProfile?.name || npubShort || "Hi").slice(0, 2)}</span>}
            </button>
            {accountOpen && (
              <div className="bc-account-panel">
                <strong>{nostrProfile?.name || npubShort}</strong>
                {hasOrders && <Link to="/orders">{tx("My orders", "I miei ordini")}</Link>}
                {isOwner && <Link to="/admin">{tx("Administration", "Amministrazione")}</Link>}
                <button type="button" onClick={() => {
                  setAccountOpen(false);
                  signOut();
                }}>{tx("Sign out", "Esci")}</button>
              </div>
            )}
          </div>
        ) : (
          <button type="button"
            className="nostr-login-button"
            disabled={PREVIEW_MODE}
            onClick={signIn}>
            {tx("Nostr Login", "Accesso Nostr")}
          </button>
        )}

        <Link to="/cart"
          className={"cart-button" + (flashCart ? " cart-attention" : "")}
          aria-label={tx("Cart", "Carrello") + ": " + count}
        >
          <svg width="19" height="19" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" strokeWidth="1.6"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 7h14l2 14H3L5 7Z"/>
            <path d="M9 9V5a3 3 0 0 1 6 0v4"/>
          </svg>
          <span>{count}</span>
        </Link>

          <button type="button" className="menu-button"
            aria-label={menuOpen
              ? tx("Close menu", "Chiudi menu")
              : tx("Open menu", "Apri menu")}
            aria-expanded={menuOpen}
            aria-controls="site-menu site-menu-mobile"
            onClick={() => {
              setAccountOpen(false);
              setMenuOpen(v => !v);
            }}>
            <svg width="21" height="21" viewBox="0 0 24 24"
              fill="none" stroke="currentColor" strokeWidth="1.6"
              strokeLinecap="round" aria-hidden="true">
              {menuOpen
                ? <path d="M6 6l12 12M18 6L6 18"/>
                : <path d="M3 6h18M3 12h18M3 18h18"/>}
            </svg>
          </button>
      </div>

      <motion.div className="scroll-progress"
        style={{ scaleX: progress }} aria-hidden="true" />
    </header>
  );
}
