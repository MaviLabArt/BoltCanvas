import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { DB_PATH, freshDb } from "./helpers.js";

describe("db: orders", () => {
  it("creates and fetches orders with payment metadata", async () => {
    const { Orders } = await freshDb();
    const created = Orders.create({
      items: [{ productId: "p1", title: "Art", priceSats: 1000 }],
      subtotalSats: 1000,
      shippingSats: 100,
      totalSats: 1100,
      paymentHash: "hash-1",
      contactEmail: "buyer@example.com",
      address: "123 St",
      city: "Town",
      province: "TS",
      country: "IT",
      contactPhone: "123"
    });

    expect(created.status).toBe("PENDING");
    const byId = Orders.get(created.id);
    expect(byId.paymentHash).toBe("hash-1");
    expect(byId.totalSats).toBe(1100);

    const byHash = Orders.byPaymentHash("hash-1");
    expect(byHash?.id).toBe(created.id);
  });

  it("lists old pending orders without deleting them before verification", async () => {
    const { Orders } = await freshDb();
    const old = Orders.create({
      items: [],
      subtotalSats: 0,
      shippingSats: 0,
      totalSats: 0,
      paymentHash: "old-hash",
      address: "A",
      city: "B",
      province: "C",
      country: "IT",
      contactPhone: "123"
    });
    const db = new Database(DB_PATH);
    const oldTs = Date.now() - 10 * 24 * 60 * 60 * 1000;
    db.prepare(`UPDATE orders SET createdAt=? WHERE id=?`).run(oldTs, old.id);
    db.close();

    expect(Orders.all().map(o => o.id)).toContain(old.id);
    expect(Orders.byPaymentHash("old-hash").status).toBe("PENDING");
    expect(Orders.markPaidByHash("old-hash").__justPaid).toBe(true);
    expect(Orders.markPaidByHash("old-hash").__justPaid).toBe(false);
  });

  it.each(["PAID", "PREPARATION", "SHIPPED"])("protects %s and its transaction metadata", async status => {
    const { Orders } = await freshDb();
    const o = Orders.create({
      items: [], subtotalSats: 100, shippingSats: 0, totalSats: 100,
      paymentMethod: "onchain", onchainId: "test-payment"
    });
    Orders.updateOnchainStatus(o.id, "CONFIRMED", { confirmedReceived: 100, txid: "original" });
    Orders.setStatus(o.id, status);
    expect(Orders.finishPending(o.id, "FAILED")).toBe(false);
    expect(Orders.finishPending(o.id, "EXPIRED")).toBe(false);
    Orders.updateOnchainStatus(o.id, "EXPIRED", { confirmedReceived: 0, txid: "stale" });
    expect(Orders.get(o.id)).toMatchObject({
      status, onchainStatus: "CONFIRMED", onchainConfirmedSats: 100, onchainTxid: "original"
    });
    expect(Orders.pending()).toHaveLength(0);
  });
});
