import React, { useEffect, useMemo, useState, useRef, useCallback } from "react";
import PriceNotice, {useCartReview} from "../components/PriceNotice.jsx";
import { useCart } from "../store/cart.jsx";
import { useStorefrontLanguage } from "../store/storefrontLanguage.jsx";
import { useSettings } from "../store/settings.jsx";
import { COUNTRIES } from "../constants/countries.js";
import { formatSats } from "../utils/format.js";
import api, { API_BASE, absoluteApiUrl } from "../services/api.js";
import QR from "../components/QR.jsx";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import AsyncButton from "../components/AsyncButton.jsx";
import { decode as decodeBolt11 } from "light-bolt11-decoder";
import { loadNip19 } from "../utils/loadNip19.js";
import { computeShippingQuote } from "../utils/shipping.js";

const PREVIEW_MODE = import.meta.env.VITE_PREVIEW_MODE === "true";

const ACTIVE_PAYMENT_KEY = "lightning-shop-active-payment";

function saveActivePayment(inv) {
  if (PREVIEW_MODE) return;
  try {
    if (!inv) return;
    localStorage.setItem(ACTIVE_PAYMENT_KEY, JSON.stringify({ ...inv, savedAt: Date.now() }));
  } catch {}
}

function clearActivePayment() {
  if (PREVIEW_MODE) return;
  try {
    localStorage.removeItem(ACTIVE_PAYMENT_KEY);
  } catch {}
}

