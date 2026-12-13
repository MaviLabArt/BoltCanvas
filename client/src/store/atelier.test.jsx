import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { SettingsContext, useSettings } from "./settings.jsx";
import { StorefrontLanguageProvider, useStorefrontLanguage } from "./storefrontLanguage.jsx";
import { label, isAtelierFrame, atelierPreviewPath, atelierRead } from "./atelier.js";

function Sample() {
  const { settings } = useSettings();
  const { language, setLanguage } = useStorefrontLanguage();
  return <button onClick={()=>setLanguage("fr")}>{language} {settings?.heroTitleLine}</button>;
}
function frame(settings) {
  return <SettingsContext.Provider value={{settings}}>
    <StorefrontLanguageProvider><Sample/></StorefrontLanguageProvider>
  </SettingsContext.Provider>;
}
describe("Studio languages", () => {
  it("handles configuration arriving after mount and restores English if disabled", () => {
    localStorage.removeItem("ls-storefront-language");
    const {rerender}=render(frame(null));
    const settings = { heroTitleLine:"Honey", atelier:{secondary:"fr",copy:{fr:{heroTitleLine:"Miel"}}} };
    rerender(frame(settings));
    fireEvent.click(screen.getByText("en Honey"));
    expect(screen.getByText("fr Miel")).toBeInTheDocument();
    rerender(frame({...settings,atelier:{secondary:""}}));
    expect(screen.getByText("en Honey")).toBeInTheDocument();
    localStorage.removeItem("ls-storefront-language");
  });
  it("preserves artist defaults and falls back to merchant labels", () => {
    expect(label({}, "it","gallery")).toBe("Dipinti");
    expect(label({copy:{en:{gallery:"Honey"}}},"de","gallery")).toBe("Honey");
  });
});


describe("Private editorial frame", () => {
  it("recognizes the same-origin frame without requiring a demo build", () => {
    const location = {search:"?atelierPreview=1",origin:"https://shop.example"};
    expect(isAtelierFrame({location,parent:{location}})).toBe(true);
    expect(isAtelierFrame({location,parent:{location:{origin:"https://other.example"}}})).toBe(false);
    const top = {location}; top.parent = top;
    expect(isAtelierFrame(top)).toBe(false);
    expect(isAtelierFrame({location:{...location,search:""},parent:{location}})).toBe(false);
  });
  it("limits the frame to editorial pages and read-only requests", () => {
    expect(atelierPreviewPath("/about")).toBe("/about");
    expect(atelierPreviewPath("/checkout")).toBe("/");
    expect(atelierRead("get","/products")).toBe(true);
    expect(atelierRead("post","/public/commissions")).toBe(false);
    expect(atelierRead("put","/cart")).toBe(false);
    expect(atelierRead("get","/admin/settings")).toBe(false);
  });
});
