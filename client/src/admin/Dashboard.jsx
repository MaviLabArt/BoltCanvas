import React from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import api from "../services/api.js";
import AsyncButton from "../components/AsyncButton.jsx";
import { useAdminI18n } from "./i18n.jsx";
import { useSettings } from "../store/settings.jsx";

export default function Dashboard() {
  const nav = useNavigate();
  const { t } = useAdminI18n();
  const { settings } = useSettings();
  const storeName =
    settings?.storeName?.trim() || t("Il tuo negozio", "Your shop");

  return (
    <div className="admin-dashboard">
      <header className="admin-header">
        <div className="admin-brand">
          <div className="admin-store-name">{storeName}</div>
          <h1 className="admin-heading">
            {t("Pannello di Amministrazione", "Admin Panel")}
          </h1>
        </div>

        <div className="admin-header-actions">
          <Link
            className="admin-home-link"
            to="/"
            title={t("Torna al negozio", "Return to shop")}
            aria-label={t("Torna al negozio", "Return to shop")}
          >
            <svg
              viewBox="0 0 24 24"
              width="19"
              height="19"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m3 10 9-7 9 7" />
              <path d="M5 9v12h14V9" />
              <path d="M9 21v-7h6v7" />
            </svg>
            <span>{t("Negozio", "Store")}</span>
          </Link>

          <AsyncButton
            onClick={async () => {
              await api.post("/admin/logout");
              nav("/admin");
            }}
            busyText={t("Uscita...", "Logging out...")}
            className="admin-logout-button"
          >
            {t("Esci", "Log out")}
          </AsyncButton>
        </div>
      </header>

      <div className="admin-workspace">
        <nav
          className="admin-nav"
          aria-label={t("Navigazione amministrazione", "Admin navigation")}
        >
          <div className="admin-nav-label">
            {t("GESTIONE NEGOZIO", "STORE MANAGEMENT")}
          </div>

          <Tab to="/admin/dashboard" end>
            {t("Panoramica", "Overview")}
          </Tab>
          <Tab to="/admin/dashboard/products">
            {t("Catalogo", "Catalogue")}
          </Tab>
          <Tab to="/admin/dashboard/orders">
            {t("Ordini", "Orders")}
          </Tab>
          <Tab to="/admin/dashboard/pricing">
            {t("Prezzi", "Pricing")}
          </Tab>
          <Tab to="/admin/dashboard/settings">
            {t("Vetrina e preferenze", "Storefront and preferences")}
          </Tab>
        </nav>

        <main className="admin-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function Tab({ to, end = false, children }) {
  return (
    <NavLink to={to} end={end} className="admin-tab">
      {children}
    </NavLink>
  );
}

export function Overview() {
  const { t } = useAdminI18n();
  const { settings } = useSettings();
  const studio = import.meta.env.VITE_PREVIEW_MODE === "true";
  const items = [
    ["products", t("Catalogo", "Catalogue"), t("Aggiungi opere e gestisci la disponibilità", "Add artwork and manage availability")],
    ["orders", t("Ordini", "Orders"), t("Consulta lo storico degli ordini", "Review order history")],
    ["pricing", t("Prezzi", "Pricing"), t("Aggiorna i prezzi del catalogo", "Update catalogue prices")],
    ["settings", t("Vetrina e preferenze", "Storefront and preferences"), t("Modifica testi, immagini e spedizioni", "Edit copy, images and shipping")]
  ];

  return (
    <section className="admin-overview">
      <h2>{t("Panoramica", "Overview")}</h2>
      {studio && <p role="status">{t(
        "Studio locale · Dati di prova. Pagamenti, email e invii Nostr disattivati.",
        "Local studio · Test data. Payments, email and Nostr publishing disabled."
      )}</p>}
      <Link to="settings" className="admin-overview-link mb-4">
        <strong>{t("Modifica la home", "Edit homepage")} ↗</strong>
        <span className="text-xl">{settings?.heroTitleLine || "Art that holds"}{" "}
          <em>{settings?.heroTitleAccent || "the light."}</em>
        </span>
      </Link>
      <div className="admin-overview-grid">
        {items.map(([path, label, description]) => (
          <Link key={path} to={path} className="admin-overview-link">
            <strong>{label}</strong>
            <span>{description}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
