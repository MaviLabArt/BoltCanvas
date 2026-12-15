import https from "node:https";
import { isIPv4 } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { changed, currencies, decimal } from "../client/src/admin/valuationMath.js";

// The browser selects a named source only. A self-hosted origin requires an
// operator-approved hostname AND pinned IPv4. TLS still verifies the hostname.
export function privateEndpoint(env = process.env) {
  const host = env.PRICING_MEMPOOL_HOST || "";
  const ip = env.PRICING_MEMPOOL_IPV4 || "";
  if (!/^(?=.{1,253}$)(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}$/.test(host) ||
      !isIPv4(ip) || /^(0|127|169\.254)\./.test(ip) || Number(ip.split(".")[0]) >= 224) return null;
  return { hostname:host, path:"/api/v1/prices", family:4,
    lookup:(_name, _opts, done) => done(null, ip, 4) };
}

export function readJson(options) {
  return new Promise((resolve,reject) => {
    // Public feeds can use the operator’s Node proxy. A pinned lookup must never be proxied.
    const req = https.get({ ...options, agent:options.lookup ? false : https.globalAgent, signal:AbortSignal.timeout(7000),
      headers:{Accept:"application/json"} }, res => {
      res.on("error",reject);
      if (res.statusCode !== 200 || !/^application\/json\b/i.test(res.headers["content-type"] || "")) {
        res.destroy();
        return reject(Error(res.statusCode === 429 ? "LIMIT" : "FEED"));
      }
      let data = "";
      res.setEncoding("utf8");
      res.on("data", chunk => {
        data += chunk;
        if (data.length > 16384) res.destroy(Error("SIZE"));
      });
      res.on("end", () => {
        try { resolve(JSON.parse(data)); } catch { reject(Error("FORMAT")); }
      });
    });
    req.on("error",reject);
  });
}

export function checkQuote(q, previous, now, cfg) {
  const scale = cfg.currency === "JPY" ? 100 : 1;
  if (!Number.isSafeInteger(q.time) || q.time > now + 60000 ||
      now - q.time > Math.min(3600000, cfg.maxHours * 3600000) ||
      !currencies.includes(cfg.currency) || decimal(q.rate,8) < decimal(1000 * scale,8) ||
      decimal(q.rate,8) > decimal(1000000 * scale,8) ||
      (previous && (q.time < previous.time || changed(q.rate, previous.rate, 30) ||
        (q.time === previous.time && decimal(q.rate,8) !== decimal(previous.rate,8))))) throw Error("QUOTE");
  return q;
}

export async function quote(cfg, previous, {get = readJson, wait = sleep, clock = Date.now, env = process.env} = {}) {
  const primary = cfg.source === "self" ? privateEndpoint(env) :
    { hostname:"mempool.space",path:"/api/v1/prices" };
  const feeds = primary ? [async () => {
    const data = await get(primary);
    if (!Number.isSafeInteger(data.time) || typeof data[cfg.currency] !== "number") throw Error("FORMAT");
    return { source:cfg.source, rate:String(data[cfg.currency]), time:data.time * 1000 };
  }] : [];
  if (env.PRICING_KRAKEN_AUTHORIZED === "true" && currencies.includes(cfg.currency)) feeds.push(async () => {
    const pair = ["CHF","AUD"].includes(cfg.currency) ? "XBT"+cfg.currency : "XXBTZ"+cfg.currency;
    const data = await get({hostname:"api.kraken.com",path:"/0/public/Trades?pair=XBT"+cfg.currency+"&count=1"});
    const trade = data.result?.[pair]?.at(-1);
    if (!trade || data.error?.length || typeof trade[2] !== "number") throw Error("FORMAT");
    return { source:"kraken", rate:trade[0], time:Math.floor(trade[2] * 1000) };
  });
  for (const read of feeds) {
    for (const delay of [0, 1000, 3000]) {
      if (delay) await wait(delay);
      try { return checkQuote(await read(), previous, clock(), cfg); }
      catch (e) { if (["LIMIT","QUOTE","FORMAT"].includes(e.message)) break; }
    }
  }
  throw Error("FEED_UNAVAILABLE");
}
