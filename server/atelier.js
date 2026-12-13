// Only public editorial data may be stored in this namespace.
const fields = new Set(("home gallery about commissions search shipping testimonials thoughts available sold archive " +
  "galleryTitle gallerySubtitle selected searchHint footer heroEyebrow heroTitleLine heroTitleAccent heroDescription " +
  "heroPrimaryCtaLabel heroSecondaryCtaLabel brandCaption manifestoQuote manifestoSignature aboutTitle aboutBody " +
  "aboutIntro aboutEyebrow aboutNoteHeading aboutNote contactNote purchaseArtworkLabel commissionTitle commissionBody " +
  "commissionIntro commissionEyebrow commissionFormButton shippingTitle shippingEyebrow shippingBullet1 shippingBullet2 shippingBullet3 " +
  "shippingStepTitle1 shippingStepTitle2 shippingStepTitle3 heroPhotoCaption heroPhotoSignature").split(" "));
const locale = name => /^[a-z]{2}$/.test(name);
const record = value => value && typeof value === "object" && !Array.isArray(value);
export const validLink = href => {
  if (typeof href !== "string" || href.length > 1024 || /[\s\\\x00-\x1f]/.test(href)) return false;
  if (/^\/(?!\/)/.test(href)) return true;
  try {
    const url = new URL(href);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch { return false; }
};
export function validAtelier(value) {
  if (!record(value) || JSON.stringify(value).length > 120000) return false;
  const { secondary, menu = [], copy = {} } = value;
  if (Object.keys(value).some(key => !["secondary","menu","copy","shapes","fonts","theme","accent","footerLink"].includes(key))) return false;
  if (value.accent !== undefined && !/^#[a-f0-9]{6}$/i.test(value.accent)) return false;
  if (value.footerLink && !validLink(value.footerLink)) return false;
  if (secondary !== undefined && secondary !== "" && (typeof secondary !== "string" || !locale(secondary) || secondary === "en")) return false;
  if (value.theme !== undefined && !["light","dark"].includes(value.theme)) return false;
  if (["shapes","fonts"].some(key => value[key] !== undefined && typeof value[key] !== "boolean")) return false;
  if (!Array.isArray(menu) || menu.length > 12 || !record(copy)) return false;
  const ids = new Set();
  for (const row of menu) {
    if (!record(row) || Object.keys(row).some(k => !["id","hidden","href"].includes(k))) return false;
    if (typeof row.id !== "string" || ids.has(row.id) || typeof row.hidden !== "boolean") return false;
    if (/^link[0-9]{1,16}$/.test(row.id) ? !validLink(row.href)
      : !["home","gallery","about","commissions","search","shipping","testimonials","thoughts"].includes(row.id) || row.href !== undefined) return false;
    ids.add(row.id);
  }
  return Object.entries(copy).every(([lang, entries]) => locale(lang) && record(entries) &&
    Object.entries(entries).every(([key, text]) => (fields.has(key) || /^link[0-9]{1,16}$/.test(key))
      && typeof text === "string" && text.length <= 16000));
}
