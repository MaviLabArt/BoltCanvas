import { describe, expect, it } from "vitest";
import { finalizeEvent, generateSecretKey, getEventHash, getPublicKey, verifyEvent } from "nostr-tools/pure";
import { v2 as nip44 } from "nostr-tools/nip44";
import { buildOrderGiftWraps, selectDmRoute, normalizeDmRelay } from "../order-dm-nip17.js";

const senderSecret = generateSecretKey();
const buyerSecret = generateSecretKey();
const sender = getPublicKey(senderSecret);
const buyer = getPublicKey(buyerSecret);
const now = 1780000000;
const allowedRelays = ["wss://inbox.example", "wss://other.example"];
const list = (urls, created_at = now, secret = buyerSecret) => finalizeEvent({
  kind: 10050, created_at, tags: urls.map(url => ["relay", url]), content: ""
}, secret);
const route = (events, options = {}) => selectDmRoute({ recipient: buyer, allowedRelays, events, discoveryComplete: true, ...options });

function decrypt(event, secret) {
  return JSON.parse(nip44.decrypt(event.content, nip44.utils.getConversationKey(secret, event.pubkey)));
}

describe("NIP-17 order gift wraps", () => {
  it("uses one unsigned kind 14 rumor in separately signed, encrypted kind 13 and 1059 events", () => {
    const message = "Synthetic order PAID";
    const wraps = buildOrderGiftWraps({ senderSecret, recipient: buyer, message, now });
    expect(wraps.map(w => w.recipient)).toEqual([buyer, sender]);
    const rumors = wraps.map(({ recipient, event }) => {
      const secret = recipient === buyer ? buyerSecret : senderSecret;
      expect(event.kind).toBe(1059);
      expect(event.tags).toEqual([["p", recipient]]);
      expect(event.pubkey).not.toBe(sender);
      expect(event.pubkey).not.toBe(buyer);
      expect(verifyEvent(event)).toBe(true);
      expect(event.created_at).toBeGreaterThanOrEqual(now - 172800);
      expect(event.created_at).toBeLessThanOrEqual(now);
      expect(event.content).not.toContain(message);
      const seal = decrypt(event, secret);
      expect(seal.kind).toBe(13);
      expect(seal.pubkey).toBe(sender);
      expect(seal.tags).toEqual([]);
      expect(verifyEvent(seal)).toBe(true);
      expect(seal.created_at).toBeGreaterThanOrEqual(now - 172800);
      expect(seal.created_at).toBeLessThanOrEqual(now);
      const rumor = decrypt(seal, secret);
      expect(rumor.kind).toBe(14);
      expect(rumor.pubkey).toBe(sender);
      expect(rumor.created_at).toBe(now);
      expect(rumor.tags).toEqual([["p", buyer]]);
      expect(rumor.content).toBe(message);
      expect(rumor.sig).toBeUndefined();
      expect(rumor.id).toBe(getEventHash(rumor));
      return rumor;
    });
    expect(rumors[0]).toEqual(rumors[1]);
    expect(wraps[0].event.pubkey).not.toBe(wraps[1].event.pubkey);
    expect(() => decrypt(wraps[0].event, generateSecretKey())).toThrow();
  });

  it("makes only one copy when buyer and shop have the same key", () => {
    expect(buildOrderGiftWraps({ senderSecret, recipient: sender, message: "Self test", now })).toHaveLength(1);
  });

  it("rejects malformed inputs", () => {
    expect(() => buildOrderGiftWraps({ senderSecret, recipient: "invalid", message: "test", now })).toThrow();
  });
});

describe("NIP-17 relay routing policy", () => {
  it("uses only the most recent signed inbox and operator-approved WSS relays", () => {
    expect(route([list(["wss://other.example"], now-1), list(["wss://inbox.example", "wss://inbox.example/", "wss://evil.example"])])).toEqual({
      protocol: "nip17", relays: ["wss://inbox.example/"]
    });
  });
  it("does not downgrade when a valid list has no allowed inbox", () => {
    expect(route([list(["wss://evil.example"])], { legacyFallback: true })).toEqual({protocol:"blocked",reason:"no-approved-inbox"});
    expect(route([list([])], { legacyFallback: true }).protocol).toBe("blocked");
  });
  it("rejects forged or wrong-author lists", () => {
    const wrong = list(["wss://inbox.example"], now, senderSecret);
    const tampered = {...list(["wss://inbox.example"]), tags:[["relay","wss://other.example"]]};
    expect(route([wrong,tampered], { legacyFallback:true }).protocol).toBe("blocked");
  });
  it("permits explicitly enabled legacy fallback only on a completed empty discovery", () => {
    expect(route([]).protocol).toBe("blocked");
    expect(route([], { discoveryComplete:false, legacyFallback:true }).protocol).toBe("blocked");
    expect(route([], { legacyFallback:true })).toEqual({protocol:"nip04"});
  });
  it("rejects insecure or ambiguous relay URLs", () => {
    for (const url of ["ws://inbox.example","wss://user@inbox.example","wss://inbox.example/#fragment","wss://inbox.example/?token=secret"]) {
      expect(normalizeDmRelay(url)).toBeNull();
    }
  });
});
