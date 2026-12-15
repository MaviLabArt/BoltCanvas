// Pure decimal arithmetic shared by the admin preview and the pricing authority.
export const currencies = ["EUR", "USD", "CHF", "GBP", "CAD", "AUD", "JPY"];
export const steps = [1, 100, 1000, 5000, 10000];
const BTC = 100000000n;
const ceil = (n, d) => (n + d - 1n) / d;
export function decimal(value, digits = 4, zero = false) {
  if (!["string","number"].includes(typeof value)) throw Error("INVALID_NUMBER");
  const raw = String(value).replace(",", ".");
  const [whole, frac = ""] = raw.split(".");
  if (!/^\d{1,12}(?:\.\d+)?$/.test(raw) || frac.length > digits) throw Error("INVALID_NUMBER");
  const result = BigInt(whole + frac.padEnd(digits, "0"));
  if (!zero && result === 0n) throw Error("INVALID_NUMBER");
  return result;
}
function unit(currency) {
  if (!currencies.includes(currency)) throw Error("INVALID_CURRENCY");
  return currency === "JPY" ? 1n : 100n;
}
function money(n, currency) {
  return unit(currency) === 1n ? String(n) : String(n / 100n) + "." + String(n % 100n).padStart(2, "0");
}
export const minor = (value, currency) => decimal(value, unit(currency) === 1n ? 0 : 2);
export function suggestion(width, height, coefficient, currency) {
  const sum = decimal(width) + decimal(height);
  return money(ceil(sum * decimal(coefficient) * unit(currency), BTC), currency);
}
export function manual(value) {
  const sats = decimal(value, 0);
  if (sats > 999999999999n) throw Error("INVALID_SATS");
  return Number(sats);
}
export function convert(value, rate, currency, step) {
  if (!steps.includes(step)) throw Error("INVALID_STEP");
  const n = minor(value, currency) * BTC * BTC;
  const d = decimal(rate, 8) * unit(currency) * BigInt(step);
  return manual(String(ceil(n, d) * BigInt(step)));
}
export function equivalent(sats, rate, currency) {
  return money(ceil(BigInt(manual(sats)) * decimal(rate, 8) * unit(currency), BTC * BTC), currency);
}
export function gallery(net, commission, vat, currency) {
  const c = decimal(commission, 2, true), tax = decimal(vat, 2, true);
  const effective = c * (10000n + tax);
  if (c > 10000n || tax > 10000n || effective >= BTC) throw Error("INVALID_PERCENT");
  return { fee: Number(effective) / 1000000, gross: money(ceil(minor(net, currency) * BTC, BTC - effective), currency) };
}
export function changed(rate, anchor, percent) {
  const a = decimal(rate, 8), b = decimal(anchor, 8);
  return (a > b ? a - b : b - a) * 10000n >= b * decimal(percent, 2);
}
