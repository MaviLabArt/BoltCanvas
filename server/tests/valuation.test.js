import Database from "better-sqlite3";
import {describe,expect,it,vi} from "vitest";
import {currencies,convert,equivalent,changed,suggestion,gallery} from "../../client/src/admin/valuationMath.js";
import {privateEndpoint,quote,checkQuote} from "../price-feed.js";
import {valuation,defaults} from "../valuation.js";

describe("integer pricing",()=>{
  it.each(currencies)("converts %s without floating point drift",currency=>{
    expect(convert("540","78000",currency,1000)).toBe(693000);
    expect(convert("540","78000",currency,1)).toBe(692308);
    expect(convert("600","80000",currency,5000)).toBe(750000);
    expect(convert("600","80000",currency,10000)).toBe(750000);
    expect(convert("600","80000",currency,100)).toBe(750000);
    expect(equivalent(750000,"80000",currency)).toBe(currency==="JPY"?"600":"600.00");
  });
  it("handles decimal dimensions and coefficients and gallery ceilings",()=>{
    expect(suggestion("50",40,6,"EUR")).toBe("540.00");
    expect(suggestion("49.5","40,5","6,125","EUR")).toBe("551.25");
    expect(suggestion("49.5","40.5","6.125","JPY")).toBe("552");
    expect(gallery(540,35,22,"EUR")).toEqual({gross:"942.41",fee:42.7});
    expect(gallery(540,35,22,"JPY").gross).toBe("943");
    expect(gallery(540,0,0,"EUR").gross).toBe("540.00");
    for(const v of [-1,100,101,"1e2","",null]) expect(()=>gallery(540,v,22,"EUR")).toThrow();
    expect(()=>gallery(540,90,22,"EUR")).toThrow();
    expect(()=>convert("0.001","78000","EUR",1)).toThrow();
    expect(()=>convert("1.1","78000","JPY",1)).toThrow();
    expect(changed("95000",100000,5)).toBe(true);
    expect(changed("104999.99",100000,5)).toBe(false);
    expect(changed("105000",100000,5)).toBe(true);
  });
  it.each([[342125,343000],[692308,693000],[750000,750000],[1287432,1288000],[2456789,2457000]])("rounds %s up",(n,out)=>{
    expect(convert(n,100000000,"EUR",1000)).toBe(out);
  });
});

const now = 1800000000000;
it("limits retries, validates timestamps and falls back only with authorization",async()=>{
  const wait=vi.fn(), clock=()=>now;
  const get=vi.fn(async ({hostname})=>{
    if(hostname==="mempool.space") throw Error("timeout");
    return {error:[],result:{XXBTZEUR:[["78000.10000","1",now/1000]]}};
  });
  await expect(quote(defaults,null,{wait,get,clock,env:{}})).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(3);
  expect(wait.mock.calls).toEqual([[1000],[3000]]);
  expect((await quote(defaults,null,{wait,get,clock,env:{PRICING_KRAKEN_AUTHORIZED:"true"}})).source).toBe("kraken");
  const ok={time:now,rate:"78000"};
  for(const rate of [null,"0","-10","NaN","200000",1e99]) expect(()=>checkQuote({time:now,rate},ok,now,defaults)).toThrow();
  for(const time of [now+65000,now-3600001,0,null]) expect(()=>checkQuote({...ok,time},null,now,defaults)).toThrow();
  const limited=vi.fn(async()=>{throw Error("LIMIT");});
  await expect(quote(defaults,null,{get:limited,env:{},clock})).rejects.toThrow();
  expect(limited).toHaveBeenCalledTimes(1);
  for (const ip of ["127.0.0.1","169.254.169.254","0.0.0.0","example.com","::1"])
    expect(privateEndpoint({PRICING_MEMPOOL_HOST:"node.test",PRICING_MEMPOOL_IPV4:ip})).toBeNull();
  const pin=privateEndpoint({PRICING_MEMPOOL_HOST:"node.test",PRICING_MEMPOOL_IPV4:"192.168.1.70"});
  pin.lookup("node.test",{},(_,ip)=>expect(ip).toBe("192.168.1.70"));
});

