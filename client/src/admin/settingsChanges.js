// The server accepts partial settings. A content edit must not regenerate
// legacy shipping zones, overwrite unrelated changes or resend credentials.
const shippingFields = [
  "shippingDomesticCountry", "shippingDomesticPriceSats",
  "shippingOverrides", "shippingContinentPrices", "shippingMode", "shippingZones"
];

export function settingsChanges(saved, draft, normalized) {
  const changed = key => draft[key] !== saved[key];
  const ratesChanged = shippingFields.some(changed);
  return Object.fromEntries(Object.entries(normalized).filter(([key]) =>
    shippingFields.includes(key) ? ratesChanged : changed(key)
  ));
}
