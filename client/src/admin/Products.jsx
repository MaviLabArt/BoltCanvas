import React, { useEffect, useRef, useState } from "react";
import api from "../services/api.js";
import { absoluteApiUrl } from "../services/api.js";

import AsyncButton from "../components/AsyncButton.jsx";
import { useAdminI18n } from "./i18n.jsx";
import { languages } from "../store/atelier.js";
import { ProductValuation, useValuation } from "./Valuation.jsx";
import ArtworkDraftPreview from "./components/ArtworkDraftPreview.jsx";
import {
  buildPresetZonesFromSettings,
  makeInitialZoneOverrideState,
  buildZoneOverridePayload
} from "../utils/shippingPresets.js";

const KEEP_IMAGE_TOKEN_PREFIX = "keep:";

const makeKeepToken = (idx) => `${KEEP_IMAGE_TOKEN_PREFIX}${idx}`;

function mapInitialImagesForPayload(initial) {
  if (!Array.isArray(initial?.images)) return [];
  if (!initial?.id) return initial.images.slice();
  return initial.images.map((_, idx) => makeKeepToken(idx));
}

function mapInitialThumbs(initial) {
  if (Array.isArray(initial?.thumbs) && initial.thumbs.length) return initial.thumbs.slice();
  if (Array.isArray(initial?.images)) return initial.images.slice();
  return [];
}

function sanitizeImagePayload(list = []) {
  return list
    .map((src) => (typeof src === "string" ? src.trim() : ""))
    .filter(Boolean);
}

