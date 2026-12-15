import { inFrame } from "./atelier.js";
import React, { createContext, useContext, useMemo, useState, useEffect, useRef, useCallback } from "react";
import api from "../services/api.js";

const Ctx = createContext(null);

const STORAGE_KEY = "cart_v1";
const CART_VERSION = 4;
const MAX_QTY = 99;
const MAX_CART_ITEMS = 24;

function readStoredItems() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function safePersist(items) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    return true;
  } catch (err) {
    console.warn("[cart] Failed to persist cart:", err?.message || err);
    return false;
  }
}

function selectPreviewImage(product) {
  if (!product) return "";
  const idx = Number.isInteger(product.mainImageIndex) ? product.mainImageIndex : 0;
  const pickFromArray = (arr) =>
    Array.isArray(arr) && arr.length
      ? arr[Math.min(Math.max(0, idx), Math.max(0, arr.length - 1))] || arr[0]
      : "";
  return (
    product.previewImage ||
    product.mainImageThumbAbsoluteUrl ||
    product.mainImageThumbUrl ||
    pickFromArray(product.thumbUrls) ||
    product.mainImageAbsoluteUrl ||
    product.mainImageUrl ||
    pickFromArray(product.imageUrls) ||
    pickFromArray(product.images) ||
    ""
  );
}

function sanitizeZoneOverrides(source) {
  const list = Array.isArray(source) ? source : [];
  const seen = new Set();
  const result = [];
  for (const entry of list) {
    const id = String(entry?.id || "").trim();
    if (!id || seen.has(id)) continue;
    const price = Math.max(0, Number(entry?.priceSats || 0));
    result.push({ id, priceSats: price });
    seen.add(id);
  }
  return result;
}

function snapshotProduct(product, { needsShippingHydrate = false } = {}) {
  if (!product || !product.id) return null;

  const zoneOverrides = sanitizeZoneOverrides(product?.shippingZoneOverrides);
  const missingShipping = zoneOverrides.length === 0;

  const quantityAvailable = (() => {
    const num = Number(product.quantityAvailable);
    return Number.isFinite(num) && num >= 0 ? num : null;
  })();
  const hasFiniteQty = Number.isFinite(quantityAvailable);
  const derivedAvailable = !!product.available && (!hasFiniteQty || quantityAvailable > 0);

  const out = {
    id: product.id,
    title: product.title || "Product",
    priceSats: Number(product.priceSats || 0),
    available: derivedAvailable,
    mainImageIndex: Number.isInteger(product.mainImageIndex) ? product.mainImageIndex : 0,
    mainImageThumbAbsoluteUrl: product.mainImageThumbAbsoluteUrl || "",
    mainImageAbsoluteUrl: product.mainImageAbsoluteUrl || "",
    mainImageThumbUrl: product.mainImageThumbUrl || "",
    mainImageUrl: product.mainImageUrl || "",
    thumbUrls: Array.isArray(product.thumbUrls) ? product.thumbUrls.slice(0, 3) : undefined,
    imageUrls: Array.isArray(product.imageUrls) ? product.imageUrls.slice(0, 3) : undefined,
    previewImage: selectPreviewImage(product),
    shippingZoneOverrides: zoneOverrides,
    isUnique: product.isUnique !== undefined ? !!product.isUnique : true,
    quantityAvailable,
    maxQuantity: (() => {
      if (product.maxQuantity !== undefined && product.maxQuantity !== null) {
        const num = Number(product.maxQuantity);
        if (Number.isFinite(num)) return Math.max(0, Math.min(MAX_QTY, num));
      }
      if (derivedAvailable === false) return 0;
      if (product.isUnique) return 1;
      if (hasFiniteQty && quantityAvailable !== null) return Math.max(0, Math.min(MAX_QTY, quantityAvailable));
      return MAX_QTY;
    })()
  };
  out.__cartVersion = CART_VERSION;
  if (needsShippingHydrate || missingShipping) out.__needsShippingHydrate = true;
  return out;
}

