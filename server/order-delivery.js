import WebSocket from "ws";
import { randomUUID } from "node:crypto";
import { finalizeEvent, getPublicKey, verifyEvent } from "nostr-tools/pure";
import { decode } from "nostr-tools/nip19";
import { encrypt } from "nostr-tools/nip04";
import { normalizeDmRelay, selectDmRoute, buildOrderGiftWraps } from "./order-dm-nip17.js";

export function contactKey(value) {
  const id = String(value || "").trim().replace(/^nostr:/i,"");
  if (/^[a-f0-9]{64}$/i.test(id)) return id.toLowerCase();
  if (!/^(npub|nprofile)1/i.test(id) || id.length>1024) return "";
  try {
    const {type,data}=decode(id);
    return type==="npub"?data:type==="nprofile"?data.pubkey:"";
  } catch { return ""; }
}

// Guests may use an operator-approved NIP-05 directory. Pin its mapping at checkout,
// before an invoice exists. Never use this lookup to authenticate a customer.
export async function guestContact(value, domains, lookup) {
  if (contactKey(value)) return value;
  const alias = String(value || "").trim().toLowerCase();
  const match = /^([a-z0-9._-]{1,64})@([a-z0-9.-]{1,240}\.[a-z]{2,63})$/.exec(alias);
  if (!match || !String(domains || "").toLowerCase().split(",").map(x=>x.trim()).includes(match[2])) return "";
  const key = await lookup(alias);
  return /^[a-f0-9]{64}$/.test(key) ? key : "";
}

export function destination(order) {
  const signed = /^nostr:([0-9a-f]{64})$/.exec(order.clientId)?.[1];
  return {key:signed || contactKey(order.contactNostr), authenticated:!!signed};
}

// A completed read requires EOSE. A successful write requires OK for this exact id.
export function relayExchange(url, request) {
  return new Promise((resolve,reject)=>{
    const ws=new WebSocket(url,{handshakeTimeout:4000,maxPayload:65536,perMessageDeflate:false});
    let sub=randomUUID();
    const events=[];
    let done=false, challenge="", authId="", authNeeded=false, authenticated=false;
    const prefix=value=>typeof value==="string" && value.startsWith("auth-required:");
    function finish(value){
      if(done) return;
      done=true;
      clearTimeout(timer);
      ws.terminate();
      if(value===undefined) reject(Error("relay unavailable or authentication required"));
      else resolve(value);
    }
    const timer=setTimeout(()=>finish(),10000);
    function sendRequest(){
      ws.send(JSON.stringify(request.event ? ["EVENT",request.event] :
        ["REQ",sub,{kinds:[10050],authors:[request.key],limit:1}]));
    }
    function authenticate(){
      if(done || !authNeeded || authId || !challenge) return;
      if(!request.authSecret || authenticated) return finish();
      const event=finalizeEvent({kind:22242,created_at:Math.floor(Date.now()/1000),
        tags:[["relay",new URL(url).href],["challenge",challenge]],content:""},request.authSecret);
      authId=event.id;
      ws.send(JSON.stringify(["AUTH",event]));
    }
    function requireAuth(){
      if(!request.authSecret || authenticated) return finish();
      authNeeded=true;
      authenticate();
    }
    ws.on("error",()=>finish()).on("close",()=>finish());
    ws.on("open",sendRequest);
    ws.on("message",bytes=>{
      try {
        const [kind,id,data,reason]=JSON.parse(bytes.toString());
        if(kind==="AUTH"){
          if(typeof id!=="string" || !id || id.length>4096) return finish();
          if(authId && challenge!==id) return finish();
          challenge=id;
          authenticate();
          return;
        }
        if(kind==="OK" && authId && id===authId){
          if(data!==true) return finish();
          authId="";
          authenticated=true;
          authNeeded=false;
          if(!request.event){
            ws.send(JSON.stringify(["CLOSE",sub]));
            sub=randomUUID();
            events.length=0;
          }
          // Re-submit the identical signed event, never rewrap it.
          sendRequest();
          return;
        }
        if(request.event){
          if(kind==="OK" && id===request.event.id){
            if(data===false && prefix(reason)) requireAuth();
            else finish(data===true);
          }
        } else if(id===sub){
          if(kind==="EVENT"){
            if(events.length>=8) return finish();
            events.push(data);
          }
          if(kind==="EOSE"){
            const hints=Array.isArray(data)?data:[];
            if(hints.includes("auth")) requireAuth();
            else if(hints.includes("more") && events.length===0) finish();
            else if(!authNeeded) finish(events);
          }
          if(kind==="CLOSED"){
            if(prefix(data)) requireAuth();
            else finish();
          }
        }
      } catch { finish(); }
    });
  });
}