function setup() {
  let time=now,rate="78000";
  const fetchRate = vi.fn(async()=>{
    if(!rate) throw Error("timeout");
    return {rate,time,source:"mempool"};
  });
  const open=()=>{
    const db=new Database(process.env.DB_FILE+".pricing");
    db.exec(`CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY,title TEXT,widthCm INTEGER,heightCm INTEGER,
      priceSats INTEGER,available INTEGER,hidden INTEGER,artworkStatus TEXT,quantityAvailable INTEGER,displayOrder INTEGER)`);
    return {db,svc:valuation(db,{clock:()=>time,fetchRate})};
  };
  const {db,svc}=open();
  db.exec("DELETE FROM products;DELETE FROM valuation_state;DELETE FROM valuation_backups");
  for(const id of ["a","b","c","sold","gifted","personal_collection","unclassified","hidden","empty","off"]) {
    db.prepare("INSERT INTO products VALUES(?,?,50,40,750001,?,?,?, ?,1)")
      .run(id,id,Number(id!=="off"),Number(id==="hidden"),["a","b","c","hidden","empty","off"].includes(id)?"for_sale":id,id==="empty"?0:1);
  }
  const config=(patch={})=>svc.configure({revision:svc.snapshot().revision,config:{...svc.snapshot().config,...patch}});
  const price=id=>db.prepare("SELECT priceSats FROM products WHERE id=?").get(id).priceSats;
  const advance=async (next,minutes=15)=>{time+=minutes*60000;rate=next;await svc.tick();};
  const plan=(mode="dynamic")=>{
    const {rows,revision,latest}=svc.catalog();
    return {mode,revision,rate:latest.rate,confirm:true,rows:rows.slice(0,2).map(r=>({...r,amount:"540",priceSats:mode==="dynamic"?693000:750001}))};
  };
  return {db,open,svc,config,price,advance,plan,fetchRate};
}

it("preserves the old catalogue, skips unavailable products, rolls back atomically and detects concurrent edits",async()=>{
  const {db,svc,config,plan,price,fetchRate}=setup();
  await svc.tick();
  expect(fetchRate).not.toHaveBeenCalled();
  config({enabled:true,artist:true});
  await Promise.all([svc.tick(),svc.tick()]);
  expect(fetchRate).toHaveBeenCalledTimes(1);
  expect(svc.catalog().rows.map(r=>r.id)).toEqual(["a","b","c"]);
  expect(price("a")).toBe(750001);
  const p=plan();
  expect(()=>svc.batch({...p,confirm:false})).toThrow();
  db.exec("UPDATE products SET widthCm=51 WHERE id='b'");
  expect(()=>svc.batch(p)).toThrow("CONFLICT");
  expect(svc.catalog().backups).toHaveLength(0);
  const id=svc.batch(plan());
  expect(price("a")).toBe(693000);
  expect(()=>config({currency:"USD"})).toThrow("ACTIVE");
  db.exec("UPDATE products SET hidden=1 WHERE id='b'");
  expect(()=>svc.undo({id,confirm:true})).toThrow();
  expect(price("a")).toBe(693000);
  db.exec("UPDATE products SET hidden=0 WHERE id='b'");
  svc.undo({id,confirm:true});
  expect(price("a")).toBe(750001);
  db.close();
});

it("keeps approved amounts through market changes and restart, and fails closed only for indexed items",async()=>{
  const {db,svc,open,price,config,plan,advance,fetchRate}=setup();
  config({enabled:true,artist:true});
  await svc.tick();
  svc.batch(plan());
  config({coefficient:"7.25"});
  expect(svc.detail("a").rule.amount).toBe("540");
  expect(svc.catalog().rows[0].suggested).toBe("652.50");
  await advance("81000");
  expect(price("a")).toBe(693000);
  await advance("81900");
  expect(price("a")).toBe(660000);
  await advance("77805");
  expect(price("a")).toBe(695000);
  await advance("77000",1440);
  expect(price("a")).toBe(702000);
  expect(()=>svc.guard([{productId:"a",expectedPriceSats:693000}])).toThrow("PRICE_CHANGED");
  await advance(null,60);
  expect(svc.snapshot().warning).toBe("FEED");
  expect(svc.snapshot().latest.rate).toBe("77000");
  svc.guard([{productId:"a",expectedPriceSats:702000}]);
  await advance(null,48*60);
  expect(()=>svc.guard([{productId:"a",expectedPriceSats:702000}])).toThrow("PRICE_UNAVAILABLE");
  svc.guard([{productId:"c",expectedPriceSats:750001}]);
  db.close();
  fetchRate.mockClear();
  const restarted=open();
  await restarted.svc.tick();
  expect(fetchRate).not.toHaveBeenCalled();
  expect(restarted.svc.snapshot().latest.rate).toBe("77000");
  expect(restarted.svc.detail("a").rule.amount).toBe("540");
  restarted.db.close();
});

