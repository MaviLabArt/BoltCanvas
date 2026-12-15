import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { freshDb } from "./helpers.js";

const mocks = vi.hoisted(() => ({
  xpubStatus: vi.fn(),
  btcpayInvoice: vi.fn()
}));

vi.mock("../onchain/xpub.js", async importOriginal => ({
  ...await importOriginal(),
  getOnchainStatus: mocks.xpubStatus
}));

vi.mock("../btcpay.js", async importOriginal => ({
  ...await importOriginal(),
  getInvoice: mocks.btcpayInvoice
}));

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function setup(provider, overrides = {}) {
  const { Orders, Products } = await freshDb();
  const { app } = await import("../index.js");

  const product = Products.create({
    title: "Test product",
    priceSats: 100000,
    images: [],
    isUnique: false,
    quantityAvailable: 3
  });

  expect(Products.get(product.id).quantityAvailable).toBe(3);

  const order = Orders.create({
    items: [{
      productId: product.id,
      title: product.title,
      priceSats: 100000,
      qty: 1
    }],
    subtotalSats: 100000,
    shippingSats: 0,
    totalSats: 100000,
    paymentMethod: "onchain",
    onchainProvider: provider,
    onchainId: "test-onchain-id",
    onchainAddress: "test-address",
    onchainAmountSats: 100000,
    onchainStatus: "UNPAID",
    onchainExpiresAt: new Date(Date.now() + 600000).toISOString(),
    name: "Test",
    surname: "Buyer",
    address: "Test street",
    city: "Test city",
    province: "GE",
    postalCode: "16100",
    country: "IT",
    ...overrides
  });

  return { app, Orders, Products, product, order };
}

