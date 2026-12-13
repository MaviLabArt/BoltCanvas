import { it, expect } from "vitest";
import { freshDb } from "./helpers.js";
import { buildNip05Response } from "../nip05-identities.js";

it("publishes only opted-in aliases while retaining all NIP-05 lookups", async () => {
  const { Settings } = await freshDb();
  const alias = { name:"atelier", npub:"aa".repeat(32) };
  const hidden = { name:"other", npub:"bb".repeat(32) };
  Settings.setAll({nostrAdditionalNip05Identities:[alias,{...hidden,showOnAbout:"true"}]});
  expect(Settings.getPublic().aboutNostrProfiles).toEqual([]);
  Settings.setAll({nostrAdditionalNip05Identities:[{...alias,showOnAbout:true},hidden]});
  Settings.setAll({nostrNip05:"shop@example.invalid"});
  expect(Settings.getPublic().aboutNostrProfiles).toEqual([alias]);
  expect(Settings.getPublic()).not.toHaveProperty("nostrAdditionalNip05Identities");
  Settings.setAll({nostrAdditionalNip05Identities:[{...alias,showOnAbout:false},hidden]});
  expect(Settings.getPublic().aboutNostrProfiles).toEqual([]);
  const result = await buildNip05Response({settings:Settings.getAll(),requestedName:"atelier"});
  expect(result.names).toEqual({atelier:alias.npub});
});
