import "./styles/bancarella-original.css";
import "./styles/bancarella-refinements.css";
import React, { lazy, Suspense } from "react";
import { Routes, Route } from "react-router-dom";
import { useSettings } from "./store/settings.jsx";
import { inFrame, atelierPreviewPath } from "./store/atelier.js";
import Header from "./components/Header.jsx";
import Footer from "./components/Footer.jsx";
import Home from "./pages/Home.jsx";
import { StorefrontLanguageProvider } from "./store/storefrontLanguage.jsx";
const ProductDetail = lazy(() => import("./pages/ProductDetail.jsx"));
const Cart = lazy(() => import("./pages/Cart.jsx"));
const Checkout = lazy(() => import("./pages/Checkout.jsx"));
const Paid = lazy(() => import("./pages/Paid.jsx"));
const Orders = lazy(() => import("./pages/Orders.jsx"));
const About = lazy(() => import("./pages/About.jsx"));
const Gallery = lazy(() => import("./pages/Gallery.jsx"));
const Commissions = lazy(() => import("./pages/Commissions.jsx"));

import ScrollRestorationManager from "./components/ScrollRestorationManager.jsx";

const PREVIEW_MODE = import.meta.env.VITE_PREVIEW_MODE === "true";

export default function App() {
  const { settings, draft } = useSettings();
  const [chosen, setTheme] = React.useState(() => {
    try {
      const saved = localStorage.getItem("ls-storefront-theme");
      if (saved === "light" || saved === "dark") return saved;
    } catch {}
    return null;
  });

  React.useEffect(() => {
    if (!inFrame || !draft) return;
    const target = {featured:".selected-section",footer:"footer",shipping:"#shipping",
      testimonials:"#testimonials",thoughts:"#thoughts"}[draft.anchor];
    if (!target) { window.scrollTo(0,0); return; }
    const seek = () => {
      const element = document.querySelector(target);
      if (element) element.scrollIntoView({block:"start",behavior:"instant"});
      return !!element;
    };
    const observer = new MutationObserver(() => { if (seek()) observer.disconnect(); });
    if (!seek()) observer.observe(document.body,{subtree:true,childList:true});
    const timer = setTimeout(()=>observer.disconnect(),3500);
    return () => { observer.disconnect(); clearTimeout(timer); };
  },[draft?.path,draft?.anchor]);
  const theme = draft?.theme || chosen || settings?.atelier?.theme || "dark";
  React.useEffect(() => {
    if (!inFrame && chosen) {
      try { localStorage.setItem("ls-storefront-theme", chosen); } catch {}
    }
  }, [chosen]);

  return (
    <StorefrontLanguageProvider>
    <div className="bancarella-storefront site-shell min-h-screen flex flex-col" data-theme={theme} style={settings?.atelier?.accent ? {"--copper":settings.atelier.accent} : undefined} data-custom-fonts={settings?.atelier?.fonts || undefined}
      onClickCapture={inFrame ? e => { e.preventDefault(); e.stopPropagation(); } : undefined}
      onSubmitCapture={inFrame ? e => { e.preventDefault(); e.stopPropagation(); } : undefined}>
      {!inFrame && <ScrollRestorationManager />}
      <Header theme={theme} setTheme={setTheme} />
      <main className="container page flex-1">
        <Suspense fallback={<div role="status" className="py-8 text-white/70">Loading…</div>}>
        <Routes location={inFrame ? atelierPreviewPath(draft?.path) : undefined}>
          <Route index element={<Home />} />
          <Route path="/about" element={<About />} />
          <Route path="/gallery" element={<Gallery />} />
          <Route path="/commissions" element={<Commissions />} />
          <Route path="/product/:id" element={<ProductDetail />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/orders" element={PREVIEW_MODE ? <Home /> : <Orders />} />
          <Route path="/paid/:hash" element={<Paid />} />
        </Routes>
        </Suspense>
      </main>
      <Footer />
    </div>
    </StorefrontLanguageProvider>
  );
}