describe("HTTP payment regression", () => {
  it.each(["boltz", "unknown", ""])(
    "rejects unsupported pending provider: %s",
    async provider => {
      const { app, Orders, order } = await setup(
        provider,
        provider === "boltz"
          ? { boltzSwapId: "legacy-pending-swap" }
          : {}
      );

      const paymentId = provider === "boltz"
        ? "legacy-pending-swap"
        : order.onchainId;

      expect(paymentId).toBeTruthy();

      const res = await request(app)
        .get(`/api/payments/${paymentId}/status`);

      expect(res.status).toBe(410);
      expect(Orders.get(order.id).status).toBe("PENDING");
      expect(mocks.xpubStatus).not.toHaveBeenCalled();
      expect(mocks.btcpayInvoice).not.toHaveBeenCalled();
    }
  );

  it("preserves historical paid Boltz orders", async () => {
    const { app, Orders, order } = await setup("boltz", {
      boltzSwapId: "legacy-swap"
    });

    Orders.setStatus(order.id, "PAID");

    const res = await request(app)
      .get("/api/payments/legacy-swap/status");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("PAID");
    expect(mocks.xpubStatus).not.toHaveBeenCalled();
    expect(mocks.btcpayInvoice).not.toHaveBeenCalled();
  });

  it.each(["EXPIRED", "FAILED"])("ignores a stale %s after settlement", async status => {
    const { app, Orders, Products, product, order } = await setup("xpub");
    mocks.xpubStatus.mockImplementationOnce(async () => {
      // Another watcher settles the same payment while this lookup is in flight.
      Orders.markPaidBySwapId(order.onchainId);
      expect(Products.get(product.id).quantityAvailable).toBe(2);
      return { status };
    });
    const res = await request(app).get(`/api/payments/${order.onchainId}/status`);
    expect(res.body.status).toBe("PAID");
    expect(Orders.get(order.id).status).toBe("PAID");
    expect(Products.get(product.id).quantityAvailable).toBe(2);
  });

  it("retains expired payments for late confirmation without double booking", async () => {
    const { app, Orders, Products, product, order } = await setup("xpub");
    const url = `/api/payments/${order.onchainId}/status`;
    mocks.xpubStatus.mockResolvedValueOnce({ status: "EXPIRED" })
      .mockResolvedValueOnce({ status: "CONFIRMED" });
    expect((await request(app).get(url)).body.status).toBe("EXPIRED");
    expect(Orders.get(order.id)?.status).toBe("EXPIRED");
    expect(Products.get(product.id).quantityAvailable).toBe(3);
    for (let i = 0; i < 2; i++) expect((await request(app).get(url)).body.status).toBe("PAID");
    expect(Products.get(product.id).quantityAvailable).toBe(2);
  });

  it("keeps LNURL receipt data across expiry and accepts a later verified payment once", async () => {
    vi.stubEnv("LIGHTNING_PAYMENT_PROVIDER", "lnurl");
    const verify = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ settled: false }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ settled: true }) });
    vi.stubGlobal("fetch", verify);
    const { app, Orders, Products, product, order } = await setup("", {
      paymentMethod: "lightning", paymentHash: "aa".repeat(32),
      onchainId: "", onchainAddress: "", onchainAmountSats: 0,
      lnurlVerifyUrl: "https://example.invalid/receipt", lnurlExpiresAt: Date.now() - 60000
    });
    const url = `/api/invoices/${order.paymentHash}/status`;
    expect((await request(app).get(url)).body.status).toBe("EXPIRED");
    expect(Orders.get(order.id)).toMatchObject({
      status: "EXPIRED", lnurlVerifyUrl: order.lnurlVerifyUrl
    });
    expect(Orders.pending()).toHaveLength(0);
    for (let i = 0; i < 2; i++) expect((await request(app).get(url)).body.status).toBe("PAID");
    expect(verify).toHaveBeenCalledTimes(2);
    expect(Products.get(product.id).quantityAvailable).toBe(2);
  });

  it("keeps mempool payments pending without consuming stock", async () => {
    const { app, Orders, Products, product, order } =
      await setup("xpub");

    mocks.xpubStatus.mockResolvedValue({
      status: "MEMPOOL",
      rawStatus: "MEMPOOL"
    });

    const res = await request(app)
      .get(`/api/payments/${order.onchainId}/status`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("MEMPOOL");
    expect(Orders.get(order.id).status).toBe("PENDING");
    expect(Products.get(product.id).quantityAvailable).toBe(3);
  });

  it("persists XPUB payment and consumes stock only once", async () => {
    const { app, Orders, Products, product, order } =
      await setup("xpub");

    mocks.xpubStatus.mockResolvedValue({
      status: "CONFIRMED",
      rawStatus: "CONFIRMED"
    });

    const url = `/api/payments/${order.onchainId}/status`;

    for (let i = 0; i < 3; i++) {
      const res = await request(app).get(url);
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("PAID");
    }

    expect(Orders.get(order.id).status).toBe("PAID");
    expect(Products.get(product.id).quantityAvailable).toBe(2);
    expect(mocks.xpubStatus).toHaveBeenCalledTimes(1);
  });

  it("routes BTCPay payment hashes to the on-chain provider", async () => {
    const { app, Orders, Products, product, order } =
      await setup("btcpay", {
        paymentHash: "btcpay-test-hash",
        boltzSwapId: "legacy-reference"
      });

    mocks.btcpayInvoice.mockResolvedValue({
      status: "Settled"
    });

    const res = await request(app)
      .get("/api/payments/btcpay-test-hash/status");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("PAID");
    expect(Orders.get(order.id).status).toBe("PAID");
    expect(Products.get(product.id).quantityAvailable).toBe(2);
    expect(mocks.btcpayInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        invoiceId: "test-onchain-id"
      })
    );
    expect(mocks.xpubStatus).not.toHaveBeenCalled();
  });

  it.each(["PREPARATION", "SHIPPED"])(
    "preserves fulfillment status %s",
    async status => {
      const { app, Orders, Products, product, order } =
        await setup("xpub");

      Orders.setStatus(order.id, status);

      const res = await request(app)
        .get(`/api/payments/${order.onchainId}/status`);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("PAID");
      expect(Orders.get(order.id).status).toBe(status);
      expect(Products.get(product.id).quantityAvailable).toBe(3);
      expect(mocks.xpubStatus).not.toHaveBeenCalled();
    }
  );
});
