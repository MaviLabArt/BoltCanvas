import { afterEach, describe, expect, it, vi } from "vitest";
import { BIP32Factory } from "bip32";
import * as ecc from "tiny-secp256k1";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  updateOnchainStatus: vi.fn(),
  allocateNextXpubIndex: vi.fn()
}));

vi.mock("node-fetch", () => ({
  default: mocks.fetch
}));

vi.mock("../db.js", () => ({
  Orders: {
    updateOnchainStatus: mocks.updateOnchainStatus
  },
  allocateNextXpubIndex: mocks.allocateNextXpubIndex
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  vi.resetModules();
});

const address = "test-address";

async function loadXpub(tolerance) {
  vi.resetModules();

  const account = BIP32Factory(ecc)
    .fromSeed(Buffer.alloc(32, 1))
    .neutered();

  vi.stubEnv("ONCHAIN_XPUB", account.toBase58());
  vi.stubEnv("ONCHAIN_XPUB_NETWORK", "mainnet");
  vi.stubEnv("ONCHAIN_XPUB_ADDRESS_TYPE", "p2pkh");
  vi.stubEnv("ONCHAIN_AMOUNT_TOLERANCE_PCT", tolerance);
  vi.stubEnv("ONCHAIN_XPUB_API_BASE", "https://example.invalid");

  return import("../onchain/xpub.js");
}

function mockTransactions(mempool, confirmed) {
  const txs = amount => amount > 0 ? [{
    txid: "test-tx",
    vout: [{
      scriptpubkey_address: address,
      value: amount
    }]
  }] : [];

  mocks.fetch.mockImplementation(async url => ({
    ok: true,
    status: 200,
    json: async () => txs(
      String(url).endsWith("/mempool")
        ? mempool
        : confirmed
    )
  }));
}

describe("XPUB payment regression", () => {
  it.each([
    ["no payment", 100000, 0, 0, "UNPAID"],
    ["underpayment", 100000, 0, 99999, "UNPAID"],
    ["exact mempool", 100000, 100000, 0, "MEMPOOL"],
    ["exact confirmed", 100000, 0, 100000, "CONFIRMED"],
    ["overpayment", 100000, 0, 100001, "CONFIRMED"],
    ["mixed payment", 100000, 40000, 60000, "MEMPOOL"],
    ["zero expected", 0, 0, 100000, "UNPAID"],
    ["zero received", 100000, 0, 0, "UNPAID"]
  ])("%s", async (_, expected, mempool, confirmed, status) => {
    const driver = await loadXpub("");
    mockTransactions(mempool, confirmed);

    const result = await driver.getOnchainStatus({
      id: "test-order",
      onchainAddress: address,
      onchainAmountSats: expected,
      onchainExpiresAt: new Date(Date.now() + 60000).toISOString()
    });

    expect(result.status).toBe(status);
    expect(mocks.updateOnchainStatus).toHaveBeenCalledWith(
      "test-order",
      status,
      expect.objectContaining({
        mempoolReceived: mempool,
        confirmedReceived: confirmed
      })
    );
  });

  it.each(["-1", "100", "NaN", "Infinity"])(
    "rejects unsafe tolerance %s",
    async tolerance => {
      const driver = await loadXpub(tolerance);
      mockTransactions(0, 99999);

      const result = await driver.getOnchainStatus({
        onchainAddress: address,
        onchainAmountSats: 100000
      });

      expect(result.status).toBe("UNPAID");
    }
  );

  it.each([429, 500])(
    "preserves payment status on HTTP %s",
    async httpStatus => {
      const driver = await loadXpub("0");

      mocks.fetch.mockImplementation(async url => ({
        ok: !String(url).endsWith("/chain"),
        status: String(url).endsWith("/chain") ? httpStatus : 200,
        json: async () => []
      }));

      const result = await driver.getOnchainStatus({
        id: "test-order",
        onchainAddress: address,
        onchainAmountSats: 100000,
        onchainStatus: "MEMPOOL",
        onchainExpiresAt: new Date(Date.now() - 60000).toISOString()
      });

      expect(result.status).toBe("MEMPOOL");
      expect(mocks.updateOnchainStatus).not.toHaveBeenCalled();
    }
  );

  it("preserves status when the network fails", async () => {
    const driver = await loadXpub("0");
    mocks.fetch.mockRejectedValue(new Error("Simulated offline"));

    const result = await driver.getOnchainStatus({
      id: "test-order",
      onchainAddress: address,
      onchainAmountSats: 100000,
      onchainStatus: "MEMPOOL"
    });

    expect(result.status).toBe("MEMPOOL");
    expect(mocks.updateOnchainStatus).not.toHaveBeenCalled();
  });
});

describe("LNURL payment recovery", () => {
  it("recovers verification context after module reload", async () => {
    const verifyUrl = "https://example.invalid/verify";
    const paymentHash = "ab".repeat(32);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ settled: true })
    });

    vi.stubGlobal("fetch", fetchMock);

    const first = await import("../lnurl.js");

    expect(await first.invoiceStatus({
      paymentHash
    })).toBe("PENDING");

    expect(fetchMock).not.toHaveBeenCalled();

    vi.resetModules();

    const restarted = await import("../lnurl.js");

    expect(await restarted.invoiceStatus({
      paymentHash,
      verifyUrl,
      expiresAt: Date.now() + 60000
    })).toBe("PAID");

    expect(fetchMock).toHaveBeenCalledWith(
      verifyUrl,
      expect.any(Object)
    );
  });

  it("does not mark an unsettled invoice as paid", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ settled: false })
    }));

    const { invoiceStatus } = await import("../lnurl.js");

    expect(await invoiceStatus({
      paymentHash: "cd".repeat(32),
      verifyUrl: "https://example.invalid/verify",
      expiresAt: Date.now() + 60000
    })).toBe("PENDING");
  });
});
