import request from "supertest";
import { beforeAll, describe, expect, it, vi } from "vitest";

let app;
let Products;

const customer = {
  name: "Test",
  surname: "Buyer",
  address: "123 Test Street",
  city: "Test City",
  province: "TS",
  postalCode: "12345",
  country: "IT",
  contactPhone: "123456789",
  contactEmail: "buyer@example.com",
  contactTelegram: "@testbuyer",
  contactNostr: "",
  notes: ""
};

const required = [
  ["name", "Name"],
  ["surname", "Surname"],
  ["address", "Shipping address"],
  ["city", "City"],
  ["province", "Province/State"],
  ["postalCode", "Postal code"],
  ["country", "Country"],
  ["contactPhone", "Phone number"],
  ["contactEmail", "Email"]
];

beforeAll(async () => {
  expect(process.env.NODE_ENV).toBe("test");
  expect(process.env.DB_FILE).toMatch(/boltcanvas-tests-/);

  ({ app } = await import("../index.js"));
  ({ Products } = await import("../db.js"));
});

describe("Checkout HTTP validation", () => {
  it.each(required)(
    "rejects missing field %s",
    async (key, label) => {
      const invalid = { ...customer };
      delete invalid[key];

      const lookup = vi.spyOn(Products, "get");

      try {
        const res = await request(app)
          .post("/api/checkout/create-invoice")
          .send({
            items: [{ productId: "test-only", qty: 1 }],
            customer: invalid,
            paymentMethod: "lightning"
          });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe(label + " is required.");
        expect(lookup).not.toHaveBeenCalled();
      } finally {
        lookup.mockRestore();
      }
    }
  );

  it.each([
    "",
    "   ",
    null,
    123,
    true,
    {},
    ["buyer@example.com"]
  ])("rejects invalid email value %j", async (value) => {
    const lookup = vi.spyOn(Products, "get");

    try {
      const res = await request(app)
        .post("/api/checkout/create-invoice")
        .send({
          items: [{ productId: "test-only", qty: 1 }],
          customer: {
            ...customer,
            contactEmail: value,
            contactTelegram: "@testbuyer",
            contactNostr: "a".repeat(64)
          },
          paymentMethod: "lightning"
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("Email is required.");
      expect(lookup).not.toHaveBeenCalled();
    } finally {
      lookup.mockRestore();
    }
  });
});
