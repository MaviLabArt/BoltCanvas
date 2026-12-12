import { describe, expect, it } from "vitest";
import { freshDb } from "./helpers.js";

describe("db: settings", () => {
  it("returns defaults and updates values", async () => {
    const { Settings } = await freshDb();
    const defaults = Settings.getAll();
    expect(defaults.storeName).toBeTruthy();
    expect(defaults.aboutTitle).toBeTruthy();

    Settings.setAll({
      storeName: "Test Store",
      featuredProductId: "artwork-test-123",
      heroLine: "Hello!",
      shippingZones: [{ id: "z1", countries: ["IT"], priceSats: 10 }],
      nostrCommentsEnabled: false
    });
    const next = Settings.getAll();
    expect(next.storeName).toBe("Test Store");
    expect(next.featuredProductId).toBe("artwork-test-123");
    expect(next.heroLine).toBe("Hello!");
    expect(next.shippingZones[0].id).toBe("z1");
    expect(next.nostrCommentsEnabled).toBe(false);
  });

  it("saves and preserves Nostr testimonial identifiers", async () => {
    const { Settings } = await freshDb();
    const identifiers = [
      "nevent1examplefirst",
      "nevent1examplesecond"
    ].join("\\n");

    Settings.setAll({ nostrTestimonials: identifiers });
    expect(Settings.getAll().nostrTestimonials).toBe(identifiers);

    Settings.setAll({ storeName: "Updated Store" });
    expect(Settings.getAll().nostrTestimonials).toBe(identifiers);
  });
});


describe("db: NIP-05 aliases", () => {
  const keyA = "a".repeat(64);
  const keyB = "b".repeat(64);

  it("defaults to an empty alias list", async () => {
    const { Settings } = await freshDb();
    expect(Settings.getAll().nostrAdditionalNip05Identities).toEqual([]);
  });

  it("normalizes and persists additional identities", async () => {
    const { Settings } = await freshDb();

    Settings.setAll({
      nostrNip05: "shop@example.com",
      nostrNpub: keyA,
      nostrAdditionalNip05Identities: [
        { name: " Artist@example.com ", npub: keyB }
      ]
    });

    expect(Settings.getAll().nostrAdditionalNip05Identities)
      .toEqual([{ name: "artist", npub: keyB }]);

    Settings.setAll({ storeName: "Updated store" });

    expect(Settings.getAll().nostrAdditionalNip05Identities)
      .toEqual([{ name: "artist", npub: keyB }]);

    expect(Settings.getPublic())
      .not.toHaveProperty("nostrAdditionalNip05Identities");
  });

  it.each([
    ["invalid array", null],
    ["invalid name", [{ name: "bad name", npub: keyB }]],
    ["invalid key", [{ name: "artist", npub: "invalid" }]],
    ["primary name collision", [{ name: "shop", npub: keyB }]],
    ["primary key collision", [{ name: "artist", npub: keyA }]],
    ["duplicate names", [
      { name: "artist", npub: keyB },
      { name: "ARTIST", npub: "c".repeat(64) }
    ]],
    ["duplicate keys", [
      { name: "artist", npub: keyB },
      { name: "other", npub: keyB.toUpperCase() }
    ]],
    ["too many identities", Array.from({ length: 26 }, (_, i) => ({
      name: "alias" + i,
      npub: keyB
    }))]
  ])("rejects %s without partial writes", async (_, aliases) => {
    const { Settings } = await freshDb();

    Settings.setAll({
      nostrNip05: "shop@example.com",
      nostrNpub: keyA
    });

    const before = Settings.getAll().storeName;

    expect(() => Settings.setAll({
      storeName: "Must not persist",
      nostrAdditionalNip05Identities: aliases
    })).toThrow();

    expect(Settings.getAll().storeName).toBe(before);
    expect(Settings.getAll().nostrAdditionalNip05Identities).toEqual([]);
  });

  it("rejects collisions when the primary identity changes", async () => {
    const { Settings } = await freshDb();

    Settings.setAll({
      nostrNip05: "shop@example.com",
      nostrNpub: keyA,
      nostrAdditionalNip05Identities: [
        { name: "artist", npub: keyB }
      ]
    });

    expect(() => Settings.setAll({
      nostrNpub: keyB
    })).toThrow();

    expect(Settings.getAll().nostrNpub).toBe(keyA);
  });
});


