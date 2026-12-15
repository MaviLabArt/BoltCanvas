// Local development only. No production environment, checkout, notifications or relay access.
import { studioTestimonials } from "../client/src/nostr/studioTestimonials.js";
import {CONTINENT_GROUPS} from "../client/src/constants/continents.js";
import assert from "node:assert/strict";
import { randomBytes, randomInt } from "node:crypto";
import { once } from "node:events";
import { lstatSync, mkdirSync, readFileSync, realpathSync, } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

process.umask(0o077);
for (const key of Object.keys(process.env)) {
  if (!["HOME", "PATH", "TMPDIR", "LANG"].includes(key)) delete process.env[key];
}
const work = realpathSync(join(import.meta.dirname, ".."));
const client = join(work, "client");
const host = "127.0.0.1";
const origin = "http://127.0.0.1:8080";
const dir = join(realpathSync(homedir()), "Library", "Application Support", "Bancarella", "Studio-Unified-20261214");
const file = join(dir, "shop-studio.sqlite");
const pin = String(randomInt(10000000, 100000000));
Object.assign(process.env, {
  NODE_ENV: "test", STUDIO_PRICING:"true", PREVIEW_MODE: "false", VITE_PREVIEW_MODE: "true",
  DB_FILE: file, DOTENV_CONFIG_PATH: "/dev/null", ADMIN_LANG: "it",
  ADMIN_PIN: pin, SESSION_SECRET: randomBytes(32).toString("hex"),
  CORS_ORIGIN: origin, ENABLE_WEBHOOKS: "false", SMTP_ENABLED: "false",
  ONCHAIN_ENABLED: "false", LIGHTNING_PAYMENT_PROVIDER: "lnurl",
  LNURL_LIGHTNING_ADDRESS: "studio@example.invalid"
});

const {studioRelay}=await import("./studio-relay.mjs");
try { await studioRelay(); } catch { throw Error("Studio relay self-test failed"); }
console.log("Studio · NIP-17 + NIP-04 · loopback · decifratura OK");
// Reserve the only listening socket before opening SQLite.
let handler;
const http = createServer((req, res) => {
  if (!handler) return res.writeHead(503).end();
  handler(req, res);
});
http.listen(8080, host);
await once(http, "listening");
mkdirSync(dir, { recursive: true, mode: 0o700 });
assert.equal(realpathSync(dir), dir);
const stat = path => lstatSync(path, { throwIfNoEntry: false });
const existing = stat(file);
if (existing) {
  assert(existing.isFile() && existing.nlink === 1);
  const { default: Database } = await import("better-sqlite3");
  const source = new Database(file, { readonly: true });
  const backup = join(dir, "before-start-" + Date.now() + ".sqlite");
  assert(!stat(backup));
  await source.backup(backup);
  source.close();
  const copy = new Database(backup, { readonly: true });
  assert.equal(copy.pragma("integrity_check", { simple: true }), "ok");
  copy.close();
}

