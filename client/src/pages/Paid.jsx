import React, { useEffect, useMemo, useState } from "react";
import { useParams, Link } from "react-router-dom";
import api, { absoluteApiUrl } from "../services/api.js";
import { formatSats } from "../utils/format.js";
import QR from "../components/QR.jsx";
import { useStorefrontLanguage } from "../store/storefrontLanguage.jsx";

const PREVIEW_MODE = import.meta.env.VITE_PREVIEW_MODE === "true";

const DEMO_ORDER = {
  id: "DEMO-001",
  status: "PAID",
  paymentMethod: "lightning",
  items: [{
    productId: "demo-artwork",
    title: "Demo artwork",
    qty: 1,
    priceSats: 150000
  }],
  subtotalSats: 150000,
  shippingSats: 0,
  totalSats: 150000,
  name: "Demo",
  surname: "Customer",
  address: "Demo address",
  country: "Italy",
  contactEmail: "customer@example.invalid",
  courier: "Demo courier",
  tracking: "DEMO-TRACKING-001",
  notes: ""
};

/**
 * Paid page:
 * - Still uses the payment hash route param to find the order (not displayed).
 * - Enhancements:
 *   • English status labels on the badge.
 *   • No payment hash shown.
 *   • Prominent, copyable Order ID.
 *   • If SHIPPED, show a shipped headline and courier/tracking details.
 *   • Pretty receipt with thumbnails, address, contacts, notes.
 *   • Simple status timeline (PAID → PREPARATION → SHIPPED).
 */
