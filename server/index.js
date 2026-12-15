import { discoveryPolicy, publicOrigin, readablePage } from "./discovery.js";
import { addImageProportions } from "./image-proportions.js";
import "dotenv/config";
import { validAtelier, validLink } from "./atelier.js";
import express from "express";
import path from "path";
import fs from "fs";
import fetch from "node-fetch";
import { fileURLToPath } from "url";
import WebSocket from "ws";
import { createProxyMiddleware } from "http-proxy-middleware";
import crypto from "crypto";
import sharp from "sharp";
import { createBufferCache } from "./buffer-cache.js";
import { verifyEvent } from "nostr-tools/pure";
import { nip19 } from "nostr-tools";
import { buildNip05Response } from "./nip05-identities.js";
import { createNip05ResolutionCache } from "./nip05-cache.js";

import { makeCors, sessions, logger, requireAdmin } from "./middleware.js";
import { createAdminLoginLimiter } from "./admin-login-limiter.js";
import { guestContact } from "./order-delivery.js";
import { registerValuation, pricingError } from "./valuation.js";
import { Pricing, createOrderDelivery, Products, Orders, Settings, Zoom, ProductImages, ProductNostrPosts, NostrCarts, DEFAULT_TEASER_HASHTAGS, validDescriptionTranslations } from "./db.js";
import { isEurope } from "./countries.js";
import { makeId, now } from "./utils.js";

// ⬇️ Provider-agnostic payment API (Blink or LND)
import {
  ensureBtcWalletId,
  createInvoiceSats,
  createOnchainPaymentForOrder,
  invoiceStatus,
  subscribeInvoiceStatus,
  getOnchainStatus,
  startPaymentWatcher,
  PAYMENT_PROVIDER,
  ONCHAIN_PROVIDER,
  emitBtcpayStatus
} from "./pay.js";
import * as btcpay from "./btcpay.js";

// NEW: Nostr helpers
import {
  getShopKeys,
  getShopPubkey,
  npubFromHex,
  fetchProfile,
  fetchNostrEventByNevent,
  relaysFrom,
  resolveToPubkey,
  verifyLoginEvent,
  verifyCommentProof,
  extractProductIdFromTags,

  publishProductTeaser,
  makeCommentProof,
  buildCoordinates,
  KIND_PRODUCT
} from "./nostr.js";

import {
  sendOrderStatusEmail,
  sendCommissionEmail,
  label as statusLabel
} from "./email.js";
import { createCommissionHandler } from "./commissions.js";
import { createNtfySender } from "./ntfy.js";
import { verifySvixSignature } from "./svix.js";

let nostrTestimonialsCache = { key: "", expiresAt: 0, data: [] };

const resolvePublicNostrPubkey = createNip05ResolutionCache(resolveToPubkey, {
  ttlMs: 5 * 60 * 1000,
  negativeTtlMs: 30 * 1000,
  maxEntries: 128
});

const app = express();
const adminLoginLimiter = createAdminLoginLimiter();
// Disable ETag generation to avoid 304s on status endpoints (we rely on fresh payloads)
app.set("etag", false);
const TEST_MODE = process.env.NODE_ENV === "test";
const PREVIEW_MODE = ["1", "true", "yes"].includes(String(process.env.PREVIEW_MODE || "").toLowerCase());

// Trust reverse proxy (needed for secure cookies over HTTPS/CDN/reverse-proxy)
app.set("trust proxy", 1);

const PORT = process.env.PORT || 8080;
const DEV = process.env.NODE_ENV !== "production";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FALLBACK_INDEX_HTML = [
  "<!doctype html>",
  '<html lang="en">',
  "<head>",
  '  <meta charset="UTF-8">',
  "  <title>Lightning Shop</title>",
  "</head>",
  '<body class="bg-slate-950 text-white">',
  '  <div id="root"></div>',
  "</body>",
  "</html>"
].join("\n");
let cachedIndexHtml = "";

// In development, allow Vite origins by default.
// In production, require explicitly configured CORS_ORIGIN.
const rawCorsOrigin = process.env.CORS_ORIGIN;
const parsedCorsOrigins = rawCorsOrigin
  ? rawCorsOrigin.split(",").map((o) => o.trim()).filter(Boolean)
  : null;
const CORS_ORIGIN = (parsedCorsOrigins && parsedCorsOrigins.length)
  ? parsedCorsOrigins
  : (DEV ? ["http://localhost:5173", "http://127.0.0.1:5173"] : []);

// Blink-specific env (used when PAYMENT_PROVIDER === "blink")
const BLINK_GRAPHQL_URL = process.env.BLINK_GRAPHQL_URL;
const BLINK_WS_URL = process.env.BLINK_WS_URL || "wss://ws.blink.sv/graphql";
const BLINK_API_KEY = process.env.BLINK_API_KEY;
const BLINK_BTC_WALLET_ID = process.env.BLINK_BTC_WALLET_ID || "";

// LNURL env (when PAYMENT_PROVIDER === "lnurl")
const LNURL_LIGHTNING_ADDRESS = process.env.LNURL_LIGHTNING_ADDRESS || process.env.BLITZ_LIGHTNING_ADDRESS || "";
const LNURL_BECH32 = process.env.LNURL_BECH32 || process.env.BLITZ_LNURL || "";
const LNURL_PAY_URL = process.env.LNURL_PAY_URL || "";

// NWC (Nostr Wallet Connect) env
const NWC_URL = process.env.NWC_URL || process.env.NWC_WALLET_CONNECT_URL || "";
const NWC_RELAYS = (() => {
  const raw = process.env.NWC_RELAYS_CSV || process.env.NWC_RELAYS || "";
  return raw
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
})();

// BTCPay-specific env (used when PAYMENT_PROVIDER === "btcpay")
const BTCPAY_URL = (process.env.BTCPAY_URL || "").replace(/\/+$/, "");
const BTCPAY_API_KEY = process.env.BTCPAY_API_KEY || "";
const BTCPAY_STORE_ID = process.env.BTCPAY_STORE_ID || "";
const BTCPAY_WEBHOOK_SECRET = process.env.BTCPAY_WEBHOOK_SECRET || "";
const BTCPAY_WEBHOOK_PATH = (() => {
  const raw = process.env.BTCPAY_WEBHOOK_PATH || "/api/webhooks/btcpay";
  return raw.startsWith("/") ? raw : `/${raw}`;
})();

// On-chain toggle + thresholds
const ONCHAIN_ENABLED = String(process.env.ONCHAIN_ENABLED || "true").toLowerCase() === "true";
const ONCHAIN_MIN_SATS = Math.max(0, Number(process.env.ONCHAIN_MIN_SATS || 0));
const ONCHAIN_INVOICE_EXPIRES_IN = Math.max(600, Number(process.env.ONCHAIN_INVOICE_EXPIRES_IN || 7200)); // seconds


// Admin/session
const ADMIN_PIN = process.env.ADMIN_PIN || "1234";
const SESSION_SECRET = process.env.SESSION_SECRET || "change_me";
if (process.env.NODE_ENV === "production" && !PREVIEW_MODE &&
    (ADMIN_PIN === "1234" || !ADMIN_PIN.trim() || SESSION_SECRET.trim().length < 32)) {
  throw Error("Configure a private ADMIN_PIN and a random SESSION_SECRET of at least 32 characters");
}
const ADMIN_LANG = (() => {
  const raw = String(process.env.ADMIN_LANG || "").toLowerCase();
  return raw === "en" ? "en" : "it";
})();

const OWNER_NOSTR_PUBKEY = (() => {
  const raw = String(process.env.OWNER_NOSTR_PUBKEY || "").trim();
  if (!raw) return "";
  if (/^[0-9a-f]{64}$/i.test(raw)) return raw.toLowerCase();
  try {
    const decoded = nip19.decode(raw);
    if (decoded.type === "npub" && /^[0-9a-f]{64}$/i.test(decoded.data)) {
      return decoded.data.toLowerCase();
    }
  } catch {}
  console.warn(
    "[config] OWNER_NOSTR_PUBKEY is set but invalid; owner-only features are disabled."
  );
  return "";
})();

// Optional webhook toggle (kept for future)
const ENABLE_WEBHOOKS = String(process.env.ENABLE_WEBHOOKS || "false") === "true";
const SVIX_SECRET = process.env.SVIX_SECRET || "";