function clampQty(qty, product) {
  const base = Math.max(1, Math.floor(Number(qty) || 1));
  const max = Number(product?.maxQuantity);
  if (Number.isFinite(max)) {
    const capped = Math.max(0, max);
    return Math.min(base, capped);
  }
  const limit = MAX_QTY;
  return Math.min(base, limit);
}

function reviveStoredItems(rawList) {
  return rawList
    .map((entry) => {
      const legacyMissingShipping = !(
        Array.isArray(entry?.product?.shippingZoneOverrides) &&
        entry.product.shippingZoneOverrides.length > 0
      );
      const legacyCartVersion = Number(entry?.product?.__cartVersion || 0);
      const product = snapshotProduct(entry?.product, {
        needsShippingHydrate: legacyMissingShipping || legacyCartVersion < CART_VERSION
      });
      if (!product) return null;
      const qty = clampQty(entry?.qty, product);
      if (qty <= 0) return null;
      return { product, qty };
    })
    .filter(Boolean);
}

function serializeCartItems(entries) {
  return (Array.isArray(entries) ? entries : [])
    .map((entry) => {
      const product = snapshotProduct(entry?.product);
      if (!product) return null;
      const qty = clampQty(entry?.qty, product);
      if (qty <= 0) return null;
      const out = { product, qty };
      if (entry?.product?.__needsShippingHydrate) {
        out.product.__needsShippingHydrate = true;
      }
      return out;
    })
    .filter(Boolean);
}

function mergeCartState(localEntries, remoteEntries) {
  const remote = reviveStoredItems(Array.isArray(remoteEntries) ? remoteEntries : []);
  const local = reviveStoredItems(serializeCartItems(localEntries));
  const order = [];
  const map = new Map();

  const absorb = (list) => {
    for (const entry of list) {
      const product = snapshotProduct(entry?.product);
      if (!product) continue;
      const pid = product.id;
      if (!pid) continue;
      const qty = clampQty(entry?.qty, product);
      if (qty <= 0) continue;
      const existing = map.get(pid);
      if (existing) {
        const mergedProduct = snapshotProduct({ ...existing.product, ...product }) || existing.product;
        const mergedQty = clampQty(Math.max(existing.qty, qty), mergedProduct);
        map.set(pid, { product: mergedProduct, qty: mergedQty });
      } else if (order.length < MAX_CART_ITEMS) {
        order.push(pid);
        map.set(pid, { product, qty });
      }
    }
  };

  absorb(remote);
  absorb(local);

  return order.map((id) => map.get(id));
}

function usePriceReview(items, setItems, persist) {
  const [prices, setPrices] = useState(null);
  const request = useRef(0);
  const review = useCallback(async () => {
    const sequence = ++request.current;
    const {data} = await api.get("/products",{headers:{"Cache-Control":"no-cache"}});
    if (sequence === request.current && Array.isArray(data))
      setPrices(new Map(data.map(p => [p.id,p.priceSats])));
  }, []);
  const changes = useMemo(() => items.flatMap(({product:p}) => {
    const price = prices?.get(p.id);
    return Number.isSafeInteger(price) && price > 0 && p.priceSats !== price ?
      [{id:p.id,title:p.title,old:p.priceSats,price}] : [];
  }),[items,prices]);
  function acceptPrices() {
    setItems(prev => {
      const next = prev.map(entry => {
        const match = changes.find(c=>c.id===entry.product.id && c.old===entry.product.priceSats);
        return match ? {...entry,product:{...entry.product,priceSats:match.price}} : entry;
      });
      if (persist) safePersist(next);
      return next;
    });
  }
  return {review, changes, acceptPrices};
}

