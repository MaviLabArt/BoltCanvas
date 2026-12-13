export const standard = ["home","gallery","about","commissions","search","shipping","testimonials","thoughts"];
export const initialMenu = standard.map(id => ({ id, hidden: false }));
export const languages = { en:"English", it:"Italiano", fr:"Français", es:"Español", de:"Deutsch", pt:"Português", nl:"Nederlands" };
const words = {
  en:["Home","Paintings","About","Commissions","Search","How shipping works","They loved it!","Your thoughts!","Available","Sold","Archive","Type an artwork name…"],
  it:["Home","Dipinti","L’artista","Commissioni","Ricerca","Come funziona la spedizione","A loro è piaciuto!","I vostri pensieri!","Disponibili","Venduti","Archivio","Scrivi il titolo di un dipinto…"],
  fr:["Accueil","Catalogue","À propos","Commandes","Rechercher","Livraison","Témoignages","Avis","Disponibles","Vendus","Archives","Rechercher par titre…"],
  es:["Inicio","Catálogo","Acerca de","Encargos","Buscar","Envíos","Testimonios","Comentarios","Disponibles","Vendidos","Archivo","Buscar por título…"],
  de:["Start","Katalog","Über uns","Aufträge","Suche","Versand","Referenzen","Meinungen","Verfügbar","Verkauft","Archiv","Nach Titel suchen…"],
  pt:["Início","Catálogo","Sobre","Encomendas","Pesquisar","Envios","Depoimentos","Opiniões","Disponíveis","Vendidos","Arquivo","Pesquisar por título…"],
  nl:["Home","Catalogus","Over ons","Opdrachten","Zoeken","Verzending","Ervaringen","Reacties","Beschikbaar","Verkocht","Archief","Zoeken op titel…"]
};
export function label(a, lang, id, fallback = "") {
  const idx = [...standard,"available","sold","archive","searchHint"].indexOf(id);
  return a?.copy?.[lang]?.[id]?.trim() || a?.copy?.en?.[id]?.trim() ||
    words[lang]?.[idx] || words.en[idx] || fallback;
}
export function localize(settings, language) {
  if (!settings || language === "en" || language === "it") return settings;
  const copy = settings.atelier?.copy?.[language] || {};
  const out = { ...settings };
  for (const [key, text] of Object.entries(copy)) {
    if (Object.hasOwn(settings, key) && typeof settings[key] === "string" && text.trim()) out[key] = text;
  }
  return out;
}
export function isAtelierFrame(win) {
  try {
    return !!win && win.parent !== win && win.location.search === "?atelierPreview=1" &&
      win.parent.location.origin === win.location.origin;
  } catch { return false; }
}
export const inFrame = isAtelierFrame(typeof window !== "undefined" ? window : null);
export const atelierPreviewPath = path => ["/", "/gallery", "/about", "/commissions"].includes(path) ? path : "/";
export const atelierRead = (method, url) => String(method || "get").toLowerCase() === "get" &&
  ["/public-settings", "/products", "/public/nostr-testimonials"].includes(url);
