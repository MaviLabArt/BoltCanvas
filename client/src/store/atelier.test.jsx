import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { SettingsContext, useSettings } from "./settings.jsx";
import { StorefrontLanguageProvider, useStorefrontLanguage } from "./storefrontLanguage.jsx";
import { label } from "./atelier.js";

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
