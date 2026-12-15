import React, { useEffect } from "react";
import { Routes, Route, useNavigate } from "react-router-dom";
import Login from "./Login.jsx";
import Dashboard, { Overview, Services } from "./Dashboard.jsx";
import Products from "./Products.jsx";
import Orders from "./Orders.jsx";
import Settings from "./Settings.jsx";
import Valuation from "./Valuation.jsx";
import BulkPricing from "./BulkPricing.jsx";
import { AdminI18nProvider } from "./i18n.jsx";
import { useAdmin } from "../store/useAdmin.js";

export default function AdminApp() {
  const { me } = useAdmin();
  const nav = useNavigate();
  const [theme, setTheme] = React.useState(() => localStorage.getItem("bc-admin-theme") === "light" ? "light" : "dark");
  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    localStorage.setItem("bc-admin-theme", next);
    setTheme(next);
  }

  // Isola il tema Admin dal tema pubblico durante la navigazione SPA.
  useEffect(() => {
    const root = document.documentElement;
    const previousTheme = root.getAttribute("data-theme");

    root.setAttribute("data-theme", "dark");

    return () => {
      if (previousTheme === null) {
        root.removeAttribute("data-theme");
      } else {
        root.setAttribute("data-theme", previousTheme);
      }
    };
  }, []);

  useEffect(() => {
    me()
      .then((ok) => {
        if (!ok) nav("/admin");
      })
      .catch(() => nav("/admin"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AdminI18nProvider>
      <div
        className="admin-shell"
        data-admin-theme={theme}
      >
        <div className="admin-frame">
          <Routes>
            <Route index element={<Login />} />
            <Route path="dashboard" element={<Dashboard theme={theme} toggle={toggle} />}>
              <Route index element={<Overview />} />
              <Route path="products" element={<Products />} />
              <Route path="products/new" element={<Products create />} />
              <Route path="services" element={<Services />} />
              <Route path="preferences" element={<Settings key="preferences" preferences />} />
              <Route path="orders" element={<Orders />} />
              <Route path="valuation" element={<Valuation />} />
              <Route path="pricing" element={<BulkPricing />} />
              <Route path="settings" element={<Settings key="store" />} />
            </Route>
            <Route path="*" element={<div>Not Found</div>} />
          </Routes>
        </div>
      </div>
    </AdminI18nProvider>
  );
}
