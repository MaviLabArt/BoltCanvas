import { nip19 } from "nostr-tools";

export function normalizeNip05Username(value) {
  const name = String(value ?? "")
    .split("@")[0]
    .trim()
    .toLowerCase();

  return /^[a-z0-9._-]{1,64}$/.test(name) ? name : "";
}

export function normalizeNip05Pubkey(value) {
  const key = String(value ?? "").trim();

  if (/^[a-f0-9]{64}$/i.test(key)) {
    return key.toLowerCase();
  }

  try {
    const decoded = nip19.decode(key);
    if (
      decoded.type === "npub" &&
      typeof decoded.data === "string" &&
      /^[a-f0-9]{64}$/i.test(decoded.data)
    ) {
      return decoded.data.toLowerCase();
    }
  } catch {}

  return "";
}

export function parseNip05Identities(value) {
  if (Array.isArray(value)) return value;

  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function validateNip05Identities(
  identities,
  primaryName,
  primaryKey
) {
  const fail = (message) => {
    const error = new Error(message);
    error.code = "INVALID_NIP05_IDENTITIES";
    throw error;
  };

  if (!Array.isArray(identities)) {
    fail("NIP-05 identities must be an array");
  }

  if (identities.length > 25) {
    fail("Maximum 25 additional NIP-05 identities");
  }

  const names = new Set();
  const keys = new Set();

  const mainName = normalizeNip05Username(primaryName);
  const mainKey = normalizeNip05Pubkey(primaryKey);

  if (mainName) names.add(mainName);
  if (mainKey) keys.add(mainKey);

  return identities.map((entry) => {
    const name = normalizeNip05Username(
      entry?.name ?? entry?.username ?? entry?.nip05
    );

    const npub = String(
      entry?.npub ?? entry?.pubkey ?? entry?.publicKey ?? ""
    ).trim();

    const hex = normalizeNip05Pubkey(npub);

    if (!name || !hex) {
      fail("Invalid NIP-05 username or public key");
    }

    if (names.has(name)) {
      fail("Duplicate NIP-05 username: " + name);
    }

    if (keys.has(hex)) {
      fail("Duplicate NIP-05 public key");
    }

    names.add(name);
    keys.add(hex);

    return entry.showOnAbout === true ? { name, npub, showOnAbout: true } : { name, npub };
  });
}

export async function buildNip05Response({
  settings,
  requestedName,
  resolvePubkey,
  relays = []
}) {
  const primary = {
    name: normalizeNip05Username(settings.nostrNip05),
    npub: settings.nostrNpub
  };

  const requested = String(requestedName ?? "")
    .trim()
    .toLowerCase();

  const identities = [
    primary,
    ...parseNip05Identities(
      settings.nostrAdditionalNip05Identities
    )
  ];

  const identity = requested
    ? identities.find(
        (entry) =>
          normalizeNip05Username(entry?.name) === requested
      )
    : primary;

  const name = normalizeNip05Username(identity?.name);

  if (!name) return { names: {} };

  let hex = normalizeNip05Pubkey(identity?.npub);

  if (!hex && identity === primary && identity?.npub) {
    try {
      hex = normalizeNip05Pubkey(
        await resolvePubkey(identity.npub)
      );
    } catch {}
  }

  if (!hex) return { names: {} };

  const relayUrls = [...new Set(
    (Array.isArray(relays) ? relays : [])
      .map((relay) => String(relay).trim())
      .filter((relay) => {
        try {
          const url = new URL(relay);
          return ["ws:", "wss:"].includes(url.protocol);
        } catch {
          return false;
        }
      })
  )];

  const response = { names: { [name]: hex } };

  if (relayUrls.length && identity === primary) {
    response.relays = { [hex]: relayUrls };
  }

  return response;
}
