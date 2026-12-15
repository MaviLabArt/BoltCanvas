import { it, expect } from "vitest";
import { once } from "node:events";
import { WebSocketServer } from "ws";
import { finalizeEvent, generateSecretKey, getPublicKey, verifyEvent } from "nostr-tools/pure";
import { relayExchange } from "../order-delivery.js";
import { buildOrderGiftWraps } from "../order-dm-nip17.js";

async function withRelay(handle, run) {
  const wss = new WebSocketServer({host:"127.0.0.1",port:0});
  await once(wss,"listening");
  const url="ws://127.0.0.1:"+wss.address().port+"/";
  wss.on("connection",ws=>handle(ws,url));
  try { await run(url); }
  finally {
    for(const ws of wss.clients) ws.terminate();
    await new Promise(resolve=>wss.close(resolve));
  }
}

it("authenticates with the shop identity only when required and retries the same gift wrap",async()=>{
  const secret=generateSecretKey();
  const recipient=getPublicKey(generateSecretKey());
  const event=buildOrderGiftWraps({senderSecret:secret,recipient,message:"synthetic"}).find(x=>x.recipient===recipient).event;
  const ids=[],auth=[];
  await withRelay((ws,url)=>{
    let ok=false;
    ws.on("message",raw=>{
      const [type,data]=JSON.parse(raw);
      if(type==="EVENT"){
        ids.push(data.id);
        if(!ok){
          ws.send(JSON.stringify(["OK",data.id,false,"auth-required: fixture"]));
          ws.send(JSON.stringify(["AUTH","fixture-challenge"]));
        } else ws.send(JSON.stringify(["OK",data.id,true,""]));
      } else if(type==="AUTH"){
        auth.push(data);
        ok=verifyEvent(data) && data.kind===22242 &&
          data.pubkey===getPublicKey(secret) &&
          data.tags.some(t=>t[0]==="challenge" && t[1]==="fixture-challenge") &&
          data.tags.some(t=>t[0]==="relay" && t[1]===url);
        ws.send(JSON.stringify(["OK",data.id,ok,""]));
      }
    });
  },async url=>{
    expect(await relayExchange(url,{event,authSecret:secret})).toBe(true);
  });
  expect(ids).toEqual([event.id,event.id]);
  expect(auth).toHaveLength(1);
  expect(event.pubkey).not.toBe(auth[0].pubkey);
});

it("does not expose the shop identity on a relay that accepts the event without authentication",async()=>{
  const secret=generateSecretKey();
  const event=finalizeEvent({kind:4,created_at:Math.floor(Date.now()/1000),tags:[],content:"synthetic"},secret);
  let auth=0;
  await withRelay(ws=>{
    ws.send(JSON.stringify(["AUTH","optional"]));
    ws.on("message",raw=>{
      const [type,data]=JSON.parse(raw);
      if(type==="AUTH") auth++;
      if(type==="EVENT") ws.send(JSON.stringify(["OK",data.id,true,""]));
    });
  },async url=>expect(await relayExchange(url,{event,authSecret:secret})).toBe(true));
  expect(auth).toBe(0);
});

it("does not mistake an incomplete inbox lookup for an empty inbox",async()=>{
  const secret=generateSecretKey();
  const key=getPublicKey(generateSecretKey());
  await withRelay(ws=>{
    ws.send(JSON.stringify(["AUTH","fixture"]));
    ws.on("message",raw=>{
      const [type,id]=JSON.parse(raw);
      if(type==="REQ") ws.send(JSON.stringify(["EOSE",id,["auth"]]));
      if(type==="AUTH") ws.send(JSON.stringify(["OK",id.id,false,"restricted: fixture"]));
    });
  },async url=>expect(relayExchange(url,{key,authSecret:secret})).rejects.toThrow());
});

it("never resends after rejected authentication",async()=>{
  const secret=generateSecretKey();
  const event=finalizeEvent({kind:4,created_at:Math.floor(Date.now()/1000),tags:[],content:"synthetic"},secret);
  let writes=0;
  await withRelay(ws=>{
    ws.send(JSON.stringify(["AUTH","fixture"]));
    ws.on("message",raw=>{
      const [type,data]=JSON.parse(raw);
      if(type==="EVENT"){ writes++; ws.send(JSON.stringify(["OK",data.id,false,"auth-required: fixture"])); }
      if(type==="AUTH") ws.send(JSON.stringify(["OK",data.id,false,"restricted: fixture"]));
    });
  },async url=>expect(relayExchange(url,{event,authSecret:secret})).rejects.toThrow());
  expect(writes).toBe(1);
});
