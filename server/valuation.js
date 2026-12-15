import { createHash, randomUUID } from "node:crypto";
import { currencies, steps, changed, decimal, manual, minor, convert, suggestion, equivalent } from "../client/src/admin/valuationMath.js";
import { privateEndpoint, quote } from "./price-feed.js";
import {shippingValuation} from "./shipping-valuation.js";

export const defaults = { enabled:false, mode:"fixed", currency:"EUR", artist:false, coefficient:"6",
  minutes:15, hours:24, threshold:"5", maxHours:48, step:1000, source:"mempool" };
const modes = ["fixed","dynamic","hybrid"];
const hash = v => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const eligible = p => p && p.artworkStatus === "for_sale" && !p.hidden && p.available &&
  (p.quantityAvailable == null || p.quantityAvailable > 0);
const requireValue = (ok, code = "INVALID") => { if (!ok) throw Error(code); };
const HOUR = 3600000;
const fresh = (q,c,now) => !!q && q.time <= now + 60000 && now - q.time <= c.maxHours * HOUR;
function settings(raw) {
  const c = Object.fromEntries(Object.keys(defaults).map(k => [k,raw?.[k]]));
  requireValue(typeof c.enabled === "boolean" && typeof c.artist === "boolean" &&
    modes.includes(c.mode) && currencies.includes(c.currency) && steps.includes(c.step) &&
    (c.source === "mempool" || (c.source === "self" && privateEndpoint())));
  for (const [n, min, max] of [[c.minutes,5,1440],[c.hours,1,720],[c.maxHours,1,720]])
    requireValue(Number.isSafeInteger(n) && n >= min && n <= max);
  requireValue(c.minutes <= c.maxHours * 60 && decimal(c.threshold,2) <= 3000n);
  decimal(c.coefficient);
  return c;
}

