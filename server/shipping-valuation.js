// Private reference amounts. Only materialized integer sats enter the public catalogue.
import {createHash,randomUUID} from "node:crypto";
import {convert,currencies,decimal,equivalent,manual} from "../client/src/admin/valuationMath.js";
const hash = data=>createHash("sha256").update(JSON.stringify(data)).digest("hex");
const check = (ok,code="INVALID")=>{if(!ok)throw Error(code)};
const key = (productId,zoneId)=>JSON.stringify([productId,zoneId]);
const safe = fn=>{try{return fn()}catch{return null}};
const countries = z=>(Array.isArray(z.countries)?z.countries:String(z.countries||"").split(/[\s,]+/)).map(v=>String(v).trim().toUpperCase()).filter(Boolean);
const identity = z=>hash(countries(z).sort());
const sats = value=>decimal(value,0,true)===0n?0:manual(value);
export function shippingConvert(amount,rate,currency,step){
  return decimal(amount,currency==="JPY"?0:2,true)===0n?0:convert(amount,rate,currency,step);
}
export function shippingValuation(db,{clock,cfg,cache,fresh}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS shipping_valuation_rules (
      key TEXT PRIMARY KEY, productId TEXT REFERENCES products(id) ON DELETE CASCADE, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS shipping_valuation_backups (
      id TEXT PRIMARY KEY, created INTEGER NOT NULL, data TEXT NOT NULL);
  `);
  const state=db.prepare("SELECT data FROM valuation_state WHERE name='shipping'");
  const enabled=()=>JSON.parse(state.get()?.data||"false")===true;
  const setEnabled=db.prepare("INSERT OR REPLACE INTO valuation_state(name,data) VALUES('shipping',?)");
  const rules=db.prepare("SELECT key,productId,data FROM shipping_valuation_rules WHERE json_extract(data,'$.mode')='dynamic'");
  const active=()=>rules.all().length;
  const readRule=db.prepare("SELECT data FROM shipping_valuation_rules WHERE key=?");
  const rule=k=>JSON.parse(readRule.get(k)?.data||"null");
  const put=db.prepare("INSERT OR REPLACE INTO shipping_valuation_rules(key,productId,data) VALUES(?,?,?)");
  const del=db.prepare("DELETE FROM shipping_valuation_rules WHERE key=?");
  const store=(r,data)=>data?put.run(r.key,r.productId,JSON.stringify(data)):del.run(r.key);
  const meta=db.prepare("SELECT data FROM valuation_state WHERE name=?");
  const setMeta=db.prepare("INSERT OR REPLACE INTO valuation_state(name,data) VALUES(?,?)");
  const ownCurrency=()=>JSON.parse(meta.get("shipping_currency")?.data||"null");
  const configFor=currency=>({...cfg(),currency});
  const shippingConfig=()=>configFor(ownCurrency()||cfg().currency);
  const ownCache=currency=>JSON.parse(meta.get("shipping_quote_"+currency)?.data||"{}");
  function rateCache(currency=shippingConfig().currency){
    const c=configFor(currency),own=ownCache(currency);
    const candidates=[own.source===c.source?own:null,currency===cfg().currency?cache():null].filter(x=>x?.latest);
    return candidates.sort((a,b)=>b.latest.time-a.latest.time)[0]||{};
  }
  const shippingFresh=(q,c)=>fresh(q,{...c,maxHours:Math.min(c.maxHours,1)},clock());
  const revision=()=>hash([shippingConfig(),enabled(),ownCurrency()]);
  const rawSetting=(name,fallback)=>db.prepare("SELECT value FROM settings WHERE key=?").get(name)?.value??fallback;
  const setSetting=(name,value)=>db.prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(name,value);
  function zones(){
    const list=JSON.parse(rawSetting("shippingZones","[]"));
    check(Array.isArray(list));
    check(list.every(z=>z&&typeof z.id==="string"&&z.id&&countries(z).length&&safe(()=>sats(z.priceSats))!==null));
    check(new Set(list.map(z=>z.id)).size===list.length);
    return list;
  }
  function productRows(){
    return db.prepare("SELECT id,title,shippingZoneOverrides FROM products ORDER BY displayOrder,id").all();
  }
  function overrides(p){
    const list=JSON.parse(p.shippingZoneOverrides||"[]");
    check(Array.isArray(list)&&new Set(list.map(r=>r.id)).size===list.length);
    return list;
  }
  function rows(){
    const result=[],zs=zones(),zmap=new Map(zs.map(z=>[z.id,z]));
    function add(z,p,price){
      const k=key(p?.id??null,z.id),r=rule(k);
      const row={key:k,productId:p?.id??null,zoneId:z.id,title:p?.title||null,
        name:z.name||z.id,countries:countries(z),identity:identity(z),priceSats:sats(price)};
      if(r?.mode==="dynamic")check(r.identity===row.identity,"CONFLICT");
      result.push({...row,mode:r?.mode==="dynamic"?"dynamic":"fixed",amount:r?.mode==="dynamic"?r.amount:null,token:hash([row,r])});
    }
    for(const z of zs)add(z,null,z.priceSats);
    for(const p of productRows())for(const o of overrides(p)){
      const z=zmap.get(o.id);
      if(z)add(z,p,o.priceSats);
    }
    return result;
  }
  function snapshot(){
    const c=shippingConfig(),q=rateCache().latest;
    return {enabled:enabled(),active:active(),currency:c.currency,step:c.step,revision:revision(),
      latest:q,stale:!shippingFresh(q,c),warning:rateCache().warning,
      rows:rows().map(r=>({...r,current:q?safe(()=>r.priceSats===0?"0":equivalent(r.priceSats,q.rate,c.currency)):null})),
      backups:db.prepare("SELECT id,created,json_array_length(data) AS count FROM shipping_valuation_backups ORDER BY created DESC").all()};
  }
  const configure=db.transaction(({enabled:next,revision:rev,currency})=>{
    check(typeof next==="boolean");
    check(rev===revision(),"CONFLICT");
    if(!next)check(active()===0,"ACTIVE");
    if(currency!==undefined){check(currencies.includes(currency));if(currency!==shippingConfig().currency)check(active()===0,"ACTIVE");setMeta.run("shipping_currency",JSON.stringify(currency));}
    if(next)rows(); // reject ambiguous existing zone identities before enabling
    setEnabled.run(JSON.stringify(next));
  });
  function writePrice(r,price){
    if(r.productId!==null){
      const p=db.prepare("SELECT shippingZoneOverrides FROM products WHERE id=?").get(r.productId);
      check(p,"CONFLICT");
      const list=overrides(p),o=list.find(x=>x.id===r.zoneId);
      check(o,"CONFLICT");
      o.priceSats=price;
      db.prepare("UPDATE products SET shippingZoneOverrides=? WHERE id=?").run(JSON.stringify(list),r.productId);
    }else{
      const list=zones(),z=list.find(x=>x.id===r.zoneId);
      check(z&&identity(z)===r.identity,"CONFLICT");
      z.priceSats=price;
      setSetting("shippingZones",JSON.stringify(list));
      // Keep the legacy preset's mirrors in sync for the fixed-price editor.
      const domestic=rawSetting("shippingDomesticCountry","IT").toUpperCase();
      if(z.id==="domestic"||countries(z).length===1&&countries(z)[0]===domestic)
        setSetting("shippingDomesticPriceSats",String(price));
      const ct=/^ct-(EU|AS|NA|SA|OC|AF|ME)$/.exec(z.id);
      if(ct){
        const map=JSON.parse(rawSetting("shippingContinentPrices","{}"));
        map[ct[1]]=price;
        setSetting("shippingContinentPrices",JSON.stringify(map));
      }
      if(countries(z).length===1){
        const country=countries(z)[0];
        const list=JSON.parse(rawSetting("shippingOverrides","[]"));
        let changed=false;
        for(const entry of list)if(entry.country===country){entry.priceSats=price;changed=true}
        if(changed)setSetting("shippingOverrides",JSON.stringify(list));
      }
    }
  }
  function apply(row,r,q,c){
    const price=shippingConvert(r.amount,q.rate,c.currency,c.step);
    writePrice(row,price);
    store(row,{...r,identity:row.identity,applied:q,step:c.step,currency:c.currency});
  }
  const batch=db.transaction(({rows:requested,revision:rev,rate,confirm})=>{
    check(confirm===true&&Array.isArray(requested)&&requested.length>0&&requested.length<=500&&new Set(requested.map(r=>r.key)).size===requested.length);
    check(rev===revision(),"CONFLICT");
    const c=shippingConfig(),q=rateCache().latest,all=new Map(rows().map(r=>[r.key,r])),id=randomUUID(),backup=[];
    for(const input of requested){
      const row=all.get(input.key);
      check(row&&row.token===input.token,"CONFLICT");
      check(["fixed","dynamic"].includes(input.mode));
      let next={mode:"fixed",identity:row.identity,version:id};
      if(input.mode==="dynamic"){
        check(enabled()&&shippingFresh(q,c),"STALE");
        check(rate===q.rate,"CONFLICT");
        check(shippingConvert(input.amount,q.rate,c.currency,c.step)===input.priceSats,"CONFLICT");
        next={...next,mode:"dynamic",amount:String(input.amount)};
      }else check(input.priceSats===row.priceSats,"CONFLICT");
      backup.push({row,prior:rule(row.key),next});
    }
    db.prepare("INSERT INTO shipping_valuation_backups VALUES(?,?,?)").run(id,clock(),JSON.stringify(backup));
    for(const b of backup){
      if(b.next.mode==="dynamic")apply(b.row,b.next,q,c);
      else store(b.row,b.next);
    }
    return id;
  });
  const restore=db.transaction(({id,confirm})=>{
    const b=db.prepare("SELECT data FROM shipping_valuation_backups WHERE id=?").get(id);
    check(confirm===true&&b);
    const all=new Map(rows().map(r=>[r.key,r])),entries=JSON.parse(b.data),c=shippingConfig(),q=rateCache().latest;
    for(const e of entries){
      const r=all.get(e.row.key),current=rule(e.row.key);
      check(r&&r.identity===e.row.identity&&current?.version===id,"CONFLICT");
      if(current.mode==="fixed")check(r.priceSats===e.row.priceSats,"CONFLICT");
      if(e.prior?.mode==="dynamic")check(enabled()&&e.prior.currency===c.currency&&shippingFresh(q,c),"STALE");
    }
    for(const e of entries){
      if(e.prior?.mode==="dynamic")apply(e.row,e.prior,q,c);
      else {writePrice(e.row,e.row.priceSats);store(e.row,e.prior);}
    }
    db.prepare("DELETE FROM shipping_valuation_backups WHERE id=?").run(id);
  });
  function reprice(q,c){
    if(!active()||c.currency!==shippingConfig().currency)return;
    check(enabled(),"CONFLICT");
    const all=new Map(rows().map(r=>[r.key,r]));
    for(const item of rules.all()){
      const r=JSON.parse(item.data),row=all.get(item.key);
      check(row&&r.identity===row.identity&&r.currency===c.currency,"CONFLICT");
      if(r.applied?.rate!==q.rate||r.step!==c.step||r.applied?.time!==q.time)apply(row,r,q,c);
    }
  }
  function guardSettings(input){
    if(enabled()&&active()&&Object.values(input).some(v=>v!==undefined))throw Error("ACTIVE");
  }
  function guardProduct(id,list){
    if(list===undefined||!active())return;
    const current=db.prepare("SELECT shippingZoneOverrides FROM products WHERE id=?").get(id);
    if(!current)return;
    const before=overrides(current);
    if(enabled()&&ownCurrency())check(hash(before)===hash(list),"ACTIVE");
    for(const r of rules.all().filter(r=>r.productId===id)){
      const [,zoneId]=JSON.parse(r.key);
      const old=before.find(o=>o.id===zoneId),next=list.find(o=>o.id===zoneId);
      check(old&&next&&old.priceSats===next.priceSats,"ACTIVE");
    }
  }
  function checkout(zone,items){
    if(!zone)return {amount:0,indexed:false};
    let indexed=false,amount=0;
    const c=shippingConfig(),q=rateCache().latest;
    for(const item of items){
      const override=item.shippingZoneOverrides?.find(o=>o.id===zone.id);
      const r=rule(key(override?item.productId:null,zone.id));
      let price=sats(override?override.priceSats:zone.priceSats);
      if(r?.mode==="dynamic"){
        indexed=true;
        check(enabled()&&r.identity===identity(zone)&&r.currency===c.currency,"PRICE_UNAVAILABLE");
        if(decimal(r.amount,c.currency==="JPY"?0:2,true)===0n)price=0;
        else {
          check(shippingFresh(q,c),"PRICE_UNAVAILABLE");
          price=shippingConvert(r.amount,q.rate,c.currency,c.step);
        }
      }
      amount+=price*(item.qty??1);
      check(Number.isSafeInteger(amount)&&amount>=0,"PRICE_UNAVAILABLE");
    }
    return {amount,indexed};
  }
  const guard=(zone,items)=>checkout(zone,items).indexed;
  // A candidate currency is fetched only for authenticated configuration or the
  // configured shipping currency. The same source and rounding policy are shared.
  const pending=new Map();
  async function getQuote(currency=shippingConfig().currency,fetchRate){
    check(currencies.includes(currency));
    const c=configFor(currency),old=rateCache(currency), own=ownCache(currency);
    const interval=Math.min(c.minutes,5)*60000;
    if(shippingFresh(old.latest,c)&&clock()-old.latest.time<interval)return old.latest;
    if(own.source===c.source&&own.checked&&clock()>=own.checked&&clock()-own.checked<interval)
      return shippingFresh(old.latest,c)?old.latest:null;
    if(!pending.has(currency)){
      pending.set(currency,(async()=>{
        try {
          const q=await fetchRate(c,old.latest);
          if(cfg().source!==c.source)return null;
          db.transaction(()=>{
            if(enabled()&&shippingConfig().currency===currency)reprice(q,shippingConfig());
            setMeta.run("shipping_quote_"+currency,JSON.stringify({latest:q,checked:clock(),source:c.source}));
          }).immediate();
          return q;
        }catch{
          if(cfg().source===c.source)setMeta.run("shipping_quote_"+currency,JSON.stringify({latest:old.latest,checked:clock(),source:c.source,warning:"FEED"}));
          return shippingFresh(old.latest,c)?old.latest:null;
        }
      })().finally(()=>pending.delete(currency)));
    }
    return pending.get(currency);
  }
  function presetToken(){
    const zs=zones().map(z=>({...z,priceSats:undefined}));
    const tariffs=rows().map(r=>[r.key,r.identity,r.mode,r.mode==="dynamic"?r.amount:r.priceSats,rule(r.key)?.version||null]);
    const known=new Set(zs.map(z=>z.id));
    const orphaned=productRows().flatMap(p=>overrides(p).filter(o=>!known.has(o.id)).map(o=>[p.id,o]));
    return hash([enabled(),ownCurrency(),zs,tariffs,orphaned,cfg().source,cfg().step,rawSetting("shippingDomesticCountry","IT")]);
  }
  const allProducts=()=>productRows().map(p=>({id:p.id,title:p.title}));
  function preset(currency){
    const current=snapshot(),requested=currency??(enabled()?current.currency:"sats");
    check(requested==="sats"||currencies.includes(requested));
    const c=configFor(requested),q=requested==="sats"?null:rateCache(requested).latest;
    const same=enabled()&&requested===current.currency;
    return {unit:requested,savedUnit:enabled()?current.currency:"sats",step:cfg().step,
      latest:q||null,stale:requested!=="sats"&&!shippingFresh(q,c),token:presetToken(),
      domesticCountry:rawSetting("shippingDomesticCountry","IT"),products:allProducts(),
      rows:current.rows.map(r=>({...r,value:requested==="sats"?String(r.priceSats):
        same&&r.mode==="dynamic"?r.amount:q?safe(()=>r.priceSats===0?"0":equivalent(r.priceSats,q.rate,requested)):null})),
      backups:db.prepare("SELECT id,created FROM shipping_preset_backups ORDER BY created DESC LIMIT 20").all()};
  }
  db.exec("CREATE TABLE IF NOT EXISTS shipping_preset_backups(id TEXT PRIMARY KEY, created INTEGER NOT NULL, data TEXT NOT NULL)");
  const settingNames=["shippingZones","shippingMode","shippingDomesticCountry","shippingDomesticPriceSats","shippingContinentPrices","shippingOverrides"];
  function capture(){
    return {settings:settingNames.map(n=>[n,rawSetting(n,null)]),enabled:enabled(),currency:ownCurrency(),
      rules:db.prepare("SELECT * FROM shipping_valuation_rules").all(),
      overrides:productRows().map(p=>[p.id,p.shippingZoneOverrides])};
  }
  const savePreset=db.transaction(({unit,domesticCountry,zones:input,overrides:custom,token,confirm})=>{
    check(confirm===true&&token===presetToken(),"CONFLICT");
    check(unit==="sats"||currencies.includes(unit));
    check(/^[A-Z]{2}$/.test(domesticCountry)&&Array.isArray(input)&&input.length<=300&&Array.isArray(custom)&&custom.length<=5000);
    check(input.every(z=>z&&typeof z.id==="string"&&/^[\w-]{1,100}$/.test(z.id)&&typeof z.name==="string"&&z.name.length<=150&&Array.isArray(z.countries)&&z.countries.length>0&&z.countries.length<=300&&z.countries.every(x=>/^(?:[A-Z]{2}|ALL|\*)$/.test(x))));
    check(new Set(input.map(z=>z.id)).size===input.length);
    check(new Set(custom.map(o=>key(o.productId,o.zoneId))).size===custom.length);
    const c=configFor(unit),q=unit==="sats"?null:rateCache(unit).latest;
    if(unit!=="sats")check(shippingFresh(q,c),"STALE");
    const amount=value=>unit==="sats"?sats(value):shippingConvert(value,q.rate,unit,c.step);
    const previous=capture(),id=randomUUID(),zmap=new Map(),products=new Map(productRows().map(p=>[p.id,p]));
    const out=input.map(z=>{
      const result={id:z.id,name:z.name,countries:[...new Set(z.countries)],priceSats:amount(z.value)};
      zmap.set(z.id,result);return result;
    });
    const byProduct=new Map();
    for(const o of custom){
      check(products.has(o.productId)&&zmap.has(o.zoneId));
      if(!byProduct.has(o.productId))byProduct.set(o.productId,[]);
      byProduct.get(o.productId).push({id:o.zoneId,priceSats:amount(o.value)});
    }
    // Never silently carry an old product override to a changed destination.
    const beforeZones=new Map(zones().map(z=>[z.id,z]));
    for(const o of custom){
      const prior=overrides(products.get(o.productId)).find(x=>x.id===o.zoneId);
      if(prior&&beforeZones.has(o.zoneId))check(identity(beforeZones.get(o.zoneId))===identity(zmap.get(o.zoneId)),"CONFLICT");
    }
    db.prepare("DELETE FROM shipping_valuation_rules").run();
    setSetting("shippingZones",JSON.stringify(out));
    setSetting("shippingDomesticCountry",domesticCountry);
    setSetting("shippingMode","simple");
    const domestic=out.find(z=>z.id==="domestic")||out.find(z=>z.countries.length===1&&z.countries[0]===domesticCountry);
    setSetting("shippingDomesticPriceSats",String(domestic?.priceSats||0));
    setSetting("shippingContinentPrices",JSON.stringify(Object.fromEntries(out.filter(z=>/^ct-/.test(z.id)).map(z=>[z.id.slice(3),z.priceSats]))));
    setSetting("shippingOverrides",JSON.stringify(out.filter(z=>z.id!==domestic?.id&&z.countries.length===1&&!["ALL","*"].includes(z.countries[0])).map(z=>({id:z.id,country:z.countries[0],priceSats:z.priceSats}))));
    for(const p of products.values()){
      const list=byProduct.get(p.id)||[];
      // Preserve already-orphaned legacy overrides, but never reactivate one
      // automatically merely because a zone with that ID was added.
      for(const o of overrides(p))if(!beforeZones.has(o.id)&&!zmap.has(o.id))list.push(o);
      const encoded=JSON.stringify(list);
      if(encoded!==p.shippingZoneOverrides)db.prepare("UPDATE products SET shippingZoneOverrides=? WHERE id=?").run(encoded,p.id);
    }
    setEnabled.run(JSON.stringify(unit!=="sats"));
    setMeta.run("shipping_currency",JSON.stringify(unit==="sats"?ownCurrency():unit));
    if(unit!=="sats"){
      for(const z of input)store({key:key(null,z.id),productId:null},{mode:"dynamic",amount:String(z.value),identity:identity(zmap.get(z.id)),version:id,applied:q,step:c.step,currency:unit});
      for(const o of custom)store({key:key(o.productId,o.zoneId),productId:o.productId},{mode:"dynamic",amount:String(o.value),identity:identity(zmap.get(o.zoneId)),version:id,applied:q,step:c.step,currency:unit});
    }
    db.prepare("INSERT INTO shipping_preset_backups VALUES(?,?,?)").run(id,clock(),JSON.stringify({previous,after:presetToken()}));
    return id;
  });
  const restorePreset=db.transaction(({id,confirm,token})=>{
    const row=db.prepare("SELECT data FROM shipping_preset_backups WHERE id=?").get(id);
    check(confirm===true&&row&&token===presetToken(),"CONFLICT");
    const {previous,after}=JSON.parse(row.data);
    check(after===token,"CONFLICT");
    const existing=new Set(allProducts().map(p=>p.id));
    check(previous.overrides.every(([id])=>existing.has(id)),"CONFLICT");
    for(const [name,value] of previous.settings){
      if(value===null)db.prepare("DELETE FROM settings WHERE key=?").run(name);
      else setSetting(name,value);
    }
    for(const [pid,value] of previous.overrides)db.prepare("UPDATE products SET shippingZoneOverrides=? WHERE id=?").run(value,pid);
    db.prepare("DELETE FROM shipping_valuation_rules").run();
    for(const r of previous.rules)put.run(r.key,r.productId,r.data);
    setEnabled.run(JSON.stringify(previous.enabled));
    setMeta.run("shipping_currency",JSON.stringify(previous.currency));
    const c=shippingConfig(),q=rateCache().latest;
    if(enabled()&&shippingFresh(q,c))reprice(q,c);
    db.prepare("DELETE FROM shipping_preset_backups WHERE id=?").run(id);
  });
  return {enabled,active,snapshot,configure:configure.immediate,batch:batch.immediate,restore:restore.immediate,reprice,guardSettings,guardProduct,guard,checkout,
    preset,savePreset:savePreset.immediate,restorePreset:restorePreset.immediate,getQuote,
    usesShared:()=>shippingConfig().currency===cfg().currency,inheritsCurrency:()=>!ownCurrency(),
    tickOwn:fetchRate=>enabled()&&shippingConfig().currency!==cfg().currency?getQuote(shippingConfig().currency,fetchRate):Promise.resolve()};
}