describe("db: bilingual editorial settings", () => {
  it("persists bilingual shipping and manifesto settings", async () => {
    const { Settings } = await freshDb();

    expect(Settings.getAll().manifestoEnabled).toBe(true);

    const values = {
      manifestoEnabled: false,
      manifestoSignature: "Studio EN",
      manifestoSignatureIt: "Studio IT",
      shippingTitleIt: "Spedizioni",
      shippingStepTitle1: "Worldwide",
      shippingStepTitle1It: "In tutto il mondo",
      shippingBullet1It: "Spedizione dall’Italia"
    };

    Settings.setAll(values);
    expect(Settings.getAll()).toMatchObject(values);
    expect(Settings.getPublic()).toMatchObject(values);

    Settings.setAll({ storeName: "Updated store" });
    expect(Settings.getAll()).toMatchObject(values);

    Settings.setAll({ manifestoEnabled: true });
    expect(Settings.getPublic().manifestoEnabled).toBe(true);
  });
});


describe("db: purchase artwork labels", () => {
  it("provides bilingual defaults", async () => {
    const { Settings } = await freshDb();

    const defaults = {
      purchaseArtworkLabel: "Purchase artwork",
      purchaseArtworkLabelIt: "Acquista l'opera"
    };

    expect(Settings.getAll()).toMatchObject(defaults);
    expect(Settings.getPublic()).toMatchObject(defaults);
  });

  it("persists independent bilingual labels", async () => {
    const { Settings } = await freshDb();

    const values = {
      purchaseArtworkLabel: "Collect this painting",
      purchaseArtworkLabelIt: "Acquista questo dipinto"
    };

    Settings.setAll(values);
    expect(Settings.getAll()).toMatchObject(values);
    expect(Settings.getPublic()).toMatchObject(values);

    Settings.setAll({ storeName: "Updated store" });
    expect(Settings.getAll()).toMatchObject(values);

    Settings.setAll({ purchaseArtworkLabelIt: "Compra il dipinto" });
    expect(Settings.getPublic().purchaseArtworkLabel).toBe(values.purchaseArtworkLabel);
    expect(Settings.getPublic().purchaseArtworkLabelIt).toBe("Compra il dipinto");
  });

  it("restores defaults for empty or invalid values", async () => {
    const { Settings } = await freshDb();

    Settings.setAll({
      purchaseArtworkLabel: "   ",
      purchaseArtworkLabelIt: null
    });

    expect(Settings.getPublic().purchaseArtworkLabel).toBe("Purchase artwork");
    expect(Settings.getPublic().purchaseArtworkLabelIt).toBe("Acquista l'opera");
  });

  it("trims and limits label length", async () => {
    const { Settings } = await freshDb();

    Settings.setAll({
      purchaseArtworkLabel: "  Collect artwork  ",
      purchaseArtworkLabelIt: "a".repeat(100)
    });

    expect(Settings.getPublic().purchaseArtworkLabel).toBe("Collect artwork");
    expect(Settings.getPublic().purchaseArtworkLabelIt).toHaveLength(60);
  });
});


describe("db: bilingual about settings", () => {
  it("provides independent Italian defaults", async () => {
    const { Settings } = await freshDb();

    expect(Settings.getPublic().aboutTitleIt).toBe("Qualcosa di me...");
    expect(Settings.getPublic().aboutBodyIt).toBe("");
  });

  it("persists bilingual content without replacing the original", async () => {
    const { Settings } = await freshDb();

    const values = {
      aboutTitle: "About me...",
      aboutTitleIt: "Qualcosa di me...",
      aboutBody: "**I paint in oil.**",
      aboutBodyIt: "**Dipingo a olio.**",
      aboutEyebrow: "Behind the work",
      aboutEyebrowIt: "Dietro le opere",
      aboutIntro: "My story",
      aboutIntroIt: "La mia storia",
      aboutNoteHeading: "From the studio",
      aboutNoteHeadingIt: "Dallo studio",
      contactNoteIt: "Dipinti originali"
    };

    Settings.setAll(values);
    expect(Settings.getAll()).toMatchObject(values);
    expect(Settings.getPublic()).toMatchObject(values);

    Settings.setAll({ aboutBodyIt: "Nuovo testo italiano" });

    expect(Settings.getPublic().aboutBody).toBe(values.aboutBody);
    expect(Settings.getPublic().aboutBodyIt).toBe("Nuovo testo italiano");
  });


  it("provides the original homepage photograph texts by default", async () => {
    const { Settings } = await freshDb();
    expect(Settings.getPublic()).toMatchObject({
      heroPhotoCaption: "In the atelier · Genoa",
      heroPhotoCaptionIt: "Nell’atelier · Genova",
      heroPhotoSignature: "ISOLABELLART",
      heroPhotoSignatureIt: "ISOLABELLART"
    });
  });

  it("persists bilingual homepage photograph texts independently", async () => {
    const { Settings } = await freshDb();
    const values = {
      heroPhotoCaption: "My studio",
      heroPhotoCaptionIt: "Il mio studio",
      heroPhotoSignature: "CARLO",
      heroPhotoSignatureIt: "ISOLABELLA"
    };

    Settings.setAll(values);
    expect(Settings.getAll()).toMatchObject(values);
    expect(Settings.getPublic()).toMatchObject(values);

    Settings.setAll({ storeName: "Updated store" });
    expect(Settings.getPublic()).toMatchObject(values);

    Settings.setAll({ heroPhotoCaptionIt: "" });
    expect(Settings.getPublic().heroPhotoCaptionIt).toBe("");
    expect(Settings.getPublic().heroPhotoCaption).toBe("My studio");
  });

  it("ignores invalid photograph texts and limits their length", async () => {
    const { Settings } = await freshDb();

    Settings.setAll({
      heroPhotoCaption: { invalid: true },
      heroPhotoSignature: "A".repeat(150)
    });

    expect(Settings.getPublic().heroPhotoCaption)
      .toBe("In the atelier · Genoa");

    expect(Settings.getPublic().heroPhotoSignature)
      .toHaveLength(100);
  });

  it("preserves editorial content during unrelated updates", async () => {
    const { Settings } = await freshDb();

    Settings.setAll({
      aboutBodyIt: "Prima riga\n\nSeconda riga",
      aboutTitleIt: "La mia storia"
    });

    Settings.setAll({ storeName: "Updated store" });

    expect(Settings.getPublic().aboutBodyIt).toBe("Prima riga\n\nSeconda riga");
    expect(Settings.getPublic().aboutTitleIt).toBe("La mia storia");
  });

  it("ignores invalid non-string editorial values", async () => {
    const { Settings } = await freshDb();

    Settings.setAll({ aboutBodyIt: "Testo originale" });
    Settings.setAll({ aboutBodyIt: { invalid: true } });

    expect(Settings.getPublic().aboutBodyIt).toBe("Testo originale");
  });
});