export default function Products({ create = false }) {
  useEffect(() => { if (create) startNew(); }, [create]);
  const { t } = useAdminI18n();
  const [list, setList] = useState([]);
  const [editing, setEditing] = useState(null);
  const [loadingList, setLoadingList] = useState(false);

  // NEW: pagination (optional; server still supports legacy array response)
  const [page, setPage] = useState(1);
  const [pageSize] = useState(24);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [secondaryLanguage, setSecondaryLanguage] = useState(null);
  const [previewSettings, setPreviewSettings] = useState(null);
  const requestId = useRef(0);
  const [teaserEditing, setTeaserEditing] = useState(null);
  const [shippingPresetZones, setShippingPresetZones] = useState([]);
  const [reordering, setReordering] = useState(false);
  const [reorderLoading, setReorderLoading] = useState(false);
  const [orderDraft, setOrderDraft] = useState([]);
  const [orderOriginal, setOrderOriginal] = useState([]);
  const [savingOrder, setSavingOrder] = useState(false);

  async function fetchProductDetail(id) {
    const r = await api.get(`/admin/products/${id}`);
    const data = r.data || {};
    const preferredThumbs = Array.isArray(data.absThumbUrls) && data.absThumbUrls.length
      ? data.absThumbUrls.slice()
      : (
        Array.isArray(data.thumbUrls) && data.thumbUrls.length
          ? data.thumbUrls.slice()
          : (Array.isArray(data.images) ? data.images.slice() : [])
      );
    const normalizedThumbs = preferredThumbs
      .map((url) => {
        const str = String(url || "").trim();
        if (!str) return "";
        if (str.startsWith("data:")) return str;
        return absoluteApiUrl(str);
      })
      .filter(Boolean);
    return { ...data, thumbs: normalizedThumbs };
  }

  async function refresh(nextPage = page, query = search) {
    const id = ++requestId.current;
    try {
      setLoadingList(true);
      const suffix = query ? `&search=${encodeURIComponent(query)}` : "";
      const r = await api.get(`/admin/products?page=${nextPage}&pageSize=${pageSize}${suffix}`);
      if (id !== requestId.current) return;
      const data = r.data;
      if (data && Array.isArray(data.items)) {
        setList(data.items);
        setPage(data.page);
        setTotalPages(data.totalPages);
        setTotal(data.total);
      } else {
        // back-compat: API returned an array
        const arr = Array.isArray(data) ? data : [];
        setList(arr);
        setPage(1);
        setTotalPages(1);
        setTotal(arr.length);
      }
    } catch (e) {
      // Most common causes in prod: 401 without proper throw, or proxy serving HTML
      if (id !== requestId.current) return;
      console.warn("Failed to load admin products:", e?.message || e);
      setList([]);
      setPage(1);
      setTotalPages(1);
      setTotal(0);
    } finally {
      if (id === requestId.current) setLoadingList(false);
    }
  }
  function applySearch(value) {
    const query = value.trim();
    setSearch(query);
    refresh(1, query);
  }
  useEffect(() => {
    refresh(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch preset zones from settings
  useEffect(() => {
    api.get("/admin/settings")
      .then((r) => {
        const data = r.data || {};
        setSecondaryLanguage(data.atelier?.secondary ?? "it");
        setPreviewSettings(data);
        const zones = buildPresetZonesFromSettings(data, t);
        setShippingPresetZones(zones);
      })
      .catch(() => {
        setShippingPresetZones([]);
      }); // non-blocking
  }, [t]);
  useEffect(() => {
    if (!reordering) {
      const arr = Array.isArray(list) ? list.slice() : [];
      setOrderDraft(arr);
      setOrderOriginal(arr.map((p) => p.id));
    }
  }, [list, reordering]);

  function startNew() {
    setEditing({
      // campi minimi
      title: "",
      subtitle: "",
      description: "",
      longDescription: "",
      descriptionTranslations: {},
      subtitleTranslations: {},
      priceSats: 0,
      artworkStatus: "for_sale",
      images: [],
      thumbs: [],            // kept for local previews during edit only
      mainImageIndex: 0,
      available: true,
      hidden: false,
      isUnique: true,
      quantityAvailable: 1,
      // dimensioni (solo numeri, cm)
      widthCm: "",
      heightCm: "",
      depthCm: "",
      showDimensions: true,
      // spedizioni (sats)
      shippingZoneOverrides: [],
    });
  }

  async function toggleAvailable(p) {
    try {
      await api.put(`/admin/products/${p.id}`, { available: !p.available });
      refresh(page);
    } catch (err) {
      console.warn("toggleAvailable failed:", err);
      alert(t("Impossibile aggiornare la disponibilità. Riprova.", "Could not update availability. Please try again."));
    }
  }

  async function toggleHidden(p) {
    try {
      await api.put(`/admin/products/${p.id}`, { hidden: !p.hidden });
      refresh(page);
    } catch (err) {
      console.warn("toggleHidden failed:", err);
      alert(t("Impossibile aggiornare la visibilità. Riprova.", "Could not update visibility. Please try again."));
    }
  }

  async function removeProduct(id) {
    if (!confirm(t(
      "Eliminare questo prodotto? L'operazione è irreversibile.",
      "Delete this product? This action cannot be undone."
    ))) return;
    await api.delete(`/admin/products/${id}`);
    refresh();
  }

  async function beginReorder() {
    try {
      setReorderLoading(true);
      const r = await api.get("/admin/products?page=1&pageSize=100");
      const data = r.data;
      const items = Array.isArray(data?.items)
        ? data.items.slice()
        : (Array.isArray(data) ? data.slice() : []);

      if (Array.isArray(data?.items)) {
        const totalPages = Math.max(1, Number(data.totalPages) || 1);
        for (let page = 2; page <= totalPages; page += 1) {
          const next = await api.get(`/admin/products?page=${page}&pageSize=100`);
          if (Array.isArray(next.data?.items)) items.push(...next.data.items);
        }
      }
      const arr = items;
      setOrderDraft(arr);
      setOrderOriginal(arr.map((p) => p.id));
      setReordering(true);
    } catch (err) {
      console.warn("Failed to load products for reorder:", err);
      alert(t("Impossibile caricare i prodotti per riordinarli. Riprova.", "Unable to load products to reorder. Please try again."));
    } finally {
      setReorderLoading(false);
    }
  }

  function cancelReorder() {
    if (savingOrder) return;
    setReordering(false);
    const arr = Array.isArray(list) ? list.slice() : [];
    setOrderDraft(arr);
    setOrderOriginal(arr.map((p) => p.id));
  }

  function moveProductTo(id, targetIndex) {
    if (!reordering || savingOrder) return;
    setOrderDraft(prev => {
      if (!Array.isArray(prev) || prev.length === 0) return prev;
      const next = prev.slice();
      const currentIndex = next.findIndex(item => item.id === id);
      if (currentIndex === -1 || targetIndex < 0 || targetIndex >= next.length) {
        return prev;
      }
      if (currentIndex === targetIndex) return prev;
      const [item] = next.splice(currentIndex, 1);
      next.splice(targetIndex, 0, item);
      return next;
    });
  }

  function moveProduct(id, delta) {
    if (!reordering || savingOrder) return;
    setOrderDraft(prev => {
      if (!Array.isArray(prev) || prev.length === 0) return prev;
      const next = prev.slice();
      const index = next.findIndex(item => item.id === id);
      if (index === -1) return prev;
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  async function saveOrder() {
    if (!reordering || savingOrder) return;
    const ids = Array.isArray(orderDraft) ? orderDraft.map((p) => p.id) : [];
    if (!ids.length) {
      alert(t("Nessun prodotto da salvare.", "No products to save."));
      return;
    }
    try {
      setSavingOrder(true);
      await api.post("/admin/products/reorder", { order: ids });
      setReordering(false);
      await refresh(page);
    } catch (err) {
      console.warn("Failed to save product order:", err);
      alert(t("Impossibile salvare il nuovo ordine. Riprova.", "Could not save the new order. Please try again."));
    } finally {
      setSavingOrder(false);
    }
  }

  const displayList = reordering ? orderDraft : list;
  const orderChanged = reordering && (
    orderDraft.length !== orderOriginal.length ||
    orderDraft.some((p, idx) => p.id !== orderOriginal[idx])
  );
  const totalDisplay = Array.isArray(displayList) ? displayList.length : 0;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <a href="/admin/dashboard/valuation" className="desk-secondary">{t("Valutazione e prezzi","Valuation & Pricing")}</a>
        <a href="/admin/dashboard/pricing" className="desk-secondary">{t("Prezzi", "Pricing")}</a>
        <button
          className="px-4 py-3 rounded-2xl bg-indigo-500/90 hover:bg-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
          onClick={startNew}
          disabled={reordering}
        >
          {t("+ Aggiungi prodotto", "+ Add product")}
        </button>
        {!reordering ? (
          <>
          <AsyncButton
            onClick={beginReorder}
            loading={reorderLoading}
            disabled={loadingList || reorderLoading || !!search || total <= 1}
            busyText={t("Carico prodotti…", "Loading products…")}
            className="bg-slate-800 hover:bg-slate-700"
          >
            {t("Riordina", "Reorder")}
          </AsyncButton>
          <button type="button" className="desk-secondary" aria-label={t("Cerca opere", "Search artworks")}
            aria-expanded={searchOpen} title={t("Cerca opere", "Search artworks")}
            onClick={() => {
              if (searchOpen) { setSearchInput(""); if (search) applySearch(""); }
              setSearchOpen(!searchOpen);
            }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>
          </button>
          </>
        ) : (
          <>
            <AsyncButton
              onClick={saveOrder}
              loading={savingOrder}
              disabled={!orderChanged || savingOrder}
              busyText={t("Salvo ordine…", "Saving order…")}
              className="bg-emerald-600 hover:bg-emerald-500"
            >
              {t("Salva ordine", "Save order")}
            </AsyncButton>
            <button
              type="button"
              className="px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 ring-1 ring-white/10 text-white disabled:opacity-60"
              onClick={cancelReorder}
              disabled={savingOrder}
            >
              {t("Annulla", "Cancel")}
            </button>
          </>
        )}
        <div className="ml-auto text-sm text-white/60">
          {total > 0 ? `${t("Totale", "Total")}: ${total}` : null}
        </div>
      </div>

      {searchOpen && !reordering && (
        <form className="mb-4 flex flex-wrap items-center gap-2" onSubmit={(event) => { event.preventDefault(); applySearch(searchInput); }}>
          <input type="search" autoFocus maxLength={200} aria-label={t("Titolo opera", "Artwork title")}
            placeholder={t("Cerca per titolo…", "Search by title…")}
            className="flex-1 min-w-0 px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
            value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
          <button type="submit" className="desk-secondary">{t("Cerca", "Search")}</button>
          <button type="button" className="desk-secondary" onClick={() => { setSearchInput(""); applySearch(""); }}>{t("Azzera", "Clear")}</button>
          {search && <span className="text-sm text-white/60">{t("Azzera la ricerca per riordinare.", "Clear search to reorder.")}</span>}
        </form>
      )}
      {reordering && (
        <div className="mb-4 text-sm text-white/70">
          {t(
            "Modalità riordino attiva: usa i pulsanti sulle card per spostare i prodotti e premi “Salva ordine”.",
            "Reorder mode on: use the card buttons to move products, then press “Save order”."
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {(!reordering && !loadingList && totalDisplay === 0) && (
          <div className="p-6 rounded-3xl bg-slate-900 ring-1 ring-white/10 text-white/70">
            {search ? t("Nessuna opera trovata.", "No artworks found.") : t('Nessun prodotto. Clicca “Aggiungi prodotto”.', 'No products. Click “Add product”.')}
          </div>
        )}
        {reordering && !reorderLoading && totalDisplay === 0 && (
          <div className="p-6 rounded-3xl bg-slate-900 ring-1 ring-white/10 text-white/70">
            {t("Nessun prodotto da riordinare.", "No products to reorder.")}
          </div>
        )}
        {(reordering ? reorderLoading : loadingList) && (
          Array.from({ length: 6 }).map((_, i) => (
            <div key={`sk-${i}`} className="rounded-3xl overflow-hidden bg-slate-900 ring-1 ring-white/10 animate-pulse">
              <div className="aspect-[4/3] bg-slate-800/70" />
              <div className="p-4 space-y-2">
                <div className="h-4 bg-slate-800 rounded" />
                <div className="h-3 bg-slate-800/80 rounded w-2/3" />
                <div className="h-3 bg-slate-800/80 rounded w-1/2" />
              </div>
            </div>
          ))
        )}
        {Array.isArray(displayList) && !(reordering ? reorderLoading : loadingList) && displayList.map((p, position) => {
          const idx = Math.max(0, p.mainImageIndex | 0);
          const fallbackIdx = Math.min(idx, Math.max(0, (p.imageCount || 1) - 1));
          const versionTag = p.imageVersion
            ? `?v=${encodeURIComponent(`${p.imageVersion}-${fallbackIdx}`)}`
            : "";
      const fallbackThumb =
        p.imageCount > 0
          ? `/api/products/${p.id}/thumb/${fallbackIdx}.jpg${versionTag}`
          : "";
      const main = absoluteApiUrl(p.mainImageThumbAbsoluteUrl || p.mainImageThumbUrl || fallbackThumb);
          const showDims = p.showDimensions !== false;
          const dims = showDims ? [
            p.widthCm ? `${p.widthCm}` : null,
            p.heightCm ? `${p.heightCm}` : null,
            p.depthCm ? `${p.depthCm}` : null,
          ].filter(Boolean) : [];
          const isHidden = !!p.hidden;
          const artworkStatusOverlayLabel = {
            sold: t("VENDUTO", "SOLD"),
            gifted: t("REGALATO", "GIFTED"),
            personal_collection: t("COLLEZIONE PERSONALE", "PERSONAL COLLECTION"),
          }[p.artworkStatus] || null;
          const statusOverlayLabel = isHidden
            ? t("NASCOSTO", "HIDDEN")
            : artworkStatusOverlayLabel;
          const showUnclassifiedBadge = Boolean(
            !isHidden &&
            p.artworkStatus &&
            p.artworkStatus !== "for_sale" &&
            !artworkStatusOverlayLabel
          );
          return (
            <div
              key={p.id}
              className={[
                "rounded-3xl overflow-hidden bg-slate-900 ring-1 ring-white/10",
                reordering ? "ring-indigo-400/40" : ""
              ].filter(Boolean).join(" ")}
            >
              <div className="aspect-[4/3] bg-black/30 relative">
                {main ? (
                  <img
                    src={main}
                    alt={p.title}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="w-full h-full grid place-items-center text-white/40">
                    {t("Nessuna immagine", "No image")}
                  </div>
                )}
                {reordering && (
                  <div className="absolute z-10 top-2 left-2 px-2 py-1 rounded-full bg-black/60 text-xs text-white">
                    #{position + 1}
                  </div>
                )}
                {statusOverlayLabel && (
                  <div className="absolute inset-0 z-0 bg-black/60 grid place-items-center">
                    <span className="px-3 py-1 rounded-xl bg-white/10 ring-1 ring-white/20 text-white text-center">
                      {statusOverlayLabel}
                    </span>
                  </div>
                )}
                {showUnclassifiedBadge && (
                  <div className="absolute bottom-2 right-2">
                    <span className="px-2 py-1 rounded-lg bg-black/65 ring-1 ring-white/20 text-white text-xs">
                      {t("NON CLASSIFICATO", "UNCLASSIFIED")}
                    </span>
                  </div>
                )}
              </div>
              <div className="p-4">
                <div className="font-medium">{p.title || t("Senza titolo", "Untitled")}</div>
                {p.subtitle && (
                  <div className="mt-0.5 text-sm text-white/70 line-clamp-1">
                    {p.subtitle}
                  </div>
                )}
                <div className="text-sm text-white/70 mt-1">
                  {Number(p.priceSats || 0).toLocaleString("en-US")} sats
                </div>
                <div className="text-xs text-white/60 mt-1">
                  {p.isUnique ? t("Pezzo unico", "Unique item") : (
                    Number.isFinite(p.quantityAvailable)
                      ? t(`Disponibili: ${p.quantityAvailable}`, `Available: ${p.quantityAvailable}`)
                      : t("Quantità illimitata", "Unlimited quantity")
                  )}
                </div>
                {isHidden && (
                  <div className="text-xs text-amber-400 mt-1">
                    {t("Nascosto dal sito", "Hidden from site")}
                  </div>
                )}
                {showDims && dims.length > 0 && (
                  <div className="text-xs text-white/60 mt-1">
                    {t("Dimensioni", "Dimensions")}: {dims.join(" × ")} cm
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {reordering ? (
                    <>
                      <button
                        type="button"
                        className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10 text-white disabled:opacity-50"
                        onClick={() => moveProductTo(p.id, 0)}
                        disabled={savingOrder || position === 0}
                      >
                        {t("In cima", "To top")}
                      </button>
                      <button
                        type="button"
                        className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10 text-white disabled:opacity-50"
                        onClick={() => moveProduct(p.id, -1)}
                        disabled={savingOrder || position === 0}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10 text-white disabled:opacity-50"
                        onClick={() => moveProduct(p.id, 1)}
                        disabled={savingOrder || position === totalDisplay - 1}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10 text-white disabled:opacity-50"
                        onClick={() => moveProductTo(p.id, totalDisplay - 1)}
                        disabled={savingOrder || position === totalDisplay - 1}
                      >
                        {t("In fondo", "To bottom")}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10"
                        onClick={async () => {
                          const detail = await fetchProductDetail(p.id);
                          setEditing(detail);
                        }}
                      >
                        {t("Modifica", "Edit")}
                      </button>
                      <AsyncButton onClick={async () => {
                        const { title, subtitle, description, longDescription, descriptionTranslations, subtitleTranslations, images, thumbs, zoom, priceSats,
                          widthCm, heightCm, depthCm, showDimensions, mainImageIndex } = await fetchProductDetail(p.id);
                        setEditing({ title: title + t(" (copia)", " (copy)"), subtitle, description,
                          longDescription, descriptionTranslations, subtitleTranslations, thumbs, zoom, images:images.map((v,i)=>zoom?.[i] ? "zoom:"+zoom[i].id : v), priceSats, widthCm, heightCm, depthCm, mainImageIndex,
                          showDimensions, hidden:true, available:true, artworkStatus:"for_sale",
                          isUnique:true, quantityAvailable:1 });
                      }}>{t("Duplica","Duplicate")}</AsyncButton>
                      <AsyncButton
                        onClick={() => removeProduct(p.id)}
                        busyText={t("Elimino...", "Deleting...")}
                      >
                        {t("Elimina", "Delete")}
                      </AsyncButton>
                      <AsyncButton
                        onClick={() => toggleAvailable(p)}
                        busyText={p.available ? t("Disattivo la vendita...", "Disabling sale...") : t("Riattivo la vendita...", "Enabling sale...")}
                      >
                        {p.available ? t("Disattiva vendita", "Disable sale") : t("Attiva vendita", "Enable sale")}
                      </AsyncButton>
                      <AsyncButton
                        onClick={() => toggleHidden(p)}
                        busyText={p.hidden ? t("Mostro...", "Showing...") : t("Nascondo...", "Hiding...")}
                      >
                        {p.hidden ? t("Mostra sul sito", "Show on site") : t("Nascondi", "Hide")}
                      </AsyncButton>
                      <AsyncButton
                        className="nostr-trigger"
                        busyText={t("Apro Nostr…", "Opening Nostr…")}
                        onClick={async () => {
                          const detail = await fetchProductDetail(p.id);
                          setTeaserEditing(detail);
                        }}
                      >
                        NOSTR
                      </AsyncButton>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pagination controls */}
      {!reordering && totalPages > 1 && (
        <div className="mt-6 flex items-center gap-3">
          <button
            className="px-3 py-2 rounded-xl bg-slate-900 ring-1 ring-white/10 disabled:opacity-50"
            disabled={page <= 1}
            onClick={() => { const np = Math.max(1, page - 1); refresh(np); }}
          >
            ← {t("Precedente", "Prev")}
          </button>
          <div className="text-white/70 text-sm">
            {t("Pagina", "Page")} {page} / {totalPages}
          </div>
          <button
            className="px-3 py-2 rounded-xl bg-slate-900 ring-1 ring-white/10 disabled:opacity-50"
            disabled={page >= totalPages}
            onClick={() => { const np = Math.min(totalPages, page + 1); refresh(np); }}
          >
            {t("Successiva", "Next")} →
          </button>
        </div>
      )}

      {editing && (
        <Editor
          initial={editing}
          shippingZones={shippingPresetZones}
          secondaryLanguage={secondaryLanguage}
          previewSettings={previewSettings}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            refresh();
          }}
        />
      )}
      {teaserEditing && (
        <TeaserModal
          initial={teaserEditing}
          onClose={() => {
            setTeaserEditing(null);
            refresh(page);
          }}
        />
      )}
    </>
  );
}

function Editor({ initial, shippingZones = [], secondaryLanguage, previewSettings, onClose, onSaved }) {
  const maxPhotos = 5;
  const { t } = useAdminI18n();

  const [title, setTitle] = useState(initial.title || "");
  const [subtitle, setSubtitle] = useState(initial.subtitle || "");
  const [fixedPrice, setPriceSats] = useState(initial.priceSats || 0);
  const [artworkStatus, setArtworkStatus] = useState(initial.artworkStatus || "for_sale");
  const [isUnique, setIsUnique] = useState(initial.isUnique !== false);
  const [quantityAvailable, setQuantityAvailable] = useState(
    initial.isUnique === false
      ? (initial.quantityAvailable ?? "")
      : 1
  );

  // breve = "description" (preview legacy); lunga = "longDescription"
  const [longDescription, setLongDescription] = useState(
    initial.longDescription || initial.description || ""
  );
  const [translations, setTranslations] = useState(() => ({ ...initial.descriptionTranslations }));
  const [subtitleTranslations, setSubtitleTranslations] = useState(() => ({ ...initial.subtitleTranslations }));

  const [images, setImages] = useState(() => mapInitialImagesForPayload(initial));
  const [thumbs, setThumbs] = useState(() => mapInitialThumbs(initial)); // local previews only
  const [mainImageIndex, setMainImageIndex] = useState(
    Number.isInteger(initial.mainImageIndex) ? initial.mainImageIndex : 0
  );
  const [available, setAvailable] = useState(initial.available ?? true);
  const [hidden, setHidden] = useState(initial.hidden ?? false);

  // Dimensioni
  const [widthCm, setWidthCm] = useState(
    initial.widthCm === 0 ? 0 : initial.widthCm || ""
  );
  const [heightCm, setHeightCm] = useState(
    initial.heightCm === 0 ? 0 : initial.heightCm || ""
  );
  const [depthCm, setDepthCm] = useState(
    initial.depthCm === 0 ? 0 : initial.depthCm || ""
  );
  const [showDimensions, setShowDimensions] = useState(initial.showDimensions !== false);

  // Shipping zone overrides
  const [zoneOverrides, setZoneOverrides] = useState(() => makeInitialZoneOverrideState(initial));
  const [formErrors, setFormErrors] = useState({});
  const [formMessage, setFormMessage] = useState("");
  const [formError, setFormError] = useState("");
  const [previewOnMobile, setPreviewOnMobile] = useState(false);
  const shippingDetails = useRef(null);
  const bilingual = !!secondaryLanguage && secondaryLanguage !== "en";

  const canConvert = artworkStatus === "for_sale" && available && !hidden && (isUnique || Number(quantityAvailable)>0);
  const valuation = useValuation(initial,widthCm,heightCm,fixedPrice,canConvert);
  const priceSats = valuation.price;
  const isNew = !initial.id;
  useEffect(() => {
    setArtworkStatus(initial.artworkStatus || "for_sale");
    setHidden(initial.hidden ?? false);
    setShowDimensions(initial.showDimensions !== false);
    setZoneOverrides(makeInitialZoneOverrideState(initial));
    setIsUnique(initial.isUnique !== false);
    setQuantityAvailable(initial.isUnique === false ? (initial.quantityAvailable ?? "") : 1);
  }, [initial]);

  const parseNonNegative = (raw, allowEmpty = true) => {
    if (allowEmpty && (raw === "" || raw === null || raw === undefined)) return 0;
    const num = Number(raw);
    return Number.isFinite(num) && num >= 0 ? num : null;
  };

  function validate() {
    const errors = {
      override: {}
    };
    let hasErrors = false;

    if (!title.trim()) {
      errors.title = t("Inserisci un titolo.", "Enter a title.");
      hasErrors = true;
    }
    const priceNum = Number(priceSats);
    if (valuation.invalid || !Number.isSafeInteger(priceNum) || priceNum <= 0) {
      errors.priceSats = t("Prezzo non valido. Usa sats maggiori di 0.", "Invalid price. Use sats greater than 0.");
      hasErrors = true;
    }
    if (!images.length) {
      errors.images = t("Aggiungi almeno una foto.", "Add at least one photo.");
      hasErrors = true;
    }

    Object.entries(zoneOverrides || {}).forEach(([zoneId, raw]) => {
      if (raw === "" || raw === null || raw === undefined) return;
      const parsed = parseNonNegative(raw, false);
      if (parsed === null) {
        errors.override[zoneId] = t("Prezzo non valido.", "Invalid price.");
        hasErrors = true;
      }
    });

    setFormErrors(errors);
    return { hasErrors, errors };
  }

  const [upload, setUpload] = useState("");
  const [reports,setReports] = useState(() => (initial?.zoom || []).flatMap((info,i) =>
    info ? [{...info,token:initial.id ? makeKeepToken(i) : "zoom:"+info.id}] : []));
  async function addFiles(e) {
    const files = Array.from(e.target.files || []).slice(0,maxPhotos-images.length);
    e.target.value = "";
    setFormError("");
    for (const f of files) {
      try {
        if (!f.size || f.size>32*1024*1024) throw new Error("size");
        setUpload("0%");
        const {data} = await api.post("/admin/artwork",f,{
          headers:{"Content-Type":"application/octet-stream"},
          onUploadProgress:({loaded})=>setUpload(loaded>=f.size
            ? t("Elaborazione Deep Zoom…","Generating Deep Zoom…")
            : Math.floor(100*loaded/f.size)+"%")
        });
        setImages(v=>[...v,data.token]);
        setThumbs(v=>[...v,data.thumbnail]);
        setReports(v=>[...v,{...data,thumbnail:undefined,input:f.size}]);
      } catch(err) {
        setFormError(err.response?.status===429 ? t("Server occupato, riprova.","Server busy, retry.")
          : err.response?.status===507 ? t("Spazio insufficiente.","Insufficient space.")
          : t("Foto non caricata. Verifica formato e limiti.","Upload failed. Check format and limits."));
        break;
      } finally { setUpload(""); }
    }
  }

  function movePhoto(i,j) {
    const swap = list => { const next=list.slice(); [next[i],next[j]]=[next[j],next[i]]; return next; };
    setImages(swap); setThumbs(swap);
    setMainImageIndex(k=>k===i?j:k===j?i:k);
  }

  function removeImage(i) {
    setImages((arr) => {
      const next = arr.filter((_, idx) => idx !== i);
      // riposiziona l'indice principale se necessario
      if (i === mainImageIndex) {
        setMainImageIndex(0);
      } else if (i < mainImageIndex) {
        setMainImageIndex(Math.max(0, mainImageIndex - 1));
      }
      return next;
    });
    setThumbs((arr) => arr.filter((_, idx) => idx !== i));
  }
  const presetZones = Array.isArray(shippingZones) ? shippingZones : [];
  const handleOverrideChange = (zoneId, value) => {
    setZoneOverrides((prev) => {
      if (!zoneId) return prev;
      if (value === "" || value === null) {
        if (!Object.prototype.hasOwnProperty.call(prev, zoneId)) return prev;
        const next = { ...prev };
        delete next[zoneId];
        return next;
      }
      return { ...prev, [zoneId]: value };
    });
    setFormErrors((prev) => ({
      ...prev,
      override: { ...(prev.override || {}), [zoneId]: "" }
    }));
  };
  const clearOverride = (zoneId) => {
    setZoneOverrides((prev) => {
      if (!zoneId || !Object.prototype.hasOwnProperty.call(prev, zoneId)) return prev;
      const next = { ...prev };
      delete next[zoneId];
      return next;
    });
  };
  async function save() {
    if (upload) return;
    setFormMessage("");
    setFormError("");
    const { hasErrors, errors } = validate();
    const imagePayload = sanitizeImagePayload(images);
    if (hasErrors || imagePayload.length === 0) {
      setPreviewOnMobile(false);
      if (Object.keys(errors.override).length && shippingDetails.current) shippingDetails.current.open = true;
      if (!imagePayload.length) {
        setFormErrors((prev) => ({ ...prev, images: t("Aggiungi almeno una foto.", "Add at least one photo.") }));
      }
      setFormError(t("Correggi i campi evidenziati prima di salvare.", "Fix the highlighted fields before saving."));
      return;
    }

    const payload = {
      title: title.trim(),
      subtitle: subtitle.trim(),
      longDescription: longDescription,
      descriptionTranslations: translations,
      subtitleTranslations,
      priceSats: Number(priceSats),
      valuation:valuation.payload,
      artworkStatus,
      isUnique: !!isUnique,
      quantityAvailable: (() => {
        if (isUnique) return 1;
        if (quantityAvailable === "" || quantityAvailable === null || quantityAvailable === undefined) return null;
        const num = Number(quantityAvailable);
        return Number.isFinite(num) && num >= 0 ? Math.floor(num) : null;
      })(),
      images: imagePayload, // thumbs are not sent; server generates thumbnails on demand
      mainImageIndex: Math.min(
        Math.max(0, Number(mainImageIndex) | 0),
        Math.max(0, imagePayload.length - 1)
      ),
      available: !!available,
      hidden: !!hidden,
      widthCm: toNumOrNull(widthCm),
      heightCm: toNumOrNull(heightCm),
      depthCm: toNumOrNull(depthCm),
      showDimensions: !!showDimensions,
      ...(previewSettings?.shippingAutomatic?{}:{shippingZoneOverrides:buildZoneOverridePayload(zoneOverrides)}),
    };

    try {
      if (isNew) await api.post("/admin/products", payload);
      else await api.put(`/admin/products/${initial.id}`, payload);
    } catch (e) {
      setFormError(e.response?.status === 409 ?
        t("Prezzo o disponibilità cambiati. Riapri la scheda e verifica la quotazione.","Price or availability changed. Reopen the editor and check the quote.") :
        t("Salvataggio non riuscito. Verifica i campi.","Could not save. Check the fields."));
      return;
    }
    setFormMessage(isNew ? t("Prodotto creato.", "Product created.") : t("Salvato.", "Saved."));
    setFormError("");
    setFormErrors({});
    onSaved();
  }

  return (
    <div className="artwork-editor-overlay" role="dialog" aria-modal="true" aria-labelledby="artwork-editor-heading">
      {/* backdrop */}
      <div className="artwork-editor-backdrop" onClick={onClose} />
      {/* container */}
      <div className="artwork-editor-container">
        {/* card */}
        <div className="artwork-editor-dialog">
          <header className="artwork-editor-header">
            <div className="artwork-editor-heading">
              <span className="artwork-editor-kicker">{t("Catalogo / Atelier", "Catalogue / Atelier")}</span>
              <h2 id="artwork-editor-heading">{isNew ? t("Aggiungi prodotto", "Add product") : t("Modifica prodotto", "Edit product")}</h2>
            </div>
            <button type="button" className="artwork-editor-close" onClick={onClose} aria-label={t("Chiudi modale", "Close modal")}>×</button>
          </header>
          <div className="artwork-editor-scroll">
          {formError ? (
            <div className="mb-3 rounded-2xl bg-rose-950/40 ring-1 ring-rose-400/40 text-sm text-rose-100 p-3">
              {formError}
            </div>
          ) : null}
          {formMessage ? (
            <div className="mb-3 rounded-2xl bg-emerald-950/40 ring-1 ring-emerald-400/40 text-sm text-emerald-100 p-3">
              {formMessage}
            </div>
          ) : null}

          <button type="button" className="artwork-draft-mobile-toggle desk-secondary" aria-pressed={previewOnMobile}
            onClick={() => setPreviewOnMobile(!previewOnMobile)}>{previewOnMobile ? t("Torna ai campi", "Back to editing") : t("Mostra anteprima", "Show preview")}</button>
          <div className={"artwork-editor-workspace" + (previewOnMobile ? " showing-preview" : "")}>
          <div className="artwork-editor-fields">
            <section className="artwork-editor-section artwork-editor-copy">
              <h3>{t("Opera e testi", "Artwork and text")}</h3>
              <div className="artwork-editor-section-grid">
            <div>
              <label htmlFor="artwork-title" className="block text-sm text-white/70 mb-1">{t("Titolo", "Title")}</label>
              <input id="artwork-title"
                className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setFormErrors((prev) => ({ ...prev, title: "" }));
                }}
                placeholder={t("Es. Tramonto sul mare", "e.g. Sunset on the sea")}
              />
              {formErrors.title ? (
                <div className="text-xs text-amber-300 mt-1">{formErrors.title}</div>
              ) : null}
            </div>

            <div className="md:col-span-2">
              <label className="block text-sm text-white/70 mb-1">
                {bilingual ? t("Sottotitolo — English (EN)", "Subtitle — English (EN)") : t("Sottotitolo", "Subtitle")}
              </label>
              <input
                className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
                aria-label={bilingual ? t("Sottotitolo inglese", "English subtitle") : t("Sottotitolo", "Subtitle")}
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder={t("Breve frase di anteprima", "Short preview sentence")}
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-sm text-white/70 mb-1">
                {bilingual ? t("Descrizione lunga — English (EN)", "Long description — English (EN)") : t("Descrizione lunga", "Long description")}
              </label>
              <textarea
                rows={5}
                className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
                aria-label={bilingual ? t("Descrizione inglese", "English description") : t("Descrizione lunga", "Long description")}
                value={longDescription}
                onChange={(e) => setLongDescription(e.target.value)}
                placeholder={t("Dettagli completi del prodotto", "Full details about the product")}
              />
            </div>

            {bilingual && (
              <div className="md:col-span-2">
                <label className="block text-sm text-white/70 mb-1" htmlFor="artwork-secondary-subtitle">
                  {t("Sottotitolo", "Subtitle")} — {languages[secondaryLanguage] || secondaryLanguage.toUpperCase()} ({secondaryLanguage.toUpperCase()})
                </label>
                <input id="artwork-secondary-subtitle" maxLength={64000} className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
                  value={subtitleTranslations[secondaryLanguage] || ""}
                  onChange={event => setSubtitleTranslations(prev => ({ ...prev, [secondaryLanguage]: event.target.value }))} />
                <p className="text-xs text-white/60 mt-1">{t("Se lasci vuoto, viene mostrato il sottotitolo inglese.", "Leave blank to display the English subtitle.")}</p>
                <label className="block text-sm text-white/70 mb-1" htmlFor="artwork-secondary-description">
                  {t("Descrizione lunga", "Long description")} — {languages[secondaryLanguage] || secondaryLanguage.toUpperCase()} ({secondaryLanguage.toUpperCase()})
                </label>
                <textarea id="artwork-secondary-description" rows={5} maxLength={64000}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
                  value={translations[secondaryLanguage] || ""}
                  onChange={event => setTranslations(prev => ({ ...prev, [secondaryLanguage]: event.target.value }))}
                />
                <p className="text-xs text-white/60 mt-1">{t("Se lasci vuoto, viene mostrata la descrizione inglese.", "Leave blank to display the English description.")}</p>
              </div>
            )}

              </div>
            </section>
            <section className="artwork-editor-section ">
              <h3>{t("Immagini", "Images")}</h3>
              <div className="artwork-editor-section-grid">
            {/* Foto */}
            <div className="md:col-span-2">
              <div className="artwork-editor-photo-header">
                <div>
                  <div className="text-sm text-white/70">
                    {t("Foto", "Photos")} ({images.length}/{maxPhotos})
                  </div>
                  <div className="text-xs text-white/60">
                    {t("Seleziona l'immagine principale tra le miniature.", "Select the main image from the thumbnails.")}
                  </div>
                </div>
                <label className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10 cursor-pointer">
                  {t("+ Aggiungi foto", "+ Add photos")}
                  <input
                    type="file"
                    disabled={!!upload || images.length>=maxPhotos}
                    accept="image/jpeg,image/png,image/webp,image/tiff"
                    multiple
                    className="hidden"
                    onChange={addFiles}
                  />
                </label>
              </div>
              <div role="status" className="text-xs my-2">
                {upload || "JPEG · PNG · WebP · TIFF · 32 MiB · 80 MP"}
                {reports.filter(x=>images.includes(x.token)).map(x=><p key={x.token}>
                  {x.width} × {x.height} · {x.input ? (x.input/1048576).toFixed(2)+" → " : ""}{(x.bytes/1048576).toFixed(2)} MiB · {x.tileCount} {t("tasselli","tiles")}
                </p>)}
              </div>
              {formErrors.images ? (
                <div className="text-xs text-amber-300 mb-2">{formErrors.images}</div>
              ) : null}

              {images.length === 0 ? (
                <div className="h-40 grid place-items-center rounded-2xl bg-slate-950 ring-1 ring-white/10 text-white/40">
                  {t("Nessuna foto", "No photos yet")}
                </div>
              ) : (
                <div className="artwork-editor-photo-grid">
                  {images.map((src, i) => (
                    <div
                      key={i}
                      className={`relative rounded-2xl overflow-hidden ring-2 ${
                        i === mainImageIndex ? "ring-indigo-400" : "ring-white/10"
                      }`}
                    >
                      <img src={thumbs[i] || src} className="artwork-editor-thumbnail" alt={t("Foto opera", "Artwork photo") + " " + (i + 1)} />
                      <div className="artwork-editor-photo-actions" style={{flexWrap:"wrap"}}>
                        {i>0 && <button type="button" aria-label={t("Sposta prima","Move earlier")} onClick={()=>movePhoto(i,i-1)}>←</button>}
                        {i+1<images.length && <button type="button" aria-label={t("Sposta dopo","Move later")} onClick={()=>movePhoto(i,i+1)}>→</button>}
                        <button
                          className={`px-2 py-1 rounded-lg text-xs ${
                            i === mainImageIndex
                              ? "bg-indigo-500"
                              : "bg-slate-900 ring-1 ring-white/20"
                          }`}
                          onClick={() => setMainImageIndex(i)}
                          title={t("Imposta come principale", "Set as main image")}
                        >
                          {i === mainImageIndex ? t("Principale", "Main") : t("Imposta principale", "Set main")}
                        </button>
                        <button
                          className="px-2 py-1 rounded-lg text-xs bg-slate-900 ring-1 ring-white/20"
                          onClick={() => removeImage(i)}
                        >
                          {t("Elimina", "Delete")}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

              </div>
            </section>
            <section className="artwork-editor-section artwork-editor-measurements">
              <h3>{t("Dimensioni", "Dimensions")}</h3>
              <div className="artwork-editor-section-grid">
            {/* Dimensioni */}
            <div className="md:col-span-2">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={showDimensions}
                  onChange={(e) => setShowDimensions(e.target.checked)}
                />
                <span>{t("Mostra le dimensioni nella pagina prodotto", "Show dimensions on product page")}</span>
              </label>
              <div className="text-xs text-white/60 mt-1">
                {t(
                  "Disattiva se le misure non servono o vuoi nasconderle.",
                  "Disable if measurements are irrelevant or you want to hide them."
                )}
              </div>
            </div>
            <div>
              <label htmlFor="artwork-width" className="block text-sm text-white/70 mb-1">{t("Larghezza (cm)", "Width (cm)")}</label>
              <input id="artwork-width"
                type="number"
                min={0}
                step="1"
                className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
                value={widthCm}
                onChange={(e) => setWidthCm(e.target.value)}
                placeholder={t("Es. 40", "e.g. 40")}
              />
            </div>
            <div>
              <label htmlFor="artwork-height" className="block text-sm text-white/70 mb-1">{t("Altezza (cm)", "Height (cm)")}</label>
              <input id="artwork-height"
                type="number"
                min={0}
                step="1"
                className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                placeholder={t("Es. 30", "e.g. 30")}
              />
            </div>
            <div>
              <label htmlFor="artwork-depth" className="block text-sm text-white/70 mb-1">{t("Profondità (cm)", "Depth (cm)")}</label>
              <input id="artwork-depth"
                type="number"
                min={0}
                step="1"
                className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
                value={depthCm}
                onChange={(e) => setDepthCm(e.target.value)}
                placeholder={t("Es. 2", "e.g. 2")}
              />
            </div>

              </div>
            </section>
            <section className="artwork-editor-section ">
              <h3>{t("Vendita e visibilità", "Sale and visibility")}</h3>
              <ProductValuation model={valuation} setFixed={setPriceSats} available={canConvert}/>
              <div className="artwork-editor-section-grid">
            <div>
              <label htmlFor="artwork-price" className="block text-sm text-white/70 mb-1">{t("Prezzo (sats)", "Price (sats)")}</label>
              <input id="artwork-price"
                type="number"
                min={0}
                step={1}
                className={`w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ${
                  formErrors.priceSats ? "ring-rose-400/70 bg-rose-950/20" : "ring-white/10"
                }`}
                value={priceSats ?? ""}
                readOnly={!!valuation.payload && valuation.payload.mode!=="fixed"}
                onChange={(e) => {
                  setPriceSats(e.target.value);
                  setFormErrors((prev) => ({ ...prev, priceSats: "" }));
                }}
                placeholder={t("Es. 120000", "e.g. 120000")}
              />
              {formErrors.priceSats ? (
                <div className="text-xs text-amber-300 mt-1">{formErrors.priceSats}</div>
              ) : null}
            </div>

            <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10">
                <input
                  type="checkbox"
                  checked={isUnique}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsUnique(checked);
                    if (checked) setQuantityAvailable(1);
                  }}
                />
                <div>
                  <div className="font-medium">{t("Pezzo unico", "Unique item")}</div>
                  <div className="text-xs text-white/60">
                    {t("Se abilitato, quantità massima 1.", "If enabled, maximum quantity is 1.")}
                  </div>
                </div>
              </label>
              <div>
                <label htmlFor="artwork-quantity" className="block text-sm text-white/70 mb-1">
                  {t("Quantità disponibile", "Available quantity")}
                </label>
                <input id="artwork-quantity"
                  type="number"
                  min={0}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10 disabled:opacity-60"
                  value={isUnique ? 1 : quantityAvailable}
                  onChange={(e) => setQuantityAvailable(e.target.value)}
                  disabled={isUnique}
                  placeholder={t("Lascia vuoto per illimitato", "Leave blank for unlimited")}
                />
                <div className="text-xs text-white/60 mt-1">
                  {t("Lascia vuoto per illimitato. Usa 0 per esaurito.", "Leave blank for unlimited. Use 0 if out of stock.")}
                </div>
              </div>
            </div>

            {/* Stato dell'opera */}
            <div className="md:col-span-2">
              <label htmlFor="artwork-status" className="block text-sm text-white/70 mb-1">
                {t("Stato dell'opera", "Artwork status")}
              </label>
              <select id="artwork-status"
                className="w-full px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10"
                value={artworkStatus}
                onChange={(e) => setArtworkStatus(e.target.value)}
              >
                <option value="for_sale">FOR SALE</option>
                <option value="sold">SOLD</option>
                <option value="gifted">GIFTED</option>
                <option value="personal_collection">PERSONAL COLLECTION</option>
                <option value="unclassified">UNCLASSIFIED</option>
              </select>
            </div>

            {/* Disponibilità */}
            <div className="md:col-span-2">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={available}
                  onChange={(e) => setAvailable(e.target.checked)}
                />
                <span>{t("Disponibile", "Available")}</span>
              </label>
            </div>
            <div className="md:col-span-2">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={hidden}
                  onChange={(e) => setHidden(e.target.checked)}
                />
                <span>{t("Nascondi dal sito (non visibile al pubblico)", "Hide from site (not visible publicly)")}</span>
              </label>
            </div>
              </div>
            </section>
            {/* Spedizione sats */}
            <details ref={shippingDetails} className="artwork-editor-shipping">
              <summary>
                <span>{t("Spedizione", "Shipping")}</span>
                <span className="artwork-shipping-count">{Object.keys(zoneOverrides || {}).length > 0
                  ? t("Tariffe personalizzate", "Custom rates") : t("Tariffe predefinite", "Default rates")}</span>
              </summary>
              <div className="artwork-shipping-body space-y-3">
              <div className="text-sm text-white/70">
                {t(
                  "I prezzi di spedizione arrivano dalle impostazioni (domestico/continenti/override). Lascia vuoto per usare il preset oppure inserisci un valore per sovrascrivere questo prodotto.",
                  "Shipping prices come from Settings (domestic/continents/overrides). Leave empty to use the preset or enter a value to override this listing."
                )}
              </div>
              {previewSettings?.shippingAutomatic ? <p>{t("Le tariffe in valuta si modificano in Preferenze → Tariffe di spedizione, anche per questa opera.","Edit reference-currency rates in Preferences → Shipping rates, including this work.")}</p> : presetZones.length === 0 ? (
                <div className="text-xs text-white/60">
                  {t("Nessun preset definito. Configura le zone in Impostazioni.", "No presets defined. Configure zones in Settings.")}
                </div>
              ) : (
                <div className="space-y-3">
                  {presetZones.map((zone, idx) => {
                    const zoneId = zone?.id || `zone-${idx}`;
                    const hasOverride = Object.prototype.hasOwnProperty.call(zoneOverrides, zoneId);
                    const overrideValue = hasOverride ? zoneOverrides[zoneId] : "";
                    const defaultPrice = Math.max(0, Number(zone?.priceSats || 0));
                    return (
                      <div key={zoneId} className="rounded-2xl bg-slate-950 ring-1 ring-white/10 p-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                        <div className="flex-1">
                          <div className="font-semibold">{zone?.name || `Zone ${idx + 1}`}</div>
                        </div>
                        <div className="text-xs text-white/60">
                          {t("Preset", "Preset")}: {defaultPrice} sats
                        </div>
                      </div>
                      <div className="grid sm:grid-cols-[minmax(0,1fr)_auto] gap-3 items-end">
                        <div>
                          <label htmlFor={`artwork-shipping-${zoneId}`} className="block text-xs text-white/60 mb-1">{t("Override (sats)", "Override (sats)")}</label>
                          <input id={`artwork-shipping-${zoneId}`}
                            type="number"
                            min={0}
                            step="1"
                            className={`w-full px-3 py-2 rounded-xl bg-slate-950 ring-1 ${
                              formErrors.override?.[zoneId]
                                ? "ring-rose-400/70 bg-rose-950/20"
                                : "ring-white/10"
                            }`}
                            value={overrideValue}
                            onChange={(e) => handleOverrideChange(zoneId, e.target.value)}
                            placeholder={String(defaultPrice)}
                          />
                          <div className="text-[11px] text-white/40 mt-1">
                            {t("Imposta 0 per spedizione gratuita su questa zona.", "Set 0 for free shipping in this zone.")}
                          </div>
                          {formErrors.override?.[zoneId] ? (
                            <div className="text-xs text-amber-300 mt-1">{formErrors.override[zoneId]}</div>
                          ) : null}
                        </div>
                        {hasOverride && (
                          <button
                            type="button"
                            className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10 h-[38px]"
                              onClick={() => clearOverride(zoneId)}
                            >
                              {t("Reimposta", "Reset")}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              </div>
            </details>


          </div>
          <ArtworkDraftPreview product={{ title, subtitle, longDescription, descriptionTranslations: translations,
            subtitleTranslations, priceSats, artworkStatus, available, hidden, widthCm, heightCm, depthCm, showDimensions }}
            image={thumbs[mainImageIndex] || ""} secondaryLanguage={secondaryLanguage} settings={previewSettings} />
          </div>
          </div>
          <footer className="artwork-editor-footer">
            <button
              className="px-4 py-3 rounded-2xl bg-slate-800 ring-1 ring-white/10"
              onClick={onClose}
            >
              {t("Annulla", "Cancel")}
            </button>
            <AsyncButton
              className="artwork-editor-save"
              disabled={!!upload} onClick={save}
              busyText={isNew ? t("Aggiungo...", "Adding...") : t("Salvo...", "Saving...")}
            >
              {isNew ? t("Aggiungi", "Add") : t("Salva", "Save")}
            </AsyncButton>
          </footer>
        </div>
      </div>
    </div>
  );
}

function TeaserModal({ initial, onClose }) {
  const { t } = useAdminI18n();
  const [teaser, setTeaser] = useState(() => makeInitialTeaserState(initial));
  const [teaserSaving, setTeaserSaving] = useState(false);
  const [teaserPublishing, setTeaserPublishing] = useState(false);
  const [teaserMessage, setTeaserMessage] = useState("");
  const [teaserError, setTeaserError] = useState("");

  useEffect(() => {
    setTeaser(makeInitialTeaserState(initial));
  }, [initial]);

  const updateTeaser = (patch) => {
    setTeaser((prev) => ({ ...prev, ...patch }));
    setTeaserMessage("");
    setTeaserError("");
  };

  const applyTeaserDefault = () => {
    const nextDefault = buildDefaultTeaserForInitial(initial, {
      ...teaser,
      defaultImageUrl: teaser.defaultImageUrl,
      imageUrl: teaser.imageUrl
    });
    const defaultImage = ensureImageUrlExt(teaser.defaultImageUrl || teaser.imageUrl || "");
    updateTeaser({
      content: nextDefault,
      defaultContent: nextDefault,
      imageUrl: defaultImage || ensureImageUrlExt(teaser.imageUrl)
    });
    setTeaserMessage(t("Testo suggerito applicato.", "Suggested text applied."));
  };

  async function saveTeaserConfig() {
    try {
      setTeaserSaving(true);
      setTeaserMessage("");
      setTeaserError("");
      const resp = await api.put(`/admin/products/${initial.id}/nostr/teaser`, {
        content: teaser.content,
        imageUrl: ensureImageUrlExt(teaser.imageUrl),
        relays: teaser.relays
      });
      const updated = resp.data?.nostr;
      if (updated) {
        setTeaser(makeInitialTeaserState({ ...initial, nostr: updated }));
      }
      setTeaserMessage(t("Teaser salvato.", "Teaser saved."));
    } catch (e) {
      const msg = e?.response?.data?.error || e?.message || t("Errore nel salvataggio del teaser.", "Error saving teaser.");
      setTeaserError(msg);
    } finally {
      setTeaserSaving(false);
    }
  }

  async function publishTeaser() {
    try {
      setTeaserPublishing(true);
      setTeaserMessage("");
      setTeaserError("");
      const resp = await api.post(`/admin/products/${initial.id}/nostr/teaser/publish`, {
        content: teaser.content,
        imageUrl: ensureImageUrlExt(teaser.imageUrl),
        relays: teaser.relays
      });
      const updated = resp.data?.nostr;
      if (updated) {
        setTeaser(makeInitialTeaserState({ ...initial, nostr: updated }));
      }
      const relayResults = resp.data?.relayResults || [];
      const okCount = relayResults.filter((r) => r?.ok).length;
      const totalRelays = relayResults.length || 0;
      setTeaserMessage(
        `${t("Teaser pubblicato", "Teaser published")}: ${okCount}/${totalRelays} ${t("relay OK", "relays OK")}`
      );
    } catch (e) {
      const msg = e?.response?.data?.error || e?.message || t("Errore durante la pubblicazione del teaser.", "Error while publishing teaser.");
      setTeaserError(msg);
    } finally {
      setTeaserPublishing(false);
    }
  }

  return (
    <div className="nostr-dialog fixed inset-0 z-50 overflow-y-auto" aria-labelledby="teaser-title" role="dialog" aria-modal="true">
      <div className="fixed inset-0 bg-black/60 z-0" onClick={onClose} />
      <div className="relative z-10 flex min-h-full items-start justify-center p-4 sm:p-6">
        <div className="nostr-sheet">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 id="teaser-title">{t("Teaser Nostr", "Nostr teaser")}</h2>
              <p className="text-sm text-white/60">
                {initial.title}
              </p>
            </div>
            <button
              className="px-3 py-2 rounded-2xl bg-slate-800 ring-1 ring-white/10"
              onClick={onClose}
            >
              {t("Chiudi", "Close")}
            </button>
          </div>

          <NostrTeaserPanel
            value={teaser}
            onChange={updateTeaser}
            onUseDefault={applyTeaserDefault}
            onSave={saveTeaserConfig}
            onPublish={publishTeaser}
            saving={teaserSaving}
            publishing={teaserPublishing}
            message={teaserMessage}
            error={teaserError}
          />
        </div>
      </div>
    </div>
  );
}

function NostrTeaserPanel({
  value,
  onChange,
  onUseDefault,
  onSave,
  onPublish,
  saving,
  publishing,
  message,
  error,
}) {
  const { t } = useAdminI18n();
  const lastPublished =
    value.lastPublishedAt ? new Date(value.lastPublishedAt).toLocaleString() : "";
  const ackList = Array.isArray(value.lastAck) ? value.lastAck : [];
  const successCount = ackList.filter((it) => it.ok).length;
  const relaysText = (value.relays || []).join("\n");
  const fallbackRelays = value.fallbackRelays || [];
  const fallbackRelaysText = fallbackRelays.join("\n");
  const imagePreview = ensureImageUrlExt(value.imageUrl || value.defaultImageUrl || "");
  const livePreview = buildTeaserPreview(value);

  return (
    <div className="nostr-compose space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="nostr-copy">{t("Testo della nota","Note text")}</label>
        <div className="flex-1" />
        <button
          type="button"
          className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/20 text-sm"
          onClick={onUseDefault}
        >
          {t("Usa testo suggerito", "Use suggested text")}
        </button>
      </div>

      <div className="grid gap-3">
        <textarea
          id="nostr-copy" rows={6}
          className="w-full px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10 text-sm"
          value={value.content}
          onChange={(e) => onChange({ content: e.target.value })}
          placeholder={t(
            "🎨 Titolo, breve frase\nPrezzo: 120000 sats\nLink prodotto\nHashtag",
            "🎨 Title, short line\nPrice: 120000 sats\nProduct link\nHashtags"
          )}
        />
        <div className="text-xs text-white/60">{t("Mantieni pochi paragrafi, ogni link su una riga.", "Keep a few short lines; put each link on its own line.")}</div>
      </div>

      <div>
        <div className="text-xs text-white/60 mb-1">{t("Anteprima nota", "Note preview")}</div>
        <div className="rounded-2xl bg-slate-900 ring-1 ring-white/10 p-3">
          <pre className="whitespace-pre-wrap text-sm text-white/80">
            {livePreview || t("(nessun contenuto)", "(no content)")}
          </pre>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <label className="block text-sm text-white/70 mb-1">{t("Immagine (URL diretto)", "Image (direct URL)")}</label>
          <input
            className="w-full px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10"
            value={value.imageUrl || ""}
            onChange={(e) => onChange({ imageUrl: e.target.value })}
            placeholder="https://…/image.jpg"
          />
          <div className="flex items-center gap-3 mt-2 text-xs text-white/60">
            <span>{t("Vuoto = usa l'immagine principale del prodotto.", "Leave empty to use the main product image.")}</span>
            {value.defaultImageUrl && (
              <button
                type="button"
                className="px-2 py-1 rounded-xl bg-slate-800 ring-1 ring-white/20"
                onClick={() => onChange({ imageUrl: value.defaultImageUrl })}
              >
                {t("Usa immagine catalogo", "Use catalog image")}
              </button>
            )}
          </div>
        </div>
        <div className="space-y-3">
          {imagePreview && (
            <div className="rounded-2xl bg-slate-900 ring-1 ring-white/10 h-36 w-full overflow-hidden">
              <img
                src={imagePreview}
                alt={t("Anteprima teaser", "Teaser preview")}
                className="w-full h-full object-contain"
                loading="lazy"
              />
            </div>
          )}
          <details className="nostr-relays">
            <summary>{t("Relay personalizzati", "Custom relays")}</summary>
            <textarea
              rows={3}
              className="w-full px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10"
              value={relaysText}
              onChange={(e) => onChange({ relays: splitRelaysInput(e.target.value) })}
              placeholder="wss://relay.example\nwss://altro.relay"
            />
            <div className="text-xs text-white/50 mt-1">
              {t("Lascia vuoto per usare i relay del negozio.", "Leave blank to use store relays.")}
            </div>
          </details>
        </div>
      </div>

      {import.meta.env.VITE_PREVIEW_MODE === "true" && <p className="text-sm">
        {t("Studio salva la bozza sul Mac. La pubblicazione è disattivata.","Studio saves this draft on your Mac. Publishing is disabled.")}
      </p>}
      <div className="nostr-actions flex flex-wrap items-center gap-3">
        <AsyncButton onClick={onSave} loading={saving} busyText={t("Salvo teaser", "Saving teaser")}>
          {t("Salva teaser", "Save teaser")}
        </AsyncButton>
        <AsyncButton
          disabled={import.meta.env.VITE_PREVIEW_MODE === "true"}
          onClick={onPublish}
          loading={publishing}
          busyText={t("Pubblico teaser…", "Publishing teaser…")}
          className="bg-indigo-500 hover:bg-indigo-400"
        >
          {t("Pubblica teaser", "Publish teaser")}
        </AsyncButton>
      </div>

      {(message || error) && (
        <div className="text-sm">
          {message && <div className="text-emerald-400">{message}</div>}
          {error && <div className="text-rose-400">{error}</div>}
        </div>
      )}

      <div className="rounded-2xl bg-slate-900/60 ring-1 ring-white/10 p-4 space-y-2">
        <div className="text-sm text-white/70 font-medium">
          {t("Ultima pubblicazione teaser", "Last teaser publish")}
        </div>
        <div className="text-xs text-white/50">
          {t("Stato", "Status")}: {ackList.length ? `${successCount} OK / ${ackList.length}` : t("mai pubblicato", "never published")}
        </div>
        {lastPublished && (
          <div className="text-xs text-white/50">{t("Data", "Date")}: {lastPublished}</div>
        )}
        {value.lastEventId && (
          <div className="text-xs text-white/50">
            Event ID:{" "}
            <span className="font-mono break-all text-white/70">{value.lastEventId}</span>
          </div>
        )}
        {ackList.length > 0 && (
          <ul className="mt-2 space-y-1 text-xs text-white/60">
            {ackList.map((ack) => (
              <li key={`${ack.relay}-${ack.ok ? "ok" : "err"}`}>
                {ack.ok ? "✅" : "⚠️"} {ack.relay}
                {!ack.ok && ack.error ? `, ${ack.error}` : ""}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function makeInitialTeaserState(initial) {
  const raw = initial?.nostr || {};
  const normalizedDefaultImage = ensureImageUrlExt(raw.defaultImageUrl || raw.imageUrl || "");
  const normalizedImage = ensureImageUrlExt(raw.imageUrl || normalizedDefaultImage || "");
  const defaultContent = raw.teaserDefaultContent || buildDefaultTeaserForInitial(initial, { ...raw, defaultImageUrl: normalizedDefaultImage, imageUrl: normalizedImage });
  return {
    content: raw.teaserContent || defaultContent || "",
    defaultContent,
    relays: Array.isArray(raw.relays) ? raw.relays.slice(0, 16) : [],
    fallbackRelays: Array.isArray(raw.fallbackRelays) ? raw.fallbackRelays : [],
    productUrl: raw.productUrl || "",
    defaultImageUrl: normalizedDefaultImage || "",
    lastEventId: raw.teaserLastEventId || "",
    lastPublishedAt: raw.teaserLastPublishedAt || 0,
    lastAck: Array.isArray(raw.teaserLastAck) ? raw.teaserLastAck : [],
    imageUrl: normalizedImage
  };
}

function buildDefaultTeaserForInitial(initial, raw = {}) {
  const lines = [];
  const title = initial?.title || "";
  const subtitle = initial?.subtitle || "";
  if (title) {
    lines.push(`🎨 ${title}${subtitle ? `, ${subtitle}` : ""}`);
    lines.push("");
  }
  const description = String(initial?.longDescription || initial?.description || "").trim();
  if (description) {
    lines.push(description);
    lines.push("");
  }
  const price = Math.max(0, Number(initial?.priceSats) || 0);
  if (price > 0) {
    lines.push(`Price: ${price.toLocaleString("en-US")} sats`);
    lines.push("");
  }
  if (raw.productUrl) {
    lines.push(`Available here 👉 ${raw.productUrl}`);
  }
  const hashtags = String(raw.teaserHashtags || raw.teaserDefaultHashtags || "").trim();
  if (hashtags) {
    if (lines.length && lines[lines.length - 1].trim() !== "") lines.push("");
    lines.push(hashtags);
  }
  let output = lines.join("\n");
  output = output.replace(/\n?Buy\/details:[^\n]*/gi, "");
  output = output.replace(/\n{3,}/g, "\n\n").trim();
  return output;
}

function ensureImageUrlExt(url, ext = "jpg") {
  const value = String(url || "").trim();
  if (!value) return "";
  if (!value.includes("/image/") && !value.includes("/thumb/")) return value;
  const [base, ...queryParts] = value.split("?");
  if (/\.(jpg|jpeg|png|webp|gif)$/i.test(base)) {
    return queryParts.length ? `${base}?${queryParts.join("?")}` : base;
  }
  const suffixed = `${base}.${ext}`;
  return queryParts.length ? `${suffixed}?${queryParts.join("?")}` : suffixed;
}

function buildTeaserPreview(value = {}) {
  const base = String(value.content || "").trim();
  const rawLines = base ? base.split(/\r?\n/) : [];
  const imageUrl = ensureImageUrlExt(value.imageUrl || value.defaultImageUrl || "");
  const bodyLines = rawLines.filter((line) => line.trim() !== imageUrl);
  const hasBody = bodyLines.some((line) => line.trim());
  const lines = [];

  if (imageUrl) {
    lines.push(imageUrl);
    if (hasBody) lines.push(""); // spacer after image when body exists
  }

  lines.push(...bodyLines);

  const productUrl = String(value.productUrl || "").trim();
  if (productUrl) {
    const productLine = `Available here 👉 ${productUrl}`;
    const hasProductLine = lines.some((line) => {
      const trimmed = line.trim();
      return trimmed === productLine || trimmed === productUrl;
    });
    if (!hasProductLine) {
      if (lines.length && lines[lines.length - 1].trim() !== "") lines.push("");
      lines.push(productLine);
    }
  }

  return lines.join("\n").trim();
}

function splitRelaysInput(text) {
  return String(text || "")
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 16);
}

function toNumOrNull(v) {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
