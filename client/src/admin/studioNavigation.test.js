import { studioNavigation } from "./studioNavigation.js";

describe("Studio menu", () => {
  it("keeps the storefront editor focused on visible content", () => {
    const {sections,pages} = studioNavigation({}, "en");
    expect(Object.keys(sections)).toEqual(["identity","logo","appearance","navigation",
      "intro","home","catalogue","bio","commissions","delivery","footer"]);
    expect(pages.map(page=>page.id)).not.toContain("thoughts");
  });

  it("mirrors the merchant order, labels and hidden items in both controls", () => {
    const menu = [{id:"gallery"},{id:"home"},{id:"about",hidden:true},{id:"link1",href:"https://example.invalid"}];
    const atelier = { menu, copy:{it:{gallery:"Miele",link1:"Contatti"}} };
    const {sections,pages} = studioNavigation({atelier},"it");
    expect(Object.keys(sections).slice(4)).toEqual(["catalogue","intro","home","link1","footer"]);
    expect(sections.catalogue).toEqual(["Miele","Miele"]);
    expect(pages.map(p=>p.title)).toEqual(["Miele","Home","Contatti"]);
    expect(pages[2].path).toBeNull();
  });

  it("keeps utility links editable even when catalogue is hidden", () => {
    const menu = [{id:"search"},{id:"thoughts"},{id:"testimonials"}];
    const {pages} = studioNavigation({atelier:{menu},homepageThoughtsEnabled:true},"en");
    expect(pages.map(p=>p.section)).toEqual(["navigation","navigation","navigation"]);
    expect(pages[1].anchor).toBe("thoughts");
  });
});