it("preserves exact manual sats and skips archived rows during repricing",async()=>{
  const {db,svc,config,plan,price,advance}=setup();
  config({enabled:true});
  await svc.tick();
  svc.batch(plan("hybrid"));
  db.exec("UPDATE products SET artworkStatus='sold' WHERE id='b'");
  await advance("65000");
  expect(price("a")).toBe(831000);
  expect(price("b")).toBe(750001);
  await advance("80000");
  expect(price("a")).toBe(750001);
  db.close();
});

it("enforces the hybrid floor even before the normal change threshold",async()=>{
  const {db,svc,price,config,plan,advance}=setup();
  config({enabled:true});
  await svc.tick();
  const batch=plan("hybrid");
  for(const row of batch.rows){
    row.amount="585.00";
    row.priceSats=750001;
  }
  svc.batch(batch);
  await advance("77220"); // 1% down
  expect(price("a")).toBe(758000);
  await advance("78000");
  expect(price("a")).toBe(758000);
  await advance("78000",1440);
  expect(price("a")).toBe(750001);
  db.close();
});

it("does not override a later per-work choice when restoring a batch",async()=>{
  const {db,svc,price,config,plan}=setup();
  config({enabled:true,artist:true});
  await svc.tick();
  const id=svc.batch(plan());
  const {token,revision}=svc.detail("b");
  const body={priceSats:750000,valuation:{token,revision,mode:"dynamic",override:"5.25",amount:"585",rate:"78000"}};
  db.transaction(()=>svc.edit("b",body,()=>{
    db.prepare("UPDATE products SET priceSats=? WHERE id='b'").run(body.priceSats);
    return db.prepare("SELECT * FROM products WHERE id='b'").get();
  }))();
  expect(()=>svc.undo({id,confirm:true})).toThrow("CONFLICT");
  expect(price("b")).toBe(750000);
  expect(price("a")).toBe(693000);
  db.close();
});

it("keeps all eligible works visible and manages fixed, dynamic and hybrid prices together",async()=>{
  const {db,svc,config,plan,price,advance}=setup();
  config({enabled:true,artist:true});
  await svc.tick();
  const first=svc.batch(plan("hybrid"));
  await advance("65000");
  expect(price("a")).toBe(831000);
  let state=svc.catalog();
  expect(state.rows.map(r=>r.id)).toEqual(["c"]);
  expect(state.allRows.map(r=>[r.id,r.mode])).toEqual([["a","hybrid"],["b","hybrid"],["c","fixed"]]);
  const a=state.allRows[0], c=state.allRows[2];
  const base={mode:"dynamic",revision:state.revision,rate:state.latest.rate,confirm:true};
  const items=[{id:a.id,token:a.token,amount:"600",priceSats:924000},
    {id:c.id,token:c.token,amount:"540",priceSats:831000}];
  expect(()=>svc.batch({...base,operation:"rate",rows:items})).toThrow("CONFLICT");
  expect(()=>svc.batch({...base,operation:"manage",rows:[...items,{...items[0],id:"sold"}]})).toThrow("CONFLICT");
  expect(price("a")).toBe(831000);
  expect(price("c")).toBe(750001);
  const managed=svc.batch({...base,operation:"manage",rows:items});
  expect(svc.detail("a").rule).toMatchObject({mode:"hybrid",base:750001,amount:"600"});
  expect(svc.detail("c").rule).toMatchObject({mode:"dynamic",amount:"540"});
  expect(price("a")).toBe(924000);
  expect(price("c")).toBe(831000);
  expect(()=>svc.undo({id:first,confirm:true})).toThrow("CONFLICT");
  await advance("66000"); // below the automatic update threshold
  state=svc.catalog();
  const row=state.allRows.find(r=>r.id==="a");
  const ratePlan={...base,operation:"rate",rate:state.latest.rate,rows:[{id:row.id,token:row.token,amount:row.amount,priceSats:910000}]};
  expect(()=>svc.batch({...ratePlan,rows:[{...ratePlan.rows[0],amount:"601"}]})).toThrow("CONFLICT");
  const updated=svc.batch(ratePlan);
  expect(price("a")).toBe(910000);
  expect(svc.detail("a").rule).toMatchObject({mode:"hybrid",base:750001,amount:"600"});
  expect(price("c")).toBe(831000);
  expect(()=>svc.undo({id:managed,confirm:true})).toThrow("CONFLICT");
  svc.undo({id:updated,confirm:true});
  expect(price("a")).toBe(924000);
  svc.undo({id:managed,confirm:true});
  expect(price("a")).toBe(831000);
  expect(price("c")).toBe(750001);
  expect(svc.catalog().allRows).toHaveLength(3);
  db.close();
});