export function valuation(db, {clock = Date.now, fetchRate = quote, studio = false} = {}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS valuation_state (name TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS valuation_rules (
      id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS valuation_backups (id TEXT PRIMARY KEY, created INTEGER NOT NULL, data TEXT NOT NULL);
  `);
  const state = key => JSON.parse(db.prepare("SELECT data FROM valuation_state WHERE name=?").get(key)?.data || "null");
  const write = (key,data) => db.prepare("INSERT OR REPLACE INTO valuation_state VALUES(?,?)").run(key, JSON.stringify(data));
  const cfg = () => state("config") || defaults;
  const cache = () => state("cache") || {};
  const rule = id => JSON.parse(db.prepare("SELECT data FROM valuation_rules WHERE id=?").get(id)?.data || "null");
  const store = (id,r) => r ? db.prepare("INSERT OR REPLACE INTO valuation_rules VALUES(?,?)").run(id,JSON.stringify(r))
    : db.prepare("DELETE FROM valuation_rules WHERE id=?").run(id);
  const columns = "id,title,widthCm,heightCm,priceSats,available,hidden,artworkStatus,quantityAvailable";
  const product = id => db.prepare("SELECT "+columns+" FROM products WHERE id=?").get(id);
  const token = id => hash([product(id),rule(id)]);
  const update = db.prepare("UPDATE products SET priceSats=? WHERE id=?");
  const auto = db.prepare("SELECT id FROM valuation_rules WHERE json_extract(data,'$.mode') != 'fixed'");
  const shipping = shippingValuation(db,{clock,cfg,cache,fresh});
  const needsFeed = c => c.enabled || c.artist || (shipping.enabled()&&shipping.usesShared());
  const snapshot = () => {
    const c = cfg(), {latest,warning} = cache();
    return { config:c, revision:hash(c), latest, warning, studio, stale:needsFeed(c) && !fresh(latest,c,clock()),
      self:!!privateEndpoint(), kraken:process.env.PRICING_KRAKEN_AUTHORIZED === "true" };
  };
  const detail = id => ({...snapshot(), rule:rule(id), token:token(id)});
  const configure = db.transaction(({config,revision}) => {
    const before = cfg(), c = settings(config);
    requireValue(hash(before) === revision, "CONFLICT");
    if (c.currency !== before.currency || !c.enabled) requireValue(!auto.get(), "ACTIVE");
    if (c.currency !== before.currency) requireValue(!shipping.active()||!shipping.inheritsCurrency(), "ACTIVE");
    if (c.source !== before.source || c.currency !== before.currency) write("cache",{});
    write("config",c);
  });
  function calculate(r,q,c) {
    const sats = convert(r.amount,q.rate,c.currency,c.step);
    return r.mode === "hybrid" ? Math.max(manual(r.base),sats) : sats;
  }
  function apply(id,r,q,c) {
    const price = calculate(r,q,c);
    update.run(price,id);
    store(id,{...r, applied:q, updated:clock(), step:c.step});
    return price;
  }
  // Run inside the same SQLite transaction as the product and its images.
  function edit(id, body, save) {
    const c = cfg(), input = body.valuation, prior = id && rule(id);
    if (id && !product(id)) return null;
    if (body.priceSats !== undefined) manual(body.priceSats);
    if (input === undefined) {
      if (prior && prior.mode !== "fixed" && body.priceSats !== undefined)
        requireValue(Number(body.priceSats) === product(id).priceSats, "CONFLICT");
      return save();
    }
    requireValue(input && modes.includes(input.mode));
    requireValue(input.revision === hash(c) && (!id || token(id) === input.token), "CONFLICT");
    const priorPrice = id && product(id).priceSats;
    const result = save();
    const override = c.artist ? input.override ?? "" : prior?.override || "";
    if (c.artist) {
      for (const n of [body.widthCm,body.heightCm]) if (n != null) decimal(n,4,true);
    }
    if (override !== "") decimal(override);
    const key = result.id;
    if (input.mode === "fixed") {
      store(key,override ? {mode:"fixed",override} : null);
      return result;
    }
    requireValue(c.enabled);
    const base = input.mode === "hybrid" ? manual(input.base) : null;
    minor(input.amount,c.currency);
    const fields = {mode:input.mode, amount:input.amount, base, override};
    const unchanged = prior && ["mode","amount","base"].every(k => prior[k] === fields[k]);
    if (unchanged && !input.reprice) {
      requireValue(result.priceSats === priorPrice, "CONFLICT");
      if (prior.override !== override) store(key,{...prior,override,version:randomUUID()});
      return result;
    }
    const q = cache().latest;
    requireValue(eligible(result) && fresh(q,c,clock()), "STALE");
    requireValue(q.rate === input.rate && calculate(fields,q,c) === result.priceSats,"CONFLICT");
    apply(key,{...fields,version:randomUUID()},q,c);
    return result;
  }

  const accept = db.transaction((q,c) => {
    if (hash(cfg()) !== hash(c)) return;
    const now = clock();
    for (const {id} of auto.all()) {
      const r = rule(id);
      const p = product(id);
      if (!eligible(p)) continue;
      // Never leave a hybrid below its minimum at a validated observation.
      if ((r.mode === "hybrid" && calculate(r,q,c) > p.priceSats) ||
          now - r.updated >= c.hours * HOUR || r.step !== c.step ||
          changed(q.rate,r.applied.rate,c.threshold)) apply(id,r,q,c);
    }
    shipping.reprice(q,c);
    write("cache",{latest:q, checked:now, warning:q.source === "kraken" ? "FALLBACK" : ""});
  });
  let pending;
  const getRate=(c,previous)=>studio ? Promise.resolve({source:"studio",time:clock(),rate:String({EUR:78000,USD:82000,CHF:74000,GBP:65000,CAD:113000,AUD:127000,JPY:12000000}[c.currency])}) : fetchRate(c,previous);
  async function refresh() {
    const c = cfg(), old = cache();
    if (!needsFeed(c) || (old.checked && clock() >= old.checked && clock() - old.checked < c.minutes * 60000)) return;
    try {
      const q = await getRate(c,old.latest);
      accept.immediate(q,c);
    } catch {
      if (hash(cfg()) === hash(c)) write("cache",{...old,checked:clock(),warning:"FEED"});
    }
  }
  function tick() {
    if (!pending) pending = Promise.all([refresh(),shipping.tickOwn(getRate)]).finally(() => { pending = null; });
    return pending;
  }
  function guard(items) {
    const c = cfg(), latest = cache().latest;
    for (const item of items) {
      const p = product(item.productId);
      if (!eligible(p)) throw Error("Item not available");
      if (p.quantityAvailable != null && (item.qty ?? 1) > p.quantityAvailable)
        throw Error("Quantity not available");
      const r = rule(p.id);
      const dynamic = r && r.mode !== "fixed";
      if (dynamic && (!c.enabled || !fresh(latest,c,clock()) ||
          (r.mode === "hybrid" && calculate(r,latest,c) > p.priceSats) ||
          changed(latest.rate,r.applied.rate,c.threshold))) throw Error("PRICE_UNAVAILABLE");
      if ((dynamic || item.expectedPriceSats !== undefined) && item.expectedPriceSats !== p.priceSats)
        throw Error("PRICE_CHANGED");
    }
  }

  function catalog() {
    const c = cfg(), q = cache().latest;
    const products = db.prepare("SELECT "+columns+" FROM products ORDER BY displayOrder,id").all();
    const rows = [];
    for (const p of products.filter(eligible)) {
      const r = rule(p.id);
      let suggested = null, current = null;
      try { if (c.artist) suggested = suggestion(p.widthCm,p.heightCm,r?.override || c.coefficient,c.currency); } catch {}
      try { if (q) current = equivalent(p.priceSats,q.rate,c.currency); } catch {}
      rows.push({id:p.id,title:p.title,widthCm:p.widthCm,heightCm:p.heightCm,
        priceSats:p.priceSats,suggested,current,mode:r?.mode || "fixed",
        amount:r?.mode && r.mode !== "fixed" ? r.amount : null,
        base:r?.mode === "hybrid" ? r.base : null,token:token(p.id)});
    }
    const backups = db.prepare("SELECT id,created,json_array_length(data) AS count FROM valuation_backups ORDER BY created DESC").all();
    // Keep the original fixed-only rows for compatibility; the Admin uses allRows.
    return {...snapshot(),rows:rows.filter(r=>r.mode==="fixed"),allRows:rows,backups,active:auto.all().length};
  }
  const batch = db.transaction(({rows,mode,revision,rate,confirm,operation="convert"}) => {
    const c = cfg(), q = cache().latest;
    requireValue(confirm === true && Array.isArray(rows) && rows.length && rows.length <= 500 &&
      new Set(rows.map(x => x.id)).size === rows.length && ["dynamic","hybrid"].includes(mode) &&
      ["convert","manage","rate"].includes(operation));
    requireValue(c.enabled && fresh(q,c,clock()),"STALE");
    requireValue(hash(c) === revision && q.rate === rate,"CONFLICT");
    const version = randomUUID();
    const backup = rows.map(row => {
      const p = product(row.id), r = rule(row.id);
      const indexed = !!r && r.mode !== "fixed";
      requireValue(eligible(p) && token(row.id) === row.token,"CONFLICT");
      requireValue(operation !== "convert" || !indexed,"CONFLICT");
      // A quote-only update may never convert fixed items or change approved fiat.
      if (operation === "rate") requireValue(indexed && row.amount === r.amount,"CONFLICT");
      const nextMode = indexed ? r.mode : mode;
      const next = {mode:nextMode,amount:operation === "rate" ? r.amount : row.amount,
        override:r?.override || "",base:nextMode === "hybrid" ? (indexed ? r.base : p.priceSats) : null,version};
      requireValue(calculate(next,q,c) === row.priceSats,"CONFLICT");
      return {id:p.id,price:p.priceSats,rule:r,next};
    });
    db.prepare("INSERT INTO valuation_backups VALUES(?,?,?)").run(version,clock(),JSON.stringify(backup));
    for (const b of backup) apply(b.id,b.next,q,c);
    return version;
  });
  const undo = db.transaction(({id,confirm}) => {
    const row = db.prepare("SELECT data FROM valuation_backups WHERE id=?").get(id);
    requireValue(confirm === true && row);
    for (const b of JSON.parse(row.data)) {
      requireValue(eligible(product(b.id)) && rule(b.id)?.version === id, "CONFLICT");
      update.run(b.price,b.id);
      store(b.id,b.rule);
    }
    db.prepare("DELETE FROM valuation_backups WHERE id=?").run(id);
  });
  const automatic = id => { const r = rule(id); return !!r && r.mode !== "fixed"; };
  return {automatic,snapshot,detail,configure:configure.immediate,tick,guard,edit,catalog,batch:batch.immediate,undo:undo.immediate,shipping,shippingQuote:currency=>shipping.getQuote(currency,getRate)};
}

export function registerValuation(app, admin, pricing, run) {
  const path = "/api/admin/valuation";
  const wrap = fn => async (req,res) => {
    res.set("Cache-Control","private, no-store");
    try { res.json(await fn(req)); }
    catch (e) { pricingError(e,res); }
  };
  app.get(path,admin,wrap(req => req.query.catalog === "1" ? pricing.catalog() : pricing.snapshot()));
  app.put(path,admin,wrap(async req => {
    pricing.configure(req.body);
    if (run) await pricing.tick();
    return pricing.catalog();
  }));
  app.post(path+"/convert",admin,wrap(req => { pricing.batch(req.body); return pricing.catalog(); }));
  app.post(path+"/restore",admin,wrap(req => { pricing.undo(req.body); return pricing.catalog(); }));
  app.get(path+"/shipping",admin,wrap(()=>pricing.shipping.snapshot()));
  app.get(path+"/shipping/preset",admin,wrap(async req=>{const unit=req.query.unit;if(run&&(unit?unit!=="sats":pricing.shipping.enabled()))await pricing.shippingQuote(unit);return pricing.shipping.preset(unit);}));
  app.put(path+"/shipping/preset",admin,wrap(async req=>{pricing.shipping.savePreset(req.body);if(run)await pricing.tick();return pricing.shipping.preset();}));
  app.post(path+"/shipping/preset/restore",admin,wrap(async req=>{pricing.shipping.restorePreset(req.body);if(run)await pricing.tick();return pricing.shipping.preset();}));
  app.put(path+"/shipping",admin,wrap(async req=>{pricing.shipping.configure(req.body);if(run)await pricing.tick();return pricing.shipping.snapshot();}));
  app.post(path+"/shipping/convert",admin,wrap(req=>{pricing.shipping.batch(req.body);return pricing.shipping.snapshot();}));
  app.post(path+"/shipping/restore",admin,wrap(req=>{pricing.shipping.restore(req.body);return pricing.shipping.snapshot();}));
  if (run) {
    const poll = () => pricing.tick().catch(() => console.warn("Pricing refresh failed"));
    poll();
    setInterval(poll,60000).unref();
  }
}
export function pricingError(e,res) {
  const code = ["CONFLICT","ACTIVE","STALE"].includes(e.message) ? e.message : "INVALID";
  return res.status(code === "INVALID" ? 400 : 409).json({error:code});
}