const { Products, Settings, Zoom } = await import("./db.js");
if (!existing) {
  const { default: sharp } = await import("sharp");
  const samples = [
    ["01", 100, 40, "for_sale", "#29495a", "#e7b77a"],
    ["02", 50, 50, "for_sale", "#a24f36", "#ead2b1"],
    ["03", 40, 60, "for_sale", "#466558", "#d9c890"],
    ["04", 60, 60, "sold", "#4b536b", "#dd9e75"],
    ["05", 35, 55, "gifted", "#784538", "#e9c776"],
    ["06", 90, 40, "personal_collection", "#365366", "#b8c5bb"],
    ["07", 50, 50, "unclassified", "#695674", "#ded4c8"],
    ["08", 50, 50, "hidden", "#554b41", "#c5bdab"]
  ];
  const ids = [];
  for (const [number, width, height, status, ink, light] of samples) {
    const x = 20 + Number(number) * 7;
    const scale = number === "03" ? 60 : 16;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}"
      viewBox="0 0 100 100" preserveAspectRatio="none">
      <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${ink}"/>
      <stop offset=".68" stop-color="${light}"/></linearGradient></defs>
      <rect width="100" height="100" fill="url(#sky)"/>
      <ellipse cx="${x}" cy="48" rx="${10*height/width}" ry="10" fill="#fff1d2"/>
      <path d="M0 56 Q24 49 50 62 T100 56 V100 H0Z" fill="${ink}" opacity=".57"/>
      <path d="M0 75 Q50 ${x} 100 69 V100 H0Z" fill="${ink}"/>
      <path d="M0 82 L100 74 V100 H0Z" fill="#16292c" opacity=".7"/>
      </svg>`;
    const image = await sharp(Buffer.from(svg)).webp({ quality: 90 }).toBuffer();
    const token = number === "03" ? await Zoom.stageSample(image) : "data:image/webp;base64," + image.toString("base64");
    const product = Zoom.settle(() => Products.create({
      title: "Demo " + number, description: "Immagine di prova · Sample image",
      widthCm: width, heightCm: height, priceSats: Number(number) * 10000,
      images: [token],
      artworkStatus: status === "hidden" ? "for_sale" : status
    }));
    if (status === "hidden") Products.update(product.id, { hidden: true });
    ids.push(product.id);
  }
  Settings.setAll({
    storeName: "IsolabellArt · Demo", logo: "data:image/webp;base64," +
      readFileSync(join(work, "client/public/bancarella/isolabellart-logo.webp")).toString("base64"),
    heroEyebrow: "Local preview · Sample catalogue", heroEyebrowIt: "Anteprima locale · Catalogo di prova",
    contactNote: "Demo · No real orders", contactNoteIt: "Demo · Nessun ordine reale",
    shippingZones:[{id:"domestic",name:"Italia",countries:["IT"],priceSats:25000},...CONTINENT_GROUPS.map((g,i)=>({id:"ct-"+g.key,name:g.label,countries:g.countries,priceSats:35000+i*5000})),{id:"all",name:"Worldwide",countries:["ALL"],priceSats:65000}],
    featuredProductId: ids[1], featuredProductId2: ids[2], homepageThoughtsEnabled: false
  });
}

// Test mode suppresses the application's listener and background payment jobs.
// Expose only selected routes, retaining Express authentication and session checks.
const { app } = await import("./index.js");
const {requireAdmin} = await import("./middleware.js");
let relayCheck;
app.locals.studioRelay = true;
app.post("/api/admin/studio-relay",requireAdmin,async (_req,res)=>{
  if(relayCheck) return res.sendStatus(429);
  try {
    relayCheck=studioRelay();
    await relayCheck;
    res.set("Cache-Control","no-store").json({verified:true});
  } catch { res.sendStatus(503); }
  finally { relayCheck=null; }
});
const routes = new Map([
  ["GET", /^\/api\/(?:health|public\/store-logo|products\/[\w-]+\/zoom\/\d+\/[a-f0-9-]+\/\d+\/\d+\/\d+|products(?:\/[\w-]+(?:\/(?:image|thumb)\/\d+(?:\.\w+)?)?)?|admin\/(?:valuation(?:\/shipping(?:\/preset)?)?|config|me|overview|settings|orders|products(?:\/[\w-]+)?))$/],
  ["POST", /^\/api\/admin\/(?:valuation\/(?:convert|restore|shipping\/(?:convert|restore|preset\/restore))|studio-relay|artwork|login|logout|products(?:\/reorder)?)$/],
  ["PUT", /^\/api\/admin\/(?:valuation(?:\/shipping(?:\/preset)?)?|settings|products\/[\w-]+(?:\/nostr\/teaser)?)$/],
  ["DELETE", /^\/api\/admin\/products\/[\w-]+$/]
]);
const resolve = createRequire(join(client, "package.json")).resolve;
const vite = await import(pathToFileURL(resolve("vite")));
const dev = await vite.createServer({
  root: client, envDir: false,
  server: {
    middlewareMode: true, hmr: true, ws: { server: http, clientPort: 8080 },
    cors: false, fs: { strict: true, allow: [client] }
  }
});
handler = (req, res) => {
  const reject = () => res.writeHead(403, { "Content-Type": "application/json" })
    .end('{"error":"Disabled in local studio"}');
  const read = req.method === "GET" || req.method === "HEAD";
  // Allow external links to the two landing pages, never cross-site API access.
  const landing = req.method === "GET" && ["/", "/admin", "/admin/"].includes(req.url.split("?")[0])
    && req.headers["sec-fetch-mode"] === "navigate" && req.headers["sec-fetch-dest"] === "document";
  if (req.headers.host !== "127.0.0.1:8080" ||
      ((!read || req.headers.origin !== undefined) && req.headers.origin !== origin) ||
      (req.headers["sec-fetch-site"] === "cross-site" && !landing)) return reject();
  res.setHeader("Content-Security-Policy",
    "connect-src 'self' ws://127.0.0.1:8080; frame-src 'self'; frame-ancestors " + (req.url === "/?atelierPreview=1" ? "'self'" : "'none'") + "; form-action 'self'; base-uri 'self'; object-src 'none'");
  const path = req.url.split("?")[0];
  if (!path.startsWith("/api/")) return read ? dev.middlewares(req, res) : reject();
  const json = data => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(data));
  if (read && path === "/api/public-settings") {
    return json({ ...Settings.getPublic(), studioLocal: true, nostrShopPubkey: "", nostrCommentsEnabled: false,
      nostrCommentsReadOnly: true });
  }
  if (read && path === "/api/public/nostr-testimonials") {
    res.setHeader("Cache-Control", "no-store");
    return json({ testimonials: studioTestimonials(Settings.getAll().nostrTestimonials).testimonials });
  }
  if (read && path === "/api/public/preview-comments-settings") return json({ enabled: false });
  if (!routes.get(req.method)?.test(path)) return reject();
  for (const key of Object.keys(req.headers)) {
    if (key.startsWith("x-forwarded-")) delete req.headers[key];
  }
  app(req, res);
};
console.log("Bancarella Studio · solo dati di prova · Ctrl+C per uscire");
console.log(origin, origin + "/admin", "PIN:", pin);
