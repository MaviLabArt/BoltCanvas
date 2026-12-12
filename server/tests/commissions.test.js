import { describe, it, expect, vi } from "vitest";
import { createCommissionHandler } from "../commissions.js";

const valid = {
  name: "Test Visitor",
  email: "visitor@example.com",
  message: "I would like to commission a painting."
};

function request(body = valid, ip = "127.0.0.1") {
  return {
    body,
    ip,
    is: () => true
  };
}

function response() {
  const res = {
    code: 200,
    body: null,
    set: vi.fn(),
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
  return res;
}

describe("Commission requests", () => {
  it("accepts a valid request", async () => {
    const send = vi.fn(async () => {});
    const handler = createCommissionHandler({ send });
    const res = response();

    await handler(request(), res);

    expect(res.code).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(send).toHaveBeenCalledWith(valid);
  });

  it.each([
    { name: "" },
    { email: "" },
    { email: "invalid" },
    { email: "a@example.com,b@example.com" },
    { email: "a@example.com\r\nBcc: b@example.com" },
    { message: "   " },
    { message: "x".repeat(5001) },
    { website: "spam" }
  ])("rejects invalid fields: %j", async fields => {
    const send = vi.fn();
    const handler = createCommissionHandler({ send });
    const res = response();

    await handler(request({ ...valid, ...fields }), res);

    expect(res.code).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("blocks requests in preview mode", async () => {
    const send = vi.fn();
    const handler = createCommissionHandler({
      send,
      disabled: true
    });
    const res = response();

    await handler(request(), res);

    expect(res.code).toBe(403);
    expect(send).not.toHaveBeenCalled();
  });

  it("limits repeated requests", async () => {
    const send = vi.fn(async () => {});
    const handler = createCommissionHandler({ send });

    for (let i = 0; i < 3; i++) {
      await handler(request(), response());
    }

    const res = response();
    await handler(request(), res);

    expect(res.code).toBe(429);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("reports SMTP failure without exposing details", async () => {
    const send = vi.fn(async () => {
      throw new Error("Private SMTP error");
    });

    const handler = createCommissionHandler({ send });
    const res = response();

    await handler(request(), res);

    expect(res.code).toBe(503);
    expect(res.body.error).toBe("DELIVERY_UNAVAILABLE");
  });
});