function CartProviderLive({ children }) {
  const [items, setItems] = useState(() => {
    const revived = reviveStoredItems(readStoredItems());
    safePersist(revived);
    return revived;
  });
  const [lastAdded, setLastAdded] = useState(null);
  const [nostrPk, setNostrPk] = useState("");
  const itemsRef = useRef(items);
  const fetchedForPkRef = useRef("");
  const readyForSyncRef = useRef(false);
  const lastSyncedRef = useRef("");
  const inFlightRef = useRef(false);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    let cancelled = false;
    api.get("/nostr/me")
      .then((r) => {
        if (cancelled) return;
        const pk = r.data?.pubkey ? String(r.data.pubkey) : "";
        setNostrPk(pk);
      })
      .catch(() => {});
    const handleSession = (event) => {
      if (cancelled) return;
      const pk = event?.detail?.pubkey ? String(event.detail.pubkey) : "";
      setNostrPk(pk);
    };
    const handleLogout = () => {
      if (cancelled) return;
      setNostrPk("");
    };
    window.addEventListener("nostr:session", handleSession);
    window.addEventListener("nostr:logout", handleLogout);
    return () => {
      cancelled = true;
      window.removeEventListener("nostr:session", handleSession);
      window.removeEventListener("nostr:logout", handleLogout);
    };
  }, []);

  const syncCartFromServer = React.useCallback(
    async ({ pubkey, force = false } = {}) => {
      const pk = pubkey || nostrPk;
      if (!pk) {
        fetchedForPkRef.current = "";
        readyForSyncRef.current = false;
        lastSyncedRef.current = "";
        return;
      }
      if (!force && fetchedForPkRef.current === pk) {
        readyForSyncRef.current = true;
        return;
      }
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      fetchedForPkRef.current = pk;
      readyForSyncRef.current = false;
      let cancelled = false;
      try {
        const resp = await api.get("/cart", { headers: { "cache-control": "no-cache" } });
        if (cancelled) return;
        const serverItems = Array.isArray(resp.data?.items) ? resp.data.items : [];
        if (serverItems.length) {
          setItems((prev) => {
            const merged = mergeCartState(prev, serverItems);
            safePersist(merged);
            lastSyncedRef.current = JSON.stringify(serializeCartItems(merged));
            return merged;
          });
        } else {
          const serializedLocal = serializeCartItems(itemsRef.current);
          lastSyncedRef.current = JSON.stringify(serializedLocal);
        }
      } catch (err) {
        console.warn("[cart] sync failed", err?.message || err);
        fetchedForPkRef.current = "";
      } finally {
        if (!cancelled) {
          readyForSyncRef.current = true;
        }
        inFlightRef.current = false;
      }
      return () => {
        cancelled = true;
      };
    },
    [nostrPk]
  );

  useEffect(() => {
    syncCartFromServer();
  }, [syncCartFromServer, nostrPk]);

  useEffect(() => {
    const handleSessionBound = (event) => {
      const pk = event?.detail?.pubkey ? String(event.detail.pubkey) : "";
      if (!pk || pk !== nostrPk) return;
      syncCartFromServer({ pubkey: pk, force: true });
    };
    window.addEventListener("nostr:session-bound", handleSessionBound);
    return () => {
      window.removeEventListener("nostr:session-bound", handleSessionBound);
    };
  }, [nostrPk, syncCartFromServer]);

  useEffect(() => {
    if (!nostrPk || !readyForSyncRef.current) return;
    const serialized = serializeCartItems(items);
    const json = JSON.stringify(serialized);
    if (json === lastSyncedRef.current) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      api.put("/cart", { items: serialized })
        .then(() => {
          if (!cancelled) {
            lastSyncedRef.current = json;
          }
        })
        .catch(() => {});
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [items, nostrPk]);

  // Refresh legacy cart entries that are missing shipping info (added before we started storing it)
  useEffect(() => {
    const needsHydration = items.filter((it) => {
      const p = it.product || {};
      if (!p.id) return false;
      if (p.__needsShippingHydrate) return true;
      return Number(p.__cartVersion || 0) < CART_VERSION;
    });
    if (!needsHydration.length) return;

    let cancelled = false;
    (async () => {
      try {
        const ids = Array.from(new Set(needsHydration.map((it) => it.product?.id).filter(Boolean)));
        if (!ids.length) return;
        const fetched = await Promise.all(
          ids.map(async (id) => {
            try {
              const resp = await api.get(`/products/${id}`, {
                params: { images: "urls" },
                headers: { "cache-control": "no-cache" }
              });
              return [id, resp.data];
            } catch {
              return [id, null];
            }
          })
        );
        if (cancelled) return;
        const map = new Map(fetched);
        setItems((prev) => {
          const next = prev
            .map((entry) => {
              const pid = entry.product?.id;
              if (!pid) return null;
              if (map.has(pid) && !map.get(pid)) {
                // Drop stale product if server returned 404/null
                return null;
              }
              if (map.has(pid) && map.get(pid)) {
                const merged = snapshotProduct({ ...map.get(pid), priceSats:entry.product.priceSats });
                delete merged.__needsShippingHydrate;
                return { product: merged, qty: entry.qty };
              }
              return entry;
            })
            .filter(Boolean);
          safePersist(next);
          return next;
        });
      } catch (err) {
        console.warn("[cart] Failed to hydrate shipping info:", err?.message || err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [items]);

  function add(product, qty=1) {
    if (!product || !product.id) return;
    (async () => {
      let enriched = product;
      const hydrateIfMissing = !(
        Array.isArray(enriched?.shippingZoneOverrides) &&
        enriched.shippingZoneOverrides.length > 0
      );
      if (hydrateIfMissing) {
        try {
          const resp = await api.get(`/products/${product.id}`, {
            params: { images: "urls" },
            headers: { "cache-control": "no-cache" }
          });
          if (resp?.data) {
            enriched = { ...enriched, ...resp.data };
          }
        } catch (err) {
          console.warn("[cart] failed to fetch product details for shipping:", err?.message || err);
        }
      }

      const needsHydrateFlag = hydrateIfMissing;
      const snapshot = snapshotProduct(enriched, { needsShippingHydrate: needsHydrateFlag });
      if (!snapshot) return;
      if (!snapshot.__needsShippingHydrate) delete snapshot.__needsShippingHydrate;

      let added = null;
      setItems(prev => {
        const q = clampQty(qty, snapshot);
        if (q <= 0) return prev;
        const next = [...prev];
        const idx = next.findIndex(it => it.product.id === snapshot.id);
        if (idx >= 0) {
          const current = next[idx];
          const mergedProduct = snapshotProduct({ ...current.product, ...snapshot }) || current.product;
          const mergedQty = clampQty((current.qty || 1) + q, mergedProduct);
          next[idx] = { product: mergedProduct, qty: mergedQty };
        } else {
          next.push({ product: snapshot, qty: q });
        }
        const ok = safePersist(next);
        if (!ok) return prev;
        added = snapshot;
        return next;
      });
      if (added) {
        setLastAdded({ product: added, at: Date.now() });
      }
    })();
  }
  function remove(productId) {
    setItems(prev => {
      const next = prev.filter(it => it.product.id !== productId);
      safePersist(next);
      return next;
    });
  }
  function updateQty(productId, qty) {
    setItems(prev => {
      const idx = prev.findIndex((it) => it.product.id === productId);
      if (idx === -1) return prev;
      const next = [...prev];
      const entry = next[idx];
      const clamped = clampQty(qty, entry.product);
      if (clamped <= 0) {
        const filtered = next.filter((it) => it.product.id !== productId);
        safePersist(filtered);
        return filtered;
      }
      next[idx] = { ...entry, qty: clamped };
      safePersist(next);
      return next;
    });
  }
  const clear = useCallback(() => {
    setItems([]);
    safePersist([]);
  }, []);
  function subtotal() {
    return items.reduce((s, it) => s + it.product.priceSats * it.qty, 0);
  }
  const pricing = usePriceReview(items,setItems,true);
  const value = useMemo(() => ({
    ...pricing, items,
    add,
    remove,
    updateQty,
    clear,
    subtotal,
    count: items.reduce((sum, it) => sum + Math.max(1, Number(it.qty) || 1), 0),
    nostrPubkey: nostrPk
  }), [items, nostrPk, pricing.changes]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <CartToast notice={lastAdded} onHide={() => setLastAdded(null)} />
    </Ctx.Provider>
  );
}


const PREVIEW_CART_MODE = inFrame || import.meta.env.VITE_PREVIEW_MODE === "true";
function CartProviderPreview({ children }) {
  const [items, setItems] = useState([]);

  function add(product, qty = 1) {
    if (!product?.id || !product.available ||
        product.hidden ||
        product.artworkStatus !== "for_sale") return;

    const snapshot = snapshotProduct({
      ...product,
      isUnique: product.isUnique ?? true,
      quantityAvailable: product.quantityAvailable ?? undefined
    });

    if (!snapshot?.available) return;

    delete snapshot.__needsShippingHydrate;

    if (snapshot.isUnique) {
      snapshot.maxQuantity = Math.min(1, snapshot.maxQuantity);
    }

    snapshot.maxQuantity = Math.floor(snapshot.maxQuantity);

    const amount = clampQty(qty, snapshot);
    if (amount <= 0) return;

    setItems(prev => {
      const existing = prev.find(it => it.product.id === snapshot.id);

      if (existing) {
        const nextQty = clampQty(existing.qty + amount, snapshot);

        if (nextQty <= existing.qty) return prev;

        return prev.map(it => it.product.id === snapshot.id
          ? { product: snapshot, qty: nextQty }
          : it);
      }

      if (prev.length >= MAX_CART_ITEMS) return prev;

      return [...prev, { product: snapshot, qty: amount }];
    });
  }

  function remove(id) {
    setItems(prev => prev.filter(it => it.product.id !== id));
  }

  function updateQty(id, qty) {
    setItems(prev => prev.map(it => {
      if (it.product.id !== id) return it;
      return { ...it, qty: clampQty(qty, it.product) };
    }).filter(it => it.qty > 0));
  }

  const clear = useCallback(() => setItems([]), []);

  const pricing = usePriceReview(items,setItems,false);
  const value = {
    ...pricing, items,
    add,
    remove,
    updateQty,
    clear,
    subtotal: () => items.reduce(
      (sum, it) => sum + Number(it.product.priceSats || 0) * it.qty, 0
    ),
    count: items.reduce((sum, it) => sum + it.qty, 0),
    nostrPubkey: ""
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function CartProvider({ children }) {
  if (PREVIEW_CART_MODE) {
    return <CartProviderPreview>{children}</CartProviderPreview>;
  }
  return <CartProviderLive>{children}</CartProviderLive>;
}

export function useCart() {
  return useContext(Ctx);
}

function CartToast({ notice, onHide }) {
  const [visible, setVisible] = useState(false);
  const [pop, setPop] = useState(false);

  useEffect(() => {
    if (!notice) return;
    setVisible(true);
    setPop(true);
    const popTimer = setTimeout(() => setPop(false), 360);
    const hideTimer = setTimeout(() => setVisible(false), 3600);
    const cleanupTimer = setTimeout(() => onHide?.(), 4000);
    return () => {
      clearTimeout(popTimer);
      clearTimeout(hideTimer);
      clearTimeout(cleanupTimer);
    };
  }, [notice, onHide]);

  if (!notice) return null;
  const product = notice.product || {};
  const img = selectPreviewImage(product);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      <div
        className={[
          "cart-toast-panel flex items-center gap-3 rounded-2xl bg-slate-900/95 px-4 py-3 ring-1 ring-white/15 shadow-2xl backdrop-blur-sm transition-all duration-500 ease-out transform",
          visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-6",
          pop ? "scale-105 shadow-[0_12px_40px_rgba(99,102,241,0.35)] ring-2 ring-indigo-400/60" : "scale-100"
        ].join(" ")}
        role="status"
        aria-live="polite"
      >
        {img ? (
          <img
            src={img}
            alt=""
            className="h-12 w-12 rounded-xl object-cover ring-1 ring-white/10 bg-black/30"
            loading="lazy"
          />
        ) : (
          <div className="h-12 w-12 rounded-xl bg-slate-800 ring-1 ring-white/10 grid place-items-center text-white/60">
            ✓
          </div>
        )}
        <div>
          <div className="text-xs uppercase tracking-wide text-[#F5F0E6]">Added to cart</div>
          <div className="cart-toast-product-title font-semibold text-white">
            {product.title || "Product"}
          </div>
        </div>
      </div>
    </div>
  );
}
