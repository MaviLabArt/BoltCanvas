// A disposable, loopback-only NIP-01 relay with isolated sender and reader keys.
import { WebSocketServer } from "ws";
import { once } from "node:events";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import {generateSecretKey,getPublicKey,finalizeEvent,verifyEvent,getEventHash} from "nostr-tools/pure";
import {npubEncode} from "nostr-tools/nip19";
import {v2} from "nostr-tools/nip44";
import {decrypt} from "nostr-tools/nip04";
import {installQueue,deliveryWorker,relayExchange} from "./order-delivery.js";

export async function studioRelay(){
  const server=new WebSocketServer({port:0,host:"127.0.0.1",maxPayload:65536});
  await once(server,"listening");
  const local="ws://127.0.0.1:"+server.address().port;
  const shop=generateSecretKey(), buyer=generateSecretKey();
  const sender=getPublicKey(shop), to=getPublicKey(buyer);
  const seed="wss://discovery.invalid/", inbox="wss://buyer.invalid/", own="wss://shop.invalid/";
  const log=[];
  const db=new Database(":memory:");
  try{
    db.exec("CREATE TABLE orders(id TEXT PRIMARY KEY, status TEXT, clientId TEXT, contactNostr TEXT)");
    installQueue(db);
    const read=db.prepare("SELECT * FROM orders WHERE id=?");
    let legacy=false, rejectCopy=true, now=Date.now();
    server.on("connection",(ws,req)=>ws.on("message",data=>{
      const [type,id,filter]=JSON.parse(String(data));
      const send=(...args)=>ws.send(JSON.stringify(args));
      if(type==="REQ"){
        const who=filter.authors[0];
        if(!legacy)send("EVENT",id,finalizeEvent({
          kind:10050,tags:[["relay",who===sender?own:inbox]],
          content:"",created_at:Math.floor(now/1000)
        },who===sender?shop:buyer));
        send("EOSE",id);
      } else if(type==="EVENT"){
        const target=req.url;
        const ok=verifyEvent(id) && !(target==="/shop" && rejectCopy);
        if(ok)log.push({target,event:id});
        send("OK",id.id,ok,"");
      }
    }));
    const exchange=(url,request)=>relayExchange(local+"/"+new URL(url).hostname.split(".")[0],request);
    const worker=()=>deliveryWorker({db,orderById:id=>read.get(id),secret:shop,relays:[seed],
      allowed:[inbox,own],legacy:true,message:(o,status)=>"Test "+status,exchange,clock:()=>now});
    const put=db.prepare("INSERT INTO orders VALUES(?,'PENDING',?,?)");
    const status=db.prepare("UPDATE orders SET status=? WHERE id=?");
    put.run("1","nostr:"+to,npubEncode(sender));
    const unseal=(ev,key)=>{
      assert(verifyEvent(ev));
      const obj=JSON.parse(v2.decrypt(ev.content,v2.utils.getConversationKey(key,ev.pubkey)));
      if(ev.kind===1059){
        assert.equal(obj.kind,13);
        assert.equal(obj.pubkey,sender);
        return unseal(obj,key);
      }
      assert.equal(obj.kind,14);
      assert.equal(obj.id,getEventHash(obj));
      assert.equal(obj.pubkey,sender);
      assert.deepEqual(obj.tags,[["p",to]]);
      return obj;
    };
    for(const code of ["PAID","PREPARATION","SHIPPED"]){
      status.run(code,"1");
      if(rejectCopy){
        assert.equal(await worker()(),"partial");
        assert.equal(log.length,1);
        rejectCopy=false;
        now+=60000;
      }
      assert.equal(await worker()(),"accepted");
      status.run(code,"1");
      assert.equal(await worker()(),undefined);
      assert.equal(log.length,2);
      const [a,b]=log.splice(0);
      assert.equal(a.target,"/buyer");
      assert.equal(b.target,"/shop");
      const rumor=unseal(a.event,buyer);
      assert.equal(rumor.content,"Test "+code);
      assert.equal(unseal(b.event,shop).id,rumor.id);
    }
    legacy=true;
    put.run("2","guest",npubEncode(to));
    status.run("PAID","2");
    assert.equal(await worker()(),"accepted");
    assert.equal(log.length,1);
    const ev=log[0].event;
    assert(verifyEvent(ev));
    assert.equal(ev.pubkey,sender);
    assert.equal(ev.kind,4);
    assert.equal(await decrypt(buyer,sender,ev.content),"Order status · PAID");
    return true;
  } finally {
    shop.fill(0); buyer.fill(0); db.close();
    for(const socket of server.clients) socket.terminate();
    await new Promise(resolve=>server.close(resolve));
  }
}
