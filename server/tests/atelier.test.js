import { describe, expect, it } from "vitest";
import { validAtelier, validLink } from "../atelier.js";

describe("Public storefront preferences", () => {
  it("keeps translations when the secondary language is off", () => {
    expect(validAtelier({secondary:"",copy:{it:{gallery:"Dipinti"},fr:{gallery:"Miels"}}})).toBe(true);
  });
  it("allows relative paths and HTTPS links", () => {
    expect(validLink("/about")).toBe(true);
    expect(validAtelier({menu:[{id:"link1",hidden:false,href:"https://example.org/items"}]})).toBe(true);
  });
  it("rejects other schemes, network paths and credentials", () => {
    for (const url of ["//example.org","javascript:void(0)","https://user@example.org","http://example.org"]) {
      expect(validLink(url)).toBe(false);
    }
  });
  it("rejects unknown data and ambiguous menu entries", () => {
    const row = {id:"gallery",hidden:false};
    for (const config of [{menu:[row,row]},{menu:[{...row,href:"/"}]},
      {copy:{en:{smtpPass:"unused"}}},{secret:"unused"},{secondary:"en"},{accent:"red"}]) {
      expect(validAtelier(config)).toBe(false);
    }
  });
});
