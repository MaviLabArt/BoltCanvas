import React, { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useSettings } from "../store/settings.jsx";
import api from "../services/api.js";
import AsyncButton from "../components/AsyncButton.jsx";
import { useAdminI18n } from "./i18n.jsx";

const paths = {
  overview:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  products:"M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5 M12 12v10",
  orders:"M5 8h14l2 13H3z M9 10V6a3 3 0 0 1 6 0v4",
  settings:"M12 22A10 10 0 1 1 22 12Q22 16 17 16H14Q11 16 13 19T12 22 M7 11h1 M10 7h1 M15 8h1 M17 12h1",
  services:"M12 2 3 6v6q0 6 9 10 9-4 9-10V6z M8 12l3 3 5-6",
  preferences:"M3 6h6m4 0h8M3 12h12m4 0h2M3 18h3m4 0h11 M9 4v4h4V4z M15 10v4h4v-4z M6 16v4h4v-4z",
  exit:"M11 3H4v18h7 M9 12h12m-5-5 5 5-5 5"
};
function Icon({ name }) {
  return <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}
function useOverview() {
  const [data, setData] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    api.get("/admin/overview", { signal: controller.signal }).then(r => setData(r.data))
      .catch(() => { if (!controller.signal.aborted) setData({ error:true }); });
    return () => controller.abort();
  }, []);
  return data;
}
export default function Dashboard({ theme, toggle }) {
  const nav = useNavigate();
  const { settings } = useSettings();
  const { t, lang, choose } = useAdminI18n();
  const links = [["overview","Panoramica","Overview"],["products","Catalogo","Catalogue"],
    ["orders","Ordini","Orders"],["settings","La vetrina","Storefront"],
    ["services","Servizi","Services"],["preferences","Preferenze","Preferences"]];
  return <div className="desk">
    <header className="desk-top">
      <Link to="/admin/dashboard" className="wordmark">
        <span>bancarella<span className="brand-dot">.</span></span>
        <span className="merchant-name" data-custom-font={!!settings?.atelier?.fonts} title={settings?.storeName}>{settings?.storeName}</span>
      </Link>
      <Link to="/" target="_blank" rel="noopener" className="visit">{t("Negozio","Store")} ↗</Link>
      <button onClick={toggle} aria-label={t("Cambia tema","Change theme")}>{theme === "dark" ? "☀" : "☾"}</button>
      <div>{["it","en"].map(code => <button key={code} aria-pressed={lang === code}
        onClick={() => choose(code)}>{code.toUpperCase()}</button>)}</div>
      <AsyncButton title={t("Esci","Sign out")} onClick={async () => {
        await api.post("/admin/logout"); nav("/admin");
      }}><Icon name="exit"/><span className="sr-only">{t("Esci","Sign out")}</span></AsyncButton>
    </header>
    <div className="desk-grid">
      <nav aria-label={t("Il negozio","Shop")}>
        <small>{t("Il negozio","Shop")}</small>
        {links.map(([id,it,en]) => <NavLink key={id} end={id==="overview"}
          to={id==="overview" ? "/admin/dashboard" : "/admin/dashboard/"+id}>
          <Icon name={id}/>{t(it,en)}</NavLink>)}
      </nav>
      <main className="admin-content"><Outlet/></main>
    </div>
  </div>;
}
export function Overview() {
  const { t } = useAdminI18n();
  const data = useOverview();
  return <section className="desk-overview">
    <h1>{t("Il tuo negozio.","Your shop.")}</h1>
    <p>{t("Tutto ciò che serve, al suo posto.","Everything you need, in one place.")}</p>
    {data?.error && <p role="alert">{t("Dati non disponibili","Data unavailable")}</p>}
    <div className="desk-metrics">
      <Link to="products">{t("In vendita","For sale")}<strong>{data?.products ?? "—"}</strong>{t("Prodotti","Products")}</Link>
      <Link to="orders">{t("Da gestire","To fulfil")}<strong>{data?.orders ?? "—"}</strong>{t("Ordini","Orders")}</Link>
    </div>
    <Link className="desk-action" to="products/new">＋ {t("Nuovo prodotto","New product")}</Link>
    <Link className="desk-edit" to="settings"><Icon name="settings"/><div>
      {t("Personalizza la vetrina","Customize storefront")}
      <p>{t("Menu, testi, logo e aspetto","Menu, text, logo and appearance")}</p></div><span>›</span></Link>
    <Link className="desk-status" to="services"><Icon name="services"/>{t("Servizi del negozio","Shop services")}</Link>
      <details className="desk-guide">
        <summary>{t("Da dove comincio?", "Getting started")}</summary>
        <ol>
          <li><Link to="preferences">{t("1. Scegli le lingue e verifica le tariffe di spedizione.", "1. Choose languages and check shipping rates.")}</Link></li>
          <li><Link to="settings">{t("2. Aggiungi nome, logo e testi. Controlla l’anteprima.", "2. Add your name, logo and copy. Check the preview.")}</Link></li>
          <li><Link to="products/new">{t("3. Inserisci il primo prodotto con foto e prezzo.", "3. Add a product with photos and a price.")}</Link></li>
          <li><Link to="services">{t("4. Controlla i servizi del negozio.", "4. Review shop services.")}</Link></li>
        </ol>
      </details>
    {data?.studio && <small>{t("Studio locale · Solo dati di prova","Local studio · Test data only")}</small>}
  </section>;
}
export function Services() {
  const [check,setCheck] = useState("");
  async function testRelay(){
    setCheck("busy");
    try {
      const {data} = await api.post("/admin/studio-relay");
      setCheck(data.verified === true ? "ok" : "error");
    } catch { setCheck("error"); }
  }
  const { t } = useAdminI18n();
  const data = useOverview();
  return <section className="desk-overview">
    <h1>{t("Servizi","Services")}</h1>
    <p>{t("Qui non devi compilare nulla. Questa pagina indica quali servizi sono configurati sul server. Non verifica la connessione ai fornitori.","Nothing to fill in. This page lists server settings without testing provider connectivity.")}</p>
    {data?.studio && <p>{t("In Studio i servizi sono disattivati per le prove. Il negozio online non viene interrogato.",
      "Services are disabled for testing in Studio. Your live shop is not queried.")}</p>}
    {data?.studioRelay && <div className="desk-edit">
      <div>
        <strong>NIP-17 · NIP-04</strong>
        <p aria-live="polite">{check==="ok" ?
          t("Messaggi ricevuti e decifrati. Copia del negozio e invio senza duplicati verificati.",
            "Messages received and decrypted. Shop copy and duplicate prevention verified.") :
          check==="error" ? t("Collaudo non riuscito.","Test failed.") :
          t("Solo identità di prova e relay locale.","Test identities and local relay only.")}</p>
        <button type="button" className="desk-secondary" onClick={testRelay} disabled={check==="busy"}>
          {check==="busy" ? t("Verifica…","Testing…") : t("Prova messaggi privati","Test private messages")}
        </button>
      </div>
    </div>}
    {Object.entries({lightning:"Lightning",onchain:"Bitcoin on-chain",nostr:"Nostr",email:"Email",ntfy:"ntfy"}).map(([key,title]) =>
      <div className="desk-edit" key={key}>{title}<span>{!data?.services ? "—" : data.studio ? t("Disattivato in Studio","Off in Studio")
        : data.services[key] ? t("Configurato","Configured") : t("Da verificare","Check configuration")}</span></div>)}
  </section>;
}
