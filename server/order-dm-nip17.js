import { randomInt } from "node:crypto";
import { finalizeEvent, generateSecretKey, getEventHash, getPublicKey, verifyEvent } from "nostr-tools/pure";
import { v2 as nip44 } from "nostr-tools/nip44";

const PUBKEY = /^[a-f0-9]{64}$/;
const TWO_DAYS = 172800;
const validKey = key => typeof key === "string" && PUBKEY.test(key);

// The administrator controls outbound destinations. Signed recipient relay
// lists are routing hints, not permission to connect to arbitrary hosts.
export function normalizeDmRelay(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "wss:" || url.username || url.password || url.hash || url.search) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function selectDmRoute({ recipient, events = [], allowedRelays = [], discoveryComplete = false, legacyFallback = false }) {
  if (!validKey(recipient)) throw new Error("Invalid DM recipient");
  const valid = events.filter(event => {
    try {
      return event.kind === 10050 && event.pubkey === recipient &&
        Number.isSafeInteger(event.created_at) && verifyEvent(JSON.parse(JSON.stringify(event)));
    } catch { return false; }
  }).sort((a,b) => b.created_at - a.created_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const allow = new Set(allowedRelays.map(normalizeDmRelay).filter(Boolean));
  if (valid.length) {
    const advertised = valid[0].tags.filter(tag => tag[0] === "relay" && typeof tag[1] === "string")
      .map(tag => normalizeDmRelay(tag[1])).filter(Boolean);
    const relays = [...new Set(advertised)].filter(url => allow.has(url));
    return relays.length ? { protocol: "nip17", relays } : { protocol: "blocked", reason: "no-approved-inbox" };
  }
  // An outage, timeout or unverifiable relay list must not cause a privacy downgrade.
  if (!discoveryComplete || events.length) return { protocol: "blocked", reason: "discovery-inconclusive" };
  return legacyFallback ? { protocol: "nip04" } : { protocol: "blocked", reason: "no-inbox" };
}

function encryptFor(value, secret, publicKey) {
  return nip44.encrypt(JSON.stringify(value), nip44.utils.getConversationKey(secret, publicKey));
}

function wrapRumor(rumor, senderSecret, recipient, now) {
  const seal = finalizeEvent({
    kind: 13,
    created_at: now - randomInt(0, TWO_DAYS + 1),
    tags: [],
    content: encryptFor(rumor, senderSecret, recipient)
  }, senderSecret);
  const ephemeral = generateSecretKey();
  try {
    return finalizeEvent({
      kind: 1059,
      created_at: now - randomInt(0, TWO_DAYS + 1),
      tags: [["p", recipient]],
      content: encryptFor(seal, ephemeral, recipient)
    }, ephemeral);
  } finally {
    ephemeral.fill(0);
  }
}

// A single unsigned rumor is sealed and gift-wrapped independently for
// each participant, including the shop. Never publish rumor or seal directly.
export function buildOrderGiftWraps({ senderSecret, recipient, message, now = Math.floor(Date.now()/1000) }) {
  if (!validKey(recipient) || typeof message !== "string" || !message.trim() ||
      !Number.isSafeInteger(now) || now < TWO_DAYS) throw new Error("Invalid DM input");
  const sender = getPublicKey(senderSecret);
  const unsigned = { kind: 14, pubkey: sender, created_at: now, tags: [["p", recipient]], content: message };
  const rumor = { ...unsigned, id: getEventHash(unsigned) };
  return [...new Set([recipient, sender])].map(to => ({
    recipient: to,
    event: wrapRumor(rumor, senderSecret, to, now)
  }));
}