export default function Checkout() {
  const { language } = useStorefrontLanguage();
  const tx = useCallback((en, it) => language === "it" ? it : en, [language]);
  const { items, clear, subtotal } = useCart();
  const { settings: remoteSettings } = useSettings();
  const [paymentConfig, setPaymentConfig] = useState({ onchainEnabled: true, onchainMinSats: 0 });
  const [form, setForm] = useState({
    name: "",
    surname: "",
    address: "",
    city: "",
    province: "",
    postalCode: "",
    country: "",
    contactEmail: "",
    contactTelegram: "",
    contactNostr: "",
    contactPhone: "",
    notes: ""
  });
  const [paymentMethod, setPaymentMethod] = useState("lightning");
  const [shippingReview,setShippingReview]=useState(null);
  const shippingKey=JSON.stringify([form.country,items.map(i=>[i.product.id,i.qty])]);
  useEffect(()=>setShippingReview(null),[shippingKey]);

  // Prefill Nostr contact if the user is signed in (non-destructive)
  useEffect(() => {
    if (PREVIEW_MODE) return;
    api
      .get("/nostr/me")
      .then(async (r) => {
        const pk = r.data?.pubkey || "";
        if (!pk) return;
        let nextValue = pk;
        try {
          const { npubEncode } = await loadNip19();
          nextValue = pk.startsWith("npub1") ? pk : npubEncode(pk);
        } catch {
          nextValue = pk;
        }
        setForm((prev) => {
          if (String(prev.contactNostr || "").trim()) return prev; // don't overwrite user input
          return { ...prev, contactNostr: nextValue };
        });
      })
      .catch(() => {});
  }, []);

  // {orderId,paymentHash,paymentRequest,satoshis,totalSats}
  const [previewReceipt, setPreviewReceipt] = useState(null);
  const [inv, setInv] = useState(null);
  const pricing = useCartReview(!inv);
  const [status, setStatus] = useState("");
  const [showPay, setShowPay] = useState(false);
  const [sseConnected, setSseConnected] = useState(false); // to show LIVE badge
  const nav = useNavigate();
  const provider = useMemo(() => String(paymentConfig?.provider || "").toLowerCase(), [paymentConfig]);

  useEffect(() => {
    if (PREVIEW_MODE) return;
    let cancelled = false;
    api.get("/payments/config")
      .then((r) => {
        if (!cancelled) setPaymentConfig(r.data || {});
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Restore active payment if the user reloads mid-payment
  useEffect(() => {
    if (PREVIEW_MODE) return;
    try {
      const raw = localStorage.getItem(ACTIVE_PAYMENT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const ageMs = Date.now() - Number(parsed.savedAt || 0);
      if (ageMs > 4 * 60 * 60 * 1000) {
        clearActivePayment();
        return;
      }
      const pm = String(parsed.paymentMethod || "").toLowerCase();
      const savedOnchainId = parsed.onchainId || parsed.onchainSwapId || parsed.swapId || parsed.orderId;
      if (pm === "onchain" && savedOnchainId && parsed.onchainAddress) {
        setPaymentMethod("onchain");
        setInv(parsed);
        setStatus("PENDING");
        setShowPay(true);
      } else if (pm === "lightning" && parsed.paymentHash && parsed.paymentRequest) {
        setPaymentMethod("lightning");
        setInv(parsed);
        setStatus("PENDING");
        setShowPay(true);
      }
    } catch {
      // ignore restore errors
    }
  }, []);

  const shippingQuote = useMemo(() => {
    const country = String(form.country || "").toUpperCase();
    return computeShippingQuote({
      items: items.map((it) => ({
        priceSats: Number(it.product?.priceSats || 0),
        shippingZoneOverrides: it.product?.shippingZoneOverrides,
        qty: Math.max(1, Math.floor(Number(it.qty) || 1))
      })),
      settings: remoteSettings || {},
      country
    });
  }, [items, form.country, remoteSettings]);

  const [serverShipping,setServerShipping]=useState(null);
  const automaticShipping=!!remoteSettings?.shippingAutomatic&&!PREVIEW_MODE;
  const [quoteRetry,setQuoteRetry]=useState(0);
  useEffect(()=>{
    if(!automaticShipping||!form.country||!items.length||inv)return;
    let live=true;
    setServerShipping(null);
    api.post("/checkout/shipping-quote",{country:form.country,items:items.map(i=>({productId:i.product.id,qty:i.qty}))})
      .then(({data})=>{if(live&&Number.isSafeInteger(data.shippingSats)&&data.shippingSats>=0)setServerShipping({key:shippingKey,price:data.shippingSats});else if(live)setServerShipping({key:shippingKey,error:true});})
      .catch(()=>{if(live)setServerShipping({key:shippingKey,error:true});});
    return()=>{live=false};
  },[automaticShipping,shippingKey,quoteRetry,inv]);
  const authoritative=serverShipping?.key===shippingKey?serverShipping:null;
  const quoteRequired=automaticShipping&&!!form.country&&items.length>0&&!inv;
  const quoteWaiting=quoteRequired&&(!authoritative||authoritative.error);
  const shippingUnavailable = quoteRequired ? !!authoritative?.error : shippingQuote.available === false;
  const reviewed=shippingReview?.key===shippingKey?shippingReview:null;
  const shippingPending=!!reviewed&&!reviewed.accepted;
  const shippingSatsDisplay = shippingUnavailable ? null : (reviewed?.accepted?reviewed.price:authoritative?.price??shippingQuote.shippingSats??0);
  const subtotalSats = shippingQuote.subtotalSats ?? subtotal();
  const total = shippingUnavailable
    ? subtotalSats
    : subtotalSats+shippingSatsDisplay;
  const onchainAllowed =
    paymentConfig?.onchainEnabled !== false &&
    (!paymentConfig?.onchainMinSats || total >= paymentConfig.onchainMinSats);
  const countryLabel = useMemo(() => {
    const code = String(form.country || "").toUpperCase();
    const match = COUNTRIES.find((c) => c.code === code);
    return match ? match.name : (code || tx("Destination", "Destinazione"));
  }, [form.country, tx]);
  const shipLabel = shippingQuote.zone?.name || countryLabel;

  // --- Guard to ensure PAID/EXPIRED are handled only once per invoice ---
  const resolvedRef = useRef(false);

  // Reset only for an explicit user choice, never while restoring a payment.
  function changePaymentMethod(method) {
    if (method === paymentMethod) return;
    resolvedRef.current = false;
    setInv(null);
    setStatus("");
    setShowPay(false);
    clearActivePayment();
    setPaymentMethod(method);
  }

  // Force Lightning if on-chain is not allowed for this total
  useEffect(() => {
    if (!inv && paymentMethod === "onchain" && !onchainAllowed) {
      setPaymentMethod("lightning");
    }
  }, [paymentMethod, onchainAllowed, inv]);

  // NEW: hold a pending navigation to /paid/:hash if the tab is hidden when payment completes
  const pendingNavHashRef = useRef(null);

  const handlePaid = useCallback((hash) => {
    if (resolvedRef.current) return;
    resolvedRef.current = true;
    try {
      clear();
      clearActivePayment();
    } catch {}
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      pendingNavHashRef.current = hash;
    } else {
      nav(`/paid/${hash}`, { replace: true });
    }
  }, [clear, nav]);

  const handleExpired = useCallback((reason = "EXPIRED") => {
    if (resolvedRef.current) return;
    resolvedRef.current = true;
    const r = String(reason || "EXPIRED").toUpperCase();
    setStatus(r);
    setInv(null);
    setShowPay(false);
    clearActivePayment();
    const msg = r === "FAILED"
      ? tx("Payment failed. You can create a new payment request.", "Pagamento non riuscito. Puoi creare una nuova richiesta.")
      : tx("Invoice expired. You can safely create a new one.", "Fattura scaduta. Puoi crearne una nuova.");
    alert(msg);
  }, [tx]);

  // Navigate to /paid/:hash as soon as tab becomes visible again
  useEffect(() => {
    function onVis() {
      if (document.visibilityState === "visible" && pendingNavHashRef.current) {
        const h = pendingNavHashRef.current;
        pendingNavHashRef.current = null;
        nav(`/paid/${h}`, { replace: true });
      }
    }
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [nav]);

  // Live updates via SSE (server proxies Blink GraphQL-WS) with polling fallback
  useEffect(() => {
    if (PREVIEW_MODE || !inv) return;
    const isOnchain = String(inv.paymentMethod || "").toLowerCase() === "onchain";
    const onchainId = inv?.onchainId || inv?.onchainSwapId || inv?.swapId || inv?.orderId;
    const paymentId = isOnchain ? onchainId : inv.paymentHash;
    if (!paymentId) return;

    resolvedRef.current = false; // reset on new invoice
    let es;
    let fallbackTimer;
    let disposed = false;
    let pollingStarted = false;

    const startPollingFallback = () => {
      if (disposed || resolvedRef.current || pollingStarted) return;
      pollingStarted = true;
      clearTimeout(fallbackTimer);
      const poll = async () => {
        if (disposed || resolvedRef.current) return;
        try {
          const r = await api.get(`/payments/${paymentId}/status`);
          if (disposed || resolvedRef.current) return;
          const st = String(r.data?.status || "").toUpperCase();
          setStatus(st);
          if (st === "PAID") {
            const paidRef = inv.paymentHash || onchainId || paymentId;
            return handlePaid(paidRef);
          }
          if (st === "EXPIRED" || st === "FAILED") return handleExpired(st);
        } catch {}
        if (!disposed && !resolvedRef.current) {
          fallbackTimer = setTimeout(poll, isOnchain ? 5000 : 3000);
        }
      };
      poll();
    };

    // SSE is the primary channel; HTTP polling starts only if SSE fails.
    setSseConnected(false);

    try {
      const url = `${API_BASE}/payments/${paymentId}/stream`;
      es = new EventSource(url, { withCredentials: true });
      es.onopen = () => { if (!disposed) setSseConnected(true); };
      es.onmessage = (evt) => {
        if (disposed || resolvedRef.current) return;
        try {
          const payload = JSON.parse(evt.data);
          if (!payload?.status) return;
          const st = String(payload.status || "").toUpperCase();
          setStatus(st);
          if (st === "PAID") {
            const paidRef = inv.paymentHash || inv.onchainId || inv.onchainSwapId || inv.swapId || inv.orderId || paymentId;
            handlePaid(paidRef);
          }
          if (st === "EXPIRED" || st === "FAILED") handleExpired(st);
        } catch {}
      };
      es.onerror = () => {
        // When the server closes after PAID/EXPIRED, browsers fire 'error'.
        // The existing polling loop continues without starting a second one.
        try {
          es.close();
        } catch {}
        if (!disposed) {
          setSseConnected(false);
          startPollingFallback();
        }
      };
    } catch {
      setSseConnected(false);
      startPollingFallback();
    }

    return () => {
      disposed = true;
      try {
        es?.close();
      } catch {}
      clearTimeout(fallbackTimer);
    };
  }, [inv?.paymentHash, inv?.swapId, inv?.onchainId, inv?.onchainSwapId, inv?.orderId, inv?.paymentMethod, clear, nav, handlePaid, handleExpired]);

  if (PREVIEW_MODE && previewReceipt) {
    return (
      <section className="checkout-layout bc-checkout-page">
        <div className="checkout-form-panel bc-checkout-receipt" role="status">
          <p>{tx("PREVIEW — SIMULATION ONLY", "ANTEPRIMA — SOLO SIMULAZIONE")}</p>
          <h1>{tx("Test payment completed", "Pagamento di prova completato")}</h1>
          <p>{formatSats(previewReceipt.total)} sats</p>
          <p>{previewReceipt.method === "onchain" ? "Bitcoin" : "Lightning"}</p>
          <p>{tx("No money transferred. No order created.", "Nessun trasferimento di denaro. Nessun ordine creato.")}</p>
          <button
            type="button"
            className="button-dark full-button"
            onClick={() => nav("/paid/demo")}>
            {tx("Track your test order", "Segui il tuo ordine di prova")}
          </button>
        </div>
      </section>
    );
  }

  if (items.length === 0 && !inv) {
    return (
      <section className="bc-checkout-empty">
        <div className="mb-4">
          <button
            type="button"
            className="back-link"
            onClick={() => nav("/")}
          >
            <span aria-hidden="true">←</span>
            <span>{tx("Home", "Home")}</span>
          </button>
        </div>
        <div className="bc-checkout-empty-message">{tx("Your cart is empty.", "Il tuo carrello è vuoto.")}</div>
      </section>
    );
  }

  async function submit() {
    const required = [
      ["name", "Name"],
      ["surname", "Surname"],
      ["address", "Address"],
      ["city", "City"],
      ["province", "Province / State"],
      ["postalCode", "Postal code"],
      ["country", "Country"],
      ["contactPhone", "Phone number"],
      ["contactEmail", "Email"]
    ];

    for (const [key, label] of required) {
      if (typeof form[key] !== "string" || !form[key].trim()) {
        const localizedLabel = ({
    name: "Nome",
    surname: "Cognome",
    address: "Indirizzo",
    city: "Città",
    province: "Provincia / Stato",
    postalCode: "CAP",
    country: "Paese",
    contactPhone: "Telefono",
    contactEmail: "Email"
  })[key] || label;
  alert(tx(label + " is required.", "Campo obbligatorio: " + localizedLabel));
        return;
      }
    }

    if (!items.length) {
      alert(tx("Your cart is empty.", "Il tuo carrello è vuoto."));
      return;
    }

    if (shippingUnavailable) {
      alert(tx("Shipping is not available for this destination. Please pick another country or contact us.", "Spedizione non disponibile per questa destinazione. Scegli un altro paese o contattaci."));
      return;
    }

    if (paymentMethod === "onchain" && !onchainAllowed) {
      alert(tx("On-chain payment is not available.", "Il pagamento on-chain non è disponibile."));
      return;
    }

    if (pricing.changes.length || shippingPending || quoteWaiting) return;
    if (PREVIEW_MODE) {
      setPreviewReceipt({ total, method: paymentMethod });
      clear();
      return;
    }

    const payload = {
      items: items.map((it) => ({ productId: it.product.id, expectedPriceSats:it.product.priceSats, qty: Math.max(1, Number(it.qty) || 1) })),
      customer: {
        ...form
      },
      paymentMethod,expectedShippingSats:shippingSatsDisplay
    };
    try {
      const r = await api.post("/checkout/create-invoice", payload);
      const pm = r.data?.paymentMethod || paymentMethod;
      const nextInv = { ...r.data, paymentMethod: pm, provider };
      resolvedRef.current = false;
      setInv(nextInv);
      saveActivePayment(nextInv);
      setStatus("PENDING");
      setShowPay(true);
    } catch (e) {
      const code = e?.response?.data?.error;
      if(code==="SHIPPING_CHANGED"&&Number.isSafeInteger(e.response?.data?.shippingSats)&&e.response.data.shippingSats>=0){
        setShippingReview({key:shippingKey,old:shippingSatsDisplay,price:e.response.data.shippingSats,accepted:false});
        return;
      }
      if (code === "PRICE_CHANGED") {
        await pricing.review?.().catch(() => {});
        return alert(tx("Prices changed. Review your total before paying.","I prezzi sono cambiati. Controlla il totale prima di pagare."));
      }
      if (code === "PRICE_UNAVAILABLE") return alert(tx("A price is temporarily unavailable. Please try again later.","Un prezzo è temporaneamente indisponibile. Riprova più tardi."));
      alert(e?.response?.data?.error || tx("Failed to create invoice", "Impossibile creare la fattura"));
    }
  }

  return (
    <section className="checkout-layout bc-checkout-page">
      <div className="bc-checkout-heading">
        <h1>{tx("Checkout", "Cassa")}</h1>
        {PREVIEW_MODE && (
          <p role="note">
            {tx("PREVIEW — Use fictional details only. No real payments or orders.", "ANTEPRIMA — Usa soltanto dati fittizi. Nessun pagamento o ordine reale.")}
          </p>
        )}
        <button
          type="button"
          className="back-link"
          onClick={() => nav("/")}
        >
          <span aria-hidden="true">←</span>
          <span>{tx("Home", "Home")}</span>
        </button>
      </div>
      {/* Checkout details */}
      <div className="checkout-form-panel">
        <PriceNotice {...pricing} tx={tx}/>
        {quoteWaiting&&<aside role="status">{authoritative?.error?tx("Shipping quote unavailable.","Quotazione spedizione non disponibile."):tx("Checking shipping price…","Verifica tariffa di spedizione…")}{authoritative?.error&&<button type="button" onClick={()=>setQuoteRetry(v=>v+1)}>{tx("Retry","Riprova")}</button>}</aside>}
        {shippingPending && <aside role="alert" className="my-4 p-4 border rounded">
          <strong>{tx("Shipping price changed","La tariffa di spedizione è cambiata")}</strong>
          <p>{formatSats(reviewed.old)} → {formatSats(reviewed.price)} sats</p>
          <button type="button" className="text-action" onClick={()=>setShippingReview(r=>({...r,accepted:true}))}>{tx("Accept new shipping price","Accetta la nuova tariffa")}</button>
        </aside>}
          <div className="mt-6">
          <div className="checkout-step">
            <span>01</span>
            <div>
              <h2>{tx("Contact details", "Dati di contatto")}</h2>
              <p>{tx("Where we can reach you about this artwork.", "Come possiamo contattarti per quest’opera.")}</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="bc-checkout-label">
  <span>{tx("Email", "Email")} <span aria-hidden="true">*</span></span>
  <input
              className="bc-checkout-field"
              placeholder={tx("Email", "Email")}
              required
              aria-required="true"
              value={form.contactEmail}
              onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
              type="email"
            />
</label>
            <label className="bc-checkout-label">
  <span>{tx("Telegram", "Telegram")} <small>{tx("Optional", "Facoltativo")}</small></span>
  <input
              className="bc-checkout-field"
              placeholder={tx("Telegram", "Telegram")}
              value={form.contactTelegram}
              onChange={(e) => setForm({ ...form, contactTelegram: e.target.value })}
            />
</label>
            <label className="bc-checkout-label sm:col-span-2">
  <span>{tx("Nostr npub", "Nostr npub")} <small>{tx("Optional", "Facoltativo")}</small></span>
  <input
              className="bc-checkout-field"
              placeholder={tx("Nostr npub", "Nostr npub")}
              value={form.contactNostr}
              onChange={(e) => setForm({ ...form, contactNostr: e.target.value })}
            />
</label>
          </div>

          <div className="mt-2 text-xs bc-checkout-muted">
            {tx("Email is required. Telegram and Nostr are optional.", "L’email è obbligatoria. Telegram e Nostr sono facoltativi.")}
            {tx("Private updates go to your signed-in Nostr account. Guest npubs receive only the status.", "Gli aggiornamenti privati arrivano al tuo account Nostr autenticato. Da ospite la npub riceve solo lo stato.")}
          </div>
        </div>


        <div className="checkout-step">
            <span>02</span>
            <div>
              <h2>{tx("Shipping address", "Indirizzo di spedizione")}</h2>
              <p>{tx("The artwork’s destination.", "La destinazione della tua opera.")}</p>
            </div>
          </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="bc-checkout-label">
  <span>{tx("Name", "Nome")} <span aria-hidden="true">*</span></span>
  <input required
            className="bc-checkout-field"
            placeholder={tx("Name", "Nome")}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
</label>
          <label className="bc-checkout-label">
  <span>{tx("Surname", "Cognome")} <span aria-hidden="true">*</span></span>
  <input required
            className="bc-checkout-field"
            placeholder={tx("Surname", "Cognome")}
            value={form.surname}
            onChange={(e) => setForm({ ...form, surname: e.target.value })}
          />
</label>
          <label className="bc-checkout-label sm:col-span-2">
  <span>{tx("Address", "Indirizzo")} <span aria-hidden="true">*</span></span>
  <input required
            className="bc-checkout-field"
            placeholder={tx("Address", "Indirizzo")}
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
</label>
          <label className="bc-checkout-label">
  <span>{tx("City", "Città")} <span aria-hidden="true">*</span></span>
  <input required
            className="bc-checkout-field"
            placeholder={tx("City", "Città")}
            value={form.city}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
          />
</label>
          <label className="bc-checkout-label">
  <span>{tx("Province / State", "Provincia / Stato")} <span aria-hidden="true">*</span></span>
  <input required
            className="bc-checkout-field"
            placeholder={tx("Province / State", "Provincia / Stato")}
            value={form.province}
            onChange={(e) => setForm({ ...form, province: e.target.value })}
          />
</label>
          <label className="bc-checkout-label">
  <span>{tx("Postal code", "CAP")} <span aria-hidden="true">*</span></span>
  <input required
            className="bc-checkout-field"
            placeholder={tx("Postal code", "CAP")}
            value={form.postalCode}
            onChange={(e) => setForm({ ...form, postalCode: e.target.value })}
          />
</label>
          <label className="bc-checkout-label">
  <span>{tx("Country", "Paese")} <span aria-hidden="true">*</span></span>
  <select required
            className="bc-checkout-field"
            value={form.country}
            onChange={(e) => setForm({ ...form, country: e.target.value })}
          >
            <option value="" disabled>
              {tx("Country", "Paese")}
            </option>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
</label>
          <label className="bc-checkout-label sm:col-span-2">
  <span>{tx("Phone number", "Telefono")} <span aria-hidden="true">*</span></span>
  <input required
            className="bc-checkout-field"
            placeholder={tx("Phone number", "Telefono")}
            value={form.contactPhone}
            onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
            type="tel"
          />
</label>
        </div>

        <div className="mt-2 text-xs bc-checkout-muted">
          {tx("Couriers require a valid phone number to accept the parcel.", "Il corriere richiede un numero di telefono valido per la spedizione.")}
        </div>

        {/* Notes (optional) */}
        <div className="mt-6">

          <label className="bc-checkout-label">
  <span>{tx("Notes", "Note")} <small>{tx("Optional", "Facoltativo")}</small></span>
  <textarea
            rows={4}
            className="w-full bc-checkout-field"
            placeholder={tx("Notes", "Note")}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
</label>
        </div>

        <div className="mt-6">
          <div className="checkout-step">
            <span>03</span>
            <div>
              <h2>{tx("Payment method", "Metodo di pagamento")}</h2>
              <p>{tx("Choose your Bitcoin payment method.", "Scegli come pagare in Bitcoin.")}</p>
            </div>
          </div>
          <div className="checkout-methods">
            <button
              type="button"
              className={`checkout-method ${paymentMethod === "lightning" ? "active" : ""}`} aria-pressed={paymentMethod === "lightning"}
              onClick={() => changePaymentMethod("lightning")}
            >
              <span className="checkout-method-mark" aria-hidden="true">ϟ</span>
                <span>
                  <strong>Lightning</strong>
                  <small>{tx("Fast Bitcoin payment", "Pagamento rapido in Bitcoin")}</small>
                </span>
                <span className="checkout-radio" aria-hidden="true"/>
            </button>
            <button
              type="button"
              className={`checkout-method ${paymentMethod === "onchain" ? "active" : ""}`} aria-pressed={paymentMethod === "onchain"}
              onClick={() => {
                if (onchainAllowed) changePaymentMethod("onchain");
              }}
              disabled={!onchainAllowed}
            >
              <span className="checkout-method-mark" aria-hidden="true">₿</span>
                <span>
                  <strong>On-chain Bitcoin</strong>
                  <small>{tx("Wallet-to-wallet payment", "Pagamento diretto tra wallet")}</small>
                </span>
                <span className="checkout-radio" aria-hidden="true"/>
            </button>
          </div>
          <div className="mt-2 text-xs bc-checkout-muted">
            {tx("Lightning payments are usually instant. On-chain payments are monitored automatically until confirmation.", "I pagamenti Lightning sono generalmente immediati. I pagamenti on-chain vengono monitorati automaticamente fino alla conferma.")}
            {!onchainAllowed && paymentConfig?.onchainMinSats ? (
              <div className="bc-checkout-warning mt-1">
                {tx("On-chain available from", "Pagamento on-chain disponibile da")} {formatSats(paymentConfig.onchainMinSats)} sats.
              </div>
            ) : null}
          </div>
        </div>

        {!inv && (
          <AsyncButton
            className="mt-6 pay-now-btn button-dark checkout-submit"
            disabled={pricing.changes.length>0||shippingPending||quoteWaiting}
            onClick={submit}
            busyText={paymentMethod === "onchain" ? tx("Creating on-chain request…", "Creazione richiesta on-chain…") : tx("Creating invoice…", "Creazione fattura…")}
          >
            {PREVIEW_MODE ? tx("Simulate payment", "Simula pagamento") : tx("Pay Now", "Paga ora")}
          </AsyncButton>
        )}
      </div>

      {/* Order summary */}
      <aside className="checkout-summary">
        <span className="eyebrow">{tx("Your selection", "La tua selezione")}</span>
          <h2>{tx("Order Summary", "Riepilogo dell’ordine")}</h2>
        <ul className="space-y-3">
          {items.map((it) => {
            const img = absoluteApiUrl(
              it.product.previewImage ||
              it.product.mainImageThumbAbsoluteUrl ||
              it.product.mainImageThumbUrl ||
              it.product.mainImageAbsoluteUrl ||
              it.product.mainImageUrl ||
              it.product.imageUrls?.[0] ||
              it.product.thumbUrls?.[0] ||
              (Array.isArray(it.product.images) ? it.product.images[0] : null)
            );
            return (
              <li key={it.product.id} className="checkout-summary-item">
                <div className="bc-checkout-image">
                  {img ? (
                    <img
                      src={img}
                      className="w-full h-full object-contain"
                      alt=""
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-full h-full grid place-items-center bc-checkout-muted text-xs">
                      Art
                    </div>
                  )}
                </div>
                <div className="flex-1">
                  <strong>{it.product.title}</strong>
                  {Number.isFinite(it.qty) && it.qty > 1 ? (
                    <div className="bc-checkout-muted text-sm">
                      {formatSats(it.product.priceSats)} sats × {it.qty}
                    </div>
                  ) : null}
                </div>
                {Number.isFinite(it.qty) && it.qty > 1 ? (
                  <div className="text-right text-sm bc-checkout-muted">
                    <div>{tx("Qty:", "Qtà:")} {it.qty}</div>
                    <div className="font-semibold">
                      {formatSats((it.product.priceSats || 0) * it.qty)} sats
                    </div>
                  </div>
                ) : (
                  <div className="text-right font-semibold">
                    {formatSats(it.product.priceSats)} sats
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <div className="checkout-total-row">
          <div className="bc-checkout-muted">{tx("Subtotal", "Subtotale")}</div>
          <div className="font-medium">{formatSats(subtotalSats)} sats</div>
        </div>
        <div className="checkout-total-row">
          <div className="bc-checkout-muted">{tx("Shipping", "Spedizione")} ({shipLabel})</div>
          <div className="text-right">
            {shippingUnavailable ? (
              <span className="bc-checkout-warning font-medium text-sm">{tx("Not available", "Non disponibile")}</span>
            ) : shippingSatsDisplay === 0 ? (
              <span className="font-semibold uppercase">{tx("FREE", "GRATUITA")}</span>
            ) : (
              <span className="font-medium">{formatSats(shippingSatsDisplay)} sats</span>
            )}
          </div>
        </div>
        {shippingUnavailable && (
          <div className="mt-2 text-xs bc-checkout-warning">
            {tx("Shipping is not available for", "Spedizione non disponibile per")} {countryLabel}. {tx("Choose a different country or contact us.", "Scegli un altro paese o contattaci.")}
          </div>
        )}
        <div className="checkout-total-row checkout-grand-total">
          <div className="font-semibold">{tx("Total", "Totale")}</div>
          <div className="font-semibold">{formatSats(total)} sats</div>
        </div>

        {inv && (
          <div className="mt-6 text-sm bc-checkout-muted">
            {paymentMethod === "onchain" ? tx("On-chain amount (satoshis): ", "Importo on-chain (satoshi): ") : tx("Invoice amount (satoshis): ", "Importo fattura (satoshi): ")}
            <span className="font-semibold">
              {paymentMethod === "onchain"
                ? formatSats(inv.onchainAmountSats || inv.satoshis || total)
                : formatSats(inv.satoshis ?? inv.totalSats)}
            </span>
            {paymentMethod === "onchain" && paymentConfig?.onchainMinSats ? (
              <span className="ml-2 text-xs bc-checkout-muted">(min {formatSats(paymentConfig.onchainMinSats)} sats)</span>
            ) : null}
          </div>
        )}
      </aside>

      {/* QR Modal */}
      <AnimatePresence>
        {showPay && inv && (
          inv.paymentMethod === "onchain" ? (
            <OnchainModal
              onClose={() => setShowPay(false)}
              status={status}
              live={sseConnected}
              onchainAddress={inv.onchainAddress}
              onchainAmountSats={inv.onchainAmountSats}
              bip21={inv.onchainBip21}
            />
          ) : (
            <PayModal
              onClose={() => setShowPay(false)}
              paymentRequest={inv.paymentRequest}
              satoshis={inv.satoshis ?? inv.totalSats}
              status={status}
              live={sseConnected}
            />
          )
        )}
      </AnimatePresence>
    </section>
  );
}

function OnchainModal({ onClose, status, live, onchainAddress, onchainAmountSats, bip21 }) {
  const { language } = useStorefrontLanguage();
  const tx = (en, it) => language === "it" ? it : en;
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [copiedUri, setCopiedUri] = useState(false);
  const reduce = useReducedMotion();
  const [now, setNow] = useState(Date.now());
  const [startMs] = useState(() => Date.now());
  useStatusFeedback(status);

  const sats = Math.max(0, Math.floor(Number(onchainAmountSats || 0)));
  const btcAmount = sats > 0 ? (sats / 1e8).toFixed(8).replace(/0+$/, "").replace(/\.$/, "") : "";
  const uri = bip21 || (onchainAddress ? `bitcoin:${onchainAddress}${btcAmount ? `?amount=${btcAmount}` : ""}` : "");

  const statusUpper = String(status || "PENDING").toUpperCase();
  const statusLabel = (() => {
    switch (statusUpper) {
      case "MEMPOOL": return tx("Seen in mempool 🎉", "Pagamento rilevato nella mempool");
      case "CONFIRMED": return tx("Confirmed on-chain", "Confermato on-chain");
      case "PAID": return tx("Payment completed", "Pagamento completato");
      case "FAILED": return tx("Failed", "Non riuscito");
      case "EXPIRED": return tx("Expired", "Scaduto");
      default: return tx("Waiting for payment", "In attesa del pagamento");
    }
  })();
  const statusClass = (() => {
    if (statusUpper === "PAID") return "bg-emerald-600 text-emerald-50 ring-emerald-200/80";
    if (statusUpper === "CONFIRMED" || statusUpper === "MEMPOOL") return "bg-blue-600 text-blue-50 ring-blue-200/80";
    if (statusUpper === "FAILED" || statusUpper === "EXPIRED") return "bg-rose-600 text-rose-50 ring-rose-200/80";
    return "bg-amber-600 text-amber-50 ring-amber-200/80";
  })();

  async function copyValue(val, setter) {
    try {
      await navigator.clipboard.writeText(val || "");
      setter(true);
      setTimeout(() => setter(false), 1500);
    } catch {}
  }

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const expiryMs = startMs + 2 * 60 * 60 * 1000; // 2h from modal open
  const secsLeft = Math.max(0, Math.floor((expiryMs - now) / 1000));
  const countdown = (() => {
    const h = Math.floor(secsLeft / 3600);
    const m = Math.floor((secsLeft % 3600) / 60);
    const s = secsLeft % 60;
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  })();

  const isMempool = statusUpper === "MEMPOOL";

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center"
      initial={reduce ? false : { opacity: 0 }}
      animate={reduce ? {} : { opacity: 1 }}
      exit={reduce ? {} : { opacity: 0 }}
    >
      <div className="absolute inset-0 bg-black/70" onClick={onClose} />
      <motion.div
        initial={reduce ? false : { y: 20, opacity: 0 }}
        animate={reduce ? {} : { y: 0, opacity: 1 }}
        exit={reduce ? {} : { y: 20, opacity: 0 }}
        className="relative w-full max-w-md mx-auto p-6 rounded-3xl bg-slate-900 ring-1 ring-white/10"
      >
        <div className="flex items-center gap-2">
          <div className="text-lg font-semibold">{tx("Pay on-chain 🪙", "Paga on-chain ₿")}</div>
          <span
            className={`ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] ${
              live
                ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30"
                : "bg-yellow-500/10 text-yellow-200 ring-1 ring-yellow-400/30"
            }`}
            title={live ? tx("Live updates via SSE", "Aggiornamenti in tempo reale") : tx("Syncing via fallback polling", "Sincronizzazione periodica")}
          >
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                live ? "bg-emerald-400" : "bg-yellow-300 animate-pulse"
              }`}
            />
            {live ? tx("LIVE", "IN DIRETTA") : tx("SYNCING", "SINCRONIZZAZIONE")}
          </span>
        </div>
        <div className="mt-2 text-white/80">
          {tx("Pay once to this address with the exact amount. We’ll see it in mempool and confirm once in the block. We’ll contact you within 24h to arrange shipping.", "Effettua un solo pagamento a questo indirizzo, per l’importo esatto. Rileveremo la transazione nella mempool e attenderemo la conferma sulla blockchain. Ti contatteremo entro 24 ore per organizzare la spedizione.")}
        </div>

        <div className="mt-3 flex flex-wrap gap-3 items-center">
          <div className="text-xl font-semibold">{formatSats(sats)} sats</div>
          {btcAmount && <div className="px-2 py-1 rounded-lg bg-slate-800 ring-1 ring-white/10 text-sm text-white/70">{btcAmount} BTC</div>}
          <motion.span
            key={statusUpper}
            initial={reduce ? false : { scale: 0.9, opacity: 0.6 }}
            animate={reduce ? {} : { scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 260, damping: 18 }}
            className={`inline-flex items-center gap-2 px-3 py-1 rounded-none text-xs font-medium ring-2 ${statusClass}`}
          >
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-current/80" />
            {statusLabel}
          </motion.span>
          <span className="ml-auto text-xs text-white/70">
            {tx("Expires in", "Scade tra")} <span className="font-semibold text-white">{countdown}</span>
          </span>
        </div>
        <div className="mt-4 grid place-items-center">
          {!isMempool ? (
            <>
              {uri ? (
                <QR value={uri} href={uri} asLink className="rounded-2xl" ariaLabel={tx("Open in on-chain wallet", "Apri nel wallet on-chain")} />
              ) : (
                <div className="w-40 h-40 rounded-2xl bg-slate-800 ring-1 ring-white/10 grid place-items-center text-white/60">
                  {tx("Missing address", "Indirizzo mancante")}
                </div>
              )}
              <div className="mt-2 text-xs text-white/60 text-center px-4">
                {tx("Scan with your on-chain wallet or tap to open if supported.", "Scansiona con il tuo wallet on-chain oppure tocca il QR per aprirlo, se supportato.")}
              </div>
            </>
          ) : (
            <div className="w-48 h-40 rounded-2xl bg-slate-900 ring-1 ring-white/10 grid place-items-center">
              <div className="flex flex-col items-center gap-2 text-white/80 text-sm">
                <div className="inline-flex gap-1">
                  <motion.span
                    className="inline-block h-2.5 w-2.5 rounded-full bg-white/90"
                    animate={reduce ? {} : { x: [0, 10, 0], opacity: [0.5, 1, 0.5] }}
                    transition={{ repeat: Infinity, duration: 1.2, ease: "easeInOut", delay: 0 }}
                  />
                  <motion.span
                    className="inline-block h-2.5 w-2.5 rounded-full bg-white/80"
                    animate={reduce ? {} : { x: [0, 10, 0], opacity: [0.5, 1, 0.5] }}
                    transition={{ repeat: Infinity, duration: 1.2, ease: "easeInOut", delay: 0.2 }}
                  />
                  <motion.span
                    className="inline-block h-2.5 w-2.5 rounded-full bg-white/70"
                    animate={reduce ? {} : { x: [0, 10, 0], opacity: [0.5, 1, 0.5] }}
                    transition={{ repeat: Infinity, duration: 1.2, ease: "easeInOut", delay: 0.4 }}
                  />
                </div>
                <div className="text-center text-white/80 text-xs px-3">
                  {tx("Hooray! We spotted your payment in mempool. Hang in there—once this hits the first confirmation, we’ll settle the payment automatically.", "Abbiamo rilevato il tuo pagamento nella mempool. Alla prima conferma il pagamento verrà registrato automaticamente.")}
                </div>
              </div>
            </div>
          )}
        </div>

        {!isMempool && (
          <div className="mt-5 space-y-3">
            <div>
              <label className="block text-sm text-white/70 mb-1">{tx("Address", "Indirizzo Bitcoin")}</label>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={onchainAddress || ""}
                  onFocus={(e) => e.target.select()}
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-950 ring-1 ring-white/10 font-mono text-xs break-all"
                />
                <button
                  onClick={() => copyValue(onchainAddress, setCopiedAddr)}
                  className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10"
                  title={tx("Copy address", "Copia indirizzo")}
                >
                  {copiedAddr ? tx("Copied!", "Copiato!") : tx("Copy", "Copia")}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-sm text-white/70 mb-1">{tx("BIP-21 link", "Link BIP-21")}</label>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={uri}
                  onFocus={(e) => e.target.select()}
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-950 ring-1 ring-white/10 font-mono text-xs break-all"
                />
                <button
                  onClick={() => copyValue(uri, setCopiedUri)}
                  className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10"
                  title={tx("Copy payment link", "Copia link di pagamento")}
                >
                  {copiedUri ? tx("Copied!", "Copiato!") : tx("Copy", "Copia")}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="mt-4 text-sm text-white/80">
          {tx("Status:", "Stato:")} <span className="font-semibold">{statusLabel}</span>
        </div>
        <div className="mt-1 text-xs text-white/60">
          {tx("Use normal or higher miner fees. Very low-fee transactions may not confirm before the timeout.", "Utilizza commissioni di rete normali o superiori. Commissioni troppo basse potrebbero ritardare la conferma oltre il tempo previsto.")}
        </div>

        <div className="mt-6 text-right">
          <button className="px-3 py-2 rounded-xl bg-slate-900 ring-1 ring-white/10" onClick={onClose}>
            {tx("Close", "Chiudi")}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// Shared: tiny audible + animation cue on status change
const audioCtxSingleton = (() => {
  let ctx = null;
  return () => {
    if (typeof window === "undefined") return null;
    if (ctx) return ctx;
    const Klass = window.AudioContext || window.webkitAudioContext;
    if (!Klass) return null;
    ctx = new Klass();
    return ctx;
  };
})();

function playPing() {
  try {
    const ctx = audioCtxSingleton();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(880, now);
    osc.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.start(now);
    osc.stop(now + 0.21);
  } catch {}
}

function useStatusFeedback(status) {
  const prev = useRef(status);
  useEffect(() => {
    const s = String(status || "").trim();
    if (prev.current && prev.current !== s && s) {
      playPing();
    }
    prev.current = s;
  }, [status]);
}

/** ---------- PayModal with countdown (timestamp-free), wake lock, no ring ---------- */
function PayModal({ onClose, paymentRequest, satoshis, status, live }) {
  const { language } = useStorefrontLanguage();
  const tx = (en, it) => language === "it" ? it : en;
  const [copied, setCopied] = useState(false);
  const lightningHref = `lightning:${paymentRequest || ""}`;
  // IMPORTANT: call hooks unconditionally (no optional chaining here)
  const reduce = useReducedMotion();
  useStatusFeedback(status);

  // Decode only expiry seconds; ignore invoice timestamp to avoid skew
  const [expirySecs, setExpirySecs] = useState(null);
  useEffect(() => {
    try {
      if (!paymentRequest) return;
      const decoded = decodeBolt11(paymentRequest);
      const exp = Number(decoded.sections.find((s) => s.name === "expiry")?.value);
      setExpirySecs(Number.isFinite(exp) && exp > 0 ? exp : 3600); // default 1h if missing
    } catch {
      setExpirySecs(3600);
    }
  }, [paymentRequest]);

  // Countdown from local start time: always begins at expirySecs and counts down
  const [startMs, setStartMs] = useState(() => Date.now());
  useEffect(() => {
    setStartMs(Date.now()); // reset the timer when a new invoice is shown
  }, [paymentRequest]);

  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const secsElapsed = Math.floor((now - startMs) / 1000);
  const secsLeft = expirySecs != null ? Math.max(0, expirySecs - secsElapsed) : null;
  const expired = secsLeft === 0 && expirySecs != null;

  // Screen wake lock (best effort)
  useEffect(() => {
    let sentinel;
    let released = false;
    async function lock() {
      try {
        if ("wakeLock" in navigator && navigator.wakeLock?.request) {
          sentinel = await navigator.wakeLock.request("screen");
          sentinel.addEventListener?.("release", () => {});
        }
      } catch {}
    }
    lock();
    return () => {
      try {
        if (!released && sentinel?.release) {
          sentinel.release();
          released = true;
        }
      } catch {}
    };
  }, []);

  function mmss(s) {
    if (s === null || s === undefined) return "—";
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m)}:${String(r).padStart(2, "0")}`;
  }

  async function copyInvoice() {
    try {
      await navigator.clipboard.writeText(paymentRequest || "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  }

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center"
      initial={reduce ? false : { opacity: 0 }}
      animate={reduce ? {} : { opacity: 1 }}
      exit={reduce ? {} : { opacity: 0 }}
    >
      <div className="absolute inset-0 bg-black/70" onClick={onClose} />
      <motion.div
        initial={reduce ? false : { y: 20, opacity: 0 }}
        animate={reduce ? {} : { y: 0, opacity: 1 }}
        exit={reduce ? {} : { y: 20, opacity: 0 }}
        className="relative w-full max-w-md mx-auto p-6 rounded-3xl bg-slate-900 ring-1 ring-white/10"
      >
        <div className="flex items-center gap-2">
          <div className="text-lg font-semibold">{tx("Pay with Lightning ⚡", "Paga con Lightning ⚡")}</div>
          <span
            className={`ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] ${
              live
                ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30"
                : "bg-yellow-500/10 text-yellow-200 ring-1 ring-yellow-400/30"
            }`}
            title={live ? tx("Live updates via SSE", "Aggiornamenti in tempo reale") : tx("Syncing via fallback polling", "Sincronizzazione periodica")}
          >
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                live ? "bg-emerald-400" : "bg-yellow-300 animate-pulse"
              }`}
            />
            {live ? tx("LIVE", "IN DIRETTA") : tx("SYNCING", "SINCRONIZZAZIONE")}
          </span>
        </div>
        <div className="mt-2 text-white/80">{tx("Tap the QR to open your wallet or copy the invoice:", "Tocca il QR per aprire il wallet oppure copia la fattura:")}</div>
        <div className="mt-2 text-xl font-semibold">{formatSats(satoshis)} sats</div>

        {/* QR only */}
        <div className="mt-4 grid place-items-center">
          <div className={`rounded-2xl ${expired ? "opacity-40 pointer-events-none" : "opacity-100"}`}>
            <QR value={paymentRequest} asLink={!expired} className="rounded-2xl min-w-[200px] min-h-[200px]" />
          </div>
          <div className="mt-2 text-xs text-white/60">
            {expired ? tx("Invoice expired – create a new one.", "Fattura scaduta: creane una nuova.") : tx("Tip: On mobile, tap the QR to open your wallet.", "Su smartphone, tocca il QR per aprire il wallet.")}
          </div>

          {/* Countdown */}
          <div className="mt-3 text-sm">
            <span className="text-white/70">{tx("Time left:", "Tempo rimanente:")}</span>{" "}
            <span className={`font-semibold ${expired ? "text-red-300" : ""}`}>{mmss(secsLeft)}</span>
          </div>
        </div>

        {/* Copyable invoice string */}
        <div className="mt-5">
          <label className="block text-sm text-white/70 mb-1">{tx("Lightning Invoice", "Fattura Lightning")}</label>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={paymentRequest || ""}
              onFocus={(e) => e.target.select()}
              className="flex-1 px-3 py-2 rounded-xl bg-slate-950 ring-1 ring-white/10 font-mono text-xs break-all"
            />
            <button onClick={copyInvoice} className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10" title={tx("Copy invoice", "Copia fattura")}>
              {copied ? tx("Copied!", "Copiato!") : tx("Copy", "Copia")}
            </button>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <a
              href={lightningHref}
              className={`px-3 py-2 rounded-2xl ${
                expired ? "bg-slate-800 ring-1 ring-white/10 cursor-not-allowed" : "bg-indigo-500/90 hover:bg-indigo-500"
              }`}
              aria-disabled={expired}
              onClick={(e) => {
                if (expired) e.preventDefault();
              }}
            >
              {tx("Open in wallet", "Apri nel wallet")}
            </a>
            {expired && (
              <button className="px-3 py-2 rounded-2xl bg-slate-800 ring-1 ring-white/10" onClick={onClose} title={tx("Close and create a new invoice", "Chiudi e crea una nuova fattura")}>
                {tx("Close", "Chiudi")}
              </button>
            )}
          </div>
        </div>

      <div className="mt-4 text-sm text-white/80" aria-live="polite">
          {tx("Status:", "Stato:")} <span className="font-semibold">{({ PENDING: tx("Pending", "In attesa"), PAID: tx("Paid", "Pagato"), EXPIRED: tx("Expired", "Scaduto"), FAILED: tx("Failed", "Non riuscito") })[String(status || "PENDING").toUpperCase()] || status}</span>
        </div>
        <div className="mt-1 text-xs text-white/60">{tx("Once paid, we’ll contact you within 24h to arrange shipping.", "Dopo il pagamento ti contatteremo entro 24 ore per organizzare la spedizione.")}</div>

        {!expired && (
          <div className="mt-6 text-right">
            <button className="px-3 py-2 rounded-xl bg-slate-900 ring-1 ring-white/10" onClick={onClose}>
              {tx("Close", "Chiudi")}
            </button>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
