import Database from "better-sqlite3";
import {expect,it} from "vitest";
import {valuation} from "../valuation.js";
import {shippingConvert} from "../shipping-valuation.js";
function setup(){
  let time=1800000000000,rate="78000";
  const db=new Database(":memory:");
  db.pragma("foreign_keys=ON");
  db.exec(`CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
  CREATE TABLE products(id TEXT PRIMARY KEY,title TEXT,widthCm INTEGER,heightCm INTEGER,
    priceSats INTEGER,available INTEGER,hidden INTEGER,artworkStatus TEXT,quantityAvailable INTEGER,
    displayOrder INTEGER,shippingZoneOverrides TEXT NOT NULL DEFAULT '[]');`);
  const zones=[{id:"domestic",name:"Italy",countries:["IT"],priceSats:20000},{id:"all",name:"World",countries:["ALL"],priceSats:0}];
  db.prepare("INSERT INTO settings VALUES('shippingZones',?)").run(JSON.stringify(zones));
  db.prepare("INSERT INTO products VALUES('a','A',50,40,100000,1,0,'for_sale',1,1,?)").run(JSON.stringify([{id:"domestic",priceSats:10000}]));
  const svc=valuation(db,{clock:()=>time,fetchRate:async()=>{if(!rate)throw Error("offline");return {rate,time,source:"mempool"}}});
  const readZones=()=>JSON.parse(db.prepare("SELECT value FROM settings WHERE key='shippingZones'").get().value);
  const items=()=>[{productId:"a",shippingZoneOverrides:JSON.parse(db.prepare("SELECT shippingZoneOverrides FROM products WHERE id='a'").get().shippingZoneOverrides)}];
  const advance=async (next,min=15)=>{rate=next;time+=min*60000;await svc.tick();};
  const enable=async()=>{svc.shipping.configure({enabled:true,revision:svc.shipping.snapshot().revision});await svc.tick();};
  const batch=(mode="dynamic",amount="20")=>{
    const s=svc.shipping.snapshot();
    return {confirm:true,revision:s.revision,rate:s.latest?.rate,rows:s.rows.map(r=>({...r,mode,amount:r.zoneId==="all"?"0":amount,
      priceSats:mode==="fixed"?r.priceSats:shippingConvert(r.zoneId==="all"?"0":amount,s.latest.rate,s.currency,s.step)}))};
  };
  return {db,svc,zones,readZones,items,advance,enable,batch};
}
it("keeps free shipping at zero and validates decimal precision",()=>{
  expect(shippingConvert("0.00","78000","EUR",1000)).toBe(0);
  expect(shippingConvert("20","78000","EUR",1000)).toBe(26000);
  expect(()=>shippingConvert("0.001","78000","EUR",1000)).toThrow();
  expect(()=>shippingConvert("-1","78000","EUR",1000)).toThrow();
});
it("shares the verified feed even with artwork pricing off, updates both directions, and preserves orders of precedence",async()=>{
  const {db,svc,zones,readZones,items,advance,enable,batch}=setup();
  await enable();
  expect(readZones()).toEqual(zones);
  expect(svc.snapshot().config.enabled).toBe(false);
  const id=svc.shipping.batch(batch());
  expect(readZones().map(z=>z.priceSats)).toEqual([26000,0]);
  expect(items()[0].shippingZoneOverrides[0].priceSats).toBe(26000);
  await advance("65000");
  expect(readZones()[0].priceSats).toBe(31000);
  expect(items()[0].shippingZoneOverrides[0].priceSats).toBe(31000);
  expect(svc.shipping.guard(readZones()[0],items())).toBe(true);
  await advance("100000");
  expect(readZones()[0].priceSats).toBe(20000);
  expect(db.prepare("SELECT priceSats FROM products WHERE id='a'").get().priceSats).toBe(100000);
  await advance(null,49*60);
  expect(()=>svc.shipping.guard(readZones()[0],items())).toThrow("PRICE_UNAVAILABLE");
  expect(svc.shipping.guard(readZones()[1],items())).toBe(true);
  svc.shipping.restore({id,confirm:true});
  expect(readZones()).toEqual(zones);
  expect(items()[0].shippingZoneOverrides[0].priceSats).toBe(10000);
  db.close();
});
it("rejects stale drafts atomically, protects active tariffs and freezes without a fresh quote",async()=>{
  const {db,svc,readZones,advance,enable,batch}=setup();
  await enable();
  const plan=batch();
  svc.shipping.batch(plan);
  expect(()=>svc.shipping.batch(plan)).toThrow("CONFLICT");
  expect(()=>svc.shipping.guardSettings({shippingZones:[]})).toThrow("ACTIVE");
  expect(()=>svc.shipping.guardProduct("a",[])).toThrow("ACTIVE");
  expect(()=>svc.shipping.configure({enabled:false,revision:svc.shipping.snapshot().revision})).toThrow("ACTIVE");
  await advance(null,49*60);
  const freeze=svc.shipping.batch(batch("fixed"));
  expect(svc.shipping.active()).toBe(0);
  expect(readZones()[0].priceSats).toBe(26000);
  expect(()=>svc.shipping.restore({id:freeze,confirm:true})).toThrow("STALE");
  svc.shipping.configure({enabled:false,revision:svc.shipping.snapshot().revision});
  db.close();
});

