import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { vi } from "vitest";
import { nip19 } from "nostr-tools";
import AboutNostr from "./AboutNostr.jsx";
import { fetchProfilesForEvents } from "../nostr/profiles.js";

vi.mock("../nostr/profiles.js",()=>({fetchProfilesForEvents:vi.fn()}));
const key = "aa".repeat(32);
const settings = {nostrNpub:key,nostrNip05:"test@example.invalid",storeName:"Atelier"};
describe("About Nostr",()=>{
  it("uses the configured key for the profile link and copies canonical npub",async()=>{
    fetchProfilesForEvents.mockResolvedValue({[key]:{name:"Artist",picture:"https://example.invalid/avatar.png"}});
    const writeText=vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator,"clipboard",{value:{writeText},configurable:true});
    const {container}=render(<AboutNostr settings={settings} language="it"/>);
    await screen.findByText("Artist");
    expect(container.querySelector("img")).toHaveAttribute("referrerpolicy","no-referrer");
    const npub=nip19.npubEncode(key);
    expect(screen.getByRole("link")).toHaveAttribute("href","https://njump.me/"+npub);
    fireEvent.click(screen.getByRole("button"));
    await screen.findByText("Copiata");
    expect(writeText).toHaveBeenCalledWith(npub);
  });
  it("keeps an address readable without a key and ignores private alias settings",()=>{
    const {container}=render(<AboutNostr language="en" settings={{nostrNip05:"test@example.invalid",
      nostrAdditionalNip05Identities:[{name:"other",npub:key}]}}/>);
    expect(screen.getByText("test@example.invalid")).toBeVisible();
    expect(container.querySelector("a")).toBeNull();
  });
  it("shows a fallback for an opted-in alias without relay data",async()=>{
    fetchProfilesForEvents.mockRejectedValue(new Error("offline"));
    render(<AboutNostr settings={{aboutNostrProfiles:[{name:"atelier",npub:key}]}} language="en"/>);
    expect(screen.getByText("atelier")).toBeVisible();
    expect(screen.getByRole("link")).toHaveTextContent("Open on Nostr");
  });
});
