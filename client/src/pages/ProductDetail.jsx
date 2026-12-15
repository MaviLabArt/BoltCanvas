import { localizedArtworkSubtitle, localizedArtworkDescription } from "../utils/artworkDescription.js";
import { useStorefrontLanguage } from "../store/storefrontLanguage.jsx";
import React, { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import api, { absoluteApiUrl } from "../services/api.js";
import { useCart } from "../store/cart.jsx";
import { useSettings } from "../store/settings.jsx";
import { formatSats } from "../utils/format.js";
import { motion, useReducedMotion, AnimatePresence } from "framer-motion";
import { normalizeShippingZones } from "../utils/shipping.js";
import ProductComments from "../components/ProductComments.jsx";

const DeepZoom = React.lazy(()=>import("../components/DeepZoom.jsx"));
const PREVIEW_MODE = import.meta.env.VITE_PREVIEW_MODE === "true";

export default function ProductDetail() {
  const { language } = useStorefrontLanguage();
  const tx = (en, it) => language === "it" ? it : en;
  const { id } = useParams();
  const [p, setP] = useState(null);
  const [active, setActive] = useState(0);
  const nav = useNavigate();
  const { add } = useCart();
  const { settings: remoteSettings } = useSettings();

  // Always call hooks - never behind conditionals
  const reduce = useReducedMotion();
  const [lightbox, setLightbox] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const lightboxStageRef = React.useRef(null);
  const dragPanRef = React.useRef(null);
  const touchTapRef = React.useRef(null);
  const lastTouchTapRef = React.useRef(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const productUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    try {
      const url = new URL(`/product/${id}`, window.location.origin);
      return url.toString();
    } catch {
      return "";
    }
  }, [id]);

  // Determine if we have in-app history; otherwise fallback to home on "Back"
  useEffect(() => {
    if (typeof window === "undefined") return;
    const idx = window.history?.state?.idx;
    setCanGoBack(Number.isInteger(idx) && idx > 0);
  }, [id]);

  // Fetch product
  useEffect(() => {
    api
      .get(`/products/${id}`, { params: { images: "urls" } })
      .then((r) => {
        const data = r.data || {};
        const absImages = Array.isArray(data.absImageUrls) ? data.absImageUrls : data.imageUrls;
        const absThumbs = Array.isArray(data.absThumbUrls) ? data.absThumbUrls : data.thumbUrls;
        const merged = { ...data };
        if (absImages) merged.imageUrls = absImages;
        if (absThumbs) merged.thumbUrls = absThumbs;
        setP(merged);
        const idx = Number.isInteger(data?.mainImageIndex)
          ? data.mainImageIndex
          : 0;
        setActive(Math.max(0, idx));
      })
      .catch(() => nav("/"));
  }, [id, nav]);

  // Derive arrays/length safely even when p is null (so effects can depend on them)
  const mainImgs = p
    ? (Array.isArray(p.imageUrls) && p.imageUrls.length > 0
        ? p.imageUrls
        : Array.isArray(p.images)
        ? p.images
        : [])
    : [];
  const thumbImgs = p
    ? (Array.isArray(p.thumbUrls) && p.thumbUrls.length > 0
        ? p.thumbUrls
        : Array.isArray(p.images)
        ? p.images
        : [])
    : [];
  const mainImgsAbs = mainImgs.map((u) => absoluteApiUrl(u));
  const thumbImgsAbs = thumbImgs.map((u) => absoluteApiUrl(u));
  const mainImgsLen = mainImgs.length;
  const artworkStatus = p?.artworkStatus || "unclassified";
  const isForSale = artworkStatus === "for_sale" && !!p?.available;
  const statusLabels = {
    sold: tx("Sold", "Venduto"),
    gifted: tx("Gifted", "Donato"),
    personal_collection: tx("Personal collection", "Collezione personale"),
    unclassified: tx("Unclassified", "Non classificato"),
    for_sale: tx("Available", "Disponibile")
  };
  const statusLabel = artworkStatus === "for_sale" && !p?.available
    ? tx("Not available", "Non disponibile")
    : (statusLabels[artworkStatus] || tx("Unclassified", "Non classificato"));

  const stockLabel = useMemo(() => {
    if (!p?.available) return "";
    if (p.isUnique) return "";
    const qty = Number(p?.maxQuantity);
    if (!Number.isFinite(qty) || qty <= 0) return "";
    if (qty === 1) return "Only 1 piece left in stock";
    if (qty <= 5) return `Only ${qty} pieces left in stock`;
    return `${qty} pieces in stock`;
  }, [p?.available, p?.isUnique, p?.maxQuantity]);

  // Lightbox keyboard controls - depend only on booleans/length, not arrays themselves
  useEffect(() => {
    function onKey(e) {
      if (!lightbox) return;
      if (e.key === "Escape") setLightbox(false);
      if (e.key === "ArrowRight")
        setActive((a) => Math.min(mainImgsLen - 1, a + 1));
      if (e.key === "ArrowLeft") setActive((a) => Math.max(0, a - 1));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox, mainImgsLen]);


  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    dragPanRef.current = null;
    touchTapRef.current = null;
    lastTouchTapRef.current = null;
  }, [lightbox, active, id]);

  const startPan = (event) => {
    if (event.pointerType === "touch") touchTapRef.current = { x: event.clientX, y: event.clientY, moved: false };
    if (zoom > 1) {
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      dragPanRef.current = { x: event.clientX, y: event.clientY };
    }
  };
  const movePan = (event) => {
    if (touchTapRef.current && Math.hypot(event.clientX - touchTapRef.current.x, event.clientY - touchTapRef.current.y) > 8) touchTapRef.current.moved = true;
    if (!dragPanRef.current || !lightboxStageRef.current) return;
    const dx = event.clientX - dragPanRef.current.x;
    const dy = event.clientY - dragPanRef.current.y;
    dragPanRef.current = { x: event.clientX, y: event.clientY };
    const stage = lightboxStageRef.current;
    const maxX = Math.max(0, (stage.clientWidth * (zoom - 1)) / 2);
    const maxY = Math.max(0, (stage.clientHeight * (zoom - 1)) / 2);
    setPan((current) => ({ x: Math.max(-maxX, Math.min(maxX, current.x + dx)), y: Math.max(-maxY, Math.min(maxY, current.y + dy)) }));
  };
  const stopPan = (event) => {
    if (event.pointerType === "touch" && touchTapRef.current && !touchTapRef.current.moved) {
      const now = Date.now();
      const previous = lastTouchTapRef.current;
      const current = touchTapRef.current;
      if (previous && now - previous.time < 340 && Math.hypot(current.x - previous.x, current.y - previous.y) < 48) {
        changeZoom(zoom >= 4 ? 1 : Math.min(4, zoom + 0.5));
        lastTouchTapRef.current = null;
      } else {
        lastTouchTapRef.current = { x: current.x, y: current.y, time: now };
      }
    } else if (event.pointerType === "touch") {
      lastTouchTapRef.current = null;
    }
    touchTapRef.current = null;
    dragPanRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const changeZoom = (next) => {
    const value = Math.max(1, Math.min(4, next));
    setZoom(value);
    if (value === 1) setPan({ x: 0, y: 0 });
  };
  // Early return is fine now - all hooks above have already run this render
  if (!p) return null;
  const handleBack = () => {
    if (canGoBack) {
      nav(-1);
    } else {
      nav("/", { replace: true });
    }
  };

  const dimText =
    p.showDimensions === false
      ? null
      : (p.widthCm || p.heightCm || p.depthCm
          ? `${p.widthCm ?? "?"}×${p.heightCm ?? "?"}${p.depthCm ? `×${p.depthCm}` : ""} cm`
          : null);

  const shippingZones = normalizeShippingZones(remoteSettings?.shippingZones);
  const productZoneOverrides = Array.isArray(p?.shippingZoneOverrides) ? p.shippingZoneOverrides : [];
  const hasFreePresetForAllZones =
    shippingZones.length > 0 &&
    shippingZones.every((zone) => {
      const match = productZoneOverrides.find((ov) => ov.id === zone.id);
      const price = match ? match.priceSats : zone.priceSats;
      return Number(price || 0) === 0;
    });
  const perProductFreeEverywhere =
    shippingZones.length === 0 &&
    !productZoneOverrides.some((ov) => Number(ov?.priceSats || 0) > 0);
  const showFreeShippingPill = hasFreePresetForAllZones || perProductFreeEverywhere;
  const freeShippingLabel = hasFreePresetForAllZones
    ? "Free Shipping Worldwide"
    : "Free shipping on this item";

  const hasImages = mainImgs.length > 0;
  const mainImageAbsolute = hasImages ? mainImgsAbs[Math.max(0, Math.min(active, mainImgsAbs.length - 1))] || mainImgsAbs[0] : "";

  return (
    <section className="product-detail-page subpage">
      <div className="mb-4">
        <button
          className="text-action"
          onClick={handleBack}
        >
          {tx("← Back", "← Indietro")}
        </button>
      </div>

      <div className="artwork-detail-v2">
        <div className="artwork-detail-v2__media">
          <div className="bc-detail-image-frame">
            {hasImages && mainImageAbsolute ? (
              <button
                type="button"
                className="artwork-detail-v2__image-button"
                aria-label={tx("Enlarge artwork", "Ingrandisci il dipinto")}
                onClick={() => {
                  setZoom(1);
                  setLightbox(true);
                }}
              >
              <motion.img
                key={mainImageAbsolute}
                src={mainImageAbsolute}
                alt={p.title}
                className="artwork-detail-v2__image"
                loading="eager"
                decoding="async"
                initial={reduce ? false : { opacity: 0.78, scale: 0.992 }}
                animate={reduce ? {} : { opacity: 1, scale: 1 }}
                whileHover={reduce ? undefined : { scale: 1.012 }}
                transition={reduce ? { duration: 0 } : { duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
              />
              </button>
            ) : (
              <div className="art-no-image">
                {tx("No image", "Immagine non disponibile")}
              </div>
            )}
          </div>
          {hasImages && (
            <div className="artwork-detail-v2__caption">
              <svg width="15" height="15" viewBox="0 0 24 24"
                fill="none" stroke="currentColor"
                strokeWidth="1.7" aria-hidden="true">
                <circle cx="10" cy="10" r="6"/>
                <path d="m15 15 5 5M7 10h6M10 7v6"/>
              </svg>
              <span>{tx("Click to zoom", "Clicca per ingrandire")}</span>
            </div>
          )}
          {thumbImgsAbs.length > 1 && (
            <div className="mt-3 grid grid-cols-5 gap-3">
              {thumbImgsAbs.map((src, i) => (
                <button
                  key={i}
                  onClick={() => setActive(i)}
                  className={`aspect-square rounded-2xl overflow-hidden ring-1 ring-white/10 ${
                    i === active ? "ring-indigo-400" : ""
                  }`}
                >
                  <img
                    src={src}
                    alt={`thumb ${i + 1}`}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="artwork-detail-v2__content">
          <span className="eyebrow">ISOLABELLART</span>
          <motion.h1
            key={p.id}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={reduce ? {} : { opacity: 1, y: 0 }}
            transition={reduce ? { duration: 0 } : { duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
            className="bc-detail-title"
          >
            {p.title}
          </motion.h1>
          {localizedArtworkSubtitle(p, language) && <div className="bc-detail-subtitle">{localizedArtworkSubtitle(p, language)}</div>}
          {isForSale && (
            <div className="artwork-detail-v2__price">

              <motion.span
                  initial={reduce ? false : { opacity: 0, y: 7, scale: 0.985 }}
                  animate={reduce ? {} : { opacity: 1, y: 0, scale: 1 }}
                  transition={reduce ? { duration: 0 } : { duration: 0.46, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
                  className="bc-detail-price-value"
                >
                {formatSats(p.priceSats)}
                <span className="bc-detail-price-unit">sats</span>
              </motion.span>
            </div>
          )}
          {showFreeShippingPill && (
            <div className="mt-3 inline-flex items-center gap-1 rounded-2xl px-3 py-1 text-xs font-semibold free-shipping-pill">
              {freeShippingLabel}
            </div>
          )}
          {!isForSale && (
            <div className={`art-badge production-status detail-status ${
                artworkStatus === "sold" ? "sold" : "archived"
              }`}>
              {statusLabel}
            </div>
          )}
          {dimText && (
            <div className="bc-detail-dimensions">{tx("Dimensions:", "Dimensioni:")} {dimText}</div>
          )}

          <p className="bc-detail-description whitespace-pre-wrap">
            {localizedArtworkDescription(p, language)}
          </p>

          <div className="mt-8 flex flex-col gap-2">
            <button
              className="product-add-to-cart button-dark full-button"
              disabled={!isForSale}
              onClick={() => {
                add(p, 1);
              }}
            >
              {tx(
                remoteSettings?.purchaseArtworkLabel?.trim() || "Purchase artwork",
                remoteSettings?.purchaseArtworkLabelIt?.trim() || "Acquista l'opera"
              )}
              <svg width="16" height="16" viewBox="0 0 24 24"
                fill="none" stroke="currentColor"
                strokeWidth="1.6" aria-hidden="true">
                <path d="M5 7h14l2 14H3L5 7Z"/>
                <path d="M9 9V5a3 3 0 0 1 6 0v4"/>
              </svg>
            </button>
            {stockLabel && (
              <div className="w-full flex justify-start">
                <span className="inline-flex items-center gap-2 rounded-2xl bg-slate-900 ring-1 ring-white/10 px-3 py-1 text-xs font-semibold text-white/80 max-w-xs text-center">
                  <span className="truncate">{stockLabel}</span>
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {!PREVIEW_MODE && <ProductComments productId={p.id} />}

      {lightbox && p.zoom?.[active] && <React.Suspense fallback={<div role="status">…</div>}>
        <DeepZoom key={p.zoom[active].id} source={p.zoom[active]} path={`/api/products/${p.id}/zoom/${active}`} close={()=>setLightbox(false)} title={p.title} tx={tx}/>
      </React.Suspense>}
      <AnimatePresence>{lightbox && !p.zoom?.[active] && mainImageAbsolute && <motion.div className="lightbox" role="dialog" aria-modal="true" aria-label={`Zoomed view of ${p.title}`} initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={()=>setLightbox(false)}><button className="lightbox-close" onClick={()=>setLightbox(false)} aria-label="Close image"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button><div className="lightbox-toolbar" onClick={e=>e.stopPropagation()}><button onClick={()=>changeZoom(zoom-.25)} aria-label="Zoom out" disabled={zoom<=1}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="M7 10h6m2 5 5 5"/></svg></button><span>{Math.round(zoom*100)}%</span><button onClick={()=>changeZoom(zoom+.25)} aria-label="Zoom in" disabled={zoom>=4}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="M7 10h6m-3-3v6m5 2 5 5"/></svg></button><button onClick={()=>changeZoom(1)} aria-label="Reset zoom"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 1 3 6M3 5v7h7"/></svg></button></div><div className="lightbox-stage" ref={lightboxStageRef} onClick={e=>e.stopPropagation()} onPointerDown={startPan} onPointerMove={movePan} onPointerUp={stopPan} onPointerCancel={stopPan} onWheel={e=>{e.preventDefault();changeZoom(zoom+(e.deltaY<0?.15:-.15));}}><img src={mainImageAbsolute} alt={`Enlarged ${p.title}`} style={{transform:"translate("+pan.x+"px, "+pan.y+"px) scale("+zoom+")"}} draggable="false"/></div><p>{tx("Zoom with + / − or the wheel, then drag to explore every area · Esc to close","Su smartphone e tablet: doppio tap per ingrandire, trascina col pollice · Esc per chiudere")}</p></motion.div>}</AnimatePresence>
    </section>
  );
}
