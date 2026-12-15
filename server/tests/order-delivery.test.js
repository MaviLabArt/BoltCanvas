import {it,expect} from "vitest";
import {studioRelay} from "../studio-relay.mjs";
import {createOrderDelivery,Orders} from "../db.js";
import {destination,guestContact} from "../order-delivery.js";
import {generateSecretKey,getPublicKey} from "nostr-tools/pure";
import {npubEncode} from "nostr-tools/nip19";

it("decrypts real loopback relay events on both sides and retries only the missing copy",async()=>{
  expect(await studioRelay()).toBe(true);
});
it("binds the session, refuses downgrade on incomplete discovery and retries the same signed id",async()=>{
  const secret=generateSecretKey(),key=getPublicKey(generateSecretKey());
  const o=Orders.create({clientId:"nostr:"+key,contactNostr:npubEncode(getPublicKey(secret)),
    items:[],subtotalSats:1,totalSats:1,shippingSats:0,paymentHash:"fixture"});
  expect(destination(Orders.get(o.id))).toEqual({key,authenticated:true});
  Orders.markPaidByHash("fixture");
  let time=Date.now(), down=true,ids=[];
  const run=()=>createOrderDelivery({secret,legacy:true,message:()=>"synthetic",clock:()=>time,
    relays:["wss://example.invalid"],exchange:async(url,{event})=>{
      if(down) throw Error();
      if(!event)return [];
      ids.push(event.id);
      return ids.length===2;
    }})();
  expect(await run()).toBe("retry");
  expect(ids).toHaveLength(0);
  time+=60001; down=false;
  expect(await run()).toBe("retry");
  time+=60001;
  expect(await run()).toBe("accepted");
  expect(ids.length).toBe(2);
  expect(ids[0]).toBe(ids[1]);
  Orders.markPaidByHash("fixture");
  expect(await run()).toBeUndefined();
});

it("pins a guest alias only from an explicitly trusted NIP-05 directory",async()=>{
  const key=getPublicKey(generateSecretKey());
  let lookups=0;
  const lookup=async()=>{lookups++;return key};
  for(const value of ["alias@localhost","alias@elsewhere.invalid","alias@ok.invalid/path","alias@ok.invalid:80"]) {
    expect(await guestContact(value,"ok.invalid",lookup)).toBe("");
  }
  const contactNostr=await guestContact("alias@ok.invalid","ok.invalid",lookup);
  expect(lookups).toBe(1);
  expect(destination({contactNostr})).toEqual({key,authenticated:false});
});
