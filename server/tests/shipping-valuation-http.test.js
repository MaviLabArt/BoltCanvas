import request from "supertest";
import {expect,it,vi} from "vitest";

const ledger = vi.hoisted(()=>({ln:vi.fn(),chain:vi.fn()}));
vi.mock("../pay.js",async load=>({...await load(),PAYMENT_PROVIDER:"lnurl",ONCHAIN_PROVIDER:"xpub",
  ensureBtcWalletId:async()=>"",createInvoiceSats:ledger.ln,createOnchainPaymentForOrder:ledger.chain}));

it("indexes shipping independently, requires accepted shipping totals and keeps invoices frozen",async()=>{
  process.env.STUDIO_PRICING="true";
  const {app}=await import("../index.js");
  const {Products,Orders,Pricing,Settings}=await import("../db.js");
  const agent=request.agent(app),admin=request.agent(app);
  const path="/api/admin/valuation/shipping/preset";
  const zones=[{id:"domestic",name:"Italy",countries:["IT"],priceSats:20000},{id:"all",name:"Worldwide",countries:["ALL"],priceSats:40000}];
  Settings.setAll({shippingZones:zones});
  const a=Products.create({title:"A",images:[],priceSats:100000});
  const b=Products.create({title:"B",images:[],priceSats:100000,shippingZoneOverrides:[{id:"domestic",priceSats:10000}]});
  await agent.get(path).expect(401);
  await agent.put(path).send({}).expect(401);
  await agent.post(path+"/restore").send({}).expect(401);
  await admin.post("/api/admin/login").send({pin:process.env.ADMIN_PIN}).expect(200);
  let {body:s}=await admin.get(path).expect(200);
  expect(s.unit).toBe("sats");
  ({body:s}=await admin.get(path+"?unit=EUR").expect(200));
  expect(Pricing.snapshot().config.enabled).toBe(false);
  expect(s.latest.rate).toBe("78000");
  expect(Settings.getAll().shippingZones).toEqual(zones);
  const body={unit:"EUR",domesticCountry:"IT",token:s.token,confirm:true,
    zones:[{id:"domestic",name:"Italy",countries:["IT"],value:"20"},{id:"all",name:"Worldwide",countries:["ALL"],value:"35"}],
    overrides:[{productId:b.id,zoneId:"domestic",value:"0"}]};
  await admin.put(path).send({...body,zones:[{...body.zones[0],value:"-1"}]}).expect(400);
  expect(Settings.getAll().shippingZones).toEqual(zones);
  ({body:s}=await admin.put(path).send(body).expect(200));
  expect(s.savedUnit).toBe("EUR");
  expect(Pricing.shipping.active()).toBe(3);
  expect(Products.get(b.id).shippingZoneOverrides[0].priceSats).toBe(0);
  expect(Products.get(a.id).priceSats).toBe(100000);
  await admin.put("/api/admin/settings").send({shippingZones:zones}).expect(409);
  await admin.put("/api/admin/products/"+b.id).send({shippingZoneOverrides:[]}).expect(409);
  await admin.put(path).send(body).expect(409);
  for(const url of ["/api/products","/api/products/"+b.id,"/api/public-settings"]){
    const {text}=await agent.get(url).expect(200);
    expect(text).not.toMatch(/"shippingValuationActive"|"shipping_valuation"|"amount":"20"|"rate":"78000"/);
  }
  expect((await agent.get("/api/public-settings").expect(200)).body.shippingAutomatic).toBe(true);
  expect((await agent.post("/api/checkout/shipping-quote").send({country:"IT",items:[{productId:a.id,qty:1},{productId:b.id,qty:1}]}).expect(200)).body).toEqual({shippingSats:26000});
  const customer={name:"Test",surname:"Test",city:"Test",address:"Test 1",postalCode:"12345",
    province:"GE",country:"IT",contactPhone:"12345678",contactEmail:"test@example.invalid"};
  const buy=(paymentMethod,expectedShippingSats)=>agent.post("/api/checkout/create-invoice").send({
    customer,items:[{productId:a.id,qty:1,expectedPriceSats:100000},{productId:b.id,qty:1,expectedPriceSats:100000}],
    paymentMethod,expectedShippingSats});
  expect((await buy("lightning",20000).expect(409)).body).toEqual({error:"SHIPPING_CHANGED",shippingSats:26000});
  await buy("onchain").expect(409);
  expect(ledger.ln).not.toHaveBeenCalled();expect(ledger.chain).not.toHaveBeenCalled();
  ledger.ln.mockImplementationOnce(async ({amount})=>{
    expect(amount).toBe(226000);return {paymentHash:"shipping-lock",paymentRequest:"synthetic"};
  });
  ledger.chain.mockImplementationOnce(async ({amountSats})=>{
    expect(amountSats).toBe(226000);return {onchainId:"test",onchainAmountSats:amountSats,onchainAddress:"simulated"};
  });
  const ln=await buy("lightning",26000).expect(200);
  const chain=await buy("onchain",26000).expect(200);
  const backup=s.backups[0].id;
  ({body:s}=await admin.post(path+"/restore").send({id:backup,token:s.token,confirm:true}).expect(200));
  expect(s.savedUnit).toBe("sats");
  expect(Pricing.shipping.active()).toBe(0);
  expect(Settings.getAll().shippingZones).toEqual(zones);
  expect(Products.get(b.id).shippingZoneOverrides[0].priceSats).toBe(10000);
  for(const order of [ln,chain]){
    const saved=Orders.get(order.body.orderId);
    expect(saved.shippingSats).toBe(26000);
    expect(saved.totalSats).toBe(226000);
  }
});