export function installQueue(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS order_delivery(
    orderId TEXT REFERENCES orders(id) ON DELETE CASCADE, status TEXT,
    state TEXT DEFAULT 'queued', attempts INTEGER DEFAULT 0, due INTEGER DEFAULT 0,
    lease TEXT, plan TEXT, recipientOk INTEGER DEFAULT 0, copyOk INTEGER DEFAULT 0,
    PRIMARY KEY(orderId,status))`);
  // No backfill of historical orders. The transition and queue entry commit together.
  for(const [name,operation] of [["new","INSERT"],["change","UPDATE OF status"]]){
    db.exec(`CREATE TRIGGER IF NOT EXISTS dm_${name} AFTER ${operation} ON orders
      WHEN NEW.status IN ('PAID','PREPARATION','SHIPPED')
      ${name==="change"?"AND OLD.status IS NOT NEW.status":""}
      AND (NEW.clientId LIKE 'nostr:%' OR length(trim(NEW.contactNostr))>0)
      BEGIN INSERT INTO order_delivery(orderId,status) VALUES(NEW.id,NEW.status)
      ON CONFLICT(orderId,status) DO NOTHING; END;`);
  }
}

export function deliveryWorker({db,secret,relays,allowed=[],legacy=false,mode="auto",
  message,orderById,exchange=relayExchange,clock=Date.now}) {
  const approved = values=>[...new Set(values.map(normalizeDmRelay).filter(Boolean))].slice(0,12);
  const seeds=approved(relays);
  const targets=approved([...allowed,...seeds]);
  async function route(key, fallback=false){
    const reads=await Promise.allSettled(seeds.map(url=>exchange(url,{key,authSecret:secret})));
    const events=reads.flatMap(r=>r.status==="fulfilled"?r.value:[]);
    const valid=events.filter(e=>e && e.created_at<=Math.floor(clock()/1000)+300);
    const complete=reads.length>0 && reads.every(r=>r.status==="fulfilled") && events.length===0;
    return selectDmRoute({recipient:key,events:valid,allowedRelays:targets,
      discoveryComplete:complete,legacyFallback:fallback});
  }
  async function prepare(order,status){
    const {key,authenticated}=destination(order);
    if(!key || !seeds.length) throw Error("recipient");
    const text=authenticated?message(order,status):"Order status · "+status;
    const choice=mode==="nip04"?{protocol:"nip04"}:await route(key,legacy);
    if(choice.protocol==="nip04"){
      const content=await encrypt(secret,key,text);
      const event=finalizeEvent({kind:4,content,tags:[["p",key]],created_at:Math.floor(clock()/1000)},secret);
      return {event,urls:seeds};
    }
    if(choice.protocol!=="nip17") throw Error("discovery");
    const [buyer,shop]=buildOrderGiftWraps({senderSecret:secret,recipient:key,message:text});
    return {event:buyer.event,urls:choice.relays,copy:shop?.event};
  }
  async function publish(event,urls){
    if(!verifyEvent(event)) throw Error("invalid event");
    const results=await Promise.allSettled(urls.filter(url=>targets.includes(url))
      .map(url=>exchange(url,{event,authSecret:secret})));
    return results.some(r=>r.status==="fulfilled" && r.value===true);
  }
  return async function drain(){
    if(!secret) return;
    const lease=randomUUID();
    const job=db.prepare(`UPDATE order_delivery SET lease=?,due=?,attempts=attempts+1 WHERE rowid=(
      SELECT rowid FROM order_delivery WHERE state IN ('queued','retry','partial') AND due<=?
      ORDER BY due,rowid LIMIT 1) RETURNING *`).get(lease,clock()+120000,clock());
    if(!job) return;
    const update=(fields,...values)=>{
      if(!db.prepare("UPDATE order_delivery SET "+fields+" WHERE lease=?").run(...values,lease).changes)
        throw Error("stale lease");
    };
    let state="retry";
    try {
      // Persist signed ciphertext BEFORE sending. Reuse ids even after a lost acknowledgement.
      const plan=job.plan?JSON.parse(job.plan):await prepare(orderById(job.orderId),job.status);
      if(!job.plan) update("plan=?",JSON.stringify(plan));
      if(!job.recipientOk){
        if(!await publish(plan.event,plan.urls)) throw Error("no ack");
        update("recipientOk=1");
      }
      if(plan.copy && !job.copyOk){
        state="partial";
        const inbox=await route(getPublicKey(secret));
        if(inbox.protocol==="nip17"){
          if(!await publish(plan.copy,inbox.relays)) throw Error("copy");
          update("copyOk=1");
        } else if(inbox.reason!=="no-inbox") throw Error("copy routing");
      }
      state="accepted";
    } catch {
      if(job.attempts>=6) state=state==="partial"?"copy_failed":"failed";
    }
    update("state=?,due=?,lease=NULL,plan=CASE WHEN ?='accepted' THEN NULL ELSE plan END",
      state,clock()+30000*2**Math.min(6,job.attempts-1),state);
    return state;
  };
}