// —— ntfy configuration ——
const NTFY_URL = (process.env.NTFY_URL || "https://ntfy.sh").replace(/\/+$/, "");
const NTFY_TOPIC = process.env.NTFY_TOPIC || ""; // if empty, notifications are skipped
const NTFY_USER = process.env.NTFY_USER || "";
const NTFY_PASSWORD = process.env.NTFY_PASSWORD || "";
const NTFY_PRIORITY = process.env.NTFY_PRIORITY || "high";
const NTFY_TITLE_PREFIX = process.env.NTFY_TITLE_PREFIX || "";
const sendNtfy = createNtfySender({ url: NTFY_URL, topic: NTFY_TOPIC, user: NTFY_USER, password: NTFY_PASSWORD, priority: NTFY_PRIORITY });
const COMMENT_EVENT_KIND = 43115;
function verifyBtcpaySignature(rawBody, sigHeader, secret) {
  if (!sigHeader || !secret) return false;
  const prefix = "sha256=";
  if (!sigHeader.startsWith(prefix)) return false;
  const provided = sigHeader.slice(prefix.length);
  const hmac = crypto.createHmac("sha256", secret);
  hmac.update(rawBody || "", "utf8");
  const expected = hmac.digest("hex");
  try {
    const a = Buffer.from(provided, "hex");
    const b = Buffer.from(expected, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function normalizeShippingZones(zones) {
  const arr = Array.isArray(zones) ? zones : [];
  const result = [];
  let counter = 0;
  for (const z of arr) {
    const rawCountries = Array.isArray(z?.countries)
      ? z.countries
      : String(z?.countries || "").split(/[\s,]+/);
    const countries = rawCountries
      .map((c) => String(c || "").trim().toUpperCase())
      .filter(Boolean);
    const price = Math.max(0, Number(z?.priceSats || 0));
    if (!countries.length && price === 0) continue;
    result.push({
      id: z?.id || `zone-${counter++}`,
      name: z?.name || `Zone ${counter}`,
      countries: countries.length ? countries : ["ALL"],
      priceSats: price
    });
  }
  return result;
}

function resolveZonePriceForProduct(zone, product) {
  if (!zone) return 0;
  const overrides = Array.isArray(product?.shippingZoneOverrides) ? product.shippingZoneOverrides : [];
  const match = overrides.find((ov) => ov.id === zone.id);
  const price = match ? match.priceSats : zone.priceSats;
  return Math.max(0, Number(price || 0));
}

if (PAYMENT_PROVIDER === "blink" && !BLINK_API_KEY) {
  console.warn("[WARN] BLINK_API_KEY is empty. Set it in server/.env (or switch PAYMENT_PROVIDER).");
}
if (PAYMENT_PROVIDER === "lnurl" && !(LNURL_LIGHTNING_ADDRESS || LNURL_BECH32 || LNURL_PAY_URL)) {
  console.warn("[WARN] LNURL config missing. Set LNURL_LIGHTNING_ADDRESS or LNURL_BECH32 or LNURL_PAY_URL in server/.env.");
}
if (PAYMENT_PROVIDER === "nwc" && !NWC_URL) {
  console.warn("[WARN] NWC_URL is empty. Set it in server/.env (nostr+walletconnect://...).");
}
if ((PAYMENT_PROVIDER === "btcpay" || ONCHAIN_PROVIDER === "btcpay") && (!BTCPAY_API_KEY || !BTCPAY_URL || !BTCPAY_STORE_ID)) {
  console.warn("[WARN] BTCPAY_URL/BTCPAY_API_KEY/BTCPAY_STORE_ID missing. Set them in server/.env.");
}

// ---------------------------------------------------------------------
// Core middleware
// ---------------------------------------------------------------------
const siteOrigin = publicOrigin(process.env.PUBLIC_SITE_ORIGIN, CORS_ORIGIN);
discoveryPolicy(app, {preview: PREVIEW_MODE || DEV, origin:siteOrigin, catalog:Products.publicIndex});
app.use(makeCors(CORS_ORIGIN));
app.use(sessions(SESSION_SECRET));
const parseJson = limit => express.json({
  limit,
  verify: (req, res, buf) => {
    if (req.originalUrl?.startsWith("/api/webhooks/")) {
      req.rawBody = buf.toString("utf8");
    }
  }
});
const publicJson = parseJson("1mb");
const adminJson = parseJson("50mb"); // legacy data URLs, never used for binary photo uploads
app.use((req,res,next) => (req.session?.admin && req.path.startsWith("/api/admin/") ?
  adminJson : publicJson)(req,res,next));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(logger());

// Editorial preview is a private, read-only view, not global PREVIEW_MODE.
app.use((req, res, next) => {
  const frame = req.path === "/" && req.query.atelierPreview === "1";
  let frameRef = false;
  try {
    const ref = new URL(req.get("referer"));
    frameRef = ref.host === req.get("host") && ref.pathname === "/" && ref.search === "?atelierPreview=1";
  } catch {}
  const frameApi = req.path.startsWith("/api/") && (frameRef || req.get("X-Bancarella-Atelier") === "1");
  if (!frame && !frameApi) return next();
  res.set("Cache-Control", "private, no-store");
  if (!req.session?.admin) return res.status(401).json({error:"Unauthorized"});
  if (frameApi) {
    const allowed = req.method === "GET" && (["/api/public-settings", "/api/products", "/api/public/nostr-testimonials", "/api/public/store-logo"].includes(req.path) ||
      /^\/api\/products\/[^/]+\/(image|thumb)\/\d+(\.[a-zA-Z0-9]+)?$/.test(req.path));
    return allowed ? next() : res.status(403).json({error:"Editorial preview is read only"});
  }
  if (req.method !== "GET" || req.get("sec-fetch-dest") !== "iframe" || req.get("sec-fetch-site") !== "same-origin") {
    return res.status(403).json({error:"Editorial preview requires an admin frame"});
  }
  res.set({ "X-Robots-Tag":"noindex, nofollow", "Referrer-Policy":"same-origin" });
  if (!DEV) {
    res.set("Content-Security-Policy", "frame-ancestors 'self'; script-src 'self'; connect-src 'self'; form-action 'none'; object-src 'none'; frame-src 'none'; base-uri 'self'");
    return res.type("html").send(cachedIndexHtml);
  }
  return next();
});




// Ensure a long-lived buyer client id (per browser) for order history
app.use((req, res, next) => {
  if (!req.session.cid) req.session.cid = makeId();
  next();
});

// ---------------------------------------------------------------------
// ntfy sender
// ---------------------------------------------------------------------
function ntfyNotifyPaid(order) {
  try {
    if (!NTFY_TOPIC) return; // not configured, silently skip

  const titlePrefix = NTFY_TITLE_PREFIX ? `${NTFY_TITLE_PREFIX}, ` : "";
    if (!order) return;

    const langIsEn = String(ADMIN_LANG || "").toLowerCase() === "en";
    const title = langIsEn
      ? `${titlePrefix}Payment received ✅ Order ${order.id}`
      : `${titlePrefix}Pagamento ricevuto ✅ Ordine ${order.id}`;
    const tags = "moneybag,receipt,checkered_flag";

    const fmt = (n) => (Number(n) || 0).toLocaleString("it-IT");
    const when = new Date(order.createdAt || Date.now()).toLocaleString(langIsEn ? "en-US" : "it-IT", { hour12: false });

  const contacts = []
    .concat(order.contactEmail ? [`${langIsEn ? "Email" : "Email"}: ${order.contactEmail}`] : [])
    .concat(order.contactTelegram ? [`Telegram: ${order.contactTelegram}`] : [])
    .concat(order.contactNostr ? [`Nostr: ${order.contactNostr}`] : [])
    .concat(order.contactPhone ? [`${langIsEn ? "Phone" : "Phone"}: ${order.contactPhone}`] : [])
    .join(" • ");

  const addressParts = [
    order.address || "",
    order.city || "",
    order.province || "",
    order.postalCode || "",
    order.country || ""
  ]
    .map((part) => String(part || "").trim())
    .filter(Boolean);

  const itemsLines = (order.items || [])
    .map((it) => {
      const qty = Number.isFinite(it.qty) && it.qty > 1 ? ` x${it.qty}` : "";
      return ` • ${it.title}${qty ? qty : ""}, ${fmt(it.priceSats)} sats`;
    })
      .join("\n");

    const hasNotes = String(order?.notes || "").trim().length > 0;

    const bodyLines = langIsEn
      ? [
          `Order: ${order.id}`,
          `Status: ${order.status}`,
          `Total: ${fmt(order.totalSats)} sats`,
          `Subtotal: ${fmt(order.subtotalSats)} • Shipping: ${fmt(order.shippingSats)} sats`,
          ``,
          `Items:`,
          itemsLines || " • (empty)",
          ``,
          `Customer: ${(order.name || "")} ${(order.surname || "")}`.trim(),
          addressParts.length ? `Address: ${addressParts.join(", ")}` : "Address:",
          contacts ? `Contacts: ${contacts}` : `Contacts: (not provided)`,
          hasNotes ? `Customer notes: ${order.notes}` : ``,
          ``,
          `Payment hash: ${order.paymentHash || "-"}`,
          `Order date: ${when}`
        ].join("\n")
      : [
          `Ordine: ${order.id}`,
          `Stato: ${order.status}`,
          `Importo totale: ${fmt(order.totalSats)} sats`,
          `Subtotale: ${fmt(order.subtotalSats)} • Spedizione: ${fmt(order.shippingSats)} sats`,
          ``,
          `Articoli:`,
          itemsLines || " • (vuoto)",
          ``,
          `Cliente: ${(order.name || "")} ${(order.surname || "")}`.trim(),
          addressParts.length ? `Indirizzo: ${addressParts.join(", ")}` : "Indirizzo:",
          contacts ? `Contatti: ${contacts}` : `Contatti: (non indicati)`,
          hasNotes ? `Note cliente: ${order.notes}` : ``,
          ``,
          `Payment hash: ${order.paymentHash || "-"}`,
          `Data ordine: ${when}`,
        ].join("\n");

    return sendNtfy({ key: `paid:${order.id}`, title, tags, body: bodyLines });
  } catch (e) {
    console.warn("[ntfy] failed to send notification:", e?.message || e);
  }
}

function notifyPaidOnce(order) {
  if (!order) return;
  return ntfyNotifyPaid(order);
}

function ntfyNotifyComment({ event, product, productId, profile } = {}) {
  try {
    if (!NTFY_TOPIC) return;
    if (!event) return;
    const titlePrefix = NTFY_TITLE_PREFIX ? `${NTFY_TITLE_PREFIX}, ` : "";
    const title = `${titlePrefix}Nuovo commento Nostr`;
    const tags = "speech_balloon,nostr";
    const when = new Date((event.created_at || Date.now() / 1000) * 1000).toLocaleString("it-IT", { hour12: false });
    const author =
      (profile?.display_name || profile?.name || "").trim() ||
      (profile?.nip05 || "").trim() ||
      npubFromHex(event.pubkey || "");
    const bodyLines = [
      `Prodotto: ${product?.title || productId || "-"}`,
      `Autore: ${author || "-"}`,
      `Data: ${when}`,
      "",
      "Commento:",
      String(event.content || "").slice(0, 800) || "(vuoto)",
      "",
      `Event ID: ${event.id || "-"}`
    ].join("\n");

    return sendNtfy({ key: `comment:${event.id}`, title, tags, body: bodyLines });
  } catch (e) {
    console.warn("[ntfy] failed to send comment notification:", e?.message || e);
  }
}

// ────────────────────────────────────────────────────────────────────
// Templating helpers for DMs
// ────────────────────────────────────────────────────────────────────
function renderTemplate(tpl, ctx) {
  if (!tpl) return "";
  return String(tpl).replace(/{{\s*([a-zA-Z0-9_]+)\s*}}/g, (_, k) => (k in ctx ? String(ctx[k]) : ""));
}
const fmtSats = (n) => (Number(n) || 0).toLocaleString("en-US");

function primaryProductTitle(order) {
  if (!order || !Array.isArray(order.items)) return "";
  for (const it of order.items) {
    if (!it) continue;
    const direct = String(it.title || "").trim();
    if (direct) return direct;
    const nested = String(it?.product?.title || "").trim();
    if (nested) return nested;
  }
  return "";
}

function makeNotifyContext(order, status, s) {
  const address = [
    order.address || "",
    order.city || "",
    order.province || "",
    order.postalCode || "",
    order.country || ""
  ]
    .filter(Boolean)
    .join(", ");
  const createdAt = new Date(order.createdAt || Date.now()).toLocaleString();
  return {
    storeName: s.storeName || "Lightning Shop",
    orderId: order.id,
    status: String(status).toUpperCase(),
    statusLabel: statusLabel(status),
    totalSats: fmtSats(order.totalSats),
    subtotalSats: fmtSats(order.subtotalSats),
    shippingSats: fmtSats(order.shippingSats),
    courier: order.courier || "",
    tracking: order.tracking || "",
    customerName: order.name || "",
    address,
    createdAt,
    paymentHash: order.paymentHash || "",
    productTitle: primaryProductTitle(order)
  };
}

function parseRelaysInput(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    return value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function ensureAbsoluteFromReq(req, pathOrUrl) {
  const input = String(pathOrUrl || "").trim();
  if (!input) return "";
  if (/^https?:\/\//i.test(input)) return input;
  const host = req.get("host");
  const protocol = req.protocol || "https";
  if (!host) return "";
  const path = input.startsWith("/") ? input : `/${input}`;
  return `${protocol}://${host}${path}`;
}

function sanitizeExternalUrl(url) {
  const value = String(url || "").trim();
  if (!value) return "";
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

function ensureImageUrlWithExt(url, ext = "jpg") {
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

function parseDataUrl(raw) {
  const value = String(raw || "").trim();
  const match = /^data:([^;]+);base64,(.+)$/i.exec(value);
  if (!match) return null;
  try {
    const mime = match[1] || "image/png";
    const buf = Buffer.from(match[2], "base64");
    return { mime, buffer: buf };
  } catch {
    return null;
  }
}

function makeImageVersionQuery(version, idx) {
  const base = String(version || "").trim();
  if (!base) return "";
  const suffix =
    Number.isFinite(idx) && idx >= 0 ? `${base}-${idx}` : base;
  return `?v=${encodeURIComponent(suffix)}`;
}

function guessImageMime(url) {
  const lower = String(url || "").toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".avif")) return "image/avif";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return "image/jpeg";
}

function extractMimeFromDataUrl(dataUrl) {
  const match = /^data:([^;]+);base64,/i.exec(String(dataUrl || ""));
  return match ? match[1] : "";
}

function extFromMime(mime, fallback = "jpg") {
  const value = String(mime || "").toLowerCase();
  if (value.includes("png")) return "png";
  if (value.includes("webp")) return "webp";
  if (value.includes("gif")) return "gif";
  if (value.includes("avif")) return "avif";
  if (value.includes("jpeg") || value.includes("jpg")) return "jpg";
  return fallback;
}

function clampImageIndex(idx, count) {
  if (!Number.isFinite(count) || count <= 0) return 0;
  const n = Number(idx || 0);
  if (n < 0) return 0;
  if (n >= count) return count - 1;
  return n;
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function compactMetaText(input, maxLen = 220) {
  const clean = String(input || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "";
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(0, maxLen - 3))}...`;
}

function absoluteUrlFromRequest(req) {
  const host = req.get("host");
  const protocol = req.protocol || "https";
  const rawPath = req.originalUrl || req.url || "/";
  const pathPart = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
  if (!host) return pathPart;
  return `${protocol}://${host}${pathPart}`;
}

function renderIndexWithMeta(baseHtml, meta) {
  const html = baseHtml || FALLBACK_INDEX_HTML;
  const safeTitle = escapeHtml(meta.title || "Lightning Shop");
  const safeDescription = escapeHtml(compactMetaText(meta.description, 220));
  const safeImage = escapeHtml(meta.image || "");
  const safeUrl = escapeHtml(meta.url || "");
  const safeSiteName = escapeHtml(meta.siteName || meta.title || "");
  const safeOgType = escapeHtml(meta.type || "website");

  const tags = [];
  if (safeDescription) tags.push(`<meta name="description" content="${safeDescription}">`);
  tags.push(`<meta property="og:type" content="${safeOgType}">`);
  if (safeSiteName) tags.push(`<meta property="og:site_name" content="${safeSiteName}">`);
  if (meta.title) {
    tags.push(`<meta property="og:title" content="${safeTitle}">`);
    tags.push(`<meta name="twitter:title" content="${safeTitle}">`);
  }
  if (safeDescription) {
    tags.push(`<meta property="og:description" content="${safeDescription}">`);
    tags.push(`<meta name="twitter:description" content="${safeDescription}">`);
  }
  if (safeImage) {
    tags.push(`<meta property="og:image" content="${safeImage}">`);
    tags.push(`<meta property="og:image:secure_url" content="${safeImage}">`);
    tags.push(`<meta name="twitter:image" content="${safeImage}">`);
  }
  if (safeUrl) tags.push(`<meta property="og:url" content="${safeUrl}">`);
  tags.push(`<meta name="twitter:card" content="${safeImage ? "summary_large_image" : "summary"}">`);

  let withTitle = html;
  if (/<title>.*<\/title>/i.test(withTitle)) {
    withTitle = withTitle.replace(/<title>.*?<\/title>/i, () => `<title>${safeTitle}</title>`);
  } else if (withTitle.includes("<head")) {
    withTitle = withTitle.replace("<head>", () => `<head>\n  <title>${safeTitle}</title>`);
  } else {
    withTitle = `<title>${safeTitle}</title>\n${withTitle}`;
  }

  const injection = tags.length ? `\n  ${tags.join("\n  ")}\n` : "\n";
  if (withTitle.includes("</head>")) {
    return withTitle.replace("</head>", () => `${injection}</head>`);
  }
  return `${tags.join("\n")}\n${withTitle}`;
}

function productMainImageUrl(req, product) {
  if (!product) return "";
  const count = Math.max(0, Number(product.imageCount || 0));
  const idx = clampImageIndex(
    Number.isInteger(product.mainImageIndex) ? product.mainImageIndex : 0,
    count || 1
  );
  let dataForMime = "";
  let record = ProductImages.getRecord(product.id, idx);
  if (!record?.data && idx !== 0) {
    record = ProductImages.getRecord(product.id, 0);
  }
  if (!record?.data) return "";
  if (record?.data) {
    dataForMime = record.data;
  }
  const mime = extractMimeFromDataUrl(dataForMime);
  const ext = extFromMime(mime, "jpg");
  const versionTag = makeImageVersionQuery(product.imageVersion, idx);
  const url = `/api/products/${product.id}/image/${idx}.${ext}${versionTag}`;
  return ensureAbsoluteFromReq(req, url);
}

function buildProductMeta(req, product, settings) {
  const siteName = settings?.storeName || "Lightning Shop";
  const title = product?.title ? `${product.title} - ${siteName}` : siteName;
  const description = product?.subtitle || product?.description || product?.longDescription || settings?.heroLine || settings?.contactNote || "";
  return {
    title,
    description,
    image: productMainImageUrl(req, product),
    url: absoluteUrlFromRequest(req),
    type: "product",
    siteName
  };
}

function buildDefaultMeta(req, settings) {
  const siteName = settings?.storeName || "Lightning Shop";
  const description = settings?.heroLine || settings?.contactNote || "A curated selection available for sats.";
  const logo = settings?.logoLight || settings?.logo || settings?.logoDark || "";
  const parsedLogo = parseDataUrl(logo);
  const image = parsedLogo?.buffer?.length
    ? ensureAbsoluteFromReq(req, "/api/public/store-logo")
    : (logo && !/^data:/i.test(logo) ? ensureAbsoluteFromReq(req, logo) : "");
  return {
    title: siteName,
    description,
    image,
    url: absoluteUrlFromRequest(req),
    type: "website",
    siteName
  };
}

function loadIndexHtml(distDir) {
  const distIndex = path.join(distDir, "index.html");
  try {
    return fs.readFileSync(distIndex, "utf8");
  } catch (err) {
    console.warn(`[WARN] Unable to read ${distIndex}: ${err.message}`);
  }
  const devIndex = path.resolve(__dirname, "../client/index.html");
  try {
    return fs.readFileSync(devIndex, "utf8");
  } catch {}
  return FALLBACK_INDEX_HTML;
}

const CART_STRING_LIMIT = 2048;
const CART_URL_LIMIT = 1024;
const MAX_CART_ITEMS = 24;
const MAX_CART_QTY = 99;

function trimCartString(value, limit = CART_STRING_LIMIT) {
  return String(value || "").slice(0, limit);
}

function sanitizeUrl(value) {
  return trimCartString(value, CART_URL_LIMIT);
}

function sanitizeUrlArray(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const value of raw) {
    const s = sanitizeUrl(value);
    if (!s) continue;
    out.push(s);
    if (out.length >= 5) break;
  }
  return out;
}

function maxPurchasableForProduct(product) {
  if (!product || !product.available) return 0;
  if (Number.isFinite(product.maxQuantity)) return Math.max(0, product.maxQuantity);
  if (product.isUnique) return 1;
  const qty = Number(product.quantityAvailable);
  if (Number.isFinite(qty) && qty >= 0) return Math.max(0, qty);
  return MAX_CART_QTY;
}

function sanitizeCartProduct(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = trimCartString(raw.id, 160);
  if (!id) return null;
  const priceRaw = Number(raw.priceSats);
  const priceSats = Number.isFinite(priceRaw) ? Math.max(0, Math.floor(priceRaw)) : 0;
  const product = {
    id,
    title: trimCartString(raw.title || "Product", 256),
    priceSats,
    available: !!raw.available,
    mainImageIndex: Number.isInteger(raw.mainImageIndex) ? raw.mainImageIndex : 0,
    mainImageThumbUrl: sanitizeUrl(raw.mainImageThumbUrl),
    mainImageUrl: sanitizeUrl(raw.mainImageUrl),
    previewImage: sanitizeUrl(raw.previewImage),
    shippingZoneOverrides: sanitizeCartZoneOverrides(raw.shippingZoneOverrides),
    isUnique: raw.isUnique !== undefined ? !!raw.isUnique : true,
    quantityAvailable: (() => {
      const num = Number(raw.quantityAvailable);
      return Number.isFinite(num) && num >= 0 ? Math.floor(num) : null;
    })(),
    __cartVersion: Number.isFinite(Number(raw.__cartVersion))
      ? Number(raw.__cartVersion)
      : 0
  };
  const hasFiniteQty = Number.isFinite(product.quantityAvailable);
  product.available = product.available && (!hasFiniteQty || product.quantityAvailable > 0);
  if (product.available) {
    const maxQty = product.isUnique
      ? 1
      : (product.quantityAvailable === null ? MAX_CART_QTY : Math.max(0, Math.min(MAX_CART_QTY, product.quantityAvailable)));
    product.maxQuantity = maxQty;
  } else {
    product.maxQuantity = 0;
  }
  const thumbUrls = sanitizeUrlArray(raw.thumbUrls);
  if (thumbUrls.length) product.thumbUrls = thumbUrls;
  const imageUrls = sanitizeUrlArray(raw.imageUrls);
  if (imageUrls.length) product.imageUrls = imageUrls;
  if (raw.__needsShippingHydrate) product.__needsShippingHydrate = true;
  return product;
}

function sanitizeCartZoneOverrides(raw) {
  const list = Array.isArray(raw) ? raw : [];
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

function sanitizeCartItemsInput(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const order = [];
  const map = new Map();
  for (const entry of list) {
    const product = sanitizeCartProduct(entry?.product);
    if (!product) continue;
    const alreadySeen = map.has(product.id);
    if (!alreadySeen && order.length >= MAX_CART_ITEMS) {
      continue;
    }
    const qtyRaw = Number(entry?.qty);
    const qty = Number.isFinite(qtyRaw)
      ? Math.max(1, Math.min(MAX_CART_QTY, Math.floor(qtyRaw)))
      : 1;
    map.set(product.id, { product, qty });
    if (!alreadySeen) {
      order.push(product.id);
    }
  }
  return order.map((id) => map.get(id));
}

function makeDefaultTeaserContent(product, { productUrl = "", hashtags = "" } = {}) {
  const lines = [];
  const title = product?.title || "";
  const subtitle = product?.subtitle || "";
  if (title) {
    lines.push(`🎨 ${title}${subtitle ? `, ${subtitle}` : ""}`);
    lines.push("");
  }
  const description = String(product?.longDescription || product?.description || "").trim();
  if (description) {
    lines.push(description);
    lines.push("");
  }
  const price = Math.max(0, Number(product?.priceSats) || 0);
  if (price > 0) {
    lines.push(`Price: ${price.toLocaleString("en-US")} sats`);
    lines.push("");
  }
  if (productUrl) lines.push(`Available here 👉 ${productUrl}`);
  const ht = String(hashtags || "").trim();
  if (ht) {
    if (lines.length && lines[lines.length - 1].trim() !== "") lines.push("");
    lines.push(ht);
  }
  return lines.join("\n")
    .replace(/\n?Buy\/details:[^\n]*/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function makeLegacyDefaultTeaserContent(product, {
  productUrl = "",
  hashtags = "",
  includeEmoji = true,
  includeDescriptionFallback = true
} = {}) {
  const lines = [];
  const title = product?.title || "";
  const subtitle = product?.subtitle || "";
  if (title) {
    lines.push(`${includeEmoji ? "🎨 " : ""}${title}${subtitle ? `, ${subtitle}` : ""}`);
    lines.push("");
  }
  const description = includeDescriptionFallback
    ? (product?.longDescription || product?.description || "")
    : (product?.longDescription || "");
  const firstLine = String(description || "").split("\n").find((line) => line.trim());
  if (firstLine) {
    lines.push(firstLine.trim());
    lines.push("");
  }
  const price = Math.max(0, Number(product?.priceSats) || 0);
  if (price > 0) {
    lines.push(`Price: ${price.toLocaleString("en-US")} sats`);
    lines.push("");
  }
  if (productUrl) lines.push(`Available here 👉 ${productUrl}`);
  const ht = String(hashtags || "").trim();
  if (ht) {
    if (lines.length && lines[lines.length - 1].trim() !== "") lines.push("");
    lines.push(ht);
  }
  return lines.join("\n")
    .replace(/\n?Buy\/details:[^\n]*/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function normalizeTeaserHashtags(raw, defaultHashtags = DEFAULT_TEASER_HASHTAGS) {
  const legacy = "#art #artstr #painting";
  const cleaned = String(raw || "").trim();
  if (!cleaned) return defaultHashtags;
  if (cleaned === legacy) return defaultHashtags;
  return cleaned;
}

function mapNostrConfigForResponse(product, row, {
  defaultImageUrl = "",
  productUrl = "",
  fallbackRelays = [],
  defaultHashtags = DEFAULT_TEASER_HASHTAGS
} = {}) {
  const relays = Array.isArray(row?.relays) ? row.relays : [];
  const normalizedDefaultImage = ensureImageUrlWithExt(defaultImageUrl);
  const imageUrl = ensureImageUrlWithExt(row?.imageUrl || normalizedDefaultImage || "");
  const teaserLastAck = Array.isArray(row?.teaserLastAck) ? row.teaserLastAck : [];
  const teaserContent = row?.teaserContent || "";
  const hashtags = normalizeTeaserHashtags(row?.teaserHashtags, defaultHashtags);
  const teaserDefaultContent = makeDefaultTeaserContent(product, { productUrl, hashtags });

  return {
    imageUrl,
    defaultImageUrl: normalizedDefaultImage || imageUrl,
    productUrl,
    relays,
    fallbackRelays,
    teaserContent,
    teaserHashtags: hashtags,
    teaserDefaultHashtags: defaultHashtags,
    teaserDefaultContent,
    teaserLastEventId: row?.teaserLastEventId || "",
    teaserLastPublishedAt: row?.teaserLastPublishedAt || 0,
    teaserLastAck,
    lastNaddr: row?.lastNaddr || "",
    coordinates: row?.coordinates || "",
    dTag: row?.dTag || "",
    lastEventId: row?.lastEventId || "",
    lastPublishedAt: row?.lastPublishedAt || 0,
    lastContentHash: row?.lastContentHash || "",
    lastAck: Array.isArray(row?.lastAck) ? row.lastAck : []
  };
}

// ────────────────────────────────────────────────────────────────────
// NOSTR: Login/Identity + DM support
// ────────────────────────────────────────────────────────────────────
function nostrRelays() {
  try {
    return relaysFrom(Settings.getAll());
  } catch {
    return ["wss://relay.ditto.pub", "wss://relay.primal.net", "wss://nos.lol"];
  }
}

export function orderMessage(order, rawStatus) {
    const s = Settings.getAll();
    const code = String(rawStatus).toUpperCase();
    const ctx = makeNotifyContext(order, code, s);

    // Try template first
    const tplKey = `notifyDmTemplate_${code}`;
    let message = s[tplKey] ? renderTemplate(s[tplKey], ctx) : "";

    // Fallback to legacy-friendly content if template is empty
    if (!message.trim()) {
      const lines = [
        `Thank you for your order ${order.id}.`,
        `Status: ${code}`,
      ];

      if (code === "PAID") {
        lines.push("🎉 Great news, your payment was received. We’re starting to prepare your order and we’ll send you the tracking number as soon as it ships. 🚚");
      }
      if (code === "SHIPPED") {
        lines.push(
          "",
          "Shipment details:",
          `Courier: ${ctx.courier || "-"}`,
          `Tracking: ${ctx.tracking || "-"}`
        );
      }
      lines.push(`Total: ${ctx.totalSats} sats`);
      message = lines.join("\n");
    }

    return message;
}

// A database trigger records the job even if the process stops before this wake-up.
const dmSecret = !TEST_MODE && !PREVIEW_MODE && getShopKeys()?.seckeyBytes;
let running=false;
async function dmOrderUpdate(){
  if (!dmSecret || running) return;
  running=true;
  try {
    const drain=createOrderDelivery({
      secret:dmSecret, relays:nostrRelays(),
      allowed:(process.env.NOSTR_DM_ALLOWED_RELAYS || "").split(",").map(x=>x.trim()).filter(Boolean),
      legacy:process.env.NOSTR_DM_LEGACY_FALLBACK==="true",
      mode:process.env.NOSTR_DM_MODE, message:orderMessage
    });
    for(let i=0;i<8;i++){
      const result=await drain();
      if(!result) break;
      console.info("[nostr] order notification",result);
    }
  } catch { console.warn("[nostr] notification worker unavailable"); }
  finally {running=false;}
}
if(dmSecret) setInterval(dmOrderUpdate,15000).unref();


// ---------------------------------------------------------------------
// Helpers for image endpoints
// ---------------------------------------------------------------------
const THUMB_MAX_SIDE = 480;
const cachedThumbnail = createBufferCache();

// Decode a data URL like: data:image/webp;base64,AAAA...
function decodeDataUrl(src) {
  if (typeof src !== "string" || !src.startsWith("data:")) {
    throw new Error("Not a data URL");
  }
  const m = src.match(/^data:([^;]+);base64,(.*)$/);
  if (!m) throw new Error("Unsupported data URL");
  const mime = m[1] || "application/octet-stream";
  const b64 = m[2] || "";
  const buf = Buffer.from(b64, "base64");
  return { mime, buf };
}

function strongEtag(key) {
  const hash = crypto.createHash("sha1").update(key).digest("hex");
  // Strong ETag (quotes required)
  return `"${hash}"`;
}

function setCacheHeaders(res, etag, hidden) {
  res.setHeader("Cache-Control", hidden ? "private, no-store" : "private, no-cache");
  res.setHeader("ETag", etag);
}

// Data URL labels are editable. Never allow an active document on the store origin.
function imageHeaders(res, mime) {
  if (!/^image\/(?:jpe?g|webp|avif|png|gif|tiff|svg\+xml)$/i.test(mime)) return false;
  res.set({"Content-Type":mime, "X-Content-Type-Options":"nosniff",
    "Content-Security-Policy":"sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'"});
  return true;
}

// Common handler factory
function imageHandler({ thumb }) {
  return async (req, res) => {
    try {
      const id = req.params.id;
      const rawIdx = String(req.params.idx ?? "");
      const idx = Number.parseInt(rawIdx, 10);
      const product = Products.get(id, { includeImages: false });
      if (!product || product.hidden) {
        res.set({"X-Robots-Tag":"noindex", "Cache-Control":"private, no-store"});
        if (!product || !req.session?.admin || PREVIEW_MODE) return res.status(404).json({error:"Not found"});
      }

      const count = Number(product.imageCount || 0);
      if (!Number.isFinite(idx) || idx < 0 || idx >= count) {
        return res.status(404).json({ error: "Not found" });
      }
      const record = ProductImages.getRecord(id, idx);
      if (!record) return res.status(404).json({ error: "Not found" });
      const src = record.data;

      // ETag before expensive work
      const etag = strongEtag(
        `v2:${thumb ? "thumb" : "full"}:${idx}:${record.hash || src.length}:${product.id}:${product.createdAt || 0}:${product.imageVersion || ""}`
      );
      if (req.headers["if-none-match"] && req.headers["if-none-match"] === etag) {
        setCacheHeaders(res, etag, product.hidden);
        return res.status(304).end();
      }

      const mime = extractMimeFromDataUrl(src);
      const out = thumb
        ? Zoom.thumb(record.hash) ?? await cachedThumbnail(etag, () => sharp(decodeDataUrl(src).buf)
          .resize({
            width: THUMB_MAX_SIDE,
            height: THUMB_MAX_SIDE,
            fit: "inside",
            withoutEnlargement: true
          })
          .toBuffer())
        : decodeDataUrl(src).buf;

      setCacheHeaders(res, etag, product.hidden);
      if (!imageHeaders(res,thumb && /^image\/svg\+xml$/i.test(mime) ? "image/png" : mime))
        return res.sendStatus(415);
      res.setHeader("Content-Length", out.length);
      res.end(out);
    } catch (e) {
      // If anything goes wrong, avoid leaking internals
      res.status(400).json({ error: "Invalid image" });
    }
  };
}

// ---------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------

// Preview isolation: expose only read-only storefront endpoints.
if (PREVIEW_MODE) {
  app.use((req, res, next) => {
    const path = String(req.path || "").replace(/\/+$/, "") || "/";
    if (path.toLowerCase() === "/.well-known/nostr.json") {
      return res.status(403).json({ error: "Preview mode: endpoint disabled" });
    }
    if (path.toLowerCase() === String(BTCPAY_WEBHOOK_PATH).toLowerCase()) {
      return res.status(403).json({ error: "Preview mode: endpoint disabled" });
    }
    const lowerPath = path.toLowerCase();
    if (lowerPath !== "/api" && !lowerPath.startsWith("/api/")) return next();

    const allowed =
      req.method === "GET" && (
        path === "/api/health" ||
        path === "/api/public-settings" ||
        path === "/api/public/store-logo" ||
        path === "/api/public/nostr-testimonials" ||
        path === "/api/public/preview-comments-settings" ||
        path === "/api/products" ||
        /^\/api\/products\/[\w-]+\/zoom\/\d+\/[a-f0-9-]+\/\d+\/\d+\/\d+$/.test(path) ||
        /^\/api\/products\/[^/]+$/.test(path) ||
        /^\/api\/products\/[^/]+\/(image|thumb)\/\d+(\.[a-zA-Z0-9]+)?$/.test(path)
      );

    if (!allowed) {
      return res.status(403).json({ error: "Preview mode: endpoint disabled" });
    }
    return next();
  });
}


app.post(
  "/api/public/commissions",
  createCommissionHandler({
    send: sendCommissionEmail,
    disabled: PREVIEW_MODE || TEST_MODE
  })
);

app.get("/api/health", (req, res) => res.json({ ok: true }));
app.get("/api/public-settings", async (req, res) => {
  const settings = Settings.getPublic();
    if (PREVIEW_MODE) {
      const previewFields = [
        "coverPhoto", "atelier", "storeName", "contactNote", "logo", "logoDark", "logoLight", "logoWidthDesktop", "logoWidthMobile", "favicon",
        "productsHeading", "featuredProductId", "featuredProductId2",
        "heroLine", "heroEyebrow", "heroEyebrowIt",
        "heroTitleLine", "heroTitleLineIt", "heroTitleAccent", "heroTitleAccentIt",
        "heroDescription", "heroDescriptionIt",
        "heroPrimaryCtaLabel", "heroPrimaryCtaLabelIt", "heroPrimaryCtaHref",
        "heroSecondaryCtaLabel", "heroSecondaryCtaLabelIt", "heroSecondaryCtaHref",
        "manifestoQuote", "manifestoQuoteIt", "brandCaption", "brandCaptionIt",
        "homepageThoughtsEnabled", "manifestoEnabled", "manifestoSignature", "manifestoSignatureIt", "shippingEyebrow", "shippingEyebrowIt", "shippingTitleIt", "purchaseArtworkLabel", "purchaseArtworkLabelIt", "shippingStepTitle1", "shippingStepTitle1It", "shippingStepTitle2", "shippingStepTitle2It", "shippingStepTitle3", "shippingStepTitle3It", "shippingBullet1It", "shippingBullet2It", "shippingBullet3It",
        "radiusScale", "displayFont", "bodyFont",
        "aboutTitle", "aboutBody", "aboutImage", "aboutTitleIt", "aboutEyebrow", "aboutEyebrowIt", "aboutIntro", "aboutIntroIt", "aboutNoteHeading", "aboutNoteHeadingIt", "aboutBodyIt", "contactNoteIt", "heroPhotoCaption", "heroPhotoCaptionIt", "heroPhotoSignature", "heroPhotoSignatureIt",
        "heroCtaLabel", "heroCtaHref",
        "shippingTitle", "shippingBullet1", "shippingBullet2", "shippingBullet3",
        "shippingZones", "shippingAutomatic", "shippingMode", "shippingDomesticCountry",
        "shippingDomesticPriceSats", "shippingContinentPrices", "shippingOverrides",
        "commissionTitle",
        "commissionBody",
        "commissionTitleIt",
        "commissionEyebrow",
        "commissionEyebrowIt",
        "commissionIntro",
        "commissionIntroIt",
        "commissionBodyIt",
        "commissionFormButton",
        "commissionFormButtonIt"
      ];
      const safeSettings = Object.fromEntries(
        previewFields.filter((key) => Object.prototype.hasOwnProperty.call(settings, key))
          .map((key) => [key, settings[key]])
      );
      return res.json({
        ...safeSettings,
        nostrShopPubkey: "",
        nostrCommentsEnabled: false,
        nostrCommentsReadOnly: true
      });
    }

  let nostrShopPubkey = getShopPubkey();

  // Public identity is sufficient for reading and verifying shop comments.
  // Signing new comment proofs still requires the server private key.
  if (!nostrShopPubkey && settings.nostrNpub) {
    try {
      nostrShopPubkey = await resolvePublicNostrPubkey(settings.nostrNpub) || "";
    } catch {
      nostrShopPubkey = "";
    }
  }

  res.json({
    ...settings,
    nostrShopPubkey,
    nostrCommentsReadOnly: !getShopKeys()
  });
});
function readPreviewNostrSnapshot(filename) {
  if (!PREVIEW_MODE) return null;

  const directory = process.env.PREVIEW_NOSTR_SNAPSHOT;
  if (!directory || !path.isAbsolute(directory)) return null;

  try {
    return JSON.parse(
      fs.readFileSync(path.join(directory, filename), "utf8")
    );
  } catch {
    return null;
  }
}

app.get("/api/public/preview-comments-settings", (req, res) => {
  if (!PREVIEW_MODE) return res.status(404).end();

  res.set("Cache-Control", "no-store");

  const data = readPreviewNostrSnapshot("comments-settings.json");

  if (!data || !/^[a-f0-9]{64}$/i.test(data.nostrShopPubkey || "")) {
    return res.status(503).json({ error: "Preview snapshot unavailable" });
  }

  return res.json({
    nostrShopPubkey: data.nostrShopPubkey,
    nostrRelays: Array.isArray(data.nostrRelays)
      ? data.nostrRelays.filter(url =>
          typeof url === "string" && url.startsWith("wss://")
        )
      : [],
    nostrCommentsEnabled: data.nostrCommentsEnabled === true,
    nostrBlockedPubkeys: data.nostrBlockedPubkeys || [],
    nostrBlockedHashtags: data.nostrBlockedHashtags || [],
    nostrCommentsReadOnly: true
  });
});

app.get("/api/public/nostr-testimonials", async (req, res) => {
  if (PREVIEW_MODE) {
    res.set("Cache-Control", "no-store");

    const data = readPreviewNostrSnapshot("testimonials.json");

    return res.json({
      testimonials: Array.isArray(data?.testimonials)
        ? data.testimonials
        : []
    });
  }

  const CACHE_TTL_MS = 5 * 60 * 1000;

  try {
    const settings = Settings.getAll();
    const identifiers = [...new Set(
      String(settings.nostrTestimonials || "")
        .split(/\r?\n/)
        .map((value) => value.trim())
        .filter((value) => /^nevent1[023456789acdefghjklmnpqrstuvwxyz]+$/i.test(value))
    )];

    res.set("Cache-Control", "public, max-age=60, stale-while-revalidate=120");

    if (!identifiers.length) {
      return res.json({ testimonials: [] });
    }

    const relaySettings = {
      ...settings,
      nostrRelays: Array.isArray(settings.nostrRelays)
        ? settings.nostrRelays
        : String(settings.nostrRelays || "")
            .split(/[\n,]+/)
            .map((value) => value.trim())
            .filter(Boolean)
    };
    const relays = [...new Set([
      ...relaysFrom(relaySettings),
      "wss://nostr.oxtr.dev",
      "wss://nostr21.com",
      "wss://nostr.wine",
      "wss://relay.fountain.fm",
      "wss://relay.lexingtonbitcoin.org",
      "wss://relay.nos.social"
    ])];
    const cacheKey = `${identifiers.join("|")}::${relays.join("|")}`;
    const nowMs = Date.now();

    if (
      nostrTestimonialsCache.key === cacheKey &&
      nostrTestimonialsCache.expiresAt > nowMs
    ) {
      return res.json({ testimonials: nostrTestimonialsCache.data });
    }

    const profileCache = new Map();

    const testimonials = (await Promise.all(identifiers.map(async (identifier) => {
      try {
        const event = await fetchNostrEventByNevent(identifier, relays);
        if (!event || typeof event.content !== "string") return null;

        let profile = profileCache.get(event.pubkey);
        if (profile === undefined) {
          profile = await fetchProfile(event.pubkey, relays);
          profileCache.set(event.pubkey, profile || null);
        }

        const imageSet = new Set();
        for (const tag of Array.isArray(event.tags) ? event.tags : []) {
          if (!Array.isArray(tag)) continue;

          if (tag[0] === "image" && typeof tag[1] === "string") {
            try {
              const url = new URL(tag[1]);
              if (url.protocol === "https:") imageSet.add(url.href);
            } catch {}
          }

          if (tag[0] === "imeta") {
            for (const item of tag.slice(1)) {
              if (typeof item !== "string" || !item.startsWith("url ")) continue;
              try {
                const url = new URL(item.slice(4).trim());
                if (url.protocol === "https:") imageSet.add(url.href);
              } catch {}
            }
          }
        }

        // Extract direct HTTPS image URLs from event content, including Markdown links.
        for (const match of event.content.matchAll(/https:\/\/[^\s<>"'`\])}]+/gi)) {
          const candidate = match[0].replace(/[.,!?;:]+$/, "");
          try {
            const url = new URL(candidate);
            if (
              url.protocol === "https:" &&
              /\.(?:avif|gif|jpe?g|png|webp)$/i.test(url.pathname)
            ) {
              imageSet.add(url.href);
            }
          } catch {}
        }

        const authorName = String(
          profile?.display_name || profile?.name || ""
        ).trim();

        return {
          id: event.id,
          identifier,
          content: event.content,
          createdAt: Number(event.created_at || 0),
          author: {
            name: authorName || `${event.pubkey.slice(0, 8)}…${event.pubkey.slice(-6)}`,
            picture: typeof profile?.picture === "string" &&
              profile.picture.startsWith("https://")
                ? profile.picture
                : "",
            pubkey: event.pubkey
          },
          images: [...imageSet].slice(0, 4),
          url: "https:" + "/" + "/njump.me/" + identifier,
        };
      } catch (err) {
        console.warn("[nostr testimonials] Event lookup failed:", err?.message || err);
        return null;
      }
    }))).filter(Boolean);

    nostrTestimonialsCache = {
      key: cacheKey,
      expiresAt: nowMs + CACHE_TTL_MS,
      data: testimonials
    };

    res.json({ testimonials });
  } catch (err) {
    console.error("[nostr testimonials] Route failed:", err?.message || err);
    res.status(500).json({ testimonials: [], error: "Unable to load testimonials" });
  }
});
// Expose the storefront logo as a crawlable image URL for Open Graph.
app.get("/api/public/store-logo", (req, res) => {
  try {
    const settings = Settings.getAll();
    const rawImage = settings.logoLight || settings.logo || settings.logoDark || "";
    const parsed = parseDataUrl(rawImage);
    if (!parsed || !parsed.buffer?.length) {
      return res.status(404).end();
    }
    if (!imageHeaders(res,parsed.mime)) return res.sendStatus(415);
    res.set("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400");
    res.set("X-Content-Type-Options", "nosniff");
    res.send(parsed.buffer);
  } catch (err) {
    res.status(500).json({ error: String(err?.message || err) });
  }
});

// Expose the stall logo when stored as a data URL (for Nostr publishing)
app.get("/api/public/stall-logo", (req, res) => {
  try {
    const settings = Settings.getAll();
    const rawImage = settings.nostrStallImage || settings.logo || settings.logoLight || settings.logoDark || "";
    const parsed = parseDataUrl(rawImage);
    if (!parsed || !parsed.buffer?.length) {
      return res.status(404).end();
    }
    if (!imageHeaders(res,parsed.mime)) return res.sendStatus(415);
    res.set("Cache-Control", "public, max-age=86400, immutable");
    res.send(parsed.buffer);
  } catch (err) {
    res.status(500).json({ error: String(err?.message || err) });
  }
});
app.get("/api/payments/config", (req, res) => {
  res.json({
    provider: PAYMENT_PROVIDER,
    lightningProvider: PAYMENT_PROVIDER,
    onchainProvider: ONCHAIN_PROVIDER,
    onchainEnabled: ONCHAIN_ENABLED,
    onchainMinSats: ONCHAIN_MIN_SATS
  });
});

// ✅ Restore full products (keep images array) and add a non-breaking mainImage helper
app.get("/api/products", async (req, res, next) => {
  try {
  const list = await addImageProportions(
    Products.allPublic({ includeImageRecords: true }) || []
  );
  const etagKey = list.map((p) => p.cacheTag).join("|");
  const etag = strongEtag(`products:v5:${etagKey}`);
  const alreadyFresh = req.headers["if-none-match"] && req.headers["if-none-match"] === etag;

  res.setHeader("Cache-Control", "public, no-cache");
  res.setHeader("ETag", etag);

  if (alreadyFresh) {
    return res.status(304).end();
  }

  const payload = list.map(({ cacheTag, ...rest }) => {
    const thumb = rest.mainImageThumbUrl ? ensureAbsoluteFromReq(req, rest.mainImageThumbUrl) : rest.mainImageThumbUrl;
    const main = rest.mainImageUrl ? ensureAbsoluteFromReq(req, rest.mainImageUrl) : rest.mainImageUrl;
    return { ...rest, mainImageThumbUrl: thumb, mainImageUrl: main };
  });
  res.json(payload);
  } catch (error) {
    next(error);
  }
});

app.get("/api/products/:id", (req, res) => {
  const urlsOnly = req.query.images === "urls";
  const p = Products.get(req.params.id, { includeImages: !urlsOnly });
  if (!p || p.hidden) return res.status(404).json({ error: "Not found" });

  // Add cacheable image URLs while keeping legacy images[]
  const imgs = urlsOnly ? Array.from({ length: p.imageCount }, () => "") : (Array.isArray(p.images) ? p.images : []);
  const imageUrls = imgs.map((data, i) => {
    const mime = extractMimeFromDataUrl(data);
    const ext = extFromMime(mime);
    const versionTag = makeImageVersionQuery(p.imageVersion, i);
    return `/api/products/${p.id}/image/${i}${urlsOnly ? "" : `.${ext}`}${versionTag}`;
  });
  const thumbUrls = imgs.map((data, i) => {
    const mime = extractMimeFromDataUrl(data);
    const ext = extFromMime(mime);
    const versionTag = makeImageVersionQuery(p.imageVersion, i);
    return `/api/products/${p.id}/thumb/${i}${urlsOnly ? "" : `.${ext}`}${versionTag}`;
  });

  const absImageUrls = imageUrls.map((u) => ensureAbsoluteFromReq(req, u));
  const absThumbUrls = thumbUrls.map((u) => ensureAbsoluteFromReq(req, u));
  // Preview never resolves or exposes Nostr product coordinates.
  let coordinates = "";
  if (!PREVIEW_MODE) {
    const shopPubkey = getShopPubkey();
    const nostrRow = ProductNostrPosts.get(p.id);
    const dTag = nostrRow?.dTag || `product:${p.id}`;
    coordinates = (shopPubkey && dTag) ? buildCoordinates(KIND_PRODUCT, shopPubkey, dTag) : "";
  }
  const publicProduct = p.artworkStatus === "for_sale"
    ? p
    : (({ priceSats, ...rest }) => rest)(p);
  res.set("Cache-Control","public, no-cache").json({ ...publicProduct, zoom: Zoom.list(p.id), imageUrls, thumbUrls, absImageUrls, absThumbUrls, nostr: { coordinates } });
});

// Binary image endpoints (full + thumbnail)
app.get("/api/products/:id/image/:idx", imageHandler({ thumb: false }));
app.get("/api/products/:id/image/:idx.:ext", imageHandler({ thumb: false }));
app.get("/api/products/:id/thumb/:idx", imageHandler({ thumb: true }));
app.get("/api/products/:id/thumb/:idx.:ext", imageHandler({ thumb: true }));

// This allowlist covers buyer receipts and the shipping desk. Never serialize the
// session binding, internal verification links or historical recovery material.
const orderFields = [
  "id","createdAt","items","totalSats","shippingSats","subtotalSats","notes","status",
  "courier","tracking","name","surname","address","city","postalCode","province","country",
  "contactNostr","contactPhone","contactEmail","contactTelegram","paymentMethod","paymentRequest",
  "paymentHash","onchainId","onchainSwapId","onchainAddress","onchainAmountSats","onchainBip21",
  "onchainStatus","onchainProvider","onchainTxid","boltzSwapId","boltzStatus","boltzAddress",
  "boltzExpectedAmountSats"
];
const orderView = row => Object.fromEntries(orderFields.map(key=>[key,row[key]]));

// Buyer order history (per session OR Nostr identity)
app.get("/api/orders/mine", (req, res) => {
  res.set("Cache-Control","private, no-store");
  const cid = req.session?.cid || "";
  const npk = req.session?.nostrPubkey || "";
  // If the user is signed in with Nostr, use the nostr-bound clientId,
  // and also include session-bound orders (to avoid losing visibility
  // for orders created pre-login in this session).
  if (npk) {
    const nid = `nostr:${npk}`;
    const a = Orders.byClientId(nid) || [];
    const b = cid ? (Orders.byClientId(cid) || []) : [];
    // merge unique by id, newest first
    const map = new Map();
    for (const o of [...a, ...b]) map.set(o.id, o);
    const merged = Array.from(map.values()).sort(
      (x, y) => Number(y.createdAt || 0) - Number(x.createdAt || 0)
    );
    return res.json(merged.map(orderView));
  }
  // Fallback: session-only
  if (!cid) return res.json([]);
  return res.json(Orders.byClientId(cid).map(orderView));
});

// Persisted cart for Nostr-authenticated shoppers
app.get("/api/cart", (req, res) => {
  const pk = req.session?.nostrPubkey || "";
  if (!pk) {
    return res.status(401).json({ error: "Nostr login required" });
  }
  const stored = NostrCarts.get(pk) || {};
  const items = sanitizeCartItemsInput(Array.isArray(stored.items) ? stored.items : []);
  const updatedAt = Number(stored.updatedAt || 0);
  res.json({ items, updatedAt });
});

app.put("/api/cart", (req, res) => {
  const pk = req.session?.nostrPubkey || "";
  if (!pk) {
    return res.status(401).json({ error: "Nostr login required" });
  }
  const payload = sanitizeCartItemsInput(req.body?.items);
  const data = {
    items: payload,
    updatedAt: now()
  };
  NostrCarts.set(pk, data);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------
// Admin auth
// ---------------------------------------------------------------------
app.post("/api/admin/login", adminLoginLimiter.middleware, (req, res) => {
  const { pin } = req.body || {};
  if (String(pin || "") !== String(ADMIN_PIN)) {
    adminLoginLimiter.recordFailure(req);
    return res.status(401).json({ ok: false, error: "Invalid PIN" });
  }
  adminLoginLimiter.reset(req);
  req.session.admin = true;
  res.json({ ok: true });
});
app.post("/api/admin/logout", (req, res) => { req.session = null; res.json({ ok: true }); });
app.get("/api/admin/me", (req, res) => res.json({ loggedIn: !!req.session?.admin, lang: ADMIN_LANG }));
app.get("/api/admin/config", (req, res) => res.json({ lang: ADMIN_LANG }));

// ---------------------------------------------------------------------
// Admin: settings / products / orders
// ---------------------------------------------------------------------
app.get("/api/admin/overview", requireAdmin, (req, res) => {
  res.set("Cache-Control", "no-store").json({
    ...Settings.overview(),
    studio: TEST_MODE || PREVIEW_MODE,
    studioRelay: app.locals.studioRelay === true,
    services: {
      lightning: Boolean(PAYMENT_PROVIDER),
      onchain: ONCHAIN_ENABLED,
      nostr: Boolean(getShopPubkey()),
      email: process.env.SMTP_ENABLED === "true",
      ntfy: Boolean(NTFY_TOPIC)
    }
  });
});
registerValuation(app,requireAdmin,Pricing,!PREVIEW_MODE && (!TEST_MODE || process.env.STUDIO_PRICING === "true"));
app.get("/api/admin/settings", requireAdmin, (req, res) => res.json({ ...Settings.getAll(), shippingValuationActive:Pricing.shipping.active(), shippingAutomatic:Pricing.shipping.enabled(), nostrShopPubkey: getShopPubkey() }));
app.put("/api/admin/settings", requireAdmin, (req, res, next) => {
  const { atelier, coverPhoto } = req.body || {};
  if (coverPhoto !== undefined && (typeof coverPhoto !== "string" || coverPhoto.length > 4200000 ||
      (coverPhoto && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(coverPhoto)))) {
    return res.status(400).json({ error:"Invalid cover image" });
  }
  for (const key of ["heroPrimaryCtaHref", "heroSecondaryCtaHref"]) {
    if (req.body?.[key] && !validLink(req.body[key])) return res.status(400).json({ error:"Invalid link" });
  }
  if (atelier !== undefined && !validAtelier(atelier)) {
    return res.status(400).json({ error: "Invalid storefront settings" });
  }
  if (Object.keys(req.body || {}).some(key => /^(imap|smtp(?!Signature$)|xpub|lnurl|blink|btcpay|privateKey|nsec|paymentProvider)/i.test(key))) {
    return res.status(400).json({ error: "Server configuration only" });
  }
  const {
    storeName,
    contactNote,
    logo,
    logoDark,
    logoLight,
    logoWidthDesktop,
    logoWidthMobile,
    favicon,
    productsHeading,
    featuredProductId,
    featuredProductId2,
    heroLine,
    heroEyebrow,
    heroEyebrowIt,
    heroTitleLine,
    heroTitleLineIt,
    heroTitleAccent,
    heroTitleAccentIt,
    heroDescription,
    heroDescriptionIt,
    heroPrimaryCtaLabel,
    heroPrimaryCtaLabelIt,
    heroPrimaryCtaHref,
    heroSecondaryCtaLabel,
    heroSecondaryCtaLabelIt,
    heroSecondaryCtaHref,
    manifestoQuote,
    manifestoQuoteIt,
    manifestoEnabled, manifestoSignature, manifestoSignatureIt, shippingEyebrow, shippingEyebrowIt, shippingTitleIt, purchaseArtworkLabel, purchaseArtworkLabelIt, shippingStepTitle1, shippingStepTitle1It, shippingStepTitle2, shippingStepTitle2It, shippingStepTitle3, shippingStepTitle3It, shippingBullet1It, shippingBullet2It, shippingBullet3It,
    brandCaption,
    brandCaptionIt,
    radiusScale,
    displayFont, bodyFont,
    // NEW:
    aboutTitle, aboutBody, aboutImage, aboutTitleIt, aboutEyebrow, aboutEyebrowIt, aboutIntro, aboutIntroIt, aboutNoteHeading, aboutNoteHeadingIt, aboutBodyIt, contactNoteIt, heroPhotoCaption, heroPhotoCaptionIt, heroPhotoSignature, heroPhotoSignatureIt,
    heroCtaLabel, heroCtaHref,
    shippingTitle, shippingBullet1, shippingBullet2, shippingBullet3,
    shippingZones,
    commissionTitle, commissionBody, commissionCtaLabel, commissionCtaHref, commissionTitleIt, commissionEyebrow, commissionEyebrowIt, commissionIntro, commissionIntroIt, commissionBodyIt, commissionFormButton, commissionFormButtonIt,
    // NEW: Embedded Code
    embedCode,
    nostrTestimonials,
    // NEW Nostr/LN
    nostrNpub, nostrNip05, nostrAdditionalNip05Identities, nostrRelays, lightningAddress, nostrDefaultHashtags, nostrCommentsEnabled, homepageThoughtsEnabled,
    nostrBlockedPubkeys, nostrBlockedHashtags,
    // NEW Theme
    themeChoice,
    themeTokens,
    // NEW Email/IMAP
    smtpEnabled, smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass,
    smtpFromName, smtpFromAddress, smtpEnvelopeFrom, smtpReplyTo, smtpSignature, smtpSaveToSent,
    imapHost, imapPort, imapSecure, imapUser, imapPass, imapMailbox,
    // NEW: Notification templates
    notifyDmTemplate_PAID, notifyDmTemplate_PREPARATION, notifyDmTemplate_SHIPPED,
    notifyEmailSubject_PAID, notifyEmailSubject_PREPARATION, notifyEmailSubject_SHIPPED,
    notifyEmailBody_PAID, notifyEmailBody_PREPARATION, notifyEmailBody_SHIPPED
  } = req.body || {};
  try {
    res.json(
    Settings.setAll({
      coverPhoto, atelier, storeName, contactNote, logo, logoDark, logoLight, logoWidthDesktop, logoWidthMobile, favicon, productsHeading, featuredProductId, featuredProductId2, heroLine,
      heroEyebrow, heroEyebrowIt, heroTitleLine, heroTitleLineIt, heroTitleAccent, heroTitleAccentIt, heroDescription, heroDescriptionIt, heroPrimaryCtaLabel, heroPrimaryCtaLabelIt, heroPrimaryCtaHref, heroSecondaryCtaLabel, heroSecondaryCtaLabelIt, heroSecondaryCtaHref, manifestoQuote, manifestoQuoteIt, brandCaption, brandCaptionIt, radiusScale,
      displayFont, bodyFont,
      aboutTitle, aboutBody, aboutImage, aboutTitleIt, aboutEyebrow, aboutEyebrowIt, aboutIntro, aboutIntroIt, aboutNoteHeading, aboutNoteHeadingIt, aboutBodyIt, contactNoteIt, heroPhotoCaption, heroPhotoCaptionIt, heroPhotoSignature, heroPhotoSignatureIt,
      heroCtaLabel, heroCtaHref,
      shippingTitle, shippingBullet1, shippingBullet2, shippingBullet3,
      manifestoEnabled, manifestoSignature, manifestoSignatureIt, shippingEyebrow, shippingEyebrowIt, shippingTitleIt, purchaseArtworkLabel, purchaseArtworkLabelIt, shippingStepTitle1, shippingStepTitle1It, shippingStepTitle2, shippingStepTitle2It, shippingStepTitle3, shippingStepTitle3It, shippingBullet1It, shippingBullet2It, shippingBullet3It,
      shippingZones,
      commissionTitle, commissionBody, commissionCtaLabel, commissionCtaHref, commissionTitleIt, commissionEyebrow, commissionEyebrowIt, commissionIntro, commissionIntroIt, commissionBodyIt, commissionFormButton, commissionFormButtonIt,
      // NEW: Embedded Code
      embedCode,
      nostrTestimonials,
      nostrNpub, nostrNip05, nostrAdditionalNip05Identities, nostrRelays, lightningAddress, nostrDefaultHashtags, nostrCommentsEnabled, homepageThoughtsEnabled,
      nostrBlockedPubkeys, nostrBlockedHashtags,
      themeChoice, themeTokens,
      smtpEnabled, smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass,
      smtpFromName, smtpFromAddress, smtpEnvelopeFrom, smtpReplyTo, smtpSignature, smtpSaveToSent,
      imapHost, imapPort, imapSecure, imapUser, imapPass, imapMailbox,
      // pass templates through
      notifyDmTemplate_PAID, notifyDmTemplate_PREPARATION, notifyDmTemplate_SHIPPED,
      notifyEmailSubject_PAID, notifyEmailSubject_PREPARATION, notifyEmailSubject_SHIPPED,
      notifyEmailBody_PAID, notifyEmailBody_PREPARATION, notifyEmailBody_SHIPPED
    })
    );
  } catch (error) {
    if(error?.message==="ACTIVE") return pricingError(error,res);
    if (error?.code === "INVALID_NIP05_IDENTITIES") {
      return res.status(400).json({
        ok: false,
        error: error.message
      });
    }
    return next(error);
  }
});

// NEW: Admin products list (full objects with images[])
app.get("/api/admin/products", requireAdmin, (req, res) => {
  const pageParam = Number.parseInt(req.query.page, 10);
  const pageSizeParam = Number.parseInt(req.query.pageSize, 10);

  if (!Number.isFinite(pageParam) || !Number.isFinite(pageSizeParam)) {
    const all = Products.allForAdmin({ includeImages: true }) || [];
    const withNostr = all.map((p) => {
      const nostrRow = ProductNostrPosts.get(p.id);
      return { ...p, nostr: nostrRow ? {
        dTag: nostrRow.dTag || "",
        coordinates: nostrRow.coordinates || "",
        lastEventId: nostrRow.lastEventId || "",
        lastPublishedAt: nostrRow.lastPublishedAt || 0,
        lastContentHash: nostrRow.lastContentHash || "",
        lastAck: Array.isArray(nostrRow.lastAck) ? nostrRow.lastAck : [],
        teaserLastEventId: nostrRow.teaserLastEventId || "",
        teaserLastPublishedAt: nostrRow.teaserLastPublishedAt || 0
      } : null };
    });
    return res.json(withNostr);
  }

  const pageSize = Math.min(100, Math.max(1, pageSizeParam));
  const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 200) : "";
  const total = Products.count({ search });
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, pageParam), totalPages);
  const offset = (page - 1) * pageSize;
  const rows = Products.pageForAdmin({ offset, limit: pageSize, search });

  const items = rows.map((p) => {
    const count = Math.max(0, Number(p.imageCount || 0));
    const idx = Number.isInteger(p.mainImageIndex) ? p.mainImageIndex : 0;
    const safeIdx = Math.min(Math.max(0, idx | 0), Math.max(0, count - 1));
    const versionTag = makeImageVersionQuery(p.imageVersion, safeIdx);
    const thumbUrl = count ? `/api/products/${p.id}/thumb/${safeIdx}.jpg${versionTag}` : "";
    const mainUrl = count ? `/api/products/${p.id}/image/${safeIdx}.jpg${versionTag}` : "";
    const maxQuantity = (() => {
      if (!p.available) return 0;
      if (p.isUnique) return 1;
      if (Number.isFinite(p.quantityAvailable)) return Math.max(0, p.quantityAvailable);
      return null;
    })();
    const nostrRow = ProductNostrPosts.get(p.id);
    const nostr = nostrRow
      ? {
          dTag: nostrRow.dTag || "",
          coordinates: nostrRow.coordinates || "",
          lastEventId: nostrRow.lastEventId || "",
          lastPublishedAt: nostrRow.lastPublishedAt || 0,
          lastContentHash: nostrRow.lastContentHash || "",
          lastAck: Array.isArray(nostrRow.lastAck) ? nostrRow.lastAck : [],
          teaserLastEventId: nostrRow.teaserLastEventId || "",
          teaserLastPublishedAt: nostrRow.teaserLastPublishedAt || 0
        }
      : null;
    return {
      id: p.id,
      title: p.title,
      subtitle: p.subtitle,
      priceSats: p.priceSats,
      automaticPricing:Pricing.automatic(p.id),
      isUnique: !!p.isUnique,
      quantityAvailable: p.quantityAvailable,
      maxQuantity,
      available: p.available,
      artworkStatus: p.artworkStatus,
      hidden: p.hidden,
      createdAt: p.createdAt,
      displayOrder: p.displayOrder,
      mainImageIndex: safeIdx,
      mainImageThumbUrl: thumbUrl || null,
      mainImageUrl: mainUrl || null,
      mainImageThumbAbsoluteUrl: thumbUrl ? ensureAbsoluteFromReq(req, thumbUrl) : null,
      mainImageAbsoluteUrl: mainUrl ? ensureAbsoluteFromReq(req, mainUrl) : null,
      imageCount: count,
      imageVersion: p.imageVersion || "",
      widthCm: p.widthCm,
      heightCm: p.heightCm,
      depthCm: p.depthCm,
      showDimensions: p.showDimensions,
      shippingZoneOverrides: Array.isArray(p.shippingZoneOverrides) ? p.shippingZoneOverrides : [],
      nostr
    };
  });

  res.json({
    items,
    page,
    pageSize,
    totalPages,
    total
  });
});

app.get("/api/admin/products/:id", requireAdmin, (req, res) => {
  const product = Products.get(req.params.id);
  if (!product) return res.status(404).json({ error: "Not found" });
  const imgs = Array.isArray(product.images) ? product.images : [];
  const imageUrls = imgs.map((data, i) => {
    const mime = extractMimeFromDataUrl(data);
    const ext = extFromMime(mime);
    const versionTag = makeImageVersionQuery(product.imageVersion, i);
    return `/api/products/${product.id}/image/${i}.${ext}${versionTag}`;
  });
  const thumbUrls = imgs.map((data, i) => {
    const mime = extractMimeFromDataUrl(data);
    const ext = extFromMime(mime);
    const versionTag = makeImageVersionQuery(product.imageVersion, i);
    return `/api/products/${product.id}/thumb/${i}.${ext}${versionTag}`;
  });
  const safeIdx = Math.min(
    Math.max(0, Number(product.mainImageIndex) || 0),
    Math.max(0, imageUrls.length - 1)
  );
  const mainImagePath = imageUrls[safeIdx] || "";
  const defaultImageUrl = ensureAbsoluteFromReq(req, mainImagePath);
  const productUrl = ensureAbsoluteFromReq(req, `/product/${product.id}`);
  const fallbackRelays = nostrRelays();
  const settings = Settings.getAll();
  const defaultHashtags = settings.nostrDefaultHashtags || DEFAULT_TEASER_HASHTAGS;
  const nostrRow = ProductNostrPosts.get(product.id);
  const nostr = mapNostrConfigForResponse(product, nostrRow, {
    defaultImageUrl,
    productUrl,
    fallbackRelays,
    defaultHashtags
  });
  const absImageUrls = imageUrls.map((u) => ensureAbsoluteFromReq(req, u));
  const absThumbUrls = thumbUrls.map((u) => ensureAbsoluteFromReq(req, u));
  res.set("Cache-Control","private, no-store").json({ ...product, valuation:Pricing.detail(product.id), zoom: Zoom.list(product.id), imageUrls, thumbUrls, absImageUrls, absThumbUrls, nostr });
});

app.put("/api/admin/products/:id/nostr/teaser", requireAdmin, (req, res) => {
  try {
    const product = Products.get(req.params.id);
    if (!product) return res.status(404).json({ error: "Not found" });

    const body = req.body || {};
    const existing = ProductNostrPosts.get(product.id);
    let processedImage;
    if (body.imageUrl !== undefined) {
      const raw = String(body.imageUrl || "").trim();
      processedImage = raw
        ? sanitizeExternalUrl(raw) || ensureAbsoluteFromReq(req, raw)
        : "";
    }
    const relays =
      body.relays !== undefined ? parseRelaysInput(body.relays) : undefined;

    const settings = Settings.getAll();
    const defaultHashtags = settings.nostrDefaultHashtags || DEFAULT_TEASER_HASHTAGS;

    const payload = {
      content: body.content ?? existing?.teaserContent ?? ""
    };
    if (processedImage !== undefined) payload.imageUrl = processedImage;
    if (relays !== undefined) payload.relays = relays;

    const stored = ProductNostrPosts.setTeaser(product.id, payload);

    const imgs = Array.isArray(product.images) ? product.images : [];
  const imageUrls = imgs.map((data, i) => {
      const mime = extractMimeFromDataUrl(data);
      const ext = extFromMime(mime);
      const versionTag = makeImageVersionQuery(product.imageVersion, i);
      return `/api/products/${product.id}/image/${i}.${ext}${versionTag}`;
    });
    const safeIdx = Math.min(
      Math.max(0, Number(product.mainImageIndex) || 0),
      Math.max(0, imageUrls.length - 1)
    );
    const defaultImageUrl = ensureImageUrlWithExt(ensureAbsoluteFromReq(req, imageUrls[safeIdx] || ""));
    const productUrl = ensureAbsoluteFromReq(req, `/product/${product.id}`);
    const fallbackRelays = nostrRelays();
    const nostr = mapNostrConfigForResponse(product, stored, {
      defaultImageUrl,
      productUrl,
      fallbackRelays,
      defaultHashtags
    });

    res.json({ ok: true, nostr });
  } catch (e) {
    res.status(400).json({ error: String(e?.message || e) });
  }
});

app.post("/api/admin/products/:id/nostr/teaser/publish", requireAdmin, async (req, res) => {
  try {
    const product = Products.get(req.params.id);
    if (!product) return res.status(404).json({ error: "Not found" });

    const settings = Settings.getAll();
    const defaultHashtags = settings.nostrDefaultHashtags || DEFAULT_TEASER_HASHTAGS;

    const imgs = Array.isArray(product.images) ? product.images : [];
    const imageUrls = imgs.map((_, i) => `/api/products/${product.id}/image/${i}.jpg${makeImageVersionQuery(product.imageVersion, i)}`);
    const safeIdx = Math.min(
      Math.max(0, Number(product.mainImageIndex) || 0),
      Math.max(0, imageUrls.length - 1)
    );
    const defaultImageUrl = ensureAbsoluteFromReq(req, imageUrls[safeIdx] || "");
    const productUrl = ensureAbsoluteFromReq(req, `/product/${product.id}`);
    const fallbackRelays = nostrRelays();

    const body = req.body || {};
    const updatePayload = {};
    if (body.content !== undefined) {
      updatePayload.content = String(body.content || "");
    }
    if (body.imageUrl !== undefined) {
      const raw = String(body.imageUrl || "").trim();
      const abs = raw ? sanitizeExternalUrl(raw) || ensureAbsoluteFromReq(req, raw) : "";
      updatePayload.imageUrl = abs ? ensureImageUrlWithExt(abs) : "";
    }
    if (body.relays !== undefined) {
      updatePayload.relays = parseRelaysInput(body.relays);
    }
    if (Object.keys(updatePayload).length > 0) {
      ProductNostrPosts.setTeaser(product.id, updatePayload);
    }
    const config = ProductNostrPosts.get(product.id);
    const dTag = config?.dTag || `product:${product.id}`;
    const shopPubkey = getShopPubkey();
    const coordinates = config?.coordinates || (shopPubkey ? buildCoordinates(KIND_PRODUCT, shopPubkey, dTag) : "");
    const teaserContent = String(config?.teaserContent || "").trim();
    const normalizedImageUrl = ensureImageUrlWithExt(config?.imageUrl || defaultImageUrl);
    const hashtags = normalizeTeaserHashtags(config?.teaserHashtags, defaultHashtags);
    const finalContent = teaserContent || makeDefaultTeaserContent(product, {
      productUrl,
      hashtags
    });

    const finalImageUrl = normalizedImageUrl;
    const chosenImageData = imgs[safeIdx] || "";
    const derivedMime = extractMimeFromDataUrl(chosenImageData) || guessImageMime(finalImageUrl);
    const finalRelays = (Array.isArray(config?.relays) && config.relays.length)
      ? config.relays
      : fallbackRelays;
    if (!finalRelays.length) {
      return res.status(400).json({ error: "No relays configured" });
    }

    const publishResult = await publishProductTeaser({
      content: finalContent,
      relays: finalRelays,
      imageUrl: finalImageUrl,
      imageMime: derivedMime,
      imageAlt: product.title || "",
      imageDim: "",
      productUrl,
      coordinates
    });

    const publishedRow = ProductNostrPosts.recordTeaserPublish(product.id, {
      content: finalContent,
      lastEventId: publishResult.event.id,
      lastPublishedAt: publishResult.createdAt * 1000,
      lastAck: publishResult.relayResults
    });

    const nostr = mapNostrConfigForResponse(product, publishedRow, {
      defaultImageUrl,
      productUrl,
      fallbackRelays,
      defaultHashtags
    });

    res.json({
      ok: true,
      eventId: publishResult.event.id,
      kind: 1,
      relays: publishResult.relays,
      relayResults: publishResult.relayResults,
      nostr
    });
  } catch (e) {
    res.status(400).json({ error: String(e?.message || e) });
  }
});

function normalizeHexPrivateKey(maybeKey) {
  if (!maybeKey) return "";
  if (Buffer.isBuffer(maybeKey)) {
    return maybeKey.toString("hex");
  }
  const s = String(maybeKey || "").trim();
  if (/^[0-9a-fA-F]{64}$/.test(s)) return s;
  if (s.includes(",")) {
    const bytes = s
      .split(",")
      .map((n) => Number(n.trim()) & 0xff)
      .filter((n) => Number.isFinite(n));
    if (bytes.length) {
      return Buffer.from(bytes).toString("hex");
    }
  }
  return s;
}

app.get("/api/admin/orders", requireAdmin, (req, res) => {
  try {
    const list = Orders.all() || [];
    list.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    res.set("Cache-Control","private, no-store").json(list.map(orderView));
  } catch (e) {
    res.status(500).json({ error: "Failed to load orders" });
  }
});

// ✅ Admin set order status
app.post("/api/admin/orders/:id/status", requireAdmin, async (req, res) => {
  try {
    const id = req.params.id;
    const status = String(req.body?.status || "").toUpperCase();
    const courier = String(req.body?.courier || "").trim();
    const tracking = String(req.body?.tracking || "").trim();
    const allowed = new Set(["PENDING", "PAID", "PREPARATION", "SHIPPED"]);
    if (!allowed.has(status)) {
      return res.status(400).json({ error: "Invalid status" });
    }
    const existing = Orders.get(id);
    if (!existing) return res.status(404).json({ error: "Not found" });

    if (status === "SHIPPED" && (!courier || !tracking)) {
      return res.status(400).json({ error: "Courier and tracking are required for SHIPPED" });
    }

    const paidStates = ["PAID", "PREPARATION", "SHIPPED"];
    const before = paidStates.indexOf(existing.status);
    if ((before >= 0 && paidStates.indexOf(status) < before) ||
        (before < 0 && paidStates.indexOf(status) > 0)) {
      return res.status(409).json({ error: "Invalid payment transition" });
    }
    const updated = Orders.setStatus(id, status, { courier, tracking });
    if (updated?.__justPaid) notifyPaidOnce(updated);

    // NOSTR DM on status change
    try { void dmOrderUpdate(updated, status); } catch {}

    // Email only when the order status actually changes
    if (String(existing.status || "").toUpperCase() !== status) {
      try { await sendOrderStatusEmail(updated, status); } catch {}
    }

    return res.set("Cache-Control","private, no-store").json(orderView(updated));
  } catch (e) {
    return res.status(400).json({ error: String(e?.message || e) });
  }
});

// ✅ Admin delete order (used by client/src/admin/Orders.jsx)
app.delete("/api/admin/orders/:id", requireAdmin, (req, res) => {
  try {
    Orders.remove(req.params.id);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: String(e?.message || e) });
  }
});

// Products (mutations)
Zoom.register(app, requireAdmin);
function checkUploadTokens(req,res,next) {
  const images = req.body?.images;
  if (Array.isArray(images) && images.some(src => typeof src === "string" &&
      src.trim().startsWith("zoom:") && !Zoom.valid(src.trim()))) {
    return res.status(409).json({error:"Artwork upload missing or expired"});
  }
  next();
}
app.post("/api/admin/products", requireAdmin, checkUploadTokens, (req, res) => {
  const {
    title, subtitle, description, longDescription, descriptionTranslations, subtitleTranslations, priceSats, images, mainImageIndex,
    widthCm, heightCm, depthCm,
    shippingZoneOverrides,
    available,
    showDimensions,
    hidden,
    isUnique,
    quantityAvailable,
    artworkStatus
  } = req.body || {};
  if (!title || !priceSats || !images?.length) {
    return res.status(400).json({ error: "title, priceSats, images required" });
  }
  if ([descriptionTranslations, subtitleTranslations].some(value => value !== undefined && !validDescriptionTranslations(value))) {
    return res.status(400).json({ error: "Invalid description translations" });
  }
  let saved;
  try {
    saved = Zoom.settle(() => Pricing.edit(null,req.body,() => {
    const created = Products.create({
      title,
      subtitle: subtitle || "",
      description: description || "",
      longDescription: longDescription || "",
      descriptionTranslations,
      subtitleTranslations,
      priceSats: Math.floor(priceSats),
      images,
      mainImageIndex: Math.max(0, (mainImageIndex|0)),
      widthCm: widthCm ?? null,
      heightCm: heightCm ?? null,
      depthCm: depthCm ?? null,
      showDimensions: showDimensions !== undefined ? !!showDimensions : true,
      shippingZoneOverrides: Array.isArray(shippingZoneOverrides) ? shippingZoneOverrides : [],
      isUnique: isUnique !== undefined ? !!isUnique : undefined,
      quantityAvailable: quantityAvailable,
      artworkStatus: artworkStatus
    });
    if (available === false) Products.update(created.id, { available: false });
    if (hidden === true) Products.update(created.id, { hidden: true });
    return Products.get(created.id);
    }));
  } catch (e) { return pricingError(e,res); }
  res.json(saved);
});
app.put("/api/admin/products/:id", requireAdmin, checkUploadTokens, (req, res) => {
  const id = req.params.id;
  const patch = {};
  if (req.body.title !== undefined) patch.title = req.body.title;
  if (req.body.subtitle !== undefined) patch.subtitle = req.body.subtitle || "";
  if (req.body.description !== undefined) patch.description = req.body.description || "";
  if (req.body.longDescription !== undefined) patch.longDescription = req.body.longDescription || "";
  for (const field of ["descriptionTranslations", "subtitleTranslations"]) {
    if (req.body[field] !== undefined) {
      if (!validDescriptionTranslations(req.body[field])) {
        return res.status(400).json({ error: "Invalid artwork translations" });
      }
      patch[field] = req.body[field];
    }
  }
  if (req.body.priceSats !== undefined) patch.priceSats = Math.floor(req.body.priceSats || 0);
  if (req.body.images !== undefined) patch.images = req.body.images;
  if (req.body.mainImageIndex !== undefined) patch.mainImageIndex = Math.max(0, (req.body.mainImageIndex | 0));
  if (req.body.widthCm !== undefined) patch.widthCm = req.body.widthCm ?? null;
  if (req.body.heightCm !== undefined) patch.heightCm = req.body.heightCm ?? null;
  if (req.body.depthCm !== undefined) patch.depthCm = req.body.depthCm ?? null;
  if (req.body.shippingZoneOverrides !== undefined) {
    patch.shippingZoneOverrides = Array.isArray(req.body.shippingZoneOverrides) ? req.body.shippingZoneOverrides : [];
  }
  if (req.body.available !== undefined) patch.available = !!req.body.available;
  if (req.body.artworkStatus !== undefined) patch.artworkStatus = req.body.artworkStatus;
  if (req.body.hidden !== undefined) patch.hidden = !!req.body.hidden;
  if (req.body.showDimensions !== undefined) patch.showDimensions = !!req.body.showDimensions;
  if (req.body.isUnique !== undefined) patch.isUnique = !!req.body.isUnique;
  if (req.body.quantityAvailable !== undefined) patch.quantityAvailable = req.body.quantityAvailable;

  const previous = Products.get(id);
  const nostrBefore = ProductNostrPosts.get(id);
  const settings = Settings.getAll();
  const hashtags = normalizeTeaserHashtags(
    nostrBefore?.teaserHashtags,
    settings.nostrDefaultHashtags || DEFAULT_TEASER_HASHTAGS
  );
  const productUrl = ensureAbsoluteFromReq(req, `/product/${id}`);
  const previousDefaultTeaser = previous
    ? makeDefaultTeaserContent(previous, { productUrl, hashtags })
    : "";

  let changed;
  try {
    changed = Zoom.settle(() => Pricing.edit(id,req.body,() => Products.update(id, patch)));
  } catch (e) { return pricingError(e,res); }
  if (!changed) return res.status(404).json({ error: "Not found" });

  if (
    nostrBefore &&
    previousDefaultTeaser &&
    nostrBefore.teaserContent === previousDefaultTeaser
  ) {
    const updatedDefaultTeaser = makeDefaultTeaserContent(changed, {
      productUrl,
      hashtags
    });
    ProductNostrPosts.setTeaser(id, { content: updatedDefaultTeaser });
  }

  res.json(changed);
});
app.delete("/api/admin/products/:id", requireAdmin, (req, res) => {
  Zoom.settle(() => Products.remove(req.params.id));
  res.json({ ok: true });
});

app.post("/api/admin/products/reorder", requireAdmin, (req, res) => {
  try {
    const order = Array.isArray(req.body?.order) ? req.body.order : [];
    if (!order.length) {
      return res.status(400).json({ error: "Order array required" });
    }
    const updated = Products.reorder(order);
    res.json({ ok: true, updated });
  } catch (e) {
    console.error("products-reorder error:", e?.message || e);
    res.status(500).json({ error: "Failed to reorder products" });
  }
});

// ---------------------------------------------------------------------
// Checkout: create invoice (sats) with PER-PRODUCT shipping
// ---------------------------------------------------------------------
function shippingFor(country,entries){
  const zones=normalizeShippingZones(Settings.getAll().shippingZones);
  const zone=zones.find(z=>z.countries.includes(country))||zones.find(z=>z.countries.some(c=>c==="ALL"||c==="*"));
  if(zones.length&&!zone)throw Error("Shipping not available for this country");
  return Pricing.shipping.checkout(zone,entries);
}
app.post("/api/checkout/shipping-quote",async(req,res)=>{
  res.set("Cache-Control","no-store");
  try{
    const {country,items}=req.body||{};
    if(typeof country!=="string"||!/^[A-Z]{2}$/.test(country)||!Array.isArray(items)||!items.length||items.length>24||
      new Set(items.map(i=>i?.productId)).size!==items.length||items.some(i=>!i||typeof i.productId!=="string"||!Number.isSafeInteger(i.qty)||i.qty<1||i.qty>99))
      return res.status(400).json({error:"Invalid cart"});
    if(Pricing.shipping.enabled())await Pricing.shippingQuote();
    const entries=items.map(i=>{
      const p=Products.get(i.productId,{includeImages:false});
      if(!p||p.artworkStatus!=="for_sale"||!p.available||p.hidden||i.qty>maxPurchasableForProduct(p))throw Error("Item not available");
      return {...i,shippingZoneOverrides:p.shippingZoneOverrides};
    });
    const result=shippingFor(country,entries);
    return res.json({shippingSats:result.amount});
  }catch(e){return res.status(e.message==="PRICE_UNAVAILABLE"?409:400).json({error:e.message==="PRICE_UNAVAILABLE"?"PRICE_UNAVAILABLE":"Shipping unavailable"});}
});
app.post("/api/checkout/create-invoice", async (req, res) => {
  try {
    const { items } = req.body || {};
    const rawCustomer = req.body?.customer || {};
    const paymentMethod = String(req.body?.paymentMethod || "lightning").toLowerCase() === "onchain"
      ? "onchain"
      : "lightning";
    if (paymentMethod === "onchain") {
      if (!ONCHAIN_ENABLED) {
        return res.status(400).json({ error: "On-chain payments are disabled" });
      }
    }
    const trim = (value, { uppercase = false } = {}) => {
      let out = typeof value === "string" ? value.trim() : String(value || "").trim();
      if (uppercase) out = out.toUpperCase();
      return out;
    };
    const sanitizedCustomer = {
      name: trim(rawCustomer.name || ""),
      surname: trim(rawCustomer.surname || ""),
      address: trim(rawCustomer.address || ""),
      city: trim(rawCustomer.city || ""),
      province: trim(rawCustomer.province || ""),
      postalCode: trim(rawCustomer.postalCode || ""),
      country: trim(rawCustomer.country || "", { uppercase: true }),
      contactEmail: trim(rawCustomer.contactEmail || ""),
      contactTelegram: trim(rawCustomer.contactTelegram || ""),
      contactNostr: trim(rawCustomer.contactNostr || ""),
      contactPhone: trim(rawCustomer.contactPhone || ""),
      notes: typeof rawCustomer.notes === "string" ? rawCustomer.notes : String(rawCustomer.notes || "")
    };

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "No items" });
    }
    const requiredCustomerFields = [
      ["name", "Name"],
      ["surname", "Surname"],
      ["address", "Shipping address"],
      ["city", "City"],
      ["province", "Province/State"],
      ["postalCode", "Postal code"],
      ["country", "Country"],
      ["contactPhone", "Phone number"],
      ["contactEmail", "Email"]
    ];

    for (const [key, label] of requiredCustomerFields) {
      if (typeof rawCustomer[key] !== "string" ||
          !sanitizedCustomer[key]) {
        return res.status(400).json({
          error: label + " is required."
        });
      }
    }

    const country = sanitizedCustomer.country;
    if (new Set(items.map(i => i?.productId)).size !== items.length ||
        items.some(i => !i || typeof i.productId !== "string" || !i.productId ||
          (i.qty !== undefined && (!Number.isSafeInteger(i.qty) || i.qty < 1)))) {
      return res.status(400).json({error:"Invalid or duplicate cart entry"});
    }
    if(Pricing.shipping.enabled())await Pricing.shippingQuote();
    Pricing.guard(items);
    const loaded = items.map(({ productId, qty }) => {
      const p = Products.get(productId, { includeImages: false });
      if (!p || p.artworkStatus !== "for_sale" || !p.available || p.hidden) throw new Error(`Item not available: ${productId}`);
      const q = Math.max(1, Math.floor(qty || 1));
      const maxAllowed = maxPurchasableForProduct(p);
      if (maxAllowed <= 0) throw new Error(`Item not available: ${productId}`);
      if (q > maxAllowed) throw new Error(`Only ${maxAllowed} available for ${productId}`);
      return {
        productId,
        title: p.title,
        priceSats: p.priceSats,
        qty: q,
        shippingZoneOverrides: Array.isArray(p.shippingZoneOverrides) ? p.shippingZoneOverrides : []
      };
    });

    const subtotal = loaded.reduce((x, it) => x + it.priceSats * Math.max(1, it.qty || 1), 0);
    function checkShipping(quote,expected){
      if((quote.indexed||expected!==undefined)&&expected!==quote.amount)
        throw Object.assign(Error("SHIPPING_CHANGED"),{shippingSats:quote.amount});
    }
    const shippingQuote=shippingFor(country,loaded);
    checkShipping(shippingQuote,req.body?.expectedShippingSats);
    const shipping=shippingQuote.amount;
    const total = subtotal + shipping;
    if (!Number.isSafeInteger(total) || total <= 0) return res.status(400).json({error:"Invalid total"});
    if (paymentMethod === "onchain" && ONCHAIN_MIN_SATS > 0 && total < ONCHAIN_MIN_SATS) {
      return res.status(400).json({ error: `Minimum on-chain amount is ${ONCHAIN_MIN_SATS} sats` });
    }

    // Provider-specific wallet resolution (Lightning side)
    const walletId = await (async () => {
      // On-chain via BTCPay does not need a lightning walletId
      if (paymentMethod === "onchain" && ONCHAIN_PROVIDER === "btcpay") {
        return { storeId: BTCPAY_STORE_ID || undefined };
      }
      if (paymentMethod === "onchain" && ONCHAIN_PROVIDER === "xpub") {
        return null;
      }
      return ensureBtcWalletId(
        PAYMENT_PROVIDER === "blink"
          ? {
              url: BLINK_GRAPHQL_URL,
              apiKey: BLINK_API_KEY,
              explicitWalletId: BLINK_BTC_WALLET_ID || undefined
            }
          : PAYMENT_PROVIDER === "lnurl"
            ? {}
          : PAYMENT_PROVIDER === "nwc"
            ? {
                url: NWC_URL,
                relayUrls: NWC_RELAYS
              }
          : PAYMENT_PROVIDER === "btcpay"
            ? {
                url: BTCPAY_URL,
                apiKey: BTCPAY_API_KEY,
                explicitStoreId: BTCPAY_STORE_ID || undefined
              }
            : {}
      );
    })();

    // Memo: "Order <store name> <product name>"
    const { storeName } = Settings.getAll();
    const firstTitle = loaded[0]?.title || "";
    const memo = `Order ${storeName || "Lightning Shop"} ${firstTitle}`.trim();
    const orderRef = memo;

    // If signed-in with Nostr, bind orders to nostr:<hex> so they persist across devices
    const clientId =
      (req.session?.nostrPubkey ? `nostr:${req.session.nostrPubkey}` : "") ||
      (req.session?.cid || "");

    // Account ownership comes only from the signed session. A guest contact never grants access.
    if (!req.session?.nostrPubkey && sanitizedCustomer.contactNostr) {
      const resolved = await guestContact(sanitizedCustomer.contactNostr,
        process.env.NOSTR_DM_NIP05_DOMAINS, resolveToPubkey);
      if (!resolved) return res.status(400).json({error:"Use a valid Nostr npub or leave the field blank"});
      sanitizedCustomer.contactNostr = resolved;
    }
    // Revalidate after asynchronous wallet/contact resolution, before either provider starts.
    Pricing.guard(loaded.map(i => ({productId:i.productId, qty:i.qty, expectedPriceSats:i.priceSats})));
    const currentShipping=shippingFor(country,loaded.map(i=>({...i,shippingZoneOverrides:Products.get(i.productId,{includeImages:false}).shippingZoneOverrides})));
    checkShipping(currentShipping,shipping);
    const baseOrderPayload = {
      clientId,
      items: loaded,
      subtotalSats: subtotal,
      shippingSats: shipping,
      totalSats: total,
      name: sanitizedCustomer.name,
      surname: sanitizedCustomer.surname,
      address: sanitizedCustomer.address,
      city: sanitizedCustomer.city,
      province: sanitizedCustomer.province,
      postalCode: sanitizedCustomer.postalCode,
      country,
      contactEmail: sanitizedCustomer.contactEmail,
      contactTelegram: sanitizedCustomer.contactTelegram,
      contactNostr: sanitizedCustomer.contactNostr,
      contactPhone: sanitizedCustomer.contactPhone,
      paymentMethod,
      lnurlVerifyUrl: "",
      lnurlExpiresAt: 0,
      notes: sanitizedCustomer.notes || ""
    };

    let inv;
    let created;

    if (paymentMethod === "onchain") {
      const pre = Orders.create({
        ...baseOrderPayload,
        paymentHash: null,
        paymentRequest: null,
        onchainProvider: ONCHAIN_PROVIDER,
        onchainAmountSats: total,
        onchainId: "",
        onchainStatus: "UNPAID"
      });
      try {
        inv = await createOnchainPaymentForOrder({
          order: pre,
          amountSats: total,
          memo,
          expiresIn: ONCHAIN_INVOICE_EXPIRES_IN,
          url: ONCHAIN_PROVIDER === "btcpay" ? BTCPAY_URL : undefined,
          apiKey: ONCHAIN_PROVIDER === "btcpay" ? BTCPAY_API_KEY : undefined,
          walletId
        });
        const attachPayload = {
          provider: ONCHAIN_PROVIDER,
          onchainId: inv.onchainId || pre.id,
          address: inv.onchainAddress || "",
          amountSats: inv.onchainAmountSats ?? total,
          bip21: inv.onchainBip21 || inv.bip21 || "",
          onchainStatus: "UNPAID",
          onchainExpiresAt: inv.onchainExpiresAt || ""
        };
        if (inv.xpubIndex !== undefined) {
          attachPayload.xpubIndex = inv.xpubIndex;
        }
        Orders.attachOnchainPayment(pre.id, attachPayload);
        if (inv?.paymentHash || inv?.paymentRequest) {
          Orders.setPaymentInfo(pre.id, {
            paymentHash: inv.paymentHash,
            paymentRequest: inv.paymentRequest
          });
        }
        created = Orders.get(pre.id);
      } catch (e) {
        Orders.remove(pre.id);
        throw e;
      }
    } else {
      {
        // Lightning-only (existing flow)
        inv = await createInvoiceSats(
          PAYMENT_PROVIDER === "blink"
            ? {
                url: BLINK_GRAPHQL_URL,
                apiKey: BLINK_API_KEY,
                walletId,
                amount: total,
                memo
              }
            : PAYMENT_PROVIDER === "lnurl"
              ? {
                  amount: total,
                  memo
                }
            : PAYMENT_PROVIDER === "nwc"
              ? {
                  url: NWC_URL,
                  relayUrls: NWC_RELAYS,
                  amount: total,
                  memo
                }
            : PAYMENT_PROVIDER === "btcpay"
              ? {
                  url: BTCPAY_URL,
                  apiKey: BTCPAY_API_KEY,
                  walletId,
                  amount: total,
                  memo,
                  orderRef
                }
              : {
                  amount: total,
                  memo
                }
        );
      }

      created = Orders.create({
        ...baseOrderPayload,
        paymentHash: inv.paymentHash,
        paymentRequest: inv.paymentRequest,
        lnurlVerifyUrl: inv.verifyUrl || "",
        lnurlExpiresAt: inv.expiresAt || 0,
        onchainProvider: paymentMethod === "onchain" ? ONCHAIN_PROVIDER : "",
        onchainAddress: inv.onchainAddress || "",
        onchainAmountSats: inv.onchainAmountSats || 0,
        onchainBip21: inv.onchainBip21 || inv.bip21 || "",
        onchainStatus: paymentMethod === "onchain" ? "UNPAID" : "",
        onchainExpiresAt: inv.onchainExpiresAt || ""
      });
    }

    const onchainIdOut = inv?.onchainId || inv?.onchainSwapId || created.onchainId || created.onchainSwapId || created.id;
    const swapIdOut = "";
    res.json({
      orderId: created.id,
      paymentMethod,
      paymentRequest: inv?.paymentRequest || "",
      paymentHash: inv?.paymentHash || created.paymentHash || "",
      satoshis: inv?.satoshis ?? created.totalSats ?? total,
      totalSats: total,
      swapId: swapIdOut,
      onchainId: onchainIdOut,
      onchainAddress: inv?.onchainAddress || created.onchainAddress || "",
      onchainAmountSats: inv?.onchainAmountSats ?? created.onchainAmountSats ?? 0,
      onchainBip21: inv?.onchainBip21 || inv?.bip21 || created.onchainBip21 || "",
      onchainTimeoutBlockHeight: inv?.timeoutBlockHeight || created.boltzTimeoutBlockHeight || 0,
      checkoutLink: inv?.checkoutLink || "",
      invoiceId: inv?.invoiceId || ""
    });
  } catch (e) {
    if(e.message==="SHIPPING_CHANGED")return res.status(409).json({error:e.message,shippingSats:e.shippingSats});
    if (["PRICE_CHANGED","PRICE_UNAVAILABLE"].includes(e.message)) {
      return res.status(409).json({error:e.message});
    }
    console.error("create-invoice error:", e?.message || e);
    res.status(400).json({ error: String(e?.message || e) });
  }
});

// ---------------------------------------------------------------------
// About page: create a simple zap invoice
// ---------------------------------------------------------------------
app.post("/api/zaps/create-invoice", async (req, res) => {
  try {
    const amountRaw = Number(req.body?.amount || 0);
    const sats = Math.max(1, Math.floor(amountRaw));
    if (!Number.isFinite(sats) || sats <= 0) {
      return res.status(400).json({ error: "Invalid amount" });
    }

    const walletId = await ensureBtcWalletId(
      PAYMENT_PROVIDER === "blink"
        ? {
            url: BLINK_GRAPHQL_URL,
            apiKey: BLINK_API_KEY,
            explicitWalletId: BLINK_BTC_WALLET_ID || undefined
          }
        : PAYMENT_PROVIDER === "lnurl"
          ? {}
        : PAYMENT_PROVIDER === "nwc"
          ? {
              url: NWC_URL,
              relayUrls: NWC_RELAYS
            }
        : PAYMENT_PROVIDER === "btcpay"
          ? {
              url: BTCPAY_URL,
              apiKey: BTCPAY_API_KEY,
              explicitStoreId: BTCPAY_STORE_ID || undefined
            }
        : {}
    );

    const rawNote = String(req.body?.note || "");
    const safeNote = rawNote.replace(/\s+/g, " ").trim().slice(0, 120);
    const { storeName } = Settings.getAll();
    const memoBase = `${storeName || "Lightning Shop"} Zap`;
    const memo = safeNote ? `${memoBase} - ${safeNote}` : memoBase;
    const orderRef = memoBase;

    const invoice = await createInvoiceSats(
      PAYMENT_PROVIDER === "blink"
        ? {
            url: BLINK_GRAPHQL_URL,
            apiKey: BLINK_API_KEY,
            walletId,
            amount: sats,
            memo
          }
        : PAYMENT_PROVIDER === "lnurl"
          ? {
              amount: sats,
              memo
            }
        : PAYMENT_PROVIDER === "nwc"
          ? {
              url: NWC_URL,
              relayUrls: NWC_RELAYS,
              amount: sats,
              memo
            }
        : PAYMENT_PROVIDER === "btcpay"
          ? {
              url: BTCPAY_URL,
              apiKey: BTCPAY_API_KEY,
              walletId,
              amount: sats,
              memo,
              orderRef
            }
          : {
              amount: sats,
              memo
            }
    );

    res.json({
      paymentRequest: invoice?.paymentRequest || "",
      paymentHash: invoice?.paymentHash || "",
      satoshis: invoice?.satoshis ?? sats
    });
  } catch (e) {
    console.error("zap-invoice error:", e?.message || e);
    res.status(500).json({ error: "Failed to create zap invoice" });
  }
});

// ---------------------------------------------------------------------
// Resolve a payment identifier into type + normalized ids
function resolvePaymentById(id) {
  if (!id) return null;
  const bySwap = Orders.bySwapId(id);
  if (bySwap) {
    const isBoltz = String(bySwap.onchainProvider || "").toLowerCase() === "boltz" || (!bySwap.onchainProvider && !!bySwap.boltzSwapId);
    const swapId = isBoltz ? (bySwap.boltzSwapId || bySwap.onchainSwapId || id) : (bySwap.onchainId || bySwap.onchainSwapId || id);
    return { type: "onchain", swapId, order: bySwap };
  }
  const byHash = Orders.byPaymentHash(id);
  if (byHash) {
    if (String(byHash.paymentMethod || "").toLowerCase() === "onchain") {
      return {
        type: "onchain",
        swapId: byHash.onchainId || byHash.onchainSwapId || byHash.boltzSwapId || byHash.id,
        order: byHash
      };
    }
    return { type: "lightning", hash: byHash.paymentHash || id, order: byHash };
  }
  const byId = Orders.get(id);
  if (!byId) return null;
  if (String(byId.paymentMethod || "").toLowerCase() === "onchain") {
    const isBoltz = String(byId.onchainProvider || "").toLowerCase() === "boltz" || (!byId.onchainProvider && !!byId.boltzSwapId);
    const swapId = isBoltz ? (byId.boltzSwapId || byId.onchainSwapId || byId.id) : (byId.onchainId || byId.onchainSwapId || byId.id);
    return { type: "onchain", swapId, order: byId };
  }
  return { type: "lightning", hash: byId.paymentHash || id, order: byId };
}

// ---------------------------------------------------------------------
// Invoice status (polling fallback)
// ---------------------------------------------------------------------
function isPaidOrder(order) {
  return ["PAID", "PREPARATION", "SHIPPED"].includes(String(order?.status || "").toUpperCase());
}

async function handleInvoiceStatus(req, res) {
  try {
    const orderForHash = Orders.byPaymentHash(req.params.hash);
    if (isPaidOrder(orderForHash)) return res.json({ status: "PAID" });
    const args =
      PAYMENT_PROVIDER === "blink"
        ? { url: BLINK_GRAPHQL_URL, apiKey: BLINK_API_KEY, paymentHash: req.params.hash }
        : PAYMENT_PROVIDER === "lnurl"
          ? {
              paymentHash: req.params.hash,
              verifyUrl: orderForHash?.lnurlVerifyUrl,
              paymentRequest: orderForHash?.paymentRequest,
              expiresAt: orderForHash?.lnurlExpiresAt
            }
        : PAYMENT_PROVIDER === "nwc"
          ? { url: NWC_URL, relayUrls: NWC_RELAYS, paymentHash: req.params.hash }
        : PAYMENT_PROVIDER === "btcpay"
          ? { url: BTCPAY_URL, apiKey: BTCPAY_API_KEY, paymentHash: req.params.hash, walletId: { storeId: BTCPAY_STORE_ID } }
          : { paymentHash: req.params.hash };

    const status = await invoiceStatus(args);
    if (isPaidOrder(Orders.byPaymentHash(req.params.hash))) return res.json({ status: "PAID" });

    if (status === "PAID") {
      const order = Orders.markPaidByHash(req.params.hash);
      notifyPaidOnce(order); // << ntfy
      // NOSTR DM on PAID
      try { void dmOrderUpdate(order, "PAID"); } catch {}
      // Email on PAID
      try { await sendOrderStatusEmail(order, "PAID"); } catch {}
    } else if (status === "EXPIRED") {
      Orders.finishPending(orderForHash?.id, status);
    }

    res.json({ status });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
}
app.get("/api/invoices/:hash/status", handleInvoiceStatus);

// ---------------------------------------------------------------------
// On-chain payment status (polling)
// ---------------------------------------------------------------------
async function handleOnchainStatus(req, res) {
  try {
    const swapId = req.params.swapId;
    const order = Orders.bySwapId(swapId) || Orders.get(swapId);
    if (!order) return res.status(404).json({ error: "Not found" });

    // Avoid client caching (304) so status updates propagate
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("Surrogate-Control", "no-store");

    const orderProvider = String(
      order.onchainProvider || ""
    ).toLowerCase();

    // If order already marked paid, short-circuit
    if (["PAID", "PREPARATION", "SHIPPED"].includes(String(order.status || "").toUpperCase())) {
      return res.json({
        status: "PAID",
        rawStatus: order.onchainStatus || order.boltzStatus || "invoice.paid",
        onchainAddress: order.onchainAddress || "",
        onchainAmountSats: order.onchainAmountSats || 0,
        timeoutBlockHeight: order.boltzTimeoutBlockHeight || 0,
        onchainTxid: order.onchainTxid || ""
      });
    }

    if (!["xpub", "btcpay"].includes(orderProvider)) {
      return res.status(410).json({ error: "Retired or unsupported payment provider" });
    }

    const statusPayload = await getOnchainStatus(order, {
      btcpayConfig: { url: BTCPAY_URL, apiKey: BTCPAY_API_KEY, storeId: BTCPAY_STORE_ID }
    });
    const mappedStatus = statusPayload?.status || "PENDING";
    const rawStatus = statusPayload?.rawStatus || mappedStatus;
    const onchainAddress = statusPayload?.onchainAddress || order.onchainAddress || order.boltzAddress || "";
    const onchainAmountSats = statusPayload?.onchainAmountSats ?? order.onchainAmountSats ?? order.boltzExpectedAmountSats ?? 0;
    const timeoutBlockHeight = statusPayload?.timeoutBlockHeight || order.boltzTimeoutBlockHeight || 0;
    const onchainTxid = statusPayload?.onchainTxid || order.onchainTxid || "";

    if (mappedStatus === "CONFIRMED") {
      const updated =
        Orders.markPaidBySwapId(swapId) ||
        Orders.markPaidByHash(order.paymentHash || order.id);
      notifyPaidOnce(updated);
      try { void dmOrderUpdate(updated, "PAID"); } catch {}
      try { await sendOrderStatusEmail(updated, "PAID"); } catch {}
    } else if (mappedStatus === "EXPIRED" || mappedStatus === "FAILED") {
      Orders.finishPending(order.id, mappedStatus);
    }

    const persistedOrder = Orders.get(order.id);
    const persistedPaid = ["PAID", "PREPARATION", "SHIPPED"].includes(
      String(persistedOrder?.status || "").toUpperCase()
    );

    const responseStatus = persistedPaid
      ? "PAID"
      : mappedStatus === "PAID" ? "PENDING" : mappedStatus;

    res.json({
      status: responseStatus,
      rawStatus,
      onchainAddress,
      onchainAmountSats,
      timeoutBlockHeight,
      onchainTxid
    });
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
}
app.get("/api/onchain/:swapId/status", handleOnchainStatus);

// ---------------------------------------------------------------------
// Unified payment status (lightning or on-chain)
// ---------------------------------------------------------------------
app.get("/api/payments/:id/status", async (req, res) => {
  const resolved = resolvePaymentById(req.params.id);
  if (!resolved) return res.status(404).json({ error: "Not found" });
  if (resolved.type === "onchain") {
    req.params.swapId = resolved.swapId;
    return handleOnchainStatus(req, res);
  }
  req.params.hash = resolved.hash;
  return handleInvoiceStatus(req, res);
});

// ---------------------------------------------------------------------
// Provider-agnostic WS → SSE bridge for live status in-browser
// ---------------------------------------------------------------------
async function handleInvoiceStream(req, res) {
  const paymentHash = req.params.hash;
  const orderForHash = Orders.byPaymentHash(paymentHash);

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const send = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
  const ping = () => res.write(`: ping\n\n`);
  const hb = setInterval(ping, 20000);

  let unsub = null;
  let closed = false;
  const closeAll = () => {
    if (closed) return;
    closed = true;
    clearInterval(hb);
    try { unsub?.(); } catch {}
    try { res.end(); } catch {}
  };

  unsub = subscribeInvoiceStatus({
    paymentHash,
    verifyUrl: orderForHash?.lnurlVerifyUrl,
    paymentRequest: orderForHash?.paymentRequest,
    expiresAt: orderForHash?.lnurlExpiresAt,
    onStatus: async (status) => {
      if (closed) return;
      if (isPaidOrder(Orders.byPaymentHash(paymentHash))) {
        send({ status: "PAID" });
        return closeAll();
      }
      send({ status });

      if (status === "PAID") {
        const order = Orders.markPaidByHash(paymentHash);
        notifyPaidOnce(order); // << ntfy
        try { void dmOrderUpdate(order, "PAID"); } catch {}
        try { await sendOrderStatusEmail(order, "PAID"); } catch {}
        closeAll();
      }

      if (status === "EXPIRED") {
        Orders.finishPending(orderForHash?.id, status);
        closeAll();
      }
    }
  });

  req.on("close", () => closeAll());
}
app.get("/api/invoices/:hash/stream", handleInvoiceStream);

// ---------------------------------------------------------------------
// On-chain payment SSE bridge
// ---------------------------------------------------------------------
async function handleOnchainStream(req, res) {
  const swapId = req.params.swapId;
  const order = Orders.bySwapId(swapId) || Orders.get(swapId);
  if (!order) return res.status(404).json({ error: "Not found" });
  const orderProvider = String(
    order.onchainProvider || ""
  ).toLowerCase();

  if (!["xpub", "btcpay"].includes(orderProvider) &&
      !["PAID", "PREPARATION", "SHIPPED"].includes(String(order.status || "").toUpperCase())) {
    return res.status(410).json({ error: "Retired or unsupported payment provider" });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const isPersistedPaid = () =>
    ["PAID", "PREPARATION", "SHIPPED"].includes(
      String(Orders.get(order.id)?.status || "").toUpperCase()
    );

  const send = (obj) => {
    if (obj.status === "PAID" && !isPersistedPaid()) return;
    res.write(`data: ${JSON.stringify(obj)}\n\n`);
  };
  const ping = () => res.write(`: ping\n\n`);
  const hb = setInterval(ping, 20000);
  const pollMs = Number(process.env.ONCHAIN_MEMPOOL_POLL_MS || (orderProvider === "btcpay" ? 5000 : 15000));

  let closed = false;
  let unsub = null;
  let currentStatus = String(order.onchainStatus || "UNPAID").toUpperCase();
  const closeAll = () => {
    if (closed) return;
    closed = true;
    clearInterval(hb);
    try {
      if (typeof unsub === "function") unsub();
      else if (unsub) clearInterval(unsub);
    } catch {}
    try { res.end(); } catch {}
  };

  const finalizePaid = async (payload, rawStatus) => {
    const updated =
      Orders.markPaidBySwapId(swapId) ||
      Orders.markPaidByHash(order.paymentHash || order.id);
    notifyPaidOnce(updated);
    try { void dmOrderUpdate(updated, "PAID"); } catch {}
    try { await sendOrderStatusEmail(updated, "PAID"); } catch {}
    if (!isPersistedPaid()) return;
    send({ ...payload, status: "PAID", rawStatus: rawStatus || payload.rawStatus || "invoice.paid" });
    closeAll();
  };

  const handleStatus = async (statusPayload) => {
    if (!statusPayload || closed) return;
    if (isPersistedPaid()) {
      send({ status: "PAID" });
      return closeAll();
    }
    const mappedStatus = (statusPayload.status || "PENDING").toUpperCase();
    const rawStatus = statusPayload.rawStatus || mappedStatus;
    if (mappedStatus === currentStatus && !["CONFIRMED", "PAID", "EXPIRED", "FAILED"].includes(mappedStatus)) {
      return;
    }
    currentStatus = mappedStatus;
    const payload = {
      status: mappedStatus,
      rawStatus,
      onchainAddress: statusPayload.onchainAddress || order.onchainAddress || order.boltzAddress || "",
      onchainAmountSats: statusPayload.onchainAmountSats ?? order.onchainAmountSats ?? order.boltzExpectedAmountSats ?? 0,
      timeoutBlockHeight: statusPayload.timeoutBlockHeight || order.boltzTimeoutBlockHeight || 0
    };
    if (!["PAID", "CONFIRMED"].includes(mappedStatus)) send(payload);

    if (mappedStatus === "CONFIRMED") {
      await finalizePaid(payload, rawStatus);
      return;
    }
    if (mappedStatus === "EXPIRED" || mappedStatus === "FAILED") {
      Orders.finishPending(order.id, mappedStatus);
      closeAll();
      return;
    }

    const alreadyPaid = isPersistedPaid();
    if (alreadyPaid) {
      send({ ...payload, status: "PAID", rawStatus: rawStatus || "invoice.paid" });
      closeAll();
    }
  };

  try {
    const initialOrder = Orders.bySwapId(swapId);
    if (isPersistedPaid()) {
      send({
        status: "PAID",
        rawStatus: initialOrder?.onchainStatus || initialOrder?.boltzStatus || "invoice.paid",
        onchainAddress: initialOrder?.onchainAddress || initialOrder?.boltzAddress || "",
        onchainAmountSats: initialOrder?.onchainAmountSats || initialOrder?.boltzExpectedAmountSats || 0,
        timeoutBlockHeight: initialOrder?.boltzTimeoutBlockHeight || 0
      });
      return closeAll();
    }

    const prime = await getOnchainStatus(order, {
      btcpayConfig: { url: BTCPAY_URL, apiKey: BTCPAY_API_KEY, storeId: BTCPAY_STORE_ID }
    });
    if (prime) {
      await handleStatus(prime);
      if (closed) return;
    }
  } catch {
    // ignore prime failure; SSE will still start
  }

  unsub = setInterval(async () => {
    try {
      const latestOrder = Orders.bySwapId(swapId) || order;
      const statusPayload = await getOnchainStatus(latestOrder, {
        btcpayConfig: { url: BTCPAY_URL, apiKey: BTCPAY_API_KEY, storeId: BTCPAY_STORE_ID }
      });
      await handleStatus(statusPayload);
    } catch {
      // ignore and continue
    }
  }, pollMs);

  req.on("close", () => closeAll());
}
app.get("/api/onchain/:swapId/stream", handleOnchainStream);

// ---------------------------------------------------------------------
// Unified payment stream (lightning or on-chain)
// ---------------------------------------------------------------------
app.get("/api/payments/:id/stream", async (req, res) => {
  const resolved = resolvePaymentById(req.params.id);
  if (!resolved) return res.status(404).json({ error: "Not found" });
  if (resolved.type === "onchain") {
    req.params.swapId = resolved.swapId;
    return handleOnchainStream(req, res);
  }
  req.params.hash = resolved.hash;
  return handleInvoiceStream(req, res);
});

// ---------------------------------------------------------------------
// BTCPay webhook (Lightning + on-chain)
// ---------------------------------------------------------------------
app.post(BTCPAY_WEBHOOK_PATH, async (req, res) => {
  try {
    if (PAYMENT_PROVIDER !== "btcpay" && ONCHAIN_PROVIDER !== "btcpay") {
      return res.status(503).json({ error: "BTCPay not configured as lightning or on-chain provider" });
    }
    if (!BTCPAY_WEBHOOK_SECRET) {
      return res.status(503).json({ error: "BTCPAY_WEBHOOK_SECRET not configured" });
    }
    const rawBody = req.rawBody;
    const sig = req.headers?.["btcpay-sig"] || req.headers?.["BTCPay-Sig"];
    if (!rawBody) {
      return res.status(400).json({ error: "Missing raw body" });
    }
    if (!verifyBtcpaySignature(rawBody, sig, BTCPAY_WEBHOOK_SECRET)) {
      return res.status(400).json({ error: "Invalid signature" });
    }

    const evt = req.body || {};
    const type = evt?.type || "";
    const invoiceId = evt?.invoiceId || evt?.data?.invoiceId || "";
    if (!invoiceId) {
      return res.status(400).json({ error: "Missing invoiceId" });
    }

    let mapped = btcpay.statusFromEventType(type);
    if (type === "InvoiceProcessing" && evt?.paymentMethodId === "BTC-CHAIN") mapped = "MEMPOOL";
    if (type === "InvoiceSettled" && evt?.paymentMethodId === "BTC-CHAIN") mapped = "CONFIRMED";

    emitBtcpayStatus(invoiceId, mapped);

    if (mapped === "PAID" || mapped === "CONFIRMED") {
      const order = Orders.markPaidByHash(invoiceId);
      notifyPaidOnce(order);
      try { void dmOrderUpdate(order, "PAID"); } catch {}
      try { await sendOrderStatusEmail(order, "PAID"); } catch {}
    } else if (mapped === "EXPIRED") {
      Orders.finishPending(Orders.byPaymentHash(invoiceId)?.id, mapped);
    }

    res.json({ ok: true });
  } catch (e) {
    console.warn("[btcpay webhook] error:", e?.message || e);
    res.status(400).json({ error: String(e?.message || e) });
  }
});

// ────────────────────────────────────────────────────────────────────
// NOSTR: Login routes (challenge + verify) + me/logout
// ────────────────────────────────────────────────────────────────────
app.get("/api/nostr/login/challenge", (req, res) => {
  const ch = crypto.randomBytes(32).toString("hex");
  req.session.nostrChallenge = ch;
  res.json({ challenge: ch, domain: req.headers.host || "" });
});

app.post("/api/nostr/login/verify", (req, res) => {
  const { event } = req.body || {};
  const ch = req.session?.nostrChallenge || "";
  if (!ch) return res.status(400).json({ ok: false, error: "Missing challenge" });
  const domain = String(req.headers.host || "").toLowerCase();
  if (!verifyLoginEvent(event, ch, { expectedKind: 27235, expectedDomain: domain })) {
    return res.status(400).json({ ok: false, error: "Invalid signature or challenge" });
  }
  // success: persist pubkey in session
  req.session.nostrPubkey = event.pubkey;
  req.session.nostrChallenge = null;
  res.json({ ok: true, pubkey: event.pubkey });
});

app.get("/api/nostr/me", (req, res) => {
  const pk = String(req.session?.nostrPubkey || "").toLowerCase();
  res.json({ pubkey: pk, isOwner: Boolean(pk && OWNER_NOSTR_PUBKEY && pk === OWNER_NOSTR_PUBKEY) });
});

// Private owner-only alert: expose only the number of orders awaiting shipment.
app.get("/api/nostr/shipping-alert", (req, res) => {
  const pk = String(req.session?.nostrPubkey || "").toLowerCase();
  if (!pk || !OWNER_NOSTR_PUBKEY || pk !== OWNER_NOSTR_PUBKEY) {
    return res.status(403).json({ error: "Forbidden" });
  }

  try {
    const count = (Orders.all() || []).filter((order) =>
      ["PAID", "PREPARATION"].includes(String(order.status || "").toUpperCase())
    ).length;
    res.set("Cache-Control", "no-store");
    return res.json({ count, language: ADMIN_LANG });
  } catch {
    return res.status(500).json({ error: "Failed to load shipping alert" });
  }
});

app.post("/api/nostr/logout", (req, res) => {
  req.session.nostrPubkey = null;
  res.json({ ok: true });
});

// Issue a short-lived, per-product proof signed with the shop Nostr key.
app.get("/api/nostr/comment-proof", (req, res) => {
  const productId = String(req.query.productId || "").trim();
  if (!productId) return res.status(400).json({ ok: false, error: "Missing productId" });
  const proof = makeCommentProof({ productId });
  if (!proof) return res.status(400).json({ ok: false, error: "Nostr server key not configured" });
  res.json({ ok: true, storePubkey: proof.storePubkey, proof: { sig: proof.sig, ts: proof.ts } });
});

// Optional: receive comment events (after publish) and send an ntfy notification.
app.post("/api/nostr/comment/notify", async (req, res) => {
  try {
    const ev = req.body?.event || {};
    if (!ev || ev.kind !== COMMENT_EVENT_KIND) {
      return res.status(400).json({ ok: false, error: "Invalid kind" });
    }
    if (!verifyEvent(ev)) {
      return res.status(400).json({ ok: false, error: "Invalid signature" });
    }
    const productId = extractProductIdFromTags(ev.tags);
    if (!productId) return res.status(400).json({ ok: false, error: "Missing product id" });

    const proofTag = (Array.isArray(ev.tags) ? ev.tags : []).find((t) => Array.isArray(t) && t[0] === "proof");
    const proofSig = proofTag?.[1];
    const proofTs = proofTag?.[2];
    const storePubkey = getShopPubkey();
    if (!storePubkey) return res.status(400).json({ ok: false, error: "Store pubkey not configured" });
    if (!verifyCommentProof({ sig: proofSig, ts: proofTs, storePubkey, productId })) {
      return res.status(400).json({ ok: false, error: "Invalid proof" });
    }

    let product = null;
    try { product = Products.get(productId, { includeImages: false }); } catch {}
    let profile = null;
    try {
      const relays = nostrRelays();
      profile = await fetchProfile(ev.pubkey, relays);
    } catch {}
    const delivered = await ntfyNotifyComment({ event: ev, product, productId, profile });
    if (NTFY_TOPIC && !delivered) return res.status(502).json({ ok: false, error: "Notification delivery failed" });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ ok: false, error: "Notify failed" });
  }
});

// ---------------------------------------------------------------------
// ✅ NEW: NIP-05 well-known endpoint
// Serves /.well-known/nostr.json using settings (nostrNip05, nostrNpub, relays).
// Sits before the Vite proxy/static so it works in DEV and PROD.
// ---------------------------------------------------------------------
app.get("/.well-known/nostr.json", async (req, res) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, max-age=300");

  try {
    const response = await buildNip05Response({
      settings: Settings.getAll(),
      requestedName: req.query.name,
      resolvePubkey: resolveToPubkey,
      relays: nostrRelays()
    });

    return res.status(200).json(response);
  } catch {
    return res.status(200).json({ names: {} });
  }
});

// ---------------------------------------------------------------------
// DEV: Reverse-proxy everything except /api/* to Vite (single port)
// ---------------------------------------------------------------------
let spaProxy = null;
if (DEV) {
  const VITE_DEV_SERVER = process.env.VITE_DEV_SERVER || "http://127.0.0.1:5173";
  spaProxy = createProxyMiddleware({
    target: VITE_DEV_SERVER,
    changeOrigin: true,
    ws: true, // proxy HMR websockets
    logLevel: "warn",
  });
  app.use((req, res, next) => {
    if (req.url.startsWith("/api")) return next();
    return spaProxy(req, res, next);
  });
}

// ---------------------------------------------------------------------
// PRODUCTION: serve built client
// ---------------------------------------------------------------------
if (!DEV) {
  const dist = path.resolve(__dirname, "../client/dist");
  cachedIndexHtml = loadIndexHtml(dist);
  // Vite filenames contain content hashes, so browsers can reuse these safely.
  app.use("/assets", express.static(path.join(dist, "assets"), { maxAge: "1y", immutable: true, index: false }));
  app.use(express.static(dist, { index: false }));

  // Serve product pages with OG/Twitter tags for social previews
  app.get("/product/:id", (req, res) => {
    const product = Products.get(req.params.id, { includeImages: false });
    const settings = Settings.getPublic();
    if (!product || product.hidden) {
      return res.set({"X-Robots-Tag":"noindex","Cache-Control":"no-store"}).status(404).type("html").send(cachedIndexHtml);
    }
    const meta = buildProductMeta(req, product, settings);
    const path = "/product/"+encodeURIComponent(product.id);
    if (siteOrigin) meta.url=siteOrigin+path;
    const base=renderIndexWithMeta(cachedIndexHtml,meta);
    const html=PREVIEW_MODE ? base : readablePage(base, {
      origin:siteOrigin, path, product, title:product.title, description:meta.description
    });
    res.set("Cache-Control","no-cache").type("html").send(html);
  });

  // Serve SPA for all other non-API paths with default metadata
  app.get(/^\/(?!api\/).*/, (req, res) => {
    const settings = Settings.getPublic();
    const meta = buildDefaultMeta(req, settings);
    const pages = new Map([
      ["/",[settings.storeName,settings.heroDescription || meta.description]],
      ["/gallery",[settings.productsHeading || "Catalogue",meta.description]],
      ["/about",[settings.aboutTitle || "About",settings.aboutIntro]],
      ["/commissions",[settings.commissionTitle || "Commissions",settings.commissionIntro]]
    ]);
    const page=pages.get(req.path);
    if (!page) {
      return res.set("Cache-Control","private, no-store").type("html").send(cachedIndexHtml);
    }
    if (PREVIEW_MODE) {
      return res.set("Cache-Control","private, no-store").type("html").send(renderIndexWithMeta(cachedIndexHtml,meta));
    }
    const [title,description]=page;
    if (siteOrigin) meta.url=siteOrigin+req.path;
    const base=renderIndexWithMeta(cachedIndexHtml,{...meta,title,description});
    const html=readablePage(base,{origin:siteOrigin,path:req.path,title,description,catalog:Products.publicIndex});
    res.set("Cache-Control","no-cache").type("html").send(html);
  });
}

// ---------------------------------------------------------------------
// Start server (bind 0.0.0.0 for LAN access) + WS upgrade for HMR
// ---------------------------------------------------------------------
let server = null;
if (!TEST_MODE || PREVIEW_MODE) {
  server = app.listen(PORT, process.env.HOST || "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
  if (spaProxy) server.on("upgrade", spaProxy.upgrade);
}

// ---------------------------------------------------------------------
// 🔌 Always-on payment watcher (Blink or LND)
// Marks orders PAID even if buyers close their browser, and notifies ntfy.
// Also DMs buyer (if Nostr contact present).
// ---------------------------------------------------------------------
if (!TEST_MODE && !PREVIEW_MODE) (function startPaymentUpdatesWatcher() {
  if (PAYMENT_PROVIDER === "blink" && !BLINK_API_KEY) {
    console.warn("[PaymentWatcher] Skipped: BLINK_API_KEY missing while PAYMENT_PROVIDER=blink");
    return;
  }
  if (PAYMENT_PROVIDER === "btcpay" && !BTCPAY_WEBHOOK_SECRET) {
    console.warn("[PaymentWatcher] BTCPAY_WEBHOOK_SECRET missing; configure it so webhooks can mark invoices paid.");
  }
  startPaymentWatcher({
    onPaid: async (hash) => {
      const order = Orders.markPaidByHash(hash);
      notifyPaidOnce(order);
      try { void dmOrderUpdate(order, "PAID"); } catch {}
      try { await sendOrderStatusEmail(order, "PAID"); } catch {}
    }
  });
})();

// ---------------------------------------------------------------------
// Reconcile pending payments without discarding history.
// The buyer may close the browser before payment confirmation.
// ---------------------------------------------------------------------
if (!TEST_MODE && !PREVIEW_MODE) (function startPendingInvoiceSweeper() {
  async function sweepPendingInvoices() {
    try {
      for (const o of Orders.pending()) {
        try {
          if (o.paymentMethod === "onchain") {
            const provider = String(
              o.onchainProvider || ""
            ).toLowerCase();
            if (!["xpub", "btcpay"].includes(provider)) continue;
            try {
              const statusPayload = await getOnchainStatus(o, {
                btcpayConfig: { url: BTCPAY_URL, apiKey: BTCPAY_API_KEY, storeId: BTCPAY_STORE_ID }
              });
              const mappedStatus = statusPayload?.status || "PENDING";
              const rawStatus = statusPayload?.rawStatus || mappedStatus;
              if (mappedStatus === "CONFIRMED") {
                const updated =
                  Orders.markPaidBySwapId(o.onchainId || o.onchainSwapId || o.boltzSwapId) ||
                  Orders.markPaidByHash(o.paymentHash || o.id);
                notifyPaidOnce(updated);
                try { void dmOrderUpdate(updated, "PAID"); } catch {}
                try { await sendOrderStatusEmail(updated, "PAID"); } catch {}
                continue;
              }
              if (mappedStatus === "EXPIRED" || mappedStatus === "FAILED") {
                Orders.finishPending(o.id, mappedStatus);
                continue;
              }
            } catch {
              // swallow and fall back to invoice polling
            }
          }

          if (o.paymentMethod === "onchain") {
            continue;
          }
          if (!o.paymentHash) {
            continue;
          }

          const args =
            PAYMENT_PROVIDER === "blink"
              ? { url: BLINK_GRAPHQL_URL, apiKey: BLINK_API_KEY, paymentHash: o.paymentHash }
              : PAYMENT_PROVIDER === "lnurl"
                ? { paymentHash: o.paymentHash, verifyUrl: o.lnurlVerifyUrl, paymentRequest: o.paymentRequest, expiresAt: o.lnurlExpiresAt }
              : PAYMENT_PROVIDER === "nwc"
                ? { url: NWC_URL, relayUrls: NWC_RELAYS, paymentHash: o.paymentHash }
              : PAYMENT_PROVIDER === "btcpay"
                ? { url: BTCPAY_URL, apiKey: BTCPAY_API_KEY, paymentHash: o.paymentHash, walletId: { storeId: BTCPAY_STORE_ID } }
                : { paymentHash: o.paymentHash };

          const st = await invoiceStatus(args);

          if (st === "PAID") {
            const order = Orders.markPaidByHash(o.paymentHash);
            notifyPaidOnce(order);
            try { void dmOrderUpdate(order, "PAID"); } catch {}
            try { await sendOrderStatusEmail(order, "PAID"); } catch {}
          } else if (st === "EXPIRED") {
            Orders.finishPending(o.id, st);
          }
        } catch (e) {
          // swallow individual errors to keep the sweeper running
        }
      }
    } catch (e) {
      console.warn("[sweeper] error:", e?.message || e);
    }
  }

  // Run every 60s; first run shortly after boot
  setInterval(sweepPendingInvoices, 60 * 1000);
  setTimeout(() => { sweepPendingInvoices(); }, 5000);
})();

// ---------------------------------------------------------------------
// Optional webhook receiver (disabled by default); add ntfy here too
// NOTE: currently Blink-only. Keep guarded by ENABLE_WEBHOOKS.
// ---------------------------------------------------------------------
if (ENABLE_WEBHOOKS && !PREVIEW_MODE) {
  app.post("/api/webhooks/blink", async (req, res) => {
    try {
      if (!SVIX_SECRET) {
        console.warn("[webhook] SVIX_SECRET missing; rejecting request");
        return res.status(503).json({ error: "Webhook secret not configured" });
      }

      const rawBody = req.rawBody;
      if (!rawBody) {
        console.warn("[webhook] Missing raw body for signature verification");
        return res.status(400).json({ error: "Missing raw body" });
      }

      let evt;
      try {
        evt = verifySvixSignature({
          secret: SVIX_SECRET,
          payload: rawBody,
          headers: req.headers
        });
      } catch (err) {
        console.warn("[webhook] Invalid Svix signature:", err?.message || err);
        return res.status(400).json({ error: "Invalid signature" });
      }

      if (evt?.eventType === "receive.lightning") {
        const hash = evt?.transaction?.initiationVia?.paymentHash;
        if (hash) {
          const order = Orders.markPaidByHash(hash);
          notifyPaidOnce(order); // << ntfy
          try { void dmOrderUpdate(order, "PAID"); } catch {}
          try { await sendOrderStatusEmail(order, "PAID"); } catch {}
        }
      }
    } catch (e) {
      console.error("Webhook error:", e);
    }
    res.status(204).end();
  });
}

export { app, server };
export default app;
