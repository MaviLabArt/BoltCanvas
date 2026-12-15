import request from "supertest";
import {expect,it,vi} from "vitest";

const ledger = vi.hoisted(()=>({ln:vi.fn(),chain:vi.fn()}));
vi.mock("../pay.js",async load=>({...await load(),PAYMENT_PROVIDER:"lnurl",ONCHAIN_PROVIDER:"xpub",
  ensureBtcWalletId:async()=>"",createInvoiceSats:ledger.ln,createOnchainPaymentForOrder:ledger.chain}));

it("keeps fiat private, rechecks carts, preserves manual values and locks both payment requests",async()=>{
  process.env.STUDIO_PRICING="true";
  const {app}=await import("../index.js");
  const {Products,Orders,Pricing}=await import("../db.js");
  const agent=request.agent(app), admin=request.agent(app);
  const path="/api/admin/valuation";
  await agent.get(path).expect(401);
  await agent.post(path+"/convert").send({}).expect(401);
  await admin.post("/api/admin/login").send({pin:process.env.ADMIN_PIN}).expect(200);
  const p=Products.create({title:"Study",images:[],widthCm:50,heightCm:40,priceSats:100001});
  const {config,revision}=Pricing.snapshot();
  const {body:state}=await admin.put(path).send({revision,config:{...config,artist:true,enabled:true}}).expect(200);
  expect(state.latest.rate).toBe("78000");
  const edit="/api/admin/products/"+p.id;
  const {body:{valuation:v}}=await admin.get(edit).expect(200);
  const value={token:v.token,revision:v.revision,mode:"dynamic",amount:"585.00",override:"6.5",rate:v.latest.rate};
  await admin.put(edit).send({valuation:value,priceSats:1,title:"wrong"}).expect(409);
  expect(Products.get(p.id).title).toBe("Study");
  await admin.put(edit).send({valuation:value,priceSats:750000}).expect(200);
  await admin.put(edit).send({valuation:value,priceSats:750000}).expect(409);
  await admin.put(edit).send({priceSats:1}).expect(409);
  await admin.put(path).send({revision:state.revision,config:{...state.config,coefficient:"8.25"}}).expect(200);
  expect(Pricing.detail(p.id).rule.amount).toBe("585.00");
  for(const url of ["/api/products","/api/products/"+p.id,"/api/public-settings"]){
    const {text}=await agent.get(url).expect(200);
    expect(text).not.toMatch(/"valuation"|"coefficient"|"amount":"585.00"|"rate":"78000"|"override":"6.5"/);
  }
  const customer={name:"Test",surname:"Test",city:"Test",address:"Test 1",postalCode:"12345",
    province:"GE",country:"IT",contactPhone:"12345678",contactEmail:"test@example.invalid"};
  const buy=(paymentMethod,expectedPriceSats)=>agent.post("/api/checkout/create-invoice").send({
    customer,items:[{productId:p.id,qty:1,expectedPriceSats}],paymentMethod});
  await buy("lightning",100001).expect(409);
  await buy("onchain").expect(409);
  expect(ledger.ln).not.toHaveBeenCalled();
  expect(ledger.chain).not.toHaveBeenCalled();
  ledger.ln.mockImplementationOnce(async ({amount})=>{
    expect(amount).toBe(750000);
    return {paymentHash:"test-price-lock",paymentRequest:"synthetic"};
  });
  ledger.chain.mockImplementationOnce(async ({amountSats})=>{
    expect(amountSats).toBe(750000);
    return {onchainId:"test",onchainAmountSats:amountSats,onchainAddress:"simulated"};
  });
  const a=await buy("lightning",750000).expect(200);
  const b=await buy("onchain",750000).expect(200);
  const current=Pricing.detail(p.id);
  await admin.put(edit).send({priceSats:343125,valuation:{
    token:current.token,revision:current.revision,mode:"fixed"}}).expect(200);
  expect(Products.get(p.id).priceSats).toBe(343125);
  for (const {body} of [a,b]){
    const locked=Orders.get(body.orderId);
    expect(locked.totalSats).toBe(750000);
    expect(locked.items[0].priceSats).toBe(750000);
  }
  expect(Orders.get(b.body.orderId).onchainAmountSats).toBe(750000);
  expect(Orders.get(a.body.orderId).paymentRequest).toBe("synthetic");
});
