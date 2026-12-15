import Database from "better-sqlite3";
import {
  parseNip05Identities,
  validateNip05Identities
} from "./nip05-identities.js";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { makeId, now } from "./utils.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_DB_FILE = String(process.env.DB_FILE || "").trim();
const DB_PATH = ENV_DB_FILE
  ? (path.isAbsolute(ENV_DB_FILE) ? ENV_DB_FILE : path.resolve(__dirname, ENV_DB_FILE))
  : path.join(__dirname, "shop.db");
const db = new Database(DB_PATH);
db.pragma("foreign_keys = ON");
const searchKey = value => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
db.function("artwork_search_key", { deterministic: true }, searchKey);

export const DEFAULT_TEASER_HASHTAGS = "#shop #lightning #bitcoin";

function hasColumn(table, name) {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all();
  return rows.some((r) => r.name === name);
}
function addColumnIfMissing(table, colDef) {
  const name = colDef.split(/\s+/)[0];
  if (!hasColumn(table, name)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${colDef}`);
  }
}

db.exec(`
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  priceSats INTEGER NOT NULL,
  images TEXT NOT NULL,
  isUnique INTEGER NOT NULL DEFAULT 1,
  quantityAvailable INTEGER DEFAULT 1,
  available INTEGER NOT NULL DEFAULT 1,
  hidden INTEGER NOT NULL DEFAULT 0,
  createdAt INTEGER NOT NULL,
  displayOrder INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  items TEXT NOT NULL,
  subtotalSats INTEGER NOT NULL,
  shippingSats INTEGER NOT NULL,
  totalSats INTEGER NOT NULL,
  paymentMethod TEXT NOT NULL DEFAULT 'lightning',
  name TEXT, surname TEXT, address TEXT, city TEXT, province TEXT, postalCode TEXT, country TEXT,
  contactEmail TEXT, contactTelegram TEXT, contactNostr TEXT, contactPhone TEXT,
  status TEXT NOT NULL,
  paymentHash TEXT,
  paymentRequest TEXT,
  boltzSwapId TEXT DEFAULT '',
  boltzAddress TEXT DEFAULT '',
  boltzExpectedAmountSats INTEGER DEFAULT 0,
  boltzTimeoutBlockHeight INTEGER DEFAULT 0,
  boltzRefundPrivKey TEXT DEFAULT '',
  boltzRefundPubKey TEXT DEFAULT '',
  boltzRedeemScript TEXT DEFAULT '',
  boltzStatus TEXT DEFAULT '',
  createdAt INTEGER NOT NULL,
  clientId TEXT DEFAULT '',
  notes TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_images (
  productId TEXT NOT NULL,
  idx INTEGER NOT NULL,
  data TEXT NOT NULL,
  hash TEXT NOT NULL DEFAULT '',
  PRIMARY KEY(productId, idx),
  FOREIGN KEY(productId) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS product_nostr_posts (
  productId TEXT PRIMARY KEY,
  dTag TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  imageUrl TEXT NOT NULL DEFAULT '',
  topics TEXT NOT NULL DEFAULT '[]',
  relays TEXT NOT NULL DEFAULT '[]',
  mode TEXT NOT NULL DEFAULT 'live',
  listingStatus TEXT NOT NULL DEFAULT 'available',
  lastEventId TEXT NOT NULL DEFAULT '',
  lastKind INTEGER NOT NULL DEFAULT 0,
  lastPublishedAt INTEGER NOT NULL DEFAULT 0,
  lastNaddr TEXT NOT NULL DEFAULT '',
  lastAck TEXT NOT NULL DEFAULT '[]',
  teaserContent TEXT NOT NULL DEFAULT '',
  teaserLastEventId TEXT NOT NULL DEFAULT '',
  teaserLastPublishedAt INTEGER NOT NULL DEFAULT 0,
  teaserLastAck TEXT NOT NULL DEFAULT '[]',
  teaserHashtags TEXT NOT NULL DEFAULT '#shop #lightning #bitcoin',
  coordinates TEXT NOT NULL DEFAULT '',
  kind INTEGER NOT NULL DEFAULT 30018,
  rawContent TEXT NOT NULL DEFAULT '',
  createdAt INTEGER NOT NULL DEFAULT (strftime('%s','now')),
  updatedAt INTEGER NOT NULL DEFAULT (strftime('%s','now')),
  FOREIGN KEY(productId) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS order_status_emails (
  orderId TEXT NOT NULL,
  status TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('sending', 'sent', 'failed')),
  updatedAt INTEGER NOT NULL,
  sentAt INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (orderId, status)
);

INSERT OR IGNORE INTO order_status_emails
  (orderId, status, state, updatedAt, sentAt, attempts)
SELECT id, 'PAID', 'sent',
       CAST(strftime('%s', 'now') AS INTEGER) * 1000,
       CAST(strftime('%s', 'now') AS INTEGER) * 1000, 0
FROM orders
WHERE UPPER(TRIM(COALESCE(status, ''))) IN ('PAID', 'PREPARATION', 'SHIPPED');

INSERT OR IGNORE INTO order_status_emails
  (orderId, status, state, updatedAt, sentAt, attempts)
SELECT id, UPPER(TRIM(status)), 'sent',
       CAST(strftime('%s', 'now') AS INTEGER) * 1000,
       CAST(strftime('%s', 'now') AS INTEGER) * 1000, 0
FROM orders
WHERE UPPER(TRIM(COALESCE(status, ''))) IN ('PREPARATION', 'SHIPPED');


CREATE TABLE IF NOT EXISTS nostr_carts (
  pubkey TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updatedAt INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS xpub_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  nextIndex INTEGER NOT NULL DEFAULT 0
);
INSERT INTO xpub_state (id, nextIndex)
  VALUES (1, 0)
  ON CONFLICT(id) DO NOTHING;
`);

// Allowed artwork statuses
const ARTWORK_STATUSES = new Set([
  "for_sale",
  "sold",
  "gifted",
  "personal_collection",
  "unclassified"
]);

// Migrations
addColumnIfMissing("products", "subtitle TEXT DEFAULT ''");
addColumnIfMissing("products", "longDescription TEXT DEFAULT ''");
addColumnIfMissing("products", "descriptionTranslations TEXT NOT NULL DEFAULT '{}'");
addColumnIfMissing("products", "subtitleTranslations TEXT NOT NULL DEFAULT '{}'");
addColumnIfMissing("products", "mainImageIndex INTEGER DEFAULT 0");
addColumnIfMissing("products", "widthCm INTEGER DEFAULT NULL");
addColumnIfMissing("products", "heightCm INTEGER DEFAULT NULL");
addColumnIfMissing("products", "depthCm INTEGER DEFAULT NULL");
addColumnIfMissing("products", "shippingZoneOverrides TEXT NOT NULL DEFAULT '[]'");
addColumnIfMissing("products", "showDimensions INTEGER NOT NULL DEFAULT 1");
addColumnIfMissing("products", "imageVersion TEXT DEFAULT ''");
addColumnIfMissing("products", "imageCount INTEGER NOT NULL DEFAULT 0");
addColumnIfMissing("products", "hidden INTEGER NOT NULL DEFAULT 0");
addColumnIfMissing("products", "displayOrder INTEGER NOT NULL DEFAULT 0");
addColumnIfMissing("products", "isUnique INTEGER NOT NULL DEFAULT 1");
addColumnIfMissing("products", "quantityAvailable INTEGER DEFAULT 1");
addColumnIfMissing("products", "lastSoldAt INTEGER NOT NULL DEFAULT 0");
addColumnIfMissing("products", "artworkStatus TEXT NOT NULL DEFAULT 'unclassified'");
const zeroDisplayOrder = db.prepare(`SELECT COUNT(*) AS cnt FROM products WHERE displayOrder=0`).get();
if (zeroDisplayOrder?.cnt > 0) {
  const rowsForOrdering = db
    .prepare(`SELECT id FROM products ORDER BY available DESC, createdAt DESC`)
    .all();
  if (rowsForOrdering.length) {
    const baseTs = now();
    const updateDisplayOrder = db.prepare(`UPDATE products SET displayOrder=? WHERE id=?`);
    const seedDisplayOrder = db.transaction((rows) => {
      let offset = rows.length;
      for (const row of rows) {
        updateDisplayOrder.run(baseTs + offset, row.id);
        offset -= 1;
      }
    });
    seedDisplayOrder(rowsForOrdering);
  }
}

addColumnIfMissing("orders", "contactEmail TEXT DEFAULT ''");
addColumnIfMissing("orders", "contactTelegram TEXT DEFAULT ''");
addColumnIfMissing("orders", "contactNostr TEXT DEFAULT ''");
addColumnIfMissing("orders", "contactPhone TEXT DEFAULT ''");
addColumnIfMissing("orders", "city TEXT DEFAULT ''");
addColumnIfMissing("orders", "province TEXT DEFAULT ''");
addColumnIfMissing("orders", "clientId TEXT DEFAULT ''");
addColumnIfMissing("orders", "notes TEXT DEFAULT ''");
addColumnIfMissing("orders", "paymentMethod TEXT NOT NULL DEFAULT 'lightning'");
addColumnIfMissing("orders", "boltzSwapId TEXT DEFAULT ''");
addColumnIfMissing("orders", "boltzAddress TEXT DEFAULT ''");
addColumnIfMissing("orders", "boltzExpectedAmountSats INTEGER DEFAULT 0");
addColumnIfMissing("orders", "boltzTimeoutBlockHeight INTEGER DEFAULT 0");
addColumnIfMissing("orders", "boltzRefundPrivKey TEXT DEFAULT ''");
addColumnIfMissing("orders", "boltzRefundPubKey TEXT DEFAULT ''");
addColumnIfMissing("orders", "boltzRedeemScript TEXT DEFAULT ''");
addColumnIfMissing("orders", "boltzRescueIndex INTEGER DEFAULT 0");
addColumnIfMissing("orders", "boltzSwapTree TEXT DEFAULT ''");
addColumnIfMissing("orders", "boltzStatus TEXT DEFAULT ''");
addColumnIfMissing("orders", "lnurlVerifyUrl TEXT DEFAULT ''");
addColumnIfMissing("orders", "lnurlExpiresAt INTEGER DEFAULT 0");
addColumnIfMissing("orders", "onchainId TEXT DEFAULT ''");
addColumnIfMissing("orders", "onchainSwapId TEXT DEFAULT ''");
addColumnIfMissing("orders", "onchainProvider TEXT DEFAULT ''");
addColumnIfMissing("orders", "onchainAddress TEXT DEFAULT ''");
addColumnIfMissing("orders", "onchainAmountSats INTEGER DEFAULT 0");
addColumnIfMissing("orders", "onchainBip21 TEXT DEFAULT ''");
addColumnIfMissing("orders", "onchainStatus TEXT DEFAULT ''");
addColumnIfMissing("orders", "onchainExpiresAt TEXT DEFAULT ''");
addColumnIfMissing("orders", "onchainMempoolSats INTEGER DEFAULT 0");
addColumnIfMissing("orders", "onchainConfirmedSats INTEGER DEFAULT 0");
addColumnIfMissing("orders", "onchainTxid TEXT DEFAULT ''");
addColumnIfMissing("orders", "xpubIndex INTEGER DEFAULT NULL");
// NEW: shipping metadata
addColumnIfMissing("orders", "courier TEXT DEFAULT ''");
addColumnIfMissing("orders", "tracking TEXT DEFAULT ''");

addColumnIfMissing("product_nostr_posts", "teaserContent TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("product_nostr_posts", "teaserLastEventId TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("product_nostr_posts", "teaserLastPublishedAt INTEGER NOT NULL DEFAULT 0");
addColumnIfMissing("product_nostr_posts", "teaserLastAck TEXT NOT NULL DEFAULT '[]'");
addColumnIfMissing("product_nostr_posts", `teaserHashtags TEXT NOT NULL DEFAULT '${DEFAULT_TEASER_HASHTAGS}'`);
addColumnIfMissing("product_nostr_posts", "coordinates TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("product_nostr_posts", "kind INTEGER NOT NULL DEFAULT 30018");
addColumnIfMissing("product_nostr_posts", "rawContent TEXT NOT NULL DEFAULT ''");
addColumnIfMissing("product_nostr_posts", "lastContentHash TEXT NOT NULL DEFAULT ''");

db.exec(`
CREATE INDEX IF NOT EXISTS idx_products_available_created ON products(available DESC, createdAt DESC);
CREATE INDEX IF NOT EXISTS idx_products_available_order_created ON products(available DESC, displayOrder DESC, createdAt DESC);
CREATE INDEX IF NOT EXISTS idx_orders_createdAt ON orders(createdAt DESC);
`);

// settings table remains KV; we ensure defaults below

const sGet = db.prepare(`SELECT value FROM settings WHERE key=?`);
const sSet = db.prepare(`
  INSERT INTO settings(key, value) VALUES(?, ?)
  ON CONFLICT(key) DO UPDATE SET value=excluded.value
`);

if (!sGet.get("storeName")) sSet.run("storeName", "Your Shop Name");
if (!sGet.get("contactNote")) sSet.run("contactNote", "For anything contact me at shop@example.com!");
if (!sGet.get("logo")) sSet.run("logo", "");
if (!sGet.get("logoDark")) sSet.run("logoDark", "");
if (!sGet.get("logoLight")) sSet.run("logoLight", "");
if (!sGet.get("favicon")) sSet.run("favicon", "");

// New defaults / ensure presence
if (!sGet.get("productsHeading")) sSet.run("productsHeading", "Featured Products");
if (!sGet.get("heroLine")) sSet.run("heroLine", "Quality pieces made for you and shipped with care.");
if (!sGet.get("radiusScale")) sSet.run("radiusScale", "3xl");
// About / hero CTA / shipping / commission defaults
if (!sGet.get("aboutTitle")) sSet.run("aboutTitle", "About Us");
if (!sGet.get("aboutBody")) sSet.run("aboutBody", "Use this space to introduce who you are, what you create, and how you work. Update it with your story and what customers can expect.");
if (!sGet.get("aboutImage")) sSet.run("aboutImage", "");
if (!sGet.get("heroCtaLabel")) sSet.run("heroCtaLabel", "Learn more");
if (!sGet.get("heroCtaHref")) sSet.run("heroCtaHref", "/about");
if (!sGet.get("shippingTitle")) sSet.run("shippingTitle", "How shipping works");
if (!sGet.get("shippingBullet1")) sSet.run("shippingBullet1", "Ships worldwide from our base.");
if (!sGet.get("shippingBullet2")) sSet.run("shippingBullet2", "Typical delivery 3–7 business days in region.");
if (!sGet.get("shippingBullet3")) sSet.run("shippingBullet3", "Packed securely with tracking.");
if (!sGet.get("shippingMode")) sSet.run("shippingMode", "simple");
if (!sGet.get("shippingDomesticCountry")) sSet.run("shippingDomesticCountry", "IT");
if (!sGet.get("shippingDomesticPriceSats")) sSet.run("shippingDomesticPriceSats", "0");
if (!sGet.get("shippingContinentPrices")) sSet.run("shippingContinentPrices", JSON.stringify({
  EU: 0, AS: 0, NA: 0, SA: 0, OC: 0, AF: 0, ME: 0
}));
if (!sGet.get("shippingOverrides")) sSet.run("shippingOverrides", "[]");
if (!sGet.get("commissionTitle")) sSet.run("commissionTitle", "Commissions & Contact");
if (!sGet.get("commissionBody")) sSet.run("commissionBody", "Open to custom requests - share your idea and I will reply with options.");
if (!sGet.get("commissionCtaLabel")) sSet.run("commissionCtaLabel", "Write to me");
if (!sGet.get("commissionCtaHref")) sSet.run("commissionCtaHref", "/about");

// ── NEW: Nostr / Lightning address settings (editable in admin) ──
if (!sGet.get("nostrNpub")) sSet.run("nostrNpub", "");
if (!sGet.get("nostrNip05")) sSet.run("nostrNip05", "");
if (!sGet.get("nostrAdditionalNip05Identities")) {
  sSet.run("nostrAdditionalNip05Identities", "[]");
}
if (!sGet.get("nostrRelays")) sSet.run("nostrRelays", JSON.stringify(["wss://relay.ditto.pub","wss://relay.primal.net","wss://nos.lol"]));
if (!sGet.get("lightningAddress")) sSet.run("lightningAddress", "");
if (!sGet.get("nostrCommentsEnabled")) sSet.run("nostrCommentsEnabled", "true");
if (!sGet.get("nostrBlockedPubkeys")) sSet.run("nostrBlockedPubkeys", "[]");
if (!sGet.get("nostrBlockedHashtags")) sSet.run("nostrBlockedHashtags", "[]");

// ── NEW: Theme selector (dark | light | auto) ──
if (!sGet.get("themeChoice")) sSet.run("themeChoice", "dark");
if (!sGet.get("nostrDefaultHashtags")) sSet.run("nostrDefaultHashtags", DEFAULT_TEASER_HASHTAGS);
if (!sGet.get("themeTokens")) sSet.run("themeTokens", JSON.stringify({
  accent: "#6366f1",
  accentSoft: "rgba(99, 102, 241, 0.16)",
  surface: "#0f172a",
  surfaceAlt: "#111827",
  text: "#e5e7eb",
  muted: "#94a3b8",
  border: "rgba(255, 255, 255, 0.08)"
}));

// ── NEW: Notification templates (DM + Email subject/body per status) ──
const DEFAULT_SUBJECT = `[{{storeName}}] Order {{orderId}}, {{statusLabel}}`;

// DM defaults
if (!sGet.get("notifyDmTemplate_PAID")) sSet.run(
  "notifyDmTemplate_PAID",
  [
    "Thank you for your order {{orderId}}.",
    "Status: {{status}}",
    "🎉 Great news, your payment was received. We’re starting to prepare your order and we’ll send you the tracking number as soon as it ships. 🚚",
    "Total: {{totalSats}} sats"
  ].join("\n")
);
if (!sGet.get("notifyDmTemplate_PREPARATION")) sSet.run(
  "notifyDmTemplate_PREPARATION",
  [
    "Thank you for your order {{orderId}}.",
    "Status: {{status}}",
    "We’re preparing your order. We’ll send the tracking number as soon as it ships.",
    "Total: {{totalSats}} sats"
  ].join("\n")
);
if (!sGet.get("notifyDmTemplate_SHIPPED")) sSet.run(
  "notifyDmTemplate_SHIPPED",
  [
    "Thank you for your order {{orderId}}.",
    "Status: {{status}}",
    "Shipment details:",
    "Courier: {{courier}}",
    "Tracking: {{tracking}}",
    "Total: {{totalSats}} sats"
  ].join("\n")
);

// Email subjects defaults (all statuses share same default unless customized)
if (!sGet.get("notifyEmailSubject_PAID")) sSet.run("notifyEmailSubject_PAID", DEFAULT_SUBJECT);
if (!sGet.get("notifyEmailSubject_PREPARATION")) sSet.run("notifyEmailSubject_PREPARATION", DEFAULT_SUBJECT);
if (!sGet.get("notifyEmailSubject_SHIPPED")) sSet.run("notifyEmailSubject_SHIPPED", DEFAULT_SUBJECT);

// Email bodies defaults
if (!sGet.get("notifyEmailBody_PAID")) sSet.run(
  "notifyEmailBody_PAID",
  [
    "{{storeName}}, Order {{orderId}}",
    "Status: {{statusLabel}}",
    "",
    "🎉 Thank you, we received your payment.",
    "We’re preparing your order and will send tracking as soon as it ships.",
    "",
    "Total: {{totalSats}} sats"
  ].join("\n")
);
if (!sGet.get("notifyEmailBody_PREPARATION")) sSet.run(
  "notifyEmailBody_PREPARATION",
  [
    "{{storeName}}, Order {{orderId}}",
    "Status: {{statusLabel}}",
    "",
    "We’re preparing your order. We’ll send tracking as soon as it ships.",
    "",
    "Total: {{totalSats}} sats"
  ].join("\n")
);
if (!sGet.get("notifyEmailBody_SHIPPED")) sSet.run(
  "notifyEmailBody_SHIPPED",
  [
    "{{storeName}}, Order {{orderId}}",
    "Status: {{statusLabel}}",
    "",
    "Your order has shipped! 🚚",
    "Courier: {{courier}}",
    "Tracking: {{tracking}}",
    "",
    "Total: {{totalSats}} sats"
  ].join("\n")
);

// ✨ Signature default (configured from Admin Dashboard)
if (!sGet.get("smtpSignature")) sSet.run("smtpSignature", "Thanks for your support,\nYour Shop Name");
if (!sGet.get("boltzRescueNextIndex")) sSet.run("boltzRescueNextIndex", "0");

const EMPTY_IMAGES_JSON = "[]";
const MAX_PRODUCT_IMAGES = 8;
import { zoomStore } from "./zoom-store.js";
import { valuation } from "./valuation.js";
export const Pricing = valuation(db, {studio:process.env.NODE_ENV === "test" && process.env.STUDIO_PRICING === "true"});
export const Zoom = zoomStore(db);
const KEEP_IMAGE_TOKEN_PREFIX = "keep:";

const selectImagesStmt = db.prepare(`SELECT data FROM product_images WHERE productId=? ORDER BY idx ASC`);
const selectImageStmt = db.prepare(`SELECT data, hash FROM product_images WHERE productId=? AND idx=?`);
const deleteImagesStmt = db.prepare(`DELETE FROM product_images WHERE productId=?`);
const insertImageStmt = db.prepare(`INSERT INTO product_images (productId, idx, data, hash) VALUES (?,?,?,?)`);
const selectMainIdxStmt = db.prepare(`SELECT mainImageIndex FROM products WHERE id=?`);
const updateImageMetaStmt = db.prepare(`
  UPDATE products
     SET images=?, imageCount=?, imageVersion=?, mainImageIndex=?
   WHERE id=?
`);
const countImagesStmt = db.prepare(`SELECT COUNT(*) AS cnt FROM product_images WHERE productId=?`);

const replaceImagesTxn = db.transaction((productId, payload, hashes, version) => {
  deleteImagesStmt.run(productId);
  payload.forEach((src, idx) => insertImageStmt.run(productId, idx, src, hashes[idx]));
  const curIdx = selectMainIdxStmt.get(productId);
  const safeIdx = clampImageIndex(curIdx?.mainImageIndex ?? 0, payload.length);
  updateImageMetaStmt.run(EMPTY_IMAGES_JSON, payload.length, version, safeIdx, productId);
});

function clampImageIndex(idx, count) {
  if (!Number.isFinite(idx)) return 0;
  if (count <= 0) return 0;
  const maxIdx = Math.max(0, count - 1);
  return Math.min(Math.max(0, idx | 0), maxIdx);
}

function hashDataUrl(src) {
  return crypto.createHash("sha1").update(src || "").digest("hex");
}

function normalizeImageInputs(images) {
  if (!Array.isArray(images)) return [];
  return images
    .map((src) => (typeof src === "string" ? src.trim() : ""))
    .filter(Boolean)
    .slice(0, MAX_PRODUCT_IMAGES);
}

function imagesAreUnchanged(normalized, currentCount) {
  if (!Array.isArray(normalized)) return false;
  if (normalized.length !== currentCount) return false;
  for (let i = 0; i < normalized.length; i += 1) {
    const entry = normalized[i];
    if (!entry.startsWith(KEEP_IMAGE_TOKEN_PREFIX)) return false;
    const idx = Number.parseInt(entry.slice(KEEP_IMAGE_TOKEN_PREFIX.length), 10);
    if (!Number.isFinite(idx) || idx !== i) return false;
  }
  return true;
}

function prepareImagePayload(images, { preNormalized, resolveExisting } = {}) {
  const list = Array.isArray(preNormalized) ? preNormalized : normalizeImageInputs(images);
  const payload = [];
  for (const entry of list) {
    if (entry.startsWith("zoom:")) {
      payload.push(Zoom.resolve(entry));
    } else if (entry.startsWith("data:")) {
      payload.push({ data: entry, hash: hashDataUrl(entry) });
    } else if (entry.startsWith(KEEP_IMAGE_TOKEN_PREFIX) && typeof resolveExisting === "function") {
      const idxToken = entry.slice(KEEP_IMAGE_TOKEN_PREFIX.length);
      const idx = Number.parseInt(idxToken, 10);
      if (!Number.isFinite(idx) || idx < 0) continue;
      const existing = resolveExisting(idx);
      if (existing?.data) {
        payload.push({
          data: existing.data,
          hash: existing.hash || hashDataUrl(existing.data)
        });
      }
    }
  }
  return payload;
}

export const ProductImages = {
  list(productId) {
    const rows = selectImagesStmt.all(productId);
    return rows.map((r) => r.data);
  },
  getRecord(productId, idx) {
    const row = selectImageStmt.get(productId, idx);
    return row ? { data: row.data, hash: row.hash } : null;
  },
  replaceAll(productId, images = []) {
    const payload = [];
    const hashes = [];
    for (const entry of Array.isArray(images) ? images : []) {
      if (!entry) continue;
      if (typeof entry === "string") {
        payload.push(entry);
        hashes.push(hashDataUrl(entry));
      } else if (typeof entry === "object" && typeof entry.data === "string") {
        payload.push(entry.data);
        hashes.push(entry.hash || hashDataUrl(entry.data));
      }
    }
    const versionHash = crypto.createHash("sha1");
    hashes.forEach((h) => versionHash.update(h));
    const version = payload.length ? versionHash.digest("hex") : "";
    replaceImagesTxn(productId, payload, hashes, version);
    return { count: payload.length, version };
  },
  removeAll(productId) {
    replaceImagesTxn(productId, [], [], "");
  }
};

function normalizeNostrRow(row) {
  if (!row) return null;
  return {
    productId: row.productId,
    dTag: row.dTag || "",
    coordinates: row.coordinates || "",
    kind: Number(row.kind || 30018),
    rawContent: row.rawContent || "",
    lastContentHash: row.lastContentHash || "",
    title: row.title || "",
    summary: row.summary || "",
    content: row.content || "",
    imageUrl: row.imageUrl || "",
    topics: sanitizeTopicsFromDb(row.topics),
    relays: sanitizeRelaysFromDb(row.relays),
    mode: row.mode || "live",
    listingStatus: row.listingStatus || "available",
    lastEventId: row.lastEventId || "",
    lastKind: Number(row.lastKind || 0),
    lastPublishedAt: Number(row.lastPublishedAt || 0),
    lastNaddr: row.lastNaddr || "",
    lastAck: sanitizeAckFromDb(row.lastAck),
    teaserHashtags: row.teaserHashtags || DEFAULT_TEASER_HASHTAGS,
    teaserContent: row.teaserContent || "",
    teaserLastEventId: row.teaserLastEventId || "",
    teaserLastPublishedAt: Number(row.teaserLastPublishedAt || 0),
    teaserLastAck: sanitizeAckFromDb(row.teaserLastAck),
    createdAt: Number(row.createdAt || 0),
    updatedAt: Number(row.updatedAt || 0)
  };
}

function sanitizeTopicsFromDb(payload) {
  const arr = safeParseJSON(payload, []);
  if (!Array.isArray(arr)) return [];
  return arr.map((t) => String(t || "").trim()).filter(Boolean);
}

function sanitizeRelaysFromDb(payload) {
  const arr = safeParseJSON(payload, []);
  if (!Array.isArray(arr)) return [];
  return arr.map((r) => String(r || "").trim()).filter(Boolean);
}

function sanitizeAckFromDb(payload) {
  const arr = safeParseJSON(payload, []);
  if (!Array.isArray(arr)) return [];
  return arr.map((entry) => ({
    relay: String(entry?.relay || ""),
    ok: !!entry?.ok,
    error: entry?.error ? String(entry.error) : ""
  }));
}

function normalizeDTag(productId, raw) {
  const fallback = `product:${productId}`;
  const input = String(raw || "").trim();
  if (!input) return fallback;
  const cleaned = input.replace(/\s+/g, "-").replace(/[^A-Za-z0-9:._-]/g, "");
  if (!cleaned) return fallback;
  return cleaned.slice(0, 256);
}

function sanitizeTopicsInput(topics) {
  if (!Array.isArray(topics)) return [];
  return topics
    .map((t) => String(t || "").trim())
    .filter(Boolean)
    .slice(0, 16);
}

function sanitizeRelaysInput(relays) {
  if (!Array.isArray(relays)) return [];
  return relays
    .map((r) => String(r || "").trim())
    .filter(Boolean)
    .slice(0, 16);
}

function sanitizeMode(mode) {
  return mode === "draft" ? "draft" : "live";
}

function sanitizeListingStatus(status) {
  return status === "sold" ? "sold" : "available";
}

function sanitizeAckList(list) {
  if (!Array.isArray(list)) return [];
  return list.map((entry) => ({
    relay: String(entry?.relay || ""),
    ok: !!entry?.ok,
    error: entry?.error ? String(entry.error) : ""
  }));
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

export const ProductNostrPosts = {
  get(productId) {
    const row = db
      .prepare(`SELECT * FROM product_nostr_posts WHERE productId=?`)
      .get(productId);
    return normalizeNostrRow(row);
  },

  findByCoordinates(coordinates) {
    if (!coordinates) return null;
    const row = db
      .prepare(`SELECT * FROM product_nostr_posts WHERE coordinates=?`)
      .get(coordinates);
    return normalizeNostrRow(row);
  },

  upsert(productId, data = {}) {
    const dTag = normalizeDTag(productId, data.dTag);
    const nowTs = now();
    const title = String(data.title || "").trim().slice(0, 280);
    const summary = String(data.summary || "").trim().slice(0, 560);
    const content = String(data.content || "");
    const imageUrl = String(data.imageUrl || "").trim().slice(0, 1024);
    const topics = sanitizeTopicsInput(data.topics);
    const relays = sanitizeRelaysInput(data.relays);
    const mode = sanitizeMode(data.mode);
    const listingStatus = sanitizeListingStatus(data.listingStatus);
    const existing = this.get(productId);
    const coordinates = String(
      data.coordinates !== undefined ? data.coordinates : existing?.coordinates || ""
    ).trim();
    const kind = Number.isFinite(Number(data.kind))
      ? Number(data.kind) | 0
      : (existing?.kind || 30018);
    const rawContent =
      data.rawContent !== undefined
        ? String(data.rawContent || "")
        : existing?.rawContent || "";
    const lastContentHash =
      data.lastContentHash !== undefined
        ? String(data.lastContentHash || "")
        : existing?.lastContentHash || "";
    const teaserContent =
      data.teaserContent !== undefined
        ? String(data.teaserContent || "")
        : existing?.teaserContent || "";
    const teaserHashtags =
      data.teaserHashtags !== undefined
        ? String(data.teaserHashtags || "").trim()
        : existing?.teaserHashtags || DEFAULT_TEASER_HASHTAGS;

    if (existing) {
      db.prepare(`
        UPDATE product_nostr_posts
           SET dTag=?,
               title=?,
               summary=?,
               content=?,
               imageUrl=?,
               topics=?,
               relays=?,
               mode=?,
               listingStatus=?,
               coordinates=?,
               kind=?,
               rawContent=?,
               lastContentHash=?,
               teaserContent=?,
               teaserHashtags=?,
               updatedAt=?
         WHERE productId=?`)
        .run(
          dTag,
          title,
          summary,
          content,
          imageUrl,
          JSON.stringify(topics),
          JSON.stringify(relays),
          mode,
          listingStatus,
          coordinates,
          kind,
          rawContent,
          lastContentHash,
          teaserContent,
          teaserHashtags,
          nowTs,
          productId
        );
    } else {
      db.prepare(`
        INSERT INTO product_nostr_posts
          (productId, dTag, title, summary, content, imageUrl, topics, relays, mode, listingStatus, lastEventId, lastKind, lastPublishedAt, lastAck, lastNaddr, teaserContent, teaserLastEventId, teaserLastPublishedAt, teaserLastAck, teaserHashtags, coordinates, kind, rawContent, lastContentHash, createdAt, updatedAt)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(
          productId,
          dTag,
          title,
          summary,
          content,
          imageUrl,
          JSON.stringify(topics),
          JSON.stringify(relays),
          mode,
          listingStatus,
          "",
          0,
          0,
          "[]",
          "",
          teaserContent,
          "",
          0,
          "[]",
          teaserHashtags,
          coordinates,
          kind,
          rawContent,
          nowTs,
          nowTs
        );
    }
    return this.get(productId);
  },

  recordPublish(productId, data = {}) {
    const dTag = normalizeDTag(productId, data.dTag);
    const nowTs = now();
    const title = String(data.title || "").trim().slice(0, 280);
    const summary = String(data.summary || "").trim().slice(0, 560);
    const content = String(data.content || "");
    const imageUrl = String(data.imageUrl || "").trim().slice(0, 1024);
    const topics = sanitizeTopicsInput(data.topics);
    const relays = sanitizeRelaysInput(data.relays);
    const mode = sanitizeMode(data.mode);
    const listingStatus = sanitizeListingStatus(data.listingStatus);
    const lastEventId = String(data.lastEventId || "").trim();
    const lastKind = Number(data.lastKind || 0) | 0;
    const publishedAt = Number(data.lastPublishedAt || nowTs);
    const ack = sanitizeAckList(data.lastAck);
    const lastNaddr = String(data.lastNaddr || "").trim();

    const existing = this.get(productId);
    const coordinates = String(
      data.coordinates !== undefined ? data.coordinates : existing?.coordinates || ""
    ).trim();
    const kind = Number.isFinite(Number(data.kind))
      ? Number(data.kind) | 0
      : (existing?.kind || 30018);
    const rawContent =
      data.rawContent !== undefined
        ? String(data.rawContent || "")
        : existing?.rawContent || "";
    const lastContentHash =
      data.lastContentHash !== undefined
        ? String(data.lastContentHash || "")
        : existing?.lastContentHash || "";
    const teaserContent =
      data.teaserContent !== undefined
        ? String(data.teaserContent || "")
        : existing?.teaserContent || "";
    const teaserLastEventId = existing?.teaserLastEventId || "";
    const teaserLastPublishedAt = existing?.teaserLastPublishedAt || 0;
    const teaserLastAck = JSON.stringify(sanitizeAckList(existing?.teaserLastAck || []));
    const teaserHashtags = data.teaserHashtags !== undefined
      ? String(data.teaserHashtags || "").trim()
      : existing?.teaserHashtags || DEFAULT_TEASER_HASHTAGS;

    if (existing) {
      db.prepare(`
        UPDATE product_nostr_posts
           SET dTag=?,
               title=?,
               summary=?,
               content=?,
               imageUrl=?,
               topics=?,
               relays=?,
               mode=?,
               listingStatus=?,
               lastEventId=?,
               lastKind=?,
               lastPublishedAt=?,
               lastAck=?,
               lastNaddr=?,
               coordinates=?,
               kind=?,
               rawContent=?,
               lastContentHash=?,
               teaserContent=?,
               teaserHashtags=?,
               updatedAt=?
         WHERE productId=?`)
        .run(
          dTag,
          title,
          summary,
          content,
          imageUrl,
          JSON.stringify(topics),
          JSON.stringify(relays),
          mode,
          listingStatus,
          lastEventId,
          lastKind,
          publishedAt,
          JSON.stringify(ack),
          lastNaddr,
          coordinates,
          kind,
          rawContent,
          lastContentHash,
          teaserContent,
          teaserHashtags,
          nowTs,
          productId
        );
    } else {
      db.prepare(`
        INSERT INTO product_nostr_posts
          (productId, dTag, title, summary, content, imageUrl, topics, relays, mode, listingStatus, lastEventId, lastKind, lastPublishedAt, lastAck, lastNaddr, teaserContent, teaserLastEventId, teaserLastPublishedAt, teaserLastAck, teaserHashtags, coordinates, kind, rawContent, lastContentHash, createdAt, updatedAt)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(
          productId,
          dTag,
          title,
          summary,
          content,
          imageUrl,
          JSON.stringify(topics),
          JSON.stringify(relays),
          mode,
          listingStatus,
          lastEventId,
          lastKind,
          publishedAt,
          JSON.stringify(ack),
          lastNaddr,
          teaserContent,
          teaserLastEventId,
          Number(teaserLastPublishedAt || 0),
          teaserLastAck,
          teaserHashtags,
          coordinates,
          kind,
          rawContent,
          lastContentHash,
          nowTs,
          nowTs
        );
    }
    return this.get(productId);
  },

  setTeaser(productId, { content, imageUrl, relays, hashtags } = {}) {
    const nowTs = now();
    const teaserContent = String(content || "");
    const sanitizedRelays = relays !== undefined ? sanitizeRelaysInput(relays) : null;
    const sanitizedImage =
      imageUrl !== undefined ? String(imageUrl || "").trim().slice(0, 1024) : null;
    const normalizedImage = sanitizedImage !== null ? ensureImageUrlWithExt(sanitizedImage) : null;
    const normalizedHashtags = hashtags !== undefined ? String(hashtags || "").trim() : null;
    const existing = this.get(productId);
    if (existing) {
      const nextImage = normalizedImage !== null ? normalizedImage : ensureImageUrlWithExt(existing.imageUrl || "");
      const nextRelays = sanitizedRelays !== null ? sanitizedRelays : (existing.relays || []);
      const nextHashtags = normalizedHashtags !== null ? normalizedHashtags : (existing.teaserHashtags || DEFAULT_TEASER_HASHTAGS);
      db.prepare(`
        UPDATE product_nostr_posts
           SET teaserContent=?,
               imageUrl=?,
               relays=?,
               teaserHashtags=?,
               updatedAt=?
         WHERE productId=?`)
        .run(
          teaserContent,
          nextImage,
          JSON.stringify(nextRelays),
          nextHashtags,
          nowTs,
          productId
        );
      return this.get(productId);
    }
    const relaysJson = JSON.stringify(sanitizedRelays ?? []);
    db.prepare(`
      INSERT INTO product_nostr_posts
        (productId, dTag, title, summary, content, imageUrl, topics, relays, mode, listingStatus, lastEventId, lastKind, lastPublishedAt, lastAck, lastNaddr, teaserContent, teaserLastEventId, teaserLastPublishedAt, teaserLastAck, teaserHashtags, coordinates, kind, rawContent, createdAt, updatedAt)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(
        productId,
        `product:${productId}`,
        "",
        "",
        "",
        normalizedImage ?? "",
        "[]",
        relaysJson,
        "live",
        "available",
        "",
        0,
        0,
        "[]",
        "",
        teaserContent,
        "",
        0,
        "[]",
        normalizedHashtags !== null ? normalizedHashtags : DEFAULT_TEASER_HASHTAGS,
        "",
        30018,
        "",
        nowTs,
        nowTs
      );
    return this.get(productId);
  },

  recordTeaserPublish(productId, { content, lastEventId, lastPublishedAt, lastAck } = {}) {
    const nowTs = now();
    const teaserContent = String(content || "");
    const teaserLastEventId = String(lastEventId || "").trim();
    const teaserLastPublishedAt = Number(lastPublishedAt || nowTs);
    const teaserLastAck = JSON.stringify(sanitizeAckList(lastAck));
    const existing = this.get(productId);
    const teaserHashtags = existing?.teaserHashtags || DEFAULT_TEASER_HASHTAGS;
    if (existing) {
      db.prepare(`
        UPDATE product_nostr_posts
           SET teaserContent=?,
               teaserLastEventId=?,
               teaserLastPublishedAt=?,
               teaserLastAck=?,
               teaserHashtags=?,
               updatedAt=?
         WHERE productId=?`)
        .run(
          teaserContent,
          teaserLastEventId,
          teaserLastPublishedAt,
          teaserLastAck,
          teaserHashtags,
          nowTs,
          productId
        );
      return this.get(productId);
    }
    db.prepare(`
      INSERT INTO product_nostr_posts
        (productId, dTag, title, summary, content, imageUrl, topics, relays, mode, listingStatus, lastEventId, lastKind, lastPublishedAt, lastAck, lastNaddr, teaserContent, teaserLastEventId, teaserLastPublishedAt, teaserLastAck, teaserHashtags, createdAt, updatedAt)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(
        productId,
        `product:${productId}`,
        "",
        "",
        "",
        "",
        "[]",
        "[]",
        "live",
        "available",
        "",
        0,
        0,
        "[]",
        "",
        teaserContent,
        teaserLastEventId,
        teaserLastPublishedAt,
        teaserLastAck,
        teaserHashtags,
        nowTs,
        nowTs
      );
    return this.get(productId);
  }
};

function migrateInlineProductImages() {
  const rows = db
    .prepare(`SELECT id, images FROM products WHERE images IS NOT NULL AND TRIM(images) <> '' AND images <> '[]'`)
    .all();
  if (!rows.length) return;
  let migrated = 0;
  const clearStmt = db.prepare(`UPDATE products SET images=? WHERE id=?`);
  for (const row of rows) {
    const existing = countImagesStmt.get(row.id);
    if ((existing?.cnt || 0) > 0) {
      clearStmt.run(EMPTY_IMAGES_JSON, row.id);
      continue;
    }
    const parsed = safeParseJSON(row.images, []);
    const payload = prepareImagePayload(parsed);
    if (!payload.length) {
      clearStmt.run(EMPTY_IMAGES_JSON, row.id);
      continue;
    }
    ProductImages.replaceAll(row.id, payload);
    migrated += payload.length;
  }
  if (migrated > 0) {
    console.info(`[db] Migrated ${migrated} inline product images into product_images table.`);
  }
}
migrateInlineProductImages();

const selectXpubIndexStmt = db.prepare(`SELECT nextIndex FROM xpub_state WHERE id=1`);
const updateXpubIndexStmt = db.prepare(`UPDATE xpub_state SET nextIndex=? WHERE id=1`);
const ensureXpubStateStmt = db.prepare(`
  INSERT INTO xpub_state (id, nextIndex) VALUES (1, 0)
  ON CONFLICT(id) DO NOTHING
`);
const allocateNextXpubIndexTx = db.transaction(() => {
  ensureXpubStateStmt.run();
  const row = selectXpubIndexStmt.get();
  const current = Number(row?.nextIndex || 0);
  updateXpubIndexStmt.run(current + 1);
  return current;
});

export function allocateNextXpubIndex() {
  return allocateNextXpubIndexTx();
}

// English stays in the existing description fields; other locales are explicit.
export function validDescriptionTranslations(value) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length <= 30 && Object.entries(value).every(([lang, text]) =>
      /^[a-z]{2}$/.test(lang) && lang !== "en" && typeof text === "string" && text.length <= 64000);
}
function descriptionTranslations(value) {
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return {}; }
  }
  if (!validDescriptionTranslations(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, text]) => text.trim()));
}

export const Products = {
  publicIndex() {
    return db.prepare("SELECT id, title FROM products WHERE hidden=0 ORDER BY displayOrder DESC, createdAt DESC").all();
  },

  all({ includeImages = false } = {}) {
    const rows = db
      .prepare(`
        SELECT * FROM products
        ORDER BY
          available DESC,
          CASE WHEN available=1 THEN displayOrder ELSE 0 END DESC,
          CASE WHEN available=1 THEN createdAt ELSE COALESCE(lastSoldAt, createdAt) END DESC
      `)
      .all();
    return rows.map((row) => normalizeProductRow(row, { includeImages }));
  },

  count({ search = "" } = {}) {
    const row = db.prepare(`SELECT COUNT(*) AS cnt FROM products
      WHERE instr(artwork_search_key(title), ?) > 0`).get(searchKey(search));
    return Number(row?.cnt || 0);
  },

  page({ offset = 0, limit = 24 } = {}) {
    const rows = db
      .prepare(`
        SELECT * FROM products
        ORDER BY
          available DESC,
          CASE WHEN available=1 THEN displayOrder ELSE 0 END DESC,
          CASE WHEN available=1 THEN createdAt ELSE COALESCE(lastSoldAt, createdAt) END DESC
        LIMIT ? OFFSET ?
      `)
      .all(limit, offset);
    return rows.map((row) => normalizeProductRow(row, { includeImages: false }));
  },

  allForAdmin({ includeImages = true } = {}) {
    const rows = db
      .prepare(`
        SELECT * FROM products
        ORDER BY displayOrder DESC, createdAt DESC
      `)
      .all();
    return rows.map((row) => normalizeProductRow(row, { includeImages }));
  },

  pageForAdmin({ offset = 0, limit = 24, search = "" } = {}) {
    const rows = db
      .prepare(`
        SELECT * FROM products
        WHERE instr(artwork_search_key(title), ?) > 0
        ORDER BY displayOrder DESC, createdAt DESC
        LIMIT ? OFFSET ?
      `)
      .all(searchKey(search), limit, offset);
    return rows.map((row) => normalizeProductRow(row, { includeImages: false }));
  },

  allFull() {
    return this.all({ includeImages: true });
  },

  allPublic({ includeImageRecords = false } = {}) {
    const rows = db
      .prepare(`
        SELECT * FROM products
        ORDER BY displayOrder DESC, createdAt DESC
      `)
      .all();
    return rows
      .map((row) => normalizeProductRow(row))
      .filter((n) => n && !n.hidden)
      .map((n) => {
      const count = Math.max(0, Number(n.imageCount || 0));
      const safeIdx = clampImageIndex(n.mainImageIndex, count);
      const versionTag = n.imageVersion
        ? `?v=${encodeURIComponent(`${n.imageVersion}-${safeIdx}`)}`
        : "";
      let ext = "jpg";
      let imageRecord = null;
      if (count) {
        const rec = ProductImages.getRecord(n.id, safeIdx);
        if (includeImageRecords) imageRecord = rec;
        if (rec?.data) {
          const mime = extractMimeFromDataUrl(rec.data);
          ext = extFromMime(mime, "jpg");
        }
      }
      const thumbUrl = count ? `/api/products/${n.id}/thumb/${safeIdx}.${ext}${versionTag}` : "";
      const mainUrl = count ? `/api/products/${n.id}/image/${safeIdx}.${ext}${versionTag}` : "";
      const textHash = crypto.createHash("sha1");
      textHash.update(String(n.title || ""));
      textHash.update("\x1f");
      textHash.update(String(n.subtitle || ""));
      textHash.update("\x1f");
      textHash.update(String(n.description || ""));
      textHash.update("\x1f");
      textHash.update(String(n.longDescription || ""));
      textHash.update("\x1f");
      textHash.update(JSON.stringify(n.subtitleTranslations));
      const textTag = textHash.digest("hex");
      const overrideTag = Array.isArray(n.shippingZoneOverrides)
        ? n.shippingZoneOverrides.map((ov) => `${ov.id}:${ov.priceSats}`).join(",")
        : "";
      const hasFiniteQty = Number.isFinite(n.quantityAvailable);
      const derivedAvailable = n.available && (!hasFiniteQty || n.quantityAvailable > 0);
      return {
        id: n.id,
        title: n.title,
        subtitle: n.subtitle,
        subtitleTranslations: n.subtitleTranslations,
        ...(n.artworkStatus === "for_sale" ? { priceSats: n.priceSats } : {}),
        artworkStatus: n.artworkStatus,
        isUnique: !!n.isUnique,
        quantityAvailable: n.quantityAvailable,
        available: derivedAvailable,
        hidden: n.hidden,
        createdAt: n.createdAt,
        mainImageIndex: safeIdx,
        ...(includeImageRecords ? { imageRecord } : {}),
        mainImageThumbUrl: thumbUrl || null,
        mainImageUrl: mainUrl || null,
        imageCount: count,
        widthCm: n.widthCm,
        heightCm: n.heightCm,
        depthCm: n.depthCm,
        maxQuantity: (() => {
          if (!derivedAvailable) return 0;
          if (n.isUnique) return 1;
          if (hasFiniteQty) return Math.max(0, n.quantityAvailable);
          return null;
        })(),
        showDimensions: !!n.showDimensions,
        shippingZoneOverrides: Array.isArray(n.shippingZoneOverrides) ? n.shippingZoneOverrides : [],
        lastSoldAt: n.lastSoldAt || 0,
        cacheTag: [
          n.id,
          derivedAvailable ? 1 : 0,
          n.hidden ? 1 : 0,
          n.createdAt || 0,
          n.displayOrder || 0,
          n.lastSoldAt || 0,
          n.artworkStatus,
          n.artworkStatus === "for_sale" ? n.priceSats : "",
          safeIdx,
          n.imageVersion || "",
          textTag,
          n.widthCm ?? "",
          n.heightCm ?? "",
          n.depthCm ?? "",
          n.showDimensions ? "1" : "0",
          overrideTag,
          n.isUnique ? "1" : "0",
          n.quantityAvailable ?? ""
        ].join(":")
      };
    });
  },

  get(id, { includeImages = true } = {}) {
    const row = db.prepare(`SELECT * FROM products WHERE id=?`).get(id);
    return row ? normalizeProductRow(row, { includeImages }) : null;
  },

  create({
    title,
    subtitle,
    description,
    longDescription,
    descriptionTranslations: translations = {},
    subtitleTranslations: subtitles = {},
    priceSats,
    images,
    mainImageIndex = 0,
    widthCm = null,
    heightCm = null,
    depthCm = null,
    showDimensions = true,
    shippingZoneOverrides = [],
    isUnique = true,
    quantityAvailable = undefined,
    artworkStatus = "for_sale",
  }) {
    const normalizedImages = normalizeImageInputs(images);
    const nextArtworkStatus = ARTWORK_STATUSES.has(artworkStatus) ? artworkStatus : "for_sale";
    const imagePayload = prepareImagePayload(normalizedImages, { preNormalized: normalizedImages });
    const safeMainIdx = clampImageIndex(mainImageIndex, imagePayload.length);
    const id = makeId();
    const createdAt = now();
    const displayOrder = createdAt;
    const normalizedOverrides = normalizeZoneOverridesInput(shippingZoneOverrides);
    if(Pricing.shipping.enabled()&&normalizedOverrides.length)throw Error("ACTIVE");
    const uniqueFlag = !!isUnique;
    const qtyInput = Number(quantityAvailable);
    const qtyValue = uniqueFlag ? 1 : (Number.isFinite(qtyInput) && qtyInput >= 0 ? Math.floor(qtyInput) : null);
    const initialAvailable = uniqueFlag ? 1 : (qtyValue === null ? 1 : (qtyValue > 0 ? 1 : 0));
    db.prepare(
      `INSERT INTO products
       (id, title, description, priceSats, images, available, hidden, createdAt, displayOrder,
        subtitle, longDescription, descriptionTranslations, subtitleTranslations, mainImageIndex, widthCm, heightCm, depthCm, showDimensions,
        shippingZoneOverrides, imageVersion, imageCount, isUnique, quantityAvailable, lastSoldAt, artworkStatus)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      title,
      description ?? "",
      Math.floor(priceSats),
      EMPTY_IMAGES_JSON,
      initialAvailable,
      0, // hidden
      createdAt,
      displayOrder,
      subtitle ?? "",
      (longDescription ?? description ?? ""),
      JSON.stringify(descriptionTranslations(translations)),
      JSON.stringify(descriptionTranslations(subtitles)),
      safeMainIdx,
      numOrNull(widthCm),
      numOrNull(heightCm),
      numOrNull(depthCm),
      showDimensions ? 1 : 0,
      JSON.stringify(normalizedOverrides),
      "",
      0, // imageCount
      uniqueFlag ? 1 : 0,
      qtyValue,
      0,
      nextArtworkStatus
    );
    ProductImages.replaceAll(id, imagePayload);
    return this.get(id);
  },

  update(id, patch = {}) {
    const cur = this.get(id, { includeImages: false });
    if (!cur) return null;
    const hasImages = Array.isArray(patch.images);
    let normalizedImages = null;
    let imagePayload = null;
    let nextImageCount = cur.imageCount;
    let shouldRewriteImages = false;

    if (hasImages) {
      normalizedImages = normalizeImageInputs(patch.images);
      const unchanged = imagesAreUnchanged(normalizedImages, cur.imageCount);
      shouldRewriteImages = !unchanged;
      if (shouldRewriteImages) {
        imagePayload = prepareImagePayload(normalizedImages, {
          preNormalized: normalizedImages,
          resolveExisting: (idx) => ProductImages.getRecord(id, idx)
        });
        nextImageCount = imagePayload.length;
      }
    }

    const desiredMainIdx = patch.mainImageIndex !== undefined ? patch.mainImageIndex : cur.mainImageIndex;
    const safeMainIdx = clampImageIndex(desiredMainIdx, nextImageCount);

    const normalizedOverrides = patch.shippingZoneOverrides !== undefined
      ? normalizeZoneOverridesInput(patch.shippingZoneOverrides)
      : (Array.isArray(cur.shippingZoneOverrides) ? cur.shippingZoneOverrides : []);

    if(patch.shippingZoneOverrides!==undefined) Pricing.shipping.guardProduct(id,normalizedOverrides);
    const nextIsUnique = patch.isUnique !== undefined ? !!patch.isUnique : !!cur.isUnique;
    let nextQuantity;
    if (nextIsUnique) {
      nextQuantity = 1;
    } else if (patch.quantityAvailable !== undefined) {
      const qtyNum = Number(patch.quantityAvailable);
      nextQuantity = Number.isFinite(qtyNum) && qtyNum >= 0 ? Math.floor(qtyNum) : null;
    } else {
      nextQuantity = cur.quantityAvailable !== undefined ? cur.quantityAvailable : null;
    }

    let nextAvailable = patch.available !== undefined ? !!patch.available : !!cur.available;
    if (nextQuantity !== null) {
      if (nextQuantity <= 0) {
        nextAvailable = false;
      } else if (!nextAvailable && cur.available === false && patch.available === undefined) {
        // Auto re-enable availability if stock is replenished and admin didn't explicitly keep it off
        nextAvailable = true;
      }
    }

    const nextLastSold = cur.lastSoldAt || 0;
    const requestedStatus = patch.artworkStatus;
    const nextArtworkStatus = requestedStatus !== undefined && ARTWORK_STATUSES.has(requestedStatus)
      ? requestedStatus
      : (ARTWORK_STATUSES.has(cur.artworkStatus) ? cur.artworkStatus : "unclassified");

    db.prepare(
      `UPDATE products
         SET title=?, description=?, priceSats=?, images=?, available=?, hidden=?,
             subtitle=?, longDescription=?, descriptionTranslations=?, subtitleTranslations=?, mainImageIndex=?,
             widthCm=?, heightCm=?, depthCm=?, showDimensions=?,
             shippingZoneOverrides=?, isUnique=?, quantityAvailable=?, lastSoldAt=?, artworkStatus=?
       WHERE id=?`
    ).run(
      patch.title ?? cur.title,
      (patch.description ?? cur.description ?? ""),
      Math.floor((patch.priceSats ?? cur.priceSats) || 0),
      EMPTY_IMAGES_JSON,
      nextAvailable ? 1 : 0,
      (patch.hidden ?? cur.hidden) ? 1 : 0,
      patch.subtitle ?? cur.subtitle ?? "",
      (patch.longDescription ?? cur.longDescription ?? cur.description ?? ""),
      JSON.stringify(descriptionTranslations(patch.descriptionTranslations ?? cur.descriptionTranslations)),
      JSON.stringify(descriptionTranslations(patch.subtitleTranslations ?? cur.subtitleTranslations)),
      safeMainIdx,
      numOrNull(patch.widthCm ?? cur.widthCm),
      numOrNull(patch.heightCm ?? cur.heightCm),
      numOrNull(patch.depthCm ?? cur.depthCm),
      (patch.showDimensions ?? cur.showDimensions) ? 1 : 0,
      JSON.stringify(normalizedOverrides),
      nextIsUnique ? 1 : 0,
      nextQuantity,
      nextLastSold,
      nextArtworkStatus,
      id
    );

    if (shouldRewriteImages && imagePayload) {
      ProductImages.replaceAll(id, imagePayload);
    }
    return this.get(id);
  },

  remove(id) {
    ProductImages.removeAll(id);
    db.prepare(`DELETE FROM products WHERE id=?`).run(id);
  },

  consumeStock(id, qty = 1) {
    const product = this.get(id, { includeImages: false });
    if (!product) return null;
    const decrement = Math.max(1, Math.floor(Number(qty) || 1));

    // Unlimited stock (null) never decrements
    if (!product.isUnique && (product.quantityAvailable === null || product.quantityAvailable === undefined)) {
      return product;
    }

    const currentQty = Number.isFinite(product.quantityAvailable) ? Math.max(0, product.quantityAvailable) : (product.isUnique ? 1 : 0);
    if (currentQty <= 0) return product;

    const nextQty = product.isUnique ? 0 : Math.max(0, currentQty - decrement);
    const nextAvailable = nextQty > 0 ? 1 : 0;
    const exhausted = currentQty > 0 && nextQty === 0;
    const becomesSold = exhausted && product.artworkStatus === "for_sale";
    const nextStatus = becomesSold ? "sold" : product.artworkStatus;
    const soldAt = becomesSold ? now() : (product.lastSoldAt || 0);

    db.prepare(`UPDATE products SET quantityAvailable=?, available=?, lastSoldAt=?, artworkStatus=? WHERE id=?`).run(
      nextQty,
      nextAvailable,
      soldAt,
      nextStatus,
      id
    );
    return this.get(id, { includeImages: false });
  },

  markSold(id) {
    db.prepare(`UPDATE products SET available=0, quantityAvailable=0, lastSoldAt=? WHERE id=?`).run(now(), id);
  },

  reorder(orderIds = []) {
    if (!Array.isArray(orderIds) || orderIds.length === 0) return 0;

    const allRows = db
      .prepare(`
        SELECT id FROM products
        ORDER BY displayOrder DESC, createdAt DESC
      `)
      .all();
    if (!allRows.length) return 0;

    const currentOrder = allRows.map((row) => row.id);
    const validSet = new Set(currentOrder);
    const seen = new Set();
    const deduped = [];

    for (const rawId of orderIds) {
      const id = String(rawId || "").trim();
      if (!id || seen.has(id) || !validSet.has(id)) continue;
      seen.add(id);
      deduped.push(id);
    }

    if (!deduped.length) return 0;

    const remainder = currentOrder.filter((id) => !seen.has(id));
    const finalOrder = deduped.concat(remainder);

    const baseTs = now();
    const updateStmt = db.prepare(`UPDATE products SET displayOrder=? WHERE id=?`);
    const applyOrder = db.transaction((ids) => {
      let offset = ids.length;
      for (const id of ids) {
        updateStmt.run(baseTs + offset, id);
        offset -= 1;
      }
    });
    applyOrder(finalOrder);
    return finalOrder.length;
  },
};

function normalizeProductRow(row, { includeImages = false } = {}) {
  if (!row) return null;
  const isUnique = row.isUnique !== undefined ? !!row.isUnique : true;
  const qtyRaw = row.quantityAvailable;
  const qtyValue = Number.isFinite(qtyRaw) ? Math.max(0, Math.floor(qtyRaw)) : (isUnique ? 1 : null);
  const base = {
    id: row.id,
    title: row.title,
    description: row.description ?? "",
    priceSats: Number(row.priceSats || 0),
    artworkStatus: ARTWORK_STATUSES.has(row.artworkStatus) ? row.artworkStatus : "unclassified",
    isUnique,
    quantityAvailable: qtyValue,
    available: !!row.available,
    maxQuantity: (() => {
      if (!row.available) return 0;
      if (isUnique) return 1;
      if (qtyValue === null || qtyValue === undefined) return null;
      return Math.max(0, qtyValue);
    })(),
    hidden: !!row.hidden,
    createdAt: row.createdAt ?? 0,
    displayOrder: Number(row.displayOrder || 0),
    subtitle: row.subtitle || "",
    longDescription: row.longDescription || row.description || "",
    descriptionTranslations: descriptionTranslations(row.descriptionTranslations),
    subtitleTranslations: descriptionTranslations(row.subtitleTranslations),
    mainImageIndex: Number.isInteger(row.mainImageIndex) ? row.mainImageIndex : 0,
    widthCm: row.widthCm ?? null,
    heightCm: row.heightCm ?? null,
    depthCm: row.depthCm ?? null,
    showDimensions: !!row.showDimensions,
    shippingZoneOverrides: parseZoneOverrides(row.shippingZoneOverrides),
    imageCount: Number(row.imageCount || 0),
    imageVersion: row.imageVersion || "",
    lastSoldAt: Number(row.lastSoldAt || 0)
  };
  if (includeImages) {
    base.images = ProductImages.list(row.id);
    base.imageCount = base.images.length;
  }
  return base;
}

import {installQueue, deliveryWorker} from "./order-delivery.js";
installQueue(db);
export const createOrderDelivery = options=>deliveryWorker({...options,db,orderById:id=>Orders.get(id)});
export const Orders = {
  all() {
    return db
      .prepare(`SELECT * FROM orders ORDER BY createdAt DESC`)
      .all()
      .map(normalizeOrderRow);
  },
  get(id) {
    const o = db.prepare(`SELECT * FROM orders WHERE id=?`).get(id);
    return o ? normalizeOrderRow(o) : null;
  },
  byPaymentHash(paymentHash) {
    const o = db.prepare(`SELECT * FROM orders WHERE paymentHash=?`).get(paymentHash);
    return o ? normalizeOrderRow(o) : null;
  },
  bySwapId(swapId) {
    if (!swapId) return null;
    const o = db
      .prepare(`SELECT * FROM orders WHERE onchainId=? OR onchainSwapId=? OR boltzSwapId=?`)
      .get(swapId, swapId, swapId);
    return o ? normalizeOrderRow(o) : null;
  },
  byClientId(clientId) {
    const rows = db
      .prepare(`SELECT * FROM orders WHERE clientId=? ORDER BY createdAt DESC`)
      .all(clientId);
    return rows.map(normalizeOrderRow);
  },
  create(order) {
    const id = order?.id || makeId();
    const stmt = db.prepare(`
      INSERT INTO orders (
        id, items, subtotalSats, shippingSats, totalSats,
        paymentMethod,
        name, surname, address, city, province, postalCode, country,
        contactEmail, contactTelegram, contactNostr, contactPhone,
        status, paymentHash, paymentRequest, lnurlVerifyUrl, lnurlExpiresAt,
        onchainId, onchainSwapId, onchainProvider, onchainAddress, onchainAmountSats, onchainBip21, onchainStatus, onchainExpiresAt, onchainMempoolSats, onchainConfirmedSats, xpubIndex,
        boltzSwapId, boltzAddress, boltzExpectedAmountSats, boltzTimeoutBlockHeight,
        boltzRefundPrivKey, boltzRefundPubKey, boltzRedeemScript, boltzRescueIndex, boltzSwapTree, boltzStatus,
        createdAt, clientId, notes
      ) VALUES (
        ?, ?, ?, ?, ?,
        ?,
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?
      )
    `);
    stmt.run(
      id,
      JSON.stringify(order.items || []),
      order.subtotalSats,
      order.shippingSats,
      order.totalSats,
      order.paymentMethod || "lightning",
      order.name,
      order.surname,
      order.address,
      order.city,
      order.province,
      order.postalCode,
      order.country,
      order.contactEmail || "",
      order.contactTelegram || "",
      order.contactNostr || "",
      order.contactPhone || "",
      "PENDING",
      order.paymentHash || null,
      order.paymentRequest || null,
      order.lnurlVerifyUrl || "",
      Math.max(0, Math.floor(Number(order.lnurlExpiresAt || 0))),
      order.onchainId || "",
      order.onchainSwapId || "",
      order.onchainProvider || "",
      order.onchainAddress || "",
      Math.max(0, Math.floor(Number(order.onchainAmountSats || 0))),
      order.onchainBip21 || "",
      order.onchainStatus || "",
      order.onchainExpiresAt || "",
      Math.max(0, Math.floor(Number(order.onchainMempoolSats || 0))),
      Math.max(0, Math.floor(Number(order.onchainConfirmedSats || 0))),
      numOrNull(order.xpubIndex),
      order.boltzSwapId || "",
      order.boltzAddress || "",
      Math.max(0, Math.floor(Number(order.boltzExpectedAmountSats || 0))),
      Math.max(0, Math.floor(Number(order.boltzTimeoutBlockHeight || 0))),
      order.boltzRefundPrivKey || "",
      order.boltzRefundPubKey || "",
      order.boltzRedeemScript || "",
      numOrNull(order.boltzRescueIndex),
      order.boltzSwapTree || "",
      order.boltzStatus || "",
      now(),
      order.clientId || "",
      order.notes || ""
    );
    return this.get(id);
  },
  setPaymentInfo(id, { paymentHash, paymentRequest }) {
    db.prepare(`UPDATE orders SET paymentHash=?, paymentRequest=? WHERE id=?`).run(
      paymentHash,
      paymentRequest,
      id
    );
    return this.get(id);
  },
  attachOnchainPayment(id, payload = {}) {
    const current = this.get(id);
    if (!current) return null;
    const mempool = payload.onchainMempoolSats ?? payload.mempoolReceived ?? current.onchainMempoolSats ?? 0;
    const confirmed = payload.onchainConfirmedSats ?? payload.confirmedReceived ?? current.onchainConfirmedSats ?? 0;
    const provider = payload.provider ?? payload.onchainProvider ?? current.onchainProvider ?? "";
    const incomingId = payload.swapId ?? payload.onchainId ?? payload.onchainSwapId ?? current.onchainId ?? current.onchainSwapId ?? "";
    const nextOnchainId = provider === "boltz" ? (current.onchainId || "") : incomingId;
    const nextOnchainSwapId = provider === "boltz"
      ? (incomingId || current.onchainSwapId || "")
      : (current.onchainSwapId || "");
    db.prepare(`
      UPDATE orders
         SET onchainId=?,
             onchainSwapId=?,
             onchainProvider=?,
             onchainAddress=?,
             onchainAmountSats=?,
             onchainBip21=?,
             onchainStatus=?,
             onchainExpiresAt=?,
             onchainMempoolSats=?,
             onchainConfirmedSats=?,
             onchainTxid=?,
             xpubIndex=?
       WHERE id=?`)
      .run(
        nextOnchainId,
        nextOnchainSwapId,
        provider,
        payload.address ?? payload.onchainAddress ?? current.onchainAddress ?? "",
        Math.max(
          0,
          Math.floor(
            Number(payload.amountSats ?? payload.onchainAmountSats ?? current.onchainAmountSats ?? 0)
          )
        ),
        payload.bip21 ?? payload.onchainBip21 ?? current.onchainBip21 ?? "",
        payload.onchainStatus ?? payload.status ?? current.onchainStatus ?? "",
        payload.onchainExpiresAt ?? payload.expiresAt ?? current.onchainExpiresAt ?? "",
        Math.max(0, Math.floor(Number(mempool || 0))),
        Math.max(0, Math.floor(Number(confirmed || 0))),
        payload.onchainTxid ?? current.onchainTxid ?? "",
        numOrNull(payload.xpubIndex ?? current.xpubIndex),
        id
      );
    return this.get(id);
  },
  setSwapId(id, swapId) {
    if (!id) return null;
    db.prepare(`UPDATE orders SET onchainId=? WHERE id=?`).run(swapId || "", id);
    return this.get(id);
  },
  updateOnchainStatus(id, status, extras = {}) {
    const current = this.get(id);
    if (!current) return null;
    const mempool = extras.mempoolReceived ?? extras.onchainMempoolSats ?? current.onchainMempoolSats ?? 0;
    const confirmed = extras.confirmedReceived ?? extras.onchainConfirmedSats ?? current.onchainConfirmedSats ?? 0;
    db.prepare(`
      UPDATE orders
         SET onchainStatus=?,
             onchainMempoolSats=?,
             onchainConfirmedSats=?,
             onchainTxid=COALESCE(?, onchainTxid)
       WHERE id=? AND status NOT IN ('PAID', 'PREPARATION', 'SHIPPED')`)
      .run(
        status ?? current.onchainStatus ?? "",
        Math.max(0, Math.floor(Number(mempool || 0))),
        Math.max(0, Math.floor(Number(confirmed || 0))),
        extras.txid ?? null,
        id
      );
    return this.get(id);
  },
  markPaidByHash(paymentHash) {
    return paymentHash ? settlePayment(() => this.byPaymentHash(paymentHash)) : null;
  },
  markPaidBySwapId(reference) {
    return reference ? settlePayment(() => this.bySwapId(reference)) : null;
  },
  updateBoltzStatus(boltzSwapId, status) {
    if (!boltzSwapId) return null;
    db.prepare(`UPDATE orders SET boltzStatus=? WHERE boltzSwapId=?`).run(status || "", boltzSwapId);
    return this.bySwapId(boltzSwapId);
  },
  setStatus(id, status, extras = {}) {
    if (status === "PAID") return settlePayment(() => this.get(id));
    const cur = this.get(id);
    if (!cur) return null;
    const courier = (extras.courier !== undefined) ? String(extras.courier || "") : cur.courier || "";
    const tracking = (extras.tracking !== undefined) ? String(extras.tracking || "") : cur.tracking || "";
    db.prepare(`UPDATE orders SET status=?, courier=?, tracking=? WHERE id=?`)
      .run(status, courier, tracking, id);
    return this.get(id);
  },
  remove(id) {
    db.prepare(`DELETE FROM orders WHERE id=?`).run(id);
  },
  // The provider may reply after a different watcher confirmed payment.
  // Keep the payment reference for reconciliation and never undo a settlement.
  finishPending(id, status) {
    if (!id || !["EXPIRED", "FAILED"].includes(status)) return false;
    return db.prepare("UPDATE orders SET status=? WHERE id=? AND status='PENDING'")
      .run(status, id).changes === 1;
  },
  pending() {
    return db.prepare("SELECT * FROM orders WHERE status='PENDING' ORDER BY createdAt DESC")
      .all().map(normalizeOrderRow);
  },
};

// One writer owns the transition, stock decrement and notification trigger.
// A late confirmation can recover an expired invoice but cannot regress shipping.
function settlePayment(find) {
  return db.transaction(() => {
    const current = find();
    if (!current) return null;
    const changed = db.prepare(`UPDATE orders SET status='PAID' WHERE id=?
      AND upper(status) NOT IN ('PAID','PREPARATION','SHIPPED')`).run(current.id).changes === 1;
    if (changed) {
      for (const item of current.items || []) Products.consumeStock(item.productId, item.qty || 1);
    }
    return { ...Orders.get(current.id), __justPaid: changed };
  }).immediate();
}

function normalizeOrderRow(o) {
  return {
    ...o,
    items: safeParseJSON(o.items, []),
    courier: o.courier || "",
    city: o.city || "",
    province: o.province || "",
    tracking: o.tracking || "",
    contactPhone: o.contactPhone || "",
    paymentMethod: o.paymentMethod || "lightning",
    onchainSwapId: o.onchainSwapId || o.boltzSwapId || "",
    onchainProvider: o.onchainProvider || "",
    onchainId: (o.onchainProvider === "boltz")
      ? ""
      : (o.onchainId || o.onchainSwapId || ""),
    onchainAddress: o.onchainAddress || o.boltzAddress || "",
    onchainAmountSats: Number(o.onchainAmountSats || o.boltzExpectedAmountSats || 0),
    onchainBip21: o.onchainBip21 || "",
    onchainStatus: o.onchainStatus || "",
    onchainExpiresAt: o.onchainExpiresAt || "",
    onchainMempoolSats: Number(o.onchainMempoolSats || 0),
    onchainConfirmedSats: Number(o.onchainConfirmedSats || 0),
    onchainTxid: o.onchainTxid || "",
    xpubIndex: (o.xpubIndex === null || o.xpubIndex === undefined || o.xpubIndex === "")
      ? null
      : Number(o.xpubIndex),
    boltzSwapId: o.boltzSwapId || "",
    boltzAddress: o.boltzAddress || "",
    boltzExpectedAmountSats: Number(o.boltzExpectedAmountSats || 0),
    boltzTimeoutBlockHeight: Number(o.boltzTimeoutBlockHeight || 0),
    boltzRefundPrivKey: o.boltzRefundPrivKey || "",
    boltzRefundPubKey: o.boltzRefundPubKey || "",
    boltzRedeemScript: o.boltzRedeemScript || "",
    boltzRescueIndex: (o.boltzRescueIndex === null || o.boltzRescueIndex === undefined || o.boltzRescueIndex === "")
      ? null
      : Number(o.boltzRescueIndex),
    boltzSwapTree: o.boltzSwapTree || "",
    boltzStatus: o.boltzStatus || "",
    lnurlVerifyUrl: o.lnurlVerifyUrl || "",
    lnurlExpiresAt: Number(o.lnurlExpiresAt || 0)
  };
}

export const NostrCarts = {
  get(pubkey) {
    const key = String(pubkey || "");
    if (!key) return null;
    const row = db.prepare(`SELECT data FROM nostr_carts WHERE pubkey=?`).get(key);
    if (!row || !row.data) return null;
    try {
      return JSON.parse(row.data);
    } catch {
      return null;
    }
  },
  set(pubkey, data) {
    const key = String(pubkey || "");
    if (!key) return false;
    const payload = JSON.stringify(data || {});
    db.prepare(`
      INSERT INTO nostr_carts (pubkey, data, updatedAt)
      VALUES (?, ?, ?)
      ON CONFLICT(pubkey) DO UPDATE SET
        data=excluded.data,
        updatedAt=excluded.updatedAt
    `).run(key, payload, now());
    return true;
  },
  clear(pubkey) {
    const key = String(pubkey || "");
    if (!key) return;
    db.prepare(`DELETE FROM nostr_carts WHERE pubkey=?`).run(key);
  }
};

export const OrderStatusEmails = {
  claim(orderId, status, { allowCreate = false, leaseMs = 5 * 60 * 1000 } = {}) {
    const id = String(orderId || "").trim();
    const normalizedStatus = String(status || "").trim().toUpperCase();
    if (!id || !normalizedStatus) return false;

    const timestamp = Date.now();
    return db.transaction(() => {
      const current = db.prepare(`
        SELECT state, updatedAt
        FROM order_status_emails
        WHERE orderId=? AND status=?
      `).get(id, normalizedStatus);

      if (!current) {
        if (!allowCreate) return false;
        db.prepare(`
          INSERT INTO order_status_emails
            (orderId, status, state, updatedAt, sentAt, attempts)
          VALUES (?, ?, 'sending', ?, NULL, 1)
        `).run(id, normalizedStatus, timestamp);
        return true;
      }

      if (current.state === "sent") return false;
      if (current.state === "sending" &&
          timestamp - Number(current.updatedAt || 0) < leaseMs) {
        return false;
      }

      db.prepare(`
        UPDATE order_status_emails
        SET state='sending', updatedAt=?, attempts=attempts+1
        WHERE orderId=? AND status=?
      `).run(timestamp, id, normalizedStatus);
      return true;
    })();
  },

  markSent(orderId, status) {
    const id = String(orderId || "").trim();
    const normalizedStatus = String(status || "").trim().toUpperCase();
    if (!id || !normalizedStatus) return false;
    const timestamp = Date.now();
    const result = db.prepare(`
      UPDATE order_status_emails
      SET state='sent', updatedAt=?, sentAt=?
      WHERE orderId=? AND status=?
    `).run(timestamp, timestamp, id, normalizedStatus);
    return result.changes > 0;
  },

  markFailed(orderId, status) {
    const id = String(orderId || "").trim();
    const normalizedStatus = String(status || "").trim().toUpperCase();
    if (!id || !normalizedStatus) return false;
    const result = db.prepare(`
      UPDATE order_status_emails
      SET state='failed', updatedAt=?
      WHERE orderId=? AND status=? AND state='sending'
    `).run(Date.now(), id, normalizedStatus);
    return result.changes > 0;
  }
};

export const Settings = {
  overview() {
    return db.prepare(`SELECT
      (SELECT count(*) FROM products WHERE hidden=0 AND artworkStatus='for_sale' AND available=1) AS products,
      (SELECT count(*) FROM orders WHERE status IN ('PAID','PREPARATION')) AS orders`).get();
  },
  nextRescueIndex() {
    const cur = Number(sGet.get("boltzRescueNextIndex")?.value ?? 0);
    const next = cur + 1;
    sSet.run("boltzRescueNextIndex", String(next));
    return cur;
  },
  getAll() {
    const rows = db.prepare(`SELECT key, value FROM settings`).all();
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    const nostrCommentsEnabled = (() => {
      const raw = String(map.nostrCommentsEnabled ?? "true").toLowerCase();
      return !["false", "0", "off", "no"].includes(raw);
    })();
    return {
      coverPhoto: map.coverPhoto || "",
      atelier: safeParseJSON(map.atelier, {}),
      storeName: map.storeName || "Your Shop Name",
      contactNote: map.contactNote || "",
      logo: map.logo || "",
      logoDark: map.logoDark || "",
      logoLight: map.logoLight || "",
      logoWidthDesktop: Math.max(120, Math.min(300, Number(map.logoWidthDesktop) || 220)),
      logoWidthMobile: Math.max(80, Math.min(220, Number(map.logoWidthMobile) || 160)),
      favicon: map.favicon || "",
      productsHeading: map.productsHeading || "Featured Products",
      featuredProductId: map.featuredProductId || "",
      featuredProductId2: map.featuredProductId2 || "",
      heroLine: map.heroLine === undefined
        ? "Quality pieces made for you and shipped with care."
        : map.heroLine,
      heroEyebrow: map.heroEyebrow || "",
      heroEyebrowIt: map.heroEyebrowIt || "",
      heroTitleLine: map.heroTitleLine || "",
      heroTitleLineIt: map.heroTitleLineIt || "",
      heroTitleAccent: map.heroTitleAccent || "",
      heroTitleAccentIt: map.heroTitleAccentIt || "",
      heroDescription: map.heroDescription || "",
      heroDescriptionIt: map.heroDescriptionIt || "",
      heroPrimaryCtaLabel: map.heroPrimaryCtaLabel || "",
      heroPrimaryCtaLabelIt: map.heroPrimaryCtaLabelIt || "",
      heroPrimaryCtaHref: map.heroPrimaryCtaHref || "",
      heroSecondaryCtaLabel: map.heroSecondaryCtaLabel || "",
      heroSecondaryCtaLabelIt: map.heroSecondaryCtaLabelIt || "",
      heroSecondaryCtaHref: map.heroSecondaryCtaHref || "",
      manifestoQuote: map.manifestoQuote || "",
      manifestoQuoteIt: map.manifestoQuoteIt || "",
      manifestoEnabled: map.manifestoEnabled !== "false",
      manifestoSignature: map.manifestoSignature ?? "ISOLABELLART",
      manifestoSignatureIt: map.manifestoSignatureIt ?? "ISOLABELLART",
      shippingEyebrow: map.shippingEyebrow ?? "From my studio to your home",
      shippingEyebrowIt: map.shippingEyebrowIt ?? "Dal mio studio a casa tua",
      shippingTitleIt: map.shippingTitleIt ?? "Come funziona la spedizione",
      purchaseArtworkLabel: map.purchaseArtworkLabel?.trim() || "Purchase artwork",
      purchaseArtworkLabelIt: map.purchaseArtworkLabelIt?.trim() || "Acquista l'opera",
      shippingStepTitle1: map.shippingStepTitle1 ?? "Worldwide shipping",
      shippingStepTitle1It: map.shippingStepTitle1It ?? "Spedizioni in tutto il mondo",
      shippingStepTitle2: map.shippingStepTitle2 ?? "Packed with care",
      shippingStepTitle2It: map.shippingStepTitle2It ?? "Imballato con cura",
      shippingStepTitle3: map.shippingStepTitle3 ?? "Soon in your hands",
      shippingStepTitle3It: map.shippingStepTitle3It ?? "Presto tra le tue mani",
      shippingBullet1It: map.shippingBullet1It ?? "Ovunque tu sia, il tuo dipinto inizia il suo viaggio dal mio studio in Italia.",
      shippingBullet2It: map.shippingBullet2It ?? "Ogni opera viene imballata con attenzione e spedita con tracciabilità, pronta a raggiungere la sua nuova casa.",
      shippingBullet3It: map.shippingBullet3It ?? "Consegna generalmente entro 3 giorni lavorativi in Italia e 7–10 giorni lavorativi nel resto del mondo.",
      brandCaption: map.brandCaption || "",
      brandCaptionIt: map.brandCaptionIt || "",

      radiusScale: map.radiusScale || "3xl",
      displayFont: map.displayFont || "space-grotesk",
      bodyFont: map.bodyFont || "inter",
      heroPhotoCaption: map.heroPhotoCaption ?? "In the atelier · Genoa",
      heroPhotoCaptionIt: map.heroPhotoCaptionIt ?? "Nell’atelier · Genova",
      heroPhotoSignature: map.heroPhotoSignature ?? "ISOLABELLART",
      heroPhotoSignatureIt: map.heroPhotoSignatureIt ?? "ISOLABELLART",
      aboutTitle: map.aboutTitle || "About Us",
      aboutTitleIt: map.aboutTitleIt ?? "Qualcosa di me...",
      aboutEyebrow: map.aboutEyebrow ?? "Behind the work",
      aboutEyebrowIt: map.aboutEyebrowIt ?? "Dietro le opere",
      aboutIntro: map.aboutIntro ?? "A personal space for the story, practice and point of view behind IsolabellArt.",
      aboutIntroIt: map.aboutIntroIt ?? "Uno spazio personale per raccontare la storia, la ricerca e lo sguardo dietro IsolabellArt.",
      aboutNoteHeading: map.aboutNoteHeading ?? "A note from the studio",
      aboutNoteHeadingIt: map.aboutNoteHeadingIt ?? "Una nota dallo studio",
      aboutBodyIt: map.aboutBodyIt ?? "",
      contactNoteIt: map.contactNoteIt ?? "Dipinti a olio originali",
      aboutBody: map.aboutBody === undefined
        ? "Use this space to introduce who you are, what you create, and how you work. Update it with your story and what customers can expect."
        : map.aboutBody,
      aboutImage: map.aboutImage || "",
      heroCtaLabel: map.heroCtaLabel || "Learn more",
      heroCtaHref: map.heroCtaHref || "/about",
      shippingTitle: map.shippingTitle || "How shipping works",
      shippingBullet1: map.shippingBullet1 || "",
      shippingBullet2: map.shippingBullet2 || "",
      shippingBullet3: map.shippingBullet3 || "",
      shippingZones: safeParseJSON(map.shippingZones, []),
      shippingMode: map.shippingMode || "simple",
      shippingDomesticCountry: map.shippingDomesticCountry || "IT",
      shippingDomesticPriceSats: Number(map.shippingDomesticPriceSats || 0),
      shippingContinentPrices: safeParseJSON(map.shippingContinentPrices, { EU:0, AS:0, NA:0, SA:0, OC:0, AF:0, ME:0 }),
      shippingOverrides: safeParseJSON(map.shippingOverrides, []),
      commissionTitle: map.commissionTitle || "Commissions & Contact",
      commissionTitleIt: map.commissionTitleIt ?? "Commissioni e contatti",
      commissionEyebrow: map.commissionEyebrow ?? "A conversation begins here",
      commissionEyebrowIt: map.commissionEyebrowIt ?? "Qui inizia una conversazione",
      commissionIntro: map.commissionIntro ?? "A direct, personal way to ask about a work or a possible commission.",
      commissionIntroIt: map.commissionIntroIt ?? "Un modo diretto e personale per chiedere informazioni su un’opera o una possibile commissione.",
      commissionBodyIt: map.commissionBodyIt ?? "",
      commissionFormButton: map.commissionFormButton ?? "Send your request",
      commissionFormButtonIt: map.commissionFormButtonIt ?? "Invia la tua richiesta",
      commissionBody: map.commissionBody === undefined
        ? "Open to custom requests - share your idea and I will reply with options."
        : map.commissionBody,
      commissionCtaLabel: map.commissionCtaLabel || "Write to me",
      commissionCtaHref: map.commissionCtaHref || "/about",
      // NEW: Embedded Code
      embedCode: map.embedCode || "",
      nostrTestimonials: map.nostrTestimonials || "",
      // NEW:
      nostrNpub: map.nostrNpub || "",
      nostrNip05: map.nostrNip05 || "",
    nostrAdditionalNip05Identities: parseNip05Identities(
      map.nostrAdditionalNip05Identities
    ),
      nostrRelays: safeParseJSON(map.nostrRelays, ["wss://relay.ditto.pub","wss://relay.primal.net","wss://nos.lol"]),
      lightningAddress: map.lightningAddress || "",
      // NEW: theme
      themeChoice: map.themeChoice || "dark",
      themeTokens: safeParseJSON(map.themeTokens, {
        accent: "#6366f1",
        accentSoft: "rgba(99, 102, 241, 0.16)",
        surface: "#0f172a",
        surfaceAlt: "#111827",
        text: "#e5e7eb",
        muted: "#94a3b8",
        border: "rgba(255, 255, 255, 0.08)"
      }),
      nostrDefaultHashtags: map.nostrDefaultHashtags || DEFAULT_TEASER_HASHTAGS,
      homepageThoughtsEnabled: map.homepageThoughtsEnabled === "true",
      nostrCommentsEnabled,
      nostrBlockedPubkeys: safeParseJSON(map.nostrBlockedPubkeys, []),
      nostrBlockedHashtags: safeParseJSON(map.nostrBlockedHashtags, []),
      // NEW: Notification templates
      notifyDmTemplate_PAID: map.notifyDmTemplate_PAID || "",
      notifyDmTemplate_PREPARATION: map.notifyDmTemplate_PREPARATION || "",
      notifyDmTemplate_SHIPPED: map.notifyDmTemplate_SHIPPED || "",
      notifyEmailSubject_PAID: map.notifyEmailSubject_PAID || "",
      notifyEmailSubject_PREPARATION: map.notifyEmailSubject_PREPARATION || "",
      notifyEmailSubject_SHIPPED: map.notifyEmailSubject_SHIPPED || "",
      notifyEmailBody_PAID: map.notifyEmailBody_PAID || "",
      notifyEmailBody_PREPARATION: map.notifyEmailBody_PREPARATION || "",
      notifyEmailBody_SHIPPED: map.notifyEmailBody_SHIPPED || "",
      // ✨ Signature (admin dashboard)
      smtpSignature: map.smtpSignature === undefined
        ? "Thanks for your support,\nYour Shop Name"
        : map.smtpSignature
    };
  },
  // Public subset (safe for client)
  getPublic() {
    const full = this.getAll();
    let nostrCommentsEnabled = !!full.nostrCommentsEnabled;
    const envRaw = process.env.ENABLE_NOSTR_COMMENTS ?? process.env.VITE_ENABLE_NOSTR_COMMENTS;
    if (envRaw !== undefined) {
      const raw = String(envRaw).toLowerCase();
      nostrCommentsEnabled = !["false", "0", "off", "no"].includes(raw);
    }
    return {
      coverPhoto: full.coverPhoto,
      atelier: full.atelier,
      storeName: full.storeName,
      contactNote: full.contactNote,
      logo: full.logo,
      logoDark: full.logoDark,
      logoLight: full.logoLight,
      logoWidthDesktop: full.logoWidthDesktop,
      logoWidthMobile: full.logoWidthMobile,
      favicon: full.favicon,
      productsHeading: full.productsHeading,
      featuredProductId: full.featuredProductId,
      featuredProductId2: full.featuredProductId2,
      heroLine: full.heroLine,
      heroEyebrow: full.heroEyebrow,
      heroEyebrowIt: full.heroEyebrowIt,
      heroTitleLine: full.heroTitleLine,
      heroTitleLineIt: full.heroTitleLineIt,
      heroTitleAccent: full.heroTitleAccent,
      heroTitleAccentIt: full.heroTitleAccentIt,
      heroDescription: full.heroDescription,
      heroDescriptionIt: full.heroDescriptionIt,
      heroPrimaryCtaLabel: full.heroPrimaryCtaLabel,
      heroPrimaryCtaLabelIt: full.heroPrimaryCtaLabelIt,
      heroPrimaryCtaHref: full.heroPrimaryCtaHref,
      heroSecondaryCtaLabel: full.heroSecondaryCtaLabel,
      heroSecondaryCtaLabelIt: full.heroSecondaryCtaLabelIt,
      heroSecondaryCtaHref: full.heroSecondaryCtaHref,
      manifestoQuote: full.manifestoQuote,
      manifestoQuoteIt: full.manifestoQuoteIt,
      manifestoEnabled: full.manifestoEnabled,
      manifestoSignature: full.manifestoSignature,
      manifestoSignatureIt: full.manifestoSignatureIt,
      shippingEyebrow: full.shippingEyebrow,
      shippingEyebrowIt: full.shippingEyebrowIt,
      shippingTitleIt: full.shippingTitleIt,
      purchaseArtworkLabel: full.purchaseArtworkLabel,
      purchaseArtworkLabelIt: full.purchaseArtworkLabelIt,
      shippingStepTitle1: full.shippingStepTitle1,
      shippingStepTitle1It: full.shippingStepTitle1It,
      shippingStepTitle2: full.shippingStepTitle2,
      shippingStepTitle2It: full.shippingStepTitle2It,
      shippingStepTitle3: full.shippingStepTitle3,
      shippingStepTitle3It: full.shippingStepTitle3It,
      shippingBullet1It: full.shippingBullet1It,
      shippingBullet2It: full.shippingBullet2It,
      shippingBullet3It: full.shippingBullet3It,
      brandCaption: full.brandCaption,
      brandCaptionIt: full.brandCaptionIt,

      radiusScale: full.radiusScale,
      displayFont: full.displayFont,
      bodyFont: full.bodyFont,
      heroPhotoCaption: full.heroPhotoCaption,
      heroPhotoCaptionIt: full.heroPhotoCaptionIt,
      heroPhotoSignature: full.heroPhotoSignature,
      heroPhotoSignatureIt: full.heroPhotoSignatureIt,
      aboutTitle: full.aboutTitle,
      aboutTitleIt: full.aboutTitleIt,
      aboutEyebrow: full.aboutEyebrow,
      aboutEyebrowIt: full.aboutEyebrowIt,
      aboutIntro: full.aboutIntro,
      aboutIntroIt: full.aboutIntroIt,
      aboutNoteHeading: full.aboutNoteHeading,
      aboutNoteHeadingIt: full.aboutNoteHeadingIt,
      aboutBodyIt: full.aboutBodyIt,
      contactNoteIt: full.contactNoteIt,
      aboutBody: full.aboutBody,
      aboutImage: full.aboutImage,
      heroCtaLabel: full.heroCtaLabel,
      heroCtaHref: full.heroCtaHref,
      shippingTitle: full.shippingTitle,
      shippingBullet1: full.shippingBullet1,
      shippingBullet2: full.shippingBullet2,
      shippingBullet3: full.shippingBullet3,
      shippingZones: full.shippingZones,
      shippingAutomatic: Pricing.shipping.enabled(),
      shippingMode: full.shippingMode,
      shippingDomesticCountry: full.shippingDomesticCountry,
      shippingDomesticPriceSats: full.shippingDomesticPriceSats,
      shippingContinentPrices: full.shippingContinentPrices,
      shippingOverrides: full.shippingOverrides,
      commissionTitle: full.commissionTitle,
      commissionTitleIt: full.commissionTitleIt,
      commissionEyebrow: full.commissionEyebrow,
      commissionEyebrowIt: full.commissionEyebrowIt,
      commissionIntro: full.commissionIntro,
      commissionIntroIt: full.commissionIntroIt,
      commissionBodyIt: full.commissionBodyIt,
      commissionFormButton: full.commissionFormButton,
      commissionFormButtonIt: full.commissionFormButtonIt,
      commissionBody: full.commissionBody,
      commissionCtaLabel: full.commissionCtaLabel,
      commissionCtaHref: full.commissionCtaHref,
      // NEW: Embedded Code
      embedCode: full.embedCode,
      nostrNpub: full.nostrNpub,
      nostrNip05: full.nostrNip05,
      aboutNostrProfiles: full.nostrAdditionalNip05Identities
        .filter(row => row?.showOnAbout === true)
        .map(({name, npub}) => ({name, npub})),
      nostrRelays: full.nostrRelays,
      lightningAddress: full.lightningAddress,
      themeChoice: full.themeChoice,
      themeTokens: full.themeTokens,
      nostrDefaultHashtags: full.nostrDefaultHashtags,
      nostrBlockedPubkeys: full.nostrBlockedPubkeys,
      nostrBlockedHashtags: full.nostrBlockedHashtags,
      homepageThoughtsEnabled: full.homepageThoughtsEnabled,
      nostrCommentsEnabled
    };
  },
  setAll({
    coverPhoto, atelier, storeName, contactNote, logo, logoDark, logoLight, logoWidthDesktop, logoWidthMobile, favicon, productsHeading, featuredProductId, featuredProductId2, heroLine,
    heroEyebrow, heroEyebrowIt, heroTitleLine, heroTitleLineIt, heroTitleAccent, heroTitleAccentIt, heroDescription, heroDescriptionIt, heroPrimaryCtaLabel, heroPrimaryCtaLabelIt, heroPrimaryCtaHref, heroSecondaryCtaLabel, heroSecondaryCtaLabelIt, heroSecondaryCtaHref, manifestoQuote, manifestoQuoteIt, brandCaption, brandCaptionIt, radiusScale,
    displayFont, bodyFont,
    aboutTitle, aboutBody, aboutImage, aboutTitleIt, aboutEyebrow, aboutEyebrowIt, aboutIntro, aboutIntroIt, aboutNoteHeading, aboutNoteHeadingIt, aboutBodyIt, contactNoteIt, heroPhotoCaption, heroPhotoCaptionIt, heroPhotoSignature, heroPhotoSignatureIt, heroCtaLabel, heroCtaHref,
    shippingTitle, shippingBullet1, shippingBullet2, shippingBullet3,
    manifestoEnabled, manifestoSignature, manifestoSignatureIt, shippingEyebrow, shippingEyebrowIt, shippingTitleIt, purchaseArtworkLabel, purchaseArtworkLabelIt, shippingStepTitle1, shippingStepTitle1It, shippingStepTitle2, shippingStepTitle2It, shippingStepTitle3, shippingStepTitle3It, shippingBullet1It, shippingBullet2It, shippingBullet3It,
    shippingZones, shippingMode, shippingDomesticCountry, shippingDomesticPriceSats, shippingContinentPrices, shippingOverrides,
    commissionTitle, commissionBody, commissionCtaLabel, commissionCtaHref, commissionTitleIt, commissionEyebrow, commissionEyebrowIt, commissionIntro, commissionIntroIt, commissionBodyIt, commissionFormButton, commissionFormButtonIt,
    // NEW: Embedded Code
    embedCode,
    nostrTestimonials,
    // NEW:
    nostrNpub, nostrNip05, nostrAdditionalNip05Identities, nostrRelays, lightningAddress,
    // NEW: theme
    themeChoice,
    themeTokens,
    nostrDefaultHashtags,
    homepageThoughtsEnabled,
    nostrCommentsEnabled,
    nostrBlockedPubkeys,
    nostrBlockedHashtags,
    // NEW: notification templates
    notifyDmTemplate_PAID, notifyDmTemplate_PREPARATION, notifyDmTemplate_SHIPPED,
    notifyEmailSubject_PAID, notifyEmailSubject_PREPARATION, notifyEmailSubject_SHIPPED,
    notifyEmailBody_PAID, notifyEmailBody_PREPARATION, notifyEmailBody_SHIPPED,
    // ✨ Signature (admin)
    smtpSignature
  }) {
    Pricing.shipping.guardSettings({shippingZones,shippingMode,shippingDomesticCountry,shippingDomesticPriceSats,shippingContinentPrices,shippingOverrides});
    let validatedNip05Identities;

    if (
      nostrAdditionalNip05Identities !== undefined ||
      nostrNip05 !== undefined ||
      nostrNpub !== undefined
    ) {
      const current = Settings.getAll();

      validatedNip05Identities = validateNip05Identities(
        nostrAdditionalNip05Identities !== undefined
          ? nostrAdditionalNip05Identities
          : current.nostrAdditionalNip05Identities,
        nostrNip05 !== undefined ? nostrNip05 : current.nostrNip05,
        nostrNpub !== undefined ? nostrNpub : current.nostrNpub
      );
    }

    if (coverPhoto !== undefined) sSet.run("coverPhoto", coverPhoto);
    if (atelier !== undefined) sSet.run("atelier", JSON.stringify(atelier));
    if (storeName !== undefined) sSet.run("storeName", storeName || "");
    if (contactNote !== undefined) sSet.run("contactNote", contactNote || "");
    if (logo !== undefined) sSet.run("logo", logo || "");
    if (logoDark !== undefined) sSet.run("logoDark", logoDark || "");
    if (logoLight !== undefined) sSet.run("logoLight", logoLight || "");
    if (logoWidthDesktop !== undefined) {
      sSet.run("logoWidthDesktop", String(Math.max(120, Math.min(300, Math.round(Number(logoWidthDesktop) || 220)))));
    }
    if (logoWidthMobile !== undefined) {
      sSet.run("logoWidthMobile", String(Math.max(80, Math.min(220, Math.round(Number(logoWidthMobile) || 160)))));
    }
    if (favicon !== undefined) sSet.run("favicon", favicon || "");
    if (productsHeading !== undefined) sSet.run("productsHeading", productsHeading || "");
    if (featuredProductId !== undefined) sSet.run("featuredProductId", String(featuredProductId || ""));
    if (typeof featuredProductId2 === "string") sSet.run("featuredProductId2", featuredProductId2.trim());
    if (heroLine !== undefined) sSet.run("heroLine", heroLine || "");
    if (heroEyebrow !== undefined) sSet.run("heroEyebrow", heroEyebrow || "");
    if (heroEyebrowIt !== undefined) sSet.run("heroEyebrowIt", heroEyebrowIt || "");
    if (heroTitleLine !== undefined) sSet.run("heroTitleLine", heroTitleLine || "");
    if (heroTitleLineIt !== undefined) sSet.run("heroTitleLineIt", heroTitleLineIt || "");
    if (heroTitleAccent !== undefined) sSet.run("heroTitleAccent", heroTitleAccent || "");
    if (heroTitleAccentIt !== undefined) sSet.run("heroTitleAccentIt", heroTitleAccentIt || "");
    if (heroDescription !== undefined) sSet.run("heroDescription", heroDescription || "");
    if (heroDescriptionIt !== undefined) sSet.run("heroDescriptionIt", heroDescriptionIt || "");
    if (heroPrimaryCtaLabel !== undefined) sSet.run("heroPrimaryCtaLabel", heroPrimaryCtaLabel || "");
    if (heroPrimaryCtaLabelIt !== undefined) sSet.run("heroPrimaryCtaLabelIt", heroPrimaryCtaLabelIt || "");
    if (heroPrimaryCtaHref !== undefined) sSet.run("heroPrimaryCtaHref", heroPrimaryCtaHref || "");
    if (heroSecondaryCtaLabel !== undefined) sSet.run("heroSecondaryCtaLabel", heroSecondaryCtaLabel || "");
    if (heroSecondaryCtaLabelIt !== undefined) sSet.run("heroSecondaryCtaLabelIt", heroSecondaryCtaLabelIt || "");
    if (heroSecondaryCtaHref !== undefined) sSet.run("heroSecondaryCtaHref", heroSecondaryCtaHref || "");
    if (manifestoQuote !== undefined) sSet.run("manifestoQuote", manifestoQuote || "");
    if (manifestoQuoteIt !== undefined) sSet.run("manifestoQuoteIt", manifestoQuoteIt || "");
    if (manifestoEnabled !== undefined) sSet.run("manifestoEnabled", manifestoEnabled === false || manifestoEnabled === "false" ? "false" : "true");
    if (manifestoSignature !== undefined) sSet.run("manifestoSignature", String(manifestoSignature ?? "").trim());
    if (manifestoSignatureIt !== undefined) sSet.run("manifestoSignatureIt", String(manifestoSignatureIt ?? "").trim());
    if (shippingEyebrow !== undefined) sSet.run("shippingEyebrow", String(shippingEyebrow ?? "").trim());
    if (shippingEyebrowIt !== undefined) sSet.run("shippingEyebrowIt", String(shippingEyebrowIt ?? "").trim());
    if (shippingTitleIt !== undefined) sSet.run("shippingTitleIt", String(shippingTitleIt ?? "").trim());
    if (purchaseArtworkLabel !== undefined) {
      sSet.run("purchaseArtworkLabel", typeof purchaseArtworkLabel === "string" ? purchaseArtworkLabel.trim().slice(0, 60) : "");
    }
    if (purchaseArtworkLabelIt !== undefined) {
      sSet.run("purchaseArtworkLabelIt", typeof purchaseArtworkLabelIt === "string" ? purchaseArtworkLabelIt.trim().slice(0, 60) : "");
    }
    if (shippingStepTitle1 !== undefined) sSet.run("shippingStepTitle1", String(shippingStepTitle1 ?? "").trim());
    if (shippingStepTitle1It !== undefined) sSet.run("shippingStepTitle1It", String(shippingStepTitle1It ?? "").trim());
    if (shippingStepTitle2 !== undefined) sSet.run("shippingStepTitle2", String(shippingStepTitle2 ?? "").trim());
    if (shippingStepTitle2It !== undefined) sSet.run("shippingStepTitle2It", String(shippingStepTitle2It ?? "").trim());
    if (shippingStepTitle3 !== undefined) sSet.run("shippingStepTitle3", String(shippingStepTitle3 ?? "").trim());
    if (shippingStepTitle3It !== undefined) sSet.run("shippingStepTitle3It", String(shippingStepTitle3It ?? "").trim());
    if (shippingBullet1It !== undefined) sSet.run("shippingBullet1It", String(shippingBullet1It ?? "").trim());
    if (shippingBullet2It !== undefined) sSet.run("shippingBullet2It", String(shippingBullet2It ?? "").trim());
    if (shippingBullet3It !== undefined) sSet.run("shippingBullet3It", String(shippingBullet3It ?? "").trim());
    if (brandCaption !== undefined) sSet.run("brandCaption", brandCaption || "");
    if (brandCaptionIt !== undefined) sSet.run("brandCaptionIt", brandCaptionIt || "");

    if (radiusScale !== undefined) sSet.run("radiusScale", radiusScale || "3xl");
    if (displayFont !== undefined) sSet.run("displayFont", displayFont || "space-grotesk");
    if (bodyFont !== undefined) sSet.run("bodyFont", bodyFont || "inter");
    if (typeof heroPhotoCaption === "string") sSet.run("heroPhotoCaption", heroPhotoCaption.trim().slice(0, 100));
    if (typeof heroPhotoCaptionIt === "string") sSet.run("heroPhotoCaptionIt", heroPhotoCaptionIt.trim().slice(0, 100));
    if (typeof heroPhotoSignature === "string") sSet.run("heroPhotoSignature", heroPhotoSignature.trim().slice(0, 100));
    if (typeof heroPhotoSignatureIt === "string") sSet.run("heroPhotoSignatureIt", heroPhotoSignatureIt.trim().slice(0, 100));
    if (aboutTitle !== undefined) sSet.run("aboutTitle", aboutTitle || "");
    if (typeof aboutTitleIt === "string") sSet.run("aboutTitleIt", aboutTitleIt.trim().slice(0, 1000));
    if (typeof aboutEyebrow === "string") sSet.run("aboutEyebrow", aboutEyebrow.trim().slice(0, 1000));
    if (typeof aboutEyebrowIt === "string") sSet.run("aboutEyebrowIt", aboutEyebrowIt.trim().slice(0, 1000));
    if (typeof aboutIntro === "string") sSet.run("aboutIntro", aboutIntro.trim().slice(0, 1000));
    if (typeof aboutIntroIt === "string") sSet.run("aboutIntroIt", aboutIntroIt.trim().slice(0, 1000));
    if (typeof aboutNoteHeading === "string") sSet.run("aboutNoteHeading", aboutNoteHeading.trim().slice(0, 1000));
    if (typeof aboutNoteHeadingIt === "string") sSet.run("aboutNoteHeadingIt", aboutNoteHeadingIt.trim().slice(0, 1000));
    if (typeof aboutBodyIt === "string") sSet.run("aboutBodyIt", aboutBodyIt.trim().slice(0, 30000));
    if (typeof contactNoteIt === "string") sSet.run("contactNoteIt", contactNoteIt.trim().slice(0, 1000));
    if (aboutBody !== undefined) sSet.run("aboutBody", aboutBody || "");
    if (aboutImage !== undefined) sSet.run("aboutImage", aboutImage || "");
    if (heroCtaLabel !== undefined) sSet.run("heroCtaLabel", heroCtaLabel || "");
    if (heroCtaHref !== undefined) sSet.run("heroCtaHref", heroCtaHref || "/about");
    if (shippingTitle !== undefined) sSet.run("shippingTitle", shippingTitle || "");
    if (shippingBullet1 !== undefined) sSet.run("shippingBullet1", shippingBullet1 || "");
    if (shippingBullet2 !== undefined) sSet.run("shippingBullet2", shippingBullet2 || "");
    if (shippingBullet3 !== undefined) sSet.run("shippingBullet3", shippingBullet3 || "");
    if (shippingZones !== undefined) {
      const val = Array.isArray(shippingZones) ? JSON.stringify(shippingZones) : String(shippingZones || "[]");
      sSet.run("shippingZones", val);
    }
    if (shippingMode !== undefined) sSet.run("shippingMode", shippingMode || "simple");
    if (shippingDomesticCountry !== undefined) sSet.run("shippingDomesticCountry", shippingDomesticCountry || "IT");
    if (shippingDomesticPriceSats !== undefined) {
      const val = Math.max(0, Number(shippingDomesticPriceSats || 0));
      sSet.run("shippingDomesticPriceSats", String(val));
    }
    if (shippingContinentPrices !== undefined) {
      const val = Array.isArray(shippingContinentPrices) || typeof shippingContinentPrices === "object"
        ? JSON.stringify(shippingContinentPrices)
        : String(shippingContinentPrices || "{}");
      sSet.run("shippingContinentPrices", val);
    }
    if (shippingOverrides !== undefined) {
      const val = Array.isArray(shippingOverrides) ? JSON.stringify(shippingOverrides) : String(shippingOverrides || "[]");
      sSet.run("shippingOverrides", val);
    }
    if (commissionTitle !== undefined) sSet.run("commissionTitle", commissionTitle || "");
    if (typeof commissionTitleIt === "string") sSet.run("commissionTitleIt", commissionTitleIt.trim().slice(0, 1000));
    if (typeof commissionEyebrow === "string") sSet.run("commissionEyebrow", commissionEyebrow.trim().slice(0, 1000));
    if (typeof commissionEyebrowIt === "string") sSet.run("commissionEyebrowIt", commissionEyebrowIt.trim().slice(0, 1000));
    if (typeof commissionIntro === "string") sSet.run("commissionIntro", commissionIntro.trim().slice(0, 1000));
    if (typeof commissionIntroIt === "string") sSet.run("commissionIntroIt", commissionIntroIt.trim().slice(0, 1000));
    if (typeof commissionBodyIt === "string") sSet.run("commissionBodyIt", commissionBodyIt.trim().slice(0, 30000));
    if (typeof commissionFormButton === "string") sSet.run("commissionFormButton", commissionFormButton.trim().slice(0, 1000));
    if (typeof commissionFormButtonIt === "string") sSet.run("commissionFormButtonIt", commissionFormButtonIt.trim().slice(0, 1000));
    if (commissionBody !== undefined) sSet.run("commissionBody", commissionBody || "");
    if (commissionCtaLabel !== undefined) sSet.run("commissionCtaLabel", commissionCtaLabel || "");
    if (commissionCtaHref !== undefined) sSet.run("commissionCtaHref", commissionCtaHref || "/about");
    // NEW: Embedded Code
    if (embedCode !== undefined) sSet.run("embedCode", embedCode || "");
    if (nostrTestimonials !== undefined) {
      sSet.run("nostrTestimonials", String(nostrTestimonials || ""));
    }
    // NEW:
    if (nostrNpub !== undefined) sSet.run("nostrNpub", nostrNpub || "");
    if (nostrNip05 !== undefined) sSet.run("nostrNip05", nostrNip05 || "");

    if (validatedNip05Identities !== undefined) {
      sSet.run(
        "nostrAdditionalNip05Identities",
        JSON.stringify(validatedNip05Identities)
      );
    }
    if (nostrRelays !== undefined) {
      const val = Array.isArray(nostrRelays) ? JSON.stringify(nostrRelays) : String(nostrRelays || "");
      sSet.run("nostrRelays", val);
    }
    if (nostrBlockedPubkeys !== undefined) {
      const val = Array.isArray(nostrBlockedPubkeys) ? JSON.stringify(nostrBlockedPubkeys) : String(nostrBlockedPubkeys || "");
      sSet.run("nostrBlockedPubkeys", val);
    }
    if (nostrBlockedHashtags !== undefined) {
      const val = Array.isArray(nostrBlockedHashtags) ? JSON.stringify(nostrBlockedHashtags) : String(nostrBlockedHashtags || "");
      sSet.run("nostrBlockedHashtags", val);
    }
    if (homepageThoughtsEnabled !== undefined) {
      sSet.run("homepageThoughtsEnabled",
        homepageThoughtsEnabled === true ? "true" : "false");
    }
    if (nostrCommentsEnabled !== undefined) {
      const val = !!nostrCommentsEnabled;
      sSet.run("nostrCommentsEnabled", val ? "true" : "false");
    }
    if (lightningAddress !== undefined) sSet.run("lightningAddress", lightningAddress || "");
    // NEW: theme
    if (themeChoice !== undefined) sSet.run("themeChoice", themeChoice || "dark");
    if (themeTokens !== undefined) {
      try {
        const val = typeof themeTokens === "string" ? themeTokens : JSON.stringify(themeTokens || {});
        sSet.run("themeTokens", val);
      } catch {
        // ignore invalid JSON
      }
    }
    if (nostrDefaultHashtags !== undefined) sSet.run("nostrDefaultHashtags", nostrDefaultHashtags || DEFAULT_TEASER_HASHTAGS);

    // NEW: notification templates
    if (notifyDmTemplate_PAID !== undefined) sSet.run("notifyDmTemplate_PAID", notifyDmTemplate_PAID || "");
    if (notifyDmTemplate_PREPARATION !== undefined) sSet.run("notifyDmTemplate_PREPARATION", notifyDmTemplate_PREPARATION || "");
    if (notifyDmTemplate_SHIPPED !== undefined) sSet.run("notifyDmTemplate_SHIPPED", notifyDmTemplate_SHIPPED || "");

    if (notifyEmailSubject_PAID !== undefined) sSet.run("notifyEmailSubject_PAID", notifyEmailSubject_PAID || "");
    if (notifyEmailSubject_PREPARATION !== undefined) sSet.run("notifyEmailSubject_PREPARATION", notifyEmailSubject_PREPARATION || "");
    if (notifyEmailSubject_SHIPPED !== undefined) sSet.run("notifyEmailSubject_SHIPPED", notifyEmailSubject_SHIPPED || "");

    if (notifyEmailBody_PAID !== undefined) sSet.run("notifyEmailBody_PAID", notifyEmailBody_PAID || "");
    if (notifyEmailBody_PREPARATION !== undefined) sSet.run("notifyEmailBody_PREPARATION", notifyEmailBody_PREPARATION || "");
    if (notifyEmailBody_SHIPPED !== undefined) sSet.run("notifyEmailBody_SHIPPED", notifyEmailBody_SHIPPED || "");

    // ✨ Signature (admin)
    if (smtpSignature !== undefined) sSet.run("smtpSignature", smtpSignature || "");

    return this.getAll();
  },
};

function safeParseJSON(str, fallback) {
  try {
    const v = typeof str === "string" ? JSON.parse(str) : str;
    return Array.isArray(v) || typeof v === "object" ? v : fallback;
  } catch {
    return fallback;
  }
}
function numOrNull(v) {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function numOr(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
function toBool(v, def = false) {
  if (v === undefined || v === null) return def;
  return String(v).toLowerCase() === "true" || String(v) === "1";
}

function normalizeZoneOverridesInput(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const result = [];
  for (const item of list) {
    const id = String(item?.id || "").trim();
    if (!id || seen.has(id)) continue;
    const price = Math.max(0, Number(item?.priceSats || 0));
    result.push({ id, priceSats: price });
    seen.add(id);
  }
  return result;
}

function parseZoneOverrides(raw) {
  if (Array.isArray(raw)) return normalizeZoneOverridesInput(raw);
  const parsed = safeParseJSON(raw, []);
  return normalizeZoneOverridesInput(parsed);
}
