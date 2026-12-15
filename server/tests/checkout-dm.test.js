import request from "supertest";
import {it,expect,vi} from "vitest";
import {finalizeEvent,generateSecretKey,getPublicKey,verifyEvent} from "nostr-tools/pure";
import {npubEncode} from "nostr-tools/nip19";
import {decrypt} from "nostr-tools/nip04";
import {destination} from "../order-delivery.js";

vi.mock("../pay.js",async load=>({...await load(),PAYMENT_PROVIDER:"lnurl",
  LIGHTNING_PAYMENT_PROVIDER:"lnurl",ensureBtcWalletId:async()=>"",
  createInvoiceSats:async()=>({paymentHash:"checkout-fixture",paymentRequest:"simulation"})}));

it("only the signed buyer owns a checkout and can decrypt its order notification",async()=>{
  const {app}=await import("../index.js");
  const {Orders,Products,createOrderDelivery}=await import("../db.js");
  const agent=request.agent(app), buyer=generateSecretKey(), shop=generateSecretKey();
  const key=getPublicKey(buyer), other=npubEncode(getPublicKey(generateSecretKey()));
  const {body:{challenge}}=await agent.get("/api/nostr/login/challenge").set("Host","shop.test").expect(200);
  const event=finalizeEvent({kind:27235,content:"",created_at:Math.floor(Date.now()/1000),
    tags:[["challenge",challenge],["domain","shop.test"]]},buyer);
  const login=e=>agent.post("/api/nostr/login/verify").set("Host","shop.test").send({event:e});
  await login({...event,content:"tampered"}).expect(400);
  await login(event).expect(200);
  await login(event).expect(400);
  const p=Products.create({title:"test",images:[],priceSats:52000,isUnique:false,quantityAvailable:3});
  const item={productId:p.id,qty:1};
  const customer={name:"Test",surname:"Test",city:"Test",address:"Test 1",postalCode:"12345",
    province:"GE",country:"IT",contactPhone:"12345678",contactEmail:"test@example.invalid",contactNostr:other};
  const buy=items=>agent.post("/api/checkout/create-invoice").set("Host","shop.test")
    .send({customer,items,paymentMethod:"lightning",clientId:"nostr:"+getPublicKey(shop)});
  await buy([item,item]).expect(400);
  await buy([{...item,qty:-1}]).expect(400);
  const {body:{orderId}}=await buy([item]).expect(200);
  const order=Orders.get(orderId);
  expect(destination(order)).toEqual({key,authenticated:true});
  expect(order.contactNostr).toBe(other);
  const history=await agent.get("/api/orders/mine").set("Host","shop.test").expect(200);
  expect(history.body[0].id).toBe(orderId);
  expect((await request(app).get("/api/orders/mine")).body).toEqual([]);
  const admin=request.agent(app);
  await admin.post("/api/admin/login").send({pin:process.env.ADMIN_PIN}).expect(200);
  const adminList=await admin.get("/api/admin/orders").expect(200);
  for(const result of [history,adminList]){
    expect(result.headers["cache-control"]).toContain("no-store");
    for(const field of ["clientId","lnurlVerifyUrl","boltzRefundPrivKey","xpubIndex"])
      expect(result.body[0]).not.toHaveProperty(field);
  }
  const fault=vi.spyOn(Products,"consumeStock").mockImplementationOnce(()=>{throw Error("abort")});
  expect(()=>Orders.markPaidByHash(order.paymentHash)).toThrow("abort");
  fault.mockRestore();
  expect(Orders.get(orderId).status).toBe("PENDING");
  expect(Orders.markPaidByHash(order.paymentHash).__justPaid).toBe(true);
  const received=[];
  const worker=createOrderDelivery({secret:shop,mode:"nip04",message:(_,status)=>status,
    relays:["wss://fixture.invalid"],exchange:async(url,{event})=>{
      expect(verifyEvent(event)).toBe(true);
      received.push(await decrypt(buyer,getPublicKey(shop),event.content));return true;
    }});
  for(const state of ["PAID","PREPARATION","SHIPPED"]){
    Orders.setStatus(orderId,state);
    expect(await worker()).toBe("accepted");
    expect(await worker()).toBeUndefined();
  }
  expect(received).toEqual(["PAID","PREPARATION","SHIPPED"]);
  expect(Orders.markPaidByHash(order.paymentHash).status).toBe("SHIPPED");
  await admin.post("/api/admin/orders/"+orderId+"/status").send({status:"PAID"}).expect(409);
  expect(Products.get(p.id).quantityAvailable).toBe(2);
});
