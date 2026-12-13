import { initialMenu, label } from "../store/atelier.js";

const pageMap = {
  home: ["intro", "Homepage", "Homepage", "/"],
  gallery: ["catalogue", "Catalogo", "Catalogue", "/gallery"],
  about: ["bio", "About", "About", "/about"],
  commissions: ["commissions", "Commissioni", "Commissions", "/commissions"],
  shipping: ["delivery", "Spedizioni", "Shipping", "/"]
};
const internal = new Set(["/", "/about", "/gallery", "/commissions"]);
export function studioNavigation(settings, lang) {
  const a = settings.atelier || {};
  const sections = {
    identity: ["Identità","Identity"], logo: ["Logo","Logo"],
    appearance: ["Aspetto","Appearance"], navigation: ["Menù","Menu"]
  };
  const pages = [];
  for (const row of a.menu || initialMenu) {
    if (row.hidden || (row.id === "thoughts" && !settings.homepageThoughtsEnabled)) continue;
    const { id, href } = row;
    const title = label(a, lang, id, href || "Link");
    const custom = a.copy?.[lang]?.[id]?.trim() || a.copy?.en?.[id]?.trim();
    const page = pageMap[id];
    let section;
    let path = "/";
    let anchor = "";
    if (page) {
      section = page[0];
      sections[section] = custom ? [title,title] : page.slice(1,3);
      path = page[3];
      if (id === "shipping") anchor = "shipping";
    } else if (id.startsWith("link")) {
      section = id;
      sections[id] = [title,title];
      path = internal.has(href) ? href : null;
    } else {
      section = id === "search" ? "catalogue" : "navigation";
      if (id === "search") path = "/gallery";
      else anchor = id;
    }
    pages.push({ id, section, path, title, anchor });
    if (id === "home") sections.home = ["In evidenza","Featured"];
  }
  if (!sections.catalogue && pages.some(p => p.id === "search")) {
    pages.find(p => p.id === "search").section = "navigation";
  }
  sections.footer = ["Piè di pagina","Footer"];
  return { sections, pages };
}