describe("db: bilingual commission settings", () => {
  it("provides bilingual defaults", async () => {
    const { Settings } = await freshDb();
    expect(Settings.getPublic().commissionTitleIt).toBe("Commissioni e contatti");
    expect(Settings.getPublic().commissionBodyIt).toBe("");
  });

  it("persists independent commission content", async () => {
    const { Settings } = await freshDb();

    const values = {
      commissionTitle: "Commissions",
      commissionTitleIt: "Commissioni",
      commissionBody: "English terms",
      commissionBodyIt: "Condizioni italiane",
      commissionEyebrow: "Contact",
      commissionEyebrowIt: "Contatti",
      commissionIntro: "Introduction",
      commissionIntroIt: "Introduzione",
      commissionFormButton: "Send",
      commissionFormButtonIt: "Invia"
    };

    Settings.setAll(values);
    expect(Settings.getAll()).toMatchObject(values);
    expect(Settings.getPublic()).toMatchObject(values);

    Settings.setAll({ commissionBodyIt: "Nuove condizioni" });
    expect(Settings.getPublic().commissionBody).toBe("English terms");
    expect(Settings.getPublic().commissionBodyIt).toBe("Nuove condizioni");
  });

  it("preserves content during unrelated or invalid updates", async () => {
    const { Settings } = await freshDb();

    Settings.setAll({ commissionBodyIt: "Condizioni originali" });
    Settings.setAll({ storeName: "Updated store" });
    Settings.setAll({ commissionBodyIt: { invalid: true } });

    expect(Settings.getPublic().commissionBodyIt).toBe("Condizioni originali");
  });
});


describe("db: two featured artworks", () => {
  it("preserves compatibility with a single artwork", async () => {
    const { Settings } = await freshDb();

    Settings.setAll({ featuredProductId: "artwork-1" });

    expect(Settings.getPublic().featuredProductId).toBe("artwork-1");
    expect(Settings.getPublic().featuredProductId2).toBe("");
  });

  it("persists two independent selections", async () => {
    const { Settings } = await freshDb();

    Settings.setAll({
      featuredProductId: "artwork-1",
      featuredProductId2: "artwork-2"
    });

    expect(Settings.getAll()).toMatchObject({
      featuredProductId: "artwork-1",
      featuredProductId2: "artwork-2"
    });

    expect(Settings.getPublic()).toMatchObject({
      featuredProductId: "artwork-1",
      featuredProductId2: "artwork-2"
    });

    Settings.setAll({ storeName: "Updated store" });

    expect(Settings.getPublic().featuredProductId2).toBe("artwork-2");

    Settings.setAll({ featuredProductId2: "" });

    expect(Settings.getPublic().featuredProductId).toBe("artwork-1");
    expect(Settings.getPublic().featuredProductId2).toBe("");
  });

  it("ignores invalid secondary selection values", async () => {
    const { Settings } = await freshDb();

    Settings.setAll({ featuredProductId2: "artwork-2" });
    Settings.setAll({ featuredProductId2: { invalid: true } });

    expect(Settings.getPublic().featuredProductId2).toBe("artwork-2");
  });
});
