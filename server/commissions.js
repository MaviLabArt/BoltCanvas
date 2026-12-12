const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_IP = 3;
const MAX_GLOBAL = 30;

export function createCommissionHandler({
  send,
  disabled = false,
  now = Date.now
}) {
  const attempts = new Map();
  let global = [];

  return async function commissionHandler(req, res) {
    res.set("Cache-Control", "no-store");

    if (disabled) {
      return res.status(403).json({
        error: "COMMISSIONS_DISABLED"
      });
    }

    if (!req.is("application/json")) {
      return res.status(415).json({
        error: "INVALID_CONTENT_TYPE"
      });
    }

    const time = now();
    const ip = req.ip || req.socket?.remoteAddress || "unknown";

    global = global.filter(t => time - t < WINDOW_MS);

    for (const [key, timestamps] of attempts) {
      const active = timestamps.filter(t => time - t < WINDOW_MS);
      if (active.length) attempts.set(key, active);
      else attempts.delete(key);
    }

    const recent = attempts.get(ip) || [];

    if (recent.length >= MAX_PER_IP ||
        global.length >= MAX_GLOBAL) {
      res.set("Retry-After", String(WINDOW_MS / 1000));
      return res.status(429).json({
        error: "TOO_MANY_REQUESTS"
      });
    }

    recent.push(time);
    global.push(time);
    attempts.set(ip, recent);

    const body = req.body;

    if (!body || typeof body !== "object" ||
        Array.isArray(body)) {
      return res.status(400).json({
        error: "INVALID_FIELDS"
      });
    }

    if (body.website) {
      return res.status(400).json({
        error: "INVALID_FIELDS"
      });
    }

    const clean = value =>
      typeof value === "string" ? value.trim() : "";

    const name = clean(body.name);
    const email = clean(body.email);
    const message = clean(body.message);

    if (
      !name || name.length > 120 ||
      /[\r\n\x00]/.test(name) ||
      !email || email.length > 254 ||
      !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) ||
      !message || message.length > 5000 ||
      message.includes("\x00")
    ) {
      return res.status(400).json({
        error: "INVALID_FIELDS"
      });
    }

    try {
      await send({ name, email, message });
      return res.json({ ok: true });
    } catch {
      return res.status(503).json({
        error: "DELIVERY_UNAVAILABLE"
      });
    }
  };
}