it("saves a single fiat preset, converts at purchase independently of materialized previews, and restores safely",async()=>{
  const {db,svc,zones,readZones,items,advance}=setup();
  const fixed=svc.shipping.preset();
  expect(fixed.unit).toBe("sats");
  await svc.shippingQuote("CHF");
  const draft=svc.shipping.preset("CHF");
  expect(draft.latest.rate).toBe("78000");
  expect(draft.savedUnit).toBe("sats");
  const save={unit:"CHF",domesticCountry:"IT",token:draft.token,confirm:true,
    zones:[{id:"domestic",name:"Italy",countries:["IT"],value:"20"},{id:"all",name:"World",countries:["ALL"],value:"0"},
      {id:"country-US",name:"USA",countries:["US"],value:"30"}],
    overrides:[{productId:"a",zoneId:"domestic",value:"10"}]};
  const id=svc.shipping.savePreset(save);
  const approved=svc.shipping.preset();
  expect(approved.unit).toBe("CHF");
  expect(svc.snapshot().config.currency).toBe("EUR");
  expect(svc.snapshot().config.enabled).toBe(false);
  expect(readZones()[0].priceSats).toBe(26000);
  expect(svc.shipping.checkout(readZones()[0],items()).amount).toBe(13000);
  expect(()=>svc.shipping.savePreset(save)).toThrow("CONFLICT");
  await advance("65000",5);
  expect(svc.shipping.preset().rows.find(r=>!r.productId&&r.zoneId==="domestic").value).toBe("20");
  // Even a stale or tampered materialized sats value cannot determine an indexed checkout.
  expect(svc.shipping.checkout({...readZones()[0],priceSats:1},[{productId:"x",qty:2}])).toEqual({amount:62000,indexed:true});
  expect(svc.shipping.checkout(readZones()[0],[{...items()[0],shippingZoneOverrides:[{id:"domestic",priceSats:1}]}]).amount).toBe(16000);
  expect(svc.shipping.checkout(readZones()[1],[{productId:"x",qty:1}]).amount).toBe(0);
  expect((await svc.shippingQuote()).rate).toBe("65000");
  const updated=svc.shipping.preset();
  expect(updated.token).toBe(approved.token);
  svc.shipping.restorePreset({id,confirm:true,token:updated.token});
  expect(readZones()).toEqual(zones);
  expect(items()[0].shippingZoneOverrides[0].priceSats).toBe(10000);
  expect(svc.shipping.preset().unit).toBe("sats");
  db.close();
});
