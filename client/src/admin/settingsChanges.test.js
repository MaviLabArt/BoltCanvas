import { settingsChanges } from "./settingsChanges.js";

describe("Admin settings updates", () => {
  const saved = {
    heroTitleLine: "Old", shippingZones: [{ id: "original" }], shippingDomesticPriceSats: 0,
    nostrAdditionalNip05Identities: [{ name: "test" }], themeTokens: {}, smtpSignature: "Studio"
  };
  it("does not rewrite shipping, theme or Nostr while editing the title", () => {
    const draft = { ...saved, heroTitleLine: "New" };
    expect(settingsChanges(saved, draft, {
      ...draft, shippingZones: [], themeTokens: { accent: "#eeeeee" },
      nostrAdditionalNip05Identities: []
    })).toEqual({ heroTitleLine: "New" });
  });
  it("includes derived zones with a changed shipping rate", () => {
    const draft = { ...saved, shippingDomesticPriceSats: "25" };
    const shippingZones = [{ id: "domestic", priceSats: 25 }];
    expect(settingsChanges(saved, draft, { ...draft, shippingDomesticPriceSats: 25, shippingZones }))
      .toEqual({ shippingDomesticPriceSats: 25, shippingZones });
  });
  it("retains intentional clear operations and false values", () => {
    const draft = { ...saved, smtpSignature: "", manifestoEnabled: false };
    expect(settingsChanges(saved, draft, draft)).toEqual({ smtpSignature: "", manifestoEnabled: false });
  });
});
