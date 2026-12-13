import { useSettings } from "../store/settings.jsx";
import { label } from "../store/atelier.js";
import ArtworkSearch from "../components/ArtworkSearch.jsx";
import { getArtworkShape } from "../artworkShape.js";
import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import ProductCard from "../components/ProductCard.jsx";
import ScrollReveal from "../components/ScrollReveal.jsx";
import api from "../services/api.js";
import { useStorefrontLanguage } from "../store/storefrontLanguage.jsx";

export default function Gallery() {
  const { language } = useStorefrontLanguage();
  const { settings } = useSettings();
  const a = settings?.atelier;
  const isItalian = language === "it";

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [catalogSection, setCatalogSection] = useState("available");
  const [showCatalogFilters, setShowCatalogFilters] = useState(false);
  const [priceSort, setPriceSort] = useState("default");
  const [shapeFilter, setShapeFilter] = useState("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const location = useLocation();
  useEffect(() => {
    if (new URLSearchParams(location.search).get("search") === "1") {
      setSearchOpen(true);
    }
  }, [location.key, location.search]);

  useEffect(() => {
    api.get("/products")
      .then((r) => {
        setProducts(Array.isArray(r.data) ? r.data : []);
        setLoadError(false);
      })
      .catch(() => {
        setProducts([]);
        setLoadError(true);
      })
      .finally(() => setLoading(false));
  }, []);

  const ordered = useMemo(
    () => products.filter((p) => p.artworkStatus !== "hidden"),
    [products]
  );

  const available = useMemo(
    () => ordered.filter(
      (p) => p.artworkStatus === "for_sale" && p.available
    ),
    [ordered]
  );

  const sold = useMemo(
    () => ordered.filter((p) => p.artworkStatus === "sold"),
    [ordered]
  );

  const archived = useMemo(
    () => ordered.filter(
      (p) => p.artworkStatus !== "for_sale" || !p.available
    ),
    [ordered]
  );

  const visibleWorks = useMemo(() => {
    let list = catalogSection === "available"
      ? available
      : catalogSection === "sold"
        ? sold
        : archived;

    if (catalogSection === "available" && a?.shapes !== false && shapeFilter !== "all") {
      list = list.filter((p) => {
        const shape = getArtworkShape(p);

        if (shapeFilter === "panorama") {
          return shape === "panorama" || shape === "landscape";
        }

        return shape === shapeFilter;
      });
    }

    if (catalogSection === "available" && priceSort !== "default") {
      list = [...list].sort((a, b) => {
        const difference =
          (Number(a.priceSats) || 0) - (Number(b.priceSats) || 0);
        return priceSort === "asc" ? difference : -difference;
      });
    }

    return list;
  }, [available, sold, archived, catalogSection, shapeFilter, priceSort, a?.shapes]);

  const searchResults = useMemo(() => {
    const locale = isItalian ? "it-IT" : "en-US";
    const query = searchQuery.trim().toLocaleLowerCase(locale);

    if (!query) return [];

    return ordered
      .filter((p) =>
        String(p.title || "").toLocaleLowerCase(locale).includes(query)
      )
      .slice(0, 5);
  }, [ordered, searchQuery, isItalian]);

  const labels = {
    available: label(a,language,"available"),
    sold: label(a,language,"sold"),
    archive: label(a,language,"archive"),
  };

  return (
    <section
      className="py-8"
      data-scroll-restoration-ready={loading ? "false" : "true"}
    >
      <ScrollReveal className="mb-8 text-center">
        <header>
          <h1 className="heading text-3xl sm:text-4xl font-semibold tracking-tight">
            {label(a,language,"galleryTitle",label(a,language,"gallery"))}
          </h1>
          <p className="mt-3 opacity-70 bc-editorial-caption">
            {label(a,language,"gallerySubtitle") || (isItalian
              ? "Opere originali e le loro storie."
              : "Original artworks and their stories.")}
          </p>
        </header>
      </ScrollReveal>

      {loading ? (
        <p className="py-8 text-center opacity-70" role="status">
          {isItalian ? "Caricamento dipinti…" : "Loading paintings…"}
        </p>
      ) : loadError ? (
        <p className="py-8 text-center opacity-70" role="alert">
          {isItalian
            ? "Impossibile caricare i dipinti. Riprova più tardi."
            : "Unable to load paintings. Please try again later."}
        </p>
      ) : (
        <>
          <div className="mb-6">
            <div
              className="bc-catalog-toolbar"
              role="group"
              aria-label={isItalian ? "Categorie dei dipinti" : "Painting categories"}
            >
              {Object.entries(labels).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setCatalogSection(value);
                    setShowCatalogFilters(false);
                  }}
                  aria-pressed={catalogSection === value}
                  className={catalogSection === value
                    ? "filter active"
                    : "filter"}
                >
                  {label}
                </button>
              ))}

              {catalogSection === "available" && (
                <button
                  type="button"
                  onClick={() => setShowCatalogFilters((open) => !open)}
                  aria-expanded={showCatalogFilters}
                  className="bc-catalog-icon"
                  aria-label={isItalian ? "Filtra dipinti" : "Filter paintings"}
                  title={isItalian ? "Filtra dipinti" : "Filter paintings"}
                >
                  <svg width="24" height="24" viewBox="0 0 24 24"
                    fill="none" stroke="currentColor"
                    strokeWidth="1.8" strokeLinecap="round"
                    strokeLinejoin="round" aria-hidden="true">
                    <line x1="21" x2="14" y1="4" y2="4" />
                    <line x1="10" x2="3" y1="4" y2="4" />
                    <line x1="21" x2="12" y1="12" y2="12" />
                    <line x1="8" x2="3" y1="12" y2="12" />
                    <line x1="21" x2="16" y1="20" y2="20" />
                    <line x1="12" x2="3" y1="20" y2="20" />
                    <line x1="14" x2="14" y1="2" y2="6" />
                    <line x1="8" x2="8" y1="10" y2="14" />
                    <line x1="16" x2="16" y1="18" y2="22" />
                  </svg>
                </button>
              )}

              <button
                type="button"
                onClick={() => setSearchOpen((open) => !open)}
                aria-expanded={searchOpen}
                className="bc-catalog-icon"
                aria-label={isItalian ? "Cerca per titolo" : "Search by title"}
                title={isItalian ? "Cerca per titolo" : "Search by title"}
              >
                <svg width="24" height="24" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor"
                  strokeWidth="1.8" strokeLinecap="round"
                  strokeLinejoin="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.35-4.35" />
                </svg>
              </button>
            </div>

            {catalogSection === "available" && showCatalogFilters && (
              <div className="mt-4 flex flex-wrap items-end justify-center gap-4 text-sm">
                <label className="grid gap-1">
                  <span>{isItalian ? "Ordina per prezzo" : "Sort by price"}</span>
                  <select
                    className="rounded-lg border border-current/20 bg-transparent px-3 py-2"
                    value={priceSort}
                    onChange={(e) => setPriceSort(e.target.value)}
                  >
                    <option value="default">{isItalian ? "Predefinito" : "Default"}</option>
                    <option value="asc">{isItalian ? "Crescente" : "Low to high"}</option>
                    <option value="desc">{isItalian ? "Decrescente" : "High to low"}</option>
                  </select>
                </label>

                {a?.shapes !== false && <label className="grid gap-1">
                  <span>{isItalian ? "Formato" : "Format"}</span>
                  <select
                    className="rounded-lg border border-current/20 bg-transparent px-3 py-2"
                    value={shapeFilter}
                    onChange={(e) => setShapeFilter(e.target.value)}
                  >
                    <option value="all">{isItalian ? "Tutti" : "All formats"}</option>
                    <option value="panorama">{isItalian ? "Panoramici" : "Panoramic"}</option>
                    <option value="square">{isItalian ? "Quadrati" : "Square"}</option>
                    <option value="portrait">{isItalian ? "Verticali" : "Vertical"}</option>
                  </select>
                </label>}

                <button
                  type="button"
                  className="underline opacity-75"
                  onClick={() => {
                    setPriceSort("default");
                    setShapeFilter("all");
                  }}
                >
                  {isItalian ? "Azzera filtri" : "Reset filters"}
                </button>
              </div>
            )}

            {searchOpen && (
              <ArtworkSearch hint={label(a,language,"searchHint")}
                language={language}
                query={searchQuery}
                onQueryChange={setSearchQuery}
                results={searchResults}
                onClose={() => {
                  setSearchOpen(false);
                  setSearchQuery("");
                }}
                loading={loading}
                loadError={loadError}
              />
            )}
          </div>

          {visibleWorks.length ? (
            <div className="art-grid bc-gallery-grid">
              {visibleWorks.map((p) => (
                <div
                  key={p.id}
                  className={
                    getArtworkShape(p) === "panorama"
                      ? "bc-gallery-item bc-gallery-panorama"
                      : "bc-gallery-item"
                  }
                >
                  <ProductCard p={p} />
                </div>
              ))}
            </div>
          ) : (
            <p className="py-8 text-center opacity-60">
              {catalogSection === "available"
                ? (isItalian
                  ? "Nessun dipinto attualmente disponibile."
                  : "No artworks are currently available for sale.")
                : catalogSection === "sold"
                  ? (isItalian ? "Non ci sono ancora dipinti venduti." : "No sold paintings yet.")
                  : (isItalian ? "L’archivio è vuoto." : "The archive is currently empty.")}
            </p>
          )}
        </>
      )}
    </section>
  );
}