export default function Paid() {
  const { hash } = useParams();
  const { language } = useStorefrontLanguage();
  const tx = (en, it) => language === "it" ? it : en;
  const [demoStatus, setDemoStatus] = useState("PAID");

  const [orders, setOrders] = useState([]);
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [prodCache, setProdCache] = useState({}); // productId -> product detail (with thumbUrls)
  const [copying, setCopying] = useState({ id: false });

  const statusUpper = useMemo(() => String(order?.status || "").toUpperCase(), [order?.status]);
  const paymentMethod = useMemo(
    () => String(order?.paymentMethod || "lightning").toLowerCase(),
    [order?.paymentMethod]
  );
  const isLightning = paymentMethod === "lightning";
  const isOnchain = paymentMethod === "onchain";
  const unsupportedOnchain = isOnchain &&
    !["xpub", "btcpay"].includes(
      String(order?.onchainProvider || "").toLowerCase()
    );
  const isPendingLike = statusUpper === "PENDING" || statusUpper === "MEMPOOL" || statusUpper === "CONFIRMED";
  const paymentInFlight = statusUpper === "MEMPOOL" || statusUpper === "CONFIRMED";
  const isShipped = statusUpper === "SHIPPED";
  const isPrep = statusUpper === "PREPARATION" || isShipped;
  const isPaid = statusUpper === "PAID" || isPrep;
  const invoiceSats = Math.max(0, Number(order?.totalSats || 0));
  const onchainAmountSats = Math.max(
    0,
    Number(order?.onchainAmountSats || order?.boltzExpectedAmountSats || invoiceSats)
  );
  const lightningUri = useMemo(
    () => (order?.paymentRequest ? `lightning:${order.paymentRequest}` : ""),
    [order?.paymentRequest]
  );
  const bip21 = useMemo(() => {
    if (order?.onchainBip21) return order.onchainBip21;
    const addr = order?.onchainAddress || order?.boltzAddress;
    if (!addr) return "";
    const btc = onchainAmountSats > 0
      ? (onchainAmountSats / 1e8).toFixed(8).replace(/0+$/, "").replace(/\.$/, "")
      : "";
    return `bitcoin:${addr}${btc ? `?amount=${btc}` : ""}`;
  }, [order?.onchainAddress, order?.boltzAddress, order?.onchainBip21, onchainAmountSats]);
  const canResumePayment =
    !unsupportedOnchain &&
    isPendingLike &&
    ((isLightning && !!order?.paymentRequest) || (isOnchain && (!!order?.onchainAddress || !!order?.onchainBip21 || !!order?.boltzAddress)));

  // load /api/orders/mine and pick the order by paymentHash
  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (PREVIEW_MODE) {
        setOrder({
          ...DEMO_ORDER,
          status: demoStatus
        });
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const r = await api.get("/orders/mine");
        if (cancelled) return;
        const list = Array.isArray(r.data) ? r.data : [];
        setOrders(list);
        const match = list.find((o) => {
          const needle = String(hash || "");
          const candidates = [
            String(o.paymentHash || ""),
            String(o.id || ""),
            String(o.onchainId || o.onchainSwapId || ""),
            String(o.boltzSwapId || "")
          ].filter(Boolean);
          return candidates.includes(needle);
        });
        setOrder(match || null);

        // prefetch product data for thumbnails
        if (match && Array.isArray(match.items)) {
          const uniqueIds = Array.from(new Set(match.items.map((it) => it.productId).filter(Boolean)));
          if (uniqueIds.length) {
            const results = await Promise.all(
              uniqueIds.map(async (pid) => {
                try {
                  const pr = await api.get(`/products/${pid}`);
                  return [pid, pr.data];
                } catch {
                  return [pid, null];
                }
              })
            );
            if (!cancelled) {
              const dict = {};
              for (const [pid, val] of results) dict[pid] = val;
              setProdCache(dict);
            }
          }
        }
      } catch {
        if (!cancelled) {
          setOrders([]);
          setOrder(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [hash, demoStatus]);

  useEffect(() => {
    if (PREVIEW_MODE) return;
    const hashRef = order?.paymentHash;
    const swapRef = order?.onchainId || order?.onchainSwapId || order?.boltzSwapId;
    if (!order || !isPendingLike || unsupportedOnchain) return;
    if (isOnchain && !swapRef) return;
    if (!isOnchain && !hashRef) return;
    let cancelled = false;
    let timer;

    const poll = async () => {
      if (cancelled) return;
      try {
        let st = "";
        if (isOnchain && swapRef) {
          const r = await api.get(`/payments/${swapRef}/status`);
          st = String(r.data?.status || "").toUpperCase();
        } else if (hashRef) {
          const r = await api.get(`/payments/${hashRef}/status`);
          st = String(r.data?.status || "").toUpperCase();
        }
        if (st && st !== statusUpper) {
          setOrder((prev) => (prev && prev.id === order.id ? { ...prev, status: st } : prev));
        }
        if (st === "PAID" || st === "EXPIRED" || st === "FAILED") return;
      } catch {}
      timer = setTimeout(poll, isOnchain ? 5000 : 3000);
    };

    poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [order?.id, order?.paymentHash, order?.onchainId, order?.onchainSwapId, order?.boltzSwapId, isOnchain, isPendingLike, statusUpper, unsupportedOnchain]);

  const storeDate = useMemo(() => {
    if (!order?.createdAt) return "";
    try { return new Date(order.createdAt).toLocaleString(); } catch { return ""; }
  }, [order?.createdAt]);

  const statusLabel = useMemo(() => {
    if (statusUpper === "PENDING") return "PENDING";
    if (statusUpper === "MEMPOOL") return "MEMPOOL";
    if (statusUpper === "CONFIRMED") return "CONFIRMED";
    if (statusUpper === "PAID") return "PAID";
    if (statusUpper === "PREPARATION") return "IN PREPARATION";
    if (statusUpper === "SHIPPED") return "SHIPPED";
    if (statusUpper === "EXPIRED") return "EXPIRED";
    if (statusUpper === "FAILED") return "FAILED";
    return statusUpper;
  }, [statusUpper]);

  function statusBadgeClasses(s) {
    switch (String(s || "").toUpperCase()) {
      case "PENDING": return "bg-amber-600/30 text-amber-200 ring-amber-400/30";
      case "MEMPOOL":
      case "CONFIRMED": return "bg-blue-600/30 text-blue-200 ring-blue-400/30";
      case "PAID": return "bg-emerald-600/30 text-emerald-200 ring-emerald-400/30";
      case "PREPARATION": return "bg-amber-600/30 text-amber-200 ring-amber-400/30";
      case "SHIPPED": return "bg-blue-600/30 text-blue-200 ring-blue-400/30";
      case "EXPIRED":
      case "FAILED": return "bg-rose-600/30 text-rose-200 ring-rose-400/30";
      default: return "bg-white/10 text-white/80 ring-white/20";
    }
  }

  function thumbFor(productId) {
    const p = prodCache[productId];
    if (!p) return "";
    const idx = Number.isInteger(p.mainImageIndex) ? p.mainImageIndex : 0;
    const arr = Array.isArray(p.thumbUrls) ? p.thumbUrls : [];
    if (arr[idx]) return absoluteApiUrl(arr[idx]);
    if (arr[0]) return absoluteApiUrl(arr[0]);
    const full = Array.isArray(p.imageUrls) ? p.imageUrls : [];
    if (full[idx]) return absoluteApiUrl(full[idx]);
    if (full[0]) return absoluteApiUrl(full[0]);
    // legacy: products API body may include base64 images; avoid huge inline <img>
    return "";
  }

  async function copy(val, which) {
    try {
      await navigator.clipboard.writeText(String(val || ""));
      setCopying((c) => ({ ...c, [which]: true }));
      setTimeout(() => setCopying((c) => ({ ...c, [which]: false })), 900);
    } catch {}
  }

  function stepClasses(active) {
    return active
      ? "border-emerald-400/60 text-white"
      : "border-white/15 text-white/70";
  }
  const isFailed = statusUpper === "FAILED" || statusUpper === "EXPIRED";

  const firstStepLabel = !order
    ? tx("Awaiting order details", "In attesa dei dettagli dell’ordine")
    : isFailed
    ? tx("Payment not completed", "Pagamento non completato")
    : isPendingLike
      ? tx("Awaiting payment", "In attesa del pagamento")
      : tx("Payment received", "Pagamento ricevuto");
  const firstStepCopy = !order
    ? ""
    : isFailed
    ? tx("This invoice was not completed. Create a new one from checkout.", "Pagamento non completato. Crea una nuova fattura dalla cassa.")
    : isPendingLike
      ? tx("Pay the invoice to confirm your order.", "Completa il pagamento per confermare l’ordine.")
      : tx("We’re verifying and tagging your order.", "Il pagamento è stato ricevuto.");

  const heroTitle = (() => {
    if (loading) return tx("Loading your order…", "Caricamento dell’ordine…");
    if (!order) return tx("Order not found", "Ordine non trovato");
    if (isShipped) return tx("Your order has shipped", "Il tuo ordine è stato spedito");
    if (paymentInFlight) return tx("Payment detected", "Pagamento rilevato");
    if (isPendingLike && unsupportedOnchain)
      return tx("Payment method no longer supported", "Metodo di pagamento non più supportato");
    if (isPendingLike) return tx("Awaiting your payment", "In attesa del pagamento");
    if (isFailed) return tx("Payment not completed", "Pagamento non completato");
    if (isPrep) return tx("Your order is being prepared", "Il tuo ordine è in preparazione");
    if (isPaid) return tx("Payment received", "Pagamento ricevuto");
    return tx("Order status", "Stato dell’ordine");
  })();

  const heroSubtitle = (() => {
    if (loading || !order) return "";
    if (isShipped) return tx("Below are your shipment details and your receipt.", "Qui trovi i dettagli della spedizione e la ricevuta.");
    if (paymentInFlight) return tx("We saw your transaction and will mark the order paid as soon as it finalizes.", "Abbiamo rilevato la transazione. Il pagamento sarà registrato appena confermato.");
    if (isPendingLike && unsupportedOnchain)
      return tx("Do not send funds to the old payment address. Contact the shop for assistance.", "Non inviare fondi al vecchio indirizzo di pagamento. Contatta il negozio per assistenza.");
    if (isPendingLike) return tx("Finish the invoice below if you lost it after reloading the page.", "Puoi completare il pagamento utilizzando la fattura qui sotto.");
    if (isFailed) return tx("This invoice was not completed. You can restart checkout if you still want the order.", "Il pagamento non è stato completato. Puoi tornare alla cassa.");
    return tx(
      "Thank you! We’ll contact you within 24 hours to confirm shipping details.",
      "Grazie! Ti contatteremo entro 24 ore per confermare i dettagli della spedizione."
    );
  })();

  return (
    <section className="pt-8 md:pt-12 bc-order-page">
      {PREVIEW_MODE && (
        <div className="bc-order-demo">
          <strong>{tx("PREVIEW — SIMULATION ONLY", "ANTEPRIMA — SOLO SIMULAZIONE")}</strong>
          <p>{tx(
            "Fictional order. No payment, shipment or notification.",
            "Ordine fittizio. Nessun pagamento, spedizione o notifica."
          )}</p>
          <div className="bc-order-demo-controls">
            {[
              ["PAID", tx("Paid", "Pagato")],
              ["PREPARATION", tx("Preparation", "In preparazione")],
              ["SHIPPED", tx("Shipped", "Spedito")]
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={demoStatus === value}
                className="filter"
                onClick={() => setDemoStatus(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="max-w-4xl mx-auto grid gap-6">
        {/* Header / hero */}
        <div className="rounded-3xl p-6 md:p-8 bg-slate-900 ring-1 ring-white/10 relative overflow-hidden">
          <div className="absolute inset-0 pointer-events-none opacity-20" aria-hidden>
            <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-indigo-500/20 blur-3xl" />
            <div className="absolute -left-24 -bottom-24 h-64 w-64 rounded-full bg-emerald-500/20 blur-3xl" />
          </div>

          <div className="relative">
            <div className="text-3xl md:text-4xl font-semibold">
              {heroTitle}
            </div>

            <div className="mt-2 text-white/80">
              {heroSubtitle}
            </div>

            {/* Status + date + prominent Order ID */}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <span className={`inline-flex items-center gap-2 px-2 py-1 rounded-xl text-xs ring-1 ${statusBadgeClasses(order?.status)}`}>
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-current/80" />
                {statusLabel}
              </span>

              {storeDate ? (
                <span className="text-xs text-white/70">• {storeDate}</span>
              ) : null}

              {order?.id ? (
                <div className="ml-auto flex items-center gap-2">
                  <div className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10 font-mono text-sm">
                    <span className="text-white/70 mr-2">{tx("Order ID", "ID ordine")}</span>
                    <span className="font-semibold">{order.id}</span>
                  </div>
                  <button
                    onClick={() => copy(order.id, "id")}
                    className="text-xs px-2 py-1 rounded-lg bg-slate-800 ring-1 ring-white/10"
                    title="Copy order ID"
                  >
                    {copying.id ? tx("Copied!", "Copiato!") : tx("Copy", "Copia")}
                  </button>
                </div>
              ) : null}
            </div>

            {/* Shipped details (courier + tracking) */}
            {isShipped && (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <div className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10">
                  <span className="text-white/70 mr-2">{tx("Courier", "Corriere")}</span>
                  <span className="font-semibold">{order?.courier || "-"}</span>
                </div>
                <div className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10 break-all">
                  <span className="text-white/70 mr-2">{tx("Tracking", "Tracciamento")}</span>
                  <span className="font-semibold">{order?.tracking || "-"}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {isPendingLike && (
          <div className="rounded-3xl p-6 md:p-7 bg-slate-900 ring-1 ring-white/10">
            <div className="flex flex-wrap items-start gap-3">
              <div className="flex-1 min-w-[240px]">
                <div className="text-lg font-semibold">
                  {paymentInFlight ? tx("Payment in progress", "Pagamento in corso") : tx("Complete your payment", "Completa il pagamento")}
                </div>
                <div className="mt-1 text-white/70">
                  {paymentInFlight
                    ? tx("We detected your transaction and will confirm it automatically.", "Abbiamo rilevato la transazione. La conferma sarà automatica.")
                    : tx("If you reloaded the page, you can pay the same invoice again below.", "Se hai ricaricato la pagina, puoi recuperare la fattura qui sotto.")}
                </div>
              </div>
              <span className={`inline-flex items-center gap-2 px-2 py-1 rounded-xl text-xs ring-1 ${statusBadgeClasses(statusUpper)}`}>
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-current/80" />
                {statusLabel}
              </span>
            </div>

            {canResumePayment ? (
              <div className="mt-4 grid md:grid-cols-[260px,1fr] gap-4 items-start">
                <div className="p-3 rounded-2xl bg-slate-950 ring-1 ring-white/10 grid place-items-center">
                  {isLightning ? (
                    lightningUri || order?.paymentRequest ? (
                      <QR
                        value={lightningUri || order?.paymentRequest}
                        href={lightningUri || undefined}
                        asLink
                        className="rounded-xl"
                      />
                    ) : (
                      <div className="w-40 h-40 rounded-xl bg-slate-800 ring-1 ring-white/10 grid place-items-center text-white/60">
                        Missing invoice
                      </div>
                    )
                  ) : (
                    bip21 || order?.onchainAddress || order?.boltzAddress ? (
                      <QR
                        value={bip21 || order?.onchainAddress || order?.boltzAddress}
                        href={bip21 || undefined}
                        asLink
                        className="rounded-xl"
                      />
                    ) : (
                      <div className="w-40 h-40 rounded-xl bg-slate-800 ring-1 ring-white/10 grid place-items-center text-white/60">
                        Missing address
                      </div>
                    )
                  )}
                  <div className="mt-2 text-xs text-white/60 text-center px-2">
                    {isLightning ? tx("Scan to pay the Lightning invoice.", "Scansiona per pagare tramite Lightning.") : tx("Scan to pay on-chain.", "Scansiona per pagare on-chain.")}
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="text-sm text-white/70">
                    Amount: <span className="font-semibold">{formatSats(isOnchain ? onchainAmountSats : invoiceSats)} sats</span>
                    {isOnchain && onchainAmountSats !== invoiceSats ? (
                      <span className="text-xs text-white/60 ml-2">(includes swap fee)</span>
                    ) : null}
                  </div>
                  {isLightning ? (
                    <>
                      <div className="px-3 py-2 rounded-xl bg-slate-950 ring-1 ring-white/10 font-mono text-xs break-all">
                        {order?.paymentRequest || tx("Missing invoice", "Fattura non disponibile")}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => copy(order?.paymentRequest, "invoice")}
                          className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10"
                        >
                          {copying.invoice ? tx("Copied!", "Copiato!") : tx("Copy invoice", "Copia fattura")}
                        </button>
                        {lightningUri ? (
                          <a
                            href={lightningUri}
                            className="px-3 py-2 rounded-xl bc-order-primary ring-1 ring-white/10"
                          >
                            Open wallet
                          </a>
                        ) : null}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="px-3 py-2 rounded-xl bg-slate-950 ring-1 ring-white/10 font-mono text-xs break-all">
                        {order?.onchainAddress || order?.boltzAddress || tx("Missing address", "Indirizzo non disponibile")}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => copy(order?.onchainAddress || order?.boltzAddress, "address")}
                          className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10"
                        >
                          {copying.address ? tx("Copied!", "Copiato!") : tx("Copy address", "Copia indirizzo")}
                        </button>
                        {bip21 ? (
                          <button
                            onClick={() => copy(bip21, "bip21")}
                            className="px-3 py-2 rounded-xl bg-slate-800 ring-1 ring-white/10"
                          >
                            {copying.bip21 ? tx("Copied!", "Copiato!") : tx("Copy BIP21", "Copia BIP21")}
                          </button>
                        ) : null}
                        {bip21 ? (
                          <a
                            href={bip21}
                            className="px-3 py-2 rounded-xl bc-order-primary ring-1 ring-white/10"
                          >
                            Open wallet
                          </a>
                        ) : null}
                      </div>
                    </>
                  )}
                  <div className="text-xs text-white/60">
                    Status: <span className="font-semibold text-white">{statusLabel}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-3 text-sm text-white/70">
                We couldn’t load your invoice details. Please restart checkout to generate a new one.
              </div>
            )}
          </div>
        )}

        {/* Receipt / summary */}
        <div className="rounded-3xl p-6 md:p-7 bg-slate-900 ring-1 ring-white/10">
          <div className="flex items-center gap-3">
            <div className="text-lg font-semibold">{tx("Order summary", "Riepilogo ordine")}</div>
            {loading && (
              <div className="ml-auto text-xs text-white/60">{tx("Loading your order…", "Caricamento dell’ordine…")}</div>
            )}
            {!loading && !order && (
              <div className="ml-auto text-xs text-white/60">
                We couldn’t find an order for this session.
                <span className="hidden sm:inline"> You can still see it later under “My Orders”.</span>
              </div>
            )}
          </div>

          {/* Items */}
          {order && (
            <>
              <ul className="mt-4 divide-y divide-white/10">
                {(order.items || []).map((it, i) => {
                  const src = thumbFor(it.productId);
                  return (
                    <li key={`${it.productId || i}-${i}`} className="py-3 flex items-center gap-3">
                      <div className="h-16 w-20 rounded-xl bg-slate-950 ring-1 ring-white/10 overflow-hidden grid place-items-center">
                        {src ? (
                          <img src={src} alt="" className="h-full w-full object-contain" />
                        ) : (
                          <span className="text-xs text-white/40">{tx("No image", "Nessuna immagine")}</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-medium truncate">{it.title}</div>
                        <div className="text-sm text-white/70">Qty: {Math.max(1, Number(it.qty) || 1)}</div>
                      </div>
                      <div className="text-right font-medium">
                        {formatSats((it.priceSats || 0) * Math.max(1, Number(it.qty) || 1))} sats
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Totals */}
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10">
                  <div className="text-white/70 text-sm">{tx("Subtotal", "Subtotale")}</div>
                  <div className="font-semibold">{formatSats(order.subtotalSats)} sats</div>
                </div>
                <div className="px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10">
                  <div className="text-white/70 text-sm">{tx("Shipping", "Spedizione")}</div>
                  <div className="text-right">
                    {Number(order.shippingSats || 0) === 0 ? (
                      <span className="font-semibold uppercase">{tx("FREE", "GRATUITA")}</span>
                    ) : (
                      <span className="font-semibold">{formatSats(order.shippingSats)} sats</span>
                    )}
                  </div>
                </div>
                <div className="px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10">
                  <div className="text-white/70 text-sm">{tx("Total", "Totale")}</div>
                  <div className="font-semibold">{formatSats(order.totalSats)} sats</div>
                </div>
              </div>

              {/* Address + Contacts + Notes */}
              <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10">
                  <div className="text-white/70 text-sm mb-1">{tx("Ship to", "Indirizzo di spedizione")}</div>
                  <div className="whitespace-pre-wrap break-words">
                    {[
                      `${(order.name || "").trim()} ${(order.surname || "").trim()}`.trim(),
                      order.address || "",
                      [order.city, order.province].filter(Boolean).join(", "),
                      [order.postalCode || "", order.country || ""].filter(Boolean).join(" • ")
                    ]
                      .filter((line) => line && line.trim())
                      .join("\n")}
                  </div>
                </div>
                <div className="px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10">
                  <div className="text-white/70 text-sm mb-1">{tx("Contacts", "Contatti")}</div>
                  <div className="space-y-1 break-words">
                    {order.contactEmail ? (
                      <div>Email: <a className="underline break-all" href={`mailto:${order.contactEmail}`}>{order.contactEmail}</a></div>
                    ) : null}
                    {order.contactTelegram ? <div>Telegram: <span className="break-all">{order.contactTelegram}</span></div> : null}
                    {order.contactNostr ? <div>Nostr: <span className="break-all">{order.contactNostr}</span></div> : null}
                    {order.contactPhone ? <div>Phone: <span className="break-all">{order.contactPhone}</span></div> : null}
                    {!order.contactEmail && !order.contactTelegram && !order.contactNostr && !order.contactPhone ? (
                      <div className="text-white/50">—</div>
                    ) : null}
                  </div>
                </div>
                <div className="px-4 py-3 rounded-2xl bg-slate-950 ring-1 ring-white/10">
                  <div className="text-white/70 text-sm mb-1">{tx("Notes", "Note")}</div>
                  {String(order.notes || "").trim()
                    ? <div className="whitespace-pre-wrap break-words">{order.notes}</div>
                    : <div className="text-white/50">—</div>}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Timeline / what's next */}
        <div className="rounded-3xl p-6 md:p-7 bg-slate-900 ring-1 ring-white/10">
          <div className="text-lg font-semibold mb-3">{tx("What happens next", "Il percorso del tuo ordine")}</div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className={`px-4 py-3 rounded-2xl ring-1 ${stepClasses(isPaid)}`}>
              <div className="font-semibold flex items-center gap-2">
                <span className={`inline-block h-2.5 w-2.5 rounded-full ${isPaid ? "bg-emerald-400" : "bg-white/30"}`} />
                {firstStepLabel}
              </div>
              <div className="text-sm text-white/70 mt-1">{firstStepCopy}</div>
            </div>
            <div className={`px-4 py-3 rounded-2xl ring-1 ${stepClasses(isPrep)}`}>
              <div className="font-semibold flex items-center gap-2">
                <span className={`inline-block h-2.5 w-2.5 rounded-full ${isPrep ? "bg-emerald-400" : "bg-white/30"}`} />
                Preparation
              </div>
              <div className="text-sm text-white/70 mt-1">{tx("We pack your order with care.", "Prepariamo il tuo ordine con cura.")}</div>
            </div>
            <div className={`px-4 py-3 rounded-2xl ring-1 ${stepClasses(isShipped)}`}>
              <div className="font-semibold flex items-center gap-2">
                <span className={`inline-block h-2.5 w-2.5 rounded-full ${isShipped ? "bg-emerald-400" : "bg-white/30"}`} />
                Shipped
              </div>
              <div className="text-sm text-white/70 mt-1">
                You’ll receive tracking number automatically by Nostr DM and email (if provided). Or we will contact you manually!
              </div>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => window.print()}
            className="px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10"
          >
            {tx("Print receipt", "Stampa ricevuta")}
          </button>
          <Link
            to="/orders"
            className="px-4 py-3 rounded-2xl bg-slate-900 ring-1 ring-white/10"
          >
            {tx("View my orders", "I miei ordini")}
          </Link>
          <Link
            to="/"
            className="px-4 py-3 rounded-2xl bc-order-primary"
          >
            {tx("Back to Home", "Torna alla homepage")}
          </Link>
        </div>
      </div>
    </section>
  );
}
