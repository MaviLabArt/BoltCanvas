import React,{useEffect,useState} from "react";
import api from "../services/api.js";
import {useAdminI18n} from "./i18n.jsx";
import {convert,currencies,decimal} from "./valuationMath.js";
import {COUNTRIES} from "../constants/countries.js";
import {CONTINENT_GROUPS} from "../constants/continents.js";
import "./valuation.css";
const path="/admin/valuation/shipping/preset";
const safe=fn=>{try{return fn()}catch{return null}};
const sameCountries=(a,b)=>a.length===b.length&&[...a].sort().join(",")===[...b].sort().join(",");
const fallback=z=>z.countries.includes("ALL")||z.countries.includes("*");
const labels={EU:["Europa","Europe"],AS:["Asia","Asia"],NA:["Nord America","North America"],SA:["Sud America","South America"],OC:["Oceania","Oceania"],AF:["Africa","Africa"],ME:["Medio Oriente","Middle East"]};
function sats(value,unit,q,step){
  const n=decimal(value,unit==="sats"||unit==="JPY"?0:2,true);
  if(n===0n)return 0;
  if(unit==="sats"){if(n>999999999999n)throw Error("INVALID");return Number(n);}
  return convert(value,q.rate,unit,step);
}
export default function ShippingValuation({dirty,onSaved}){
  const {t,lang}=useAdminI18n();
  const [state,setState]=useState(null),[draft,setDraft]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const [product,setProduct]=useState(""),[zone,setZone]=useState("");
  const fmt=n=>Number(n).toLocaleString(lang==="it"?"it-IT":"en-GB");
  const unitLabel=unit=>unit==="sats"?"sats":unit;
  function adopt(data){
    setState(data);
    setDraft({unit:data.unit,domesticCountry:data.domesticCountry,
      zones:data.rows.filter(r=>!r.productId).map(r=>({id:r.zoneId,name:r.name,countries:r.countries,value:r.value??""})),
      overrides:data.rows.filter(r=>r.productId).map(r=>({productId:r.productId,zoneId:r.zoneId,value:r.value??""}))});
  }
  async function run(action,arg){
    setBusy(true);setMessage("");
    try{
      const {data}=await (action==="load"?api.get(path+(arg?"?unit="+encodeURIComponent(arg):"")):
        action==="save"?api.put(path,arg):api.post(path+"/restore",arg));
      adopt(data);
      if(action!=="load"){await onSaved?.();setMessage(t("Tariffe salvate.","Shipping rates saved."));}
    }catch(e){setMessage(e.response?.data?.error==="CONFLICT"?
      t("Le tariffe sono cambiate o una zona contiene eccezioni incompatibili. Ricarica e verifica.","Rates changed or a zone has incompatible overrides. Reload and review."):
      t("Salvataggio non riuscito. Verifica gli importi e la quotazione.","Unable to save. Check the amounts and quote."));}
    finally{setBusy(false)}
  }
  useEffect(()=>{run("load")},[]);
  const initial=state&&{unit:state.unit,domesticCountry:state.domesticCountry,
    zones:state.rows.filter(r=>!r.productId).map(r=>({id:r.zoneId,name:r.name,countries:r.countries,value:r.value??""})),
    overrides:state.rows.filter(r=>r.productId).map(r=>({productId:r.productId,zoneId:r.zoneId,value:r.value??""}))};
  const changed=!!draft&&(draft.unit!==state.savedUnit||JSON.stringify(initial)!==JSON.stringify(draft));
  useEffect(()=>{
    if(!changed)return;
    const warn=e=>{e.preventDefault();e.returnValue=""};
    const guard=e=>{const target=e.target.closest?.(".preference-choices button,.preference-choices a");if(target&&!window.confirm(t("Scartare le modifiche alle spedizioni?","Discard shipping changes?"))){e.preventDefault();e.stopPropagation();}};
    window.addEventListener("beforeunload",warn);
    document.addEventListener("click",guard,true);
    return()=>{window.removeEventListener("beforeunload",warn);document.removeEventListener("click",guard,true)};
  },[changed,t]);
  if(!state||!draft)return <div className="vp vp-panel"><p role="status">{message||t("Caricamento…","Loading…")}</p><button type="button" onClick={()=>run("load")}>{t("Ricarica","Reload")}</button></div>;
  const {unit,zones,overrides,domesticCountry}=draft;
  const domestic=zones.find(z=>z.id==="domestic")||zones.find(z=>z.countries.length===1&&z.countries[0]===domesticCountry);
  const groups=CONTINENT_GROUPS.map(g=>({...g,zone:zones.find(z=>z.id==="ct-"+g.key)||zones.find(z=>sameCountries(z.countries,g.countries))}));
  const used=new Set([domestic?.id,...groups.map(g=>g.zone?.id)]);
  const exceptions=zones.filter(z=>!used.has(z.id)&&!fallback(z)&&z.countries.length===1);
  const others=zones.filter(z=>!used.has(z.id)&&!exceptions.includes(z));
  const price=v=>safe(()=>sats(v,unit,state.latest,state.step));
  const valid=zones.every(z=>z.countries.length>0&&z.countries.every(c=>c)&&price(z.value)!==null)&&
    overrides.every(o=>zones.some(z=>z.id===o.zoneId)&&price(o.value)!==null)&&
    new Set(exceptions.map(z=>z.countries[0])).size===exceptions.length&&
    exceptions.every(z=>z.countries[0]!==domesticCountry)&&
    (unit==="sats"||!state.stale);
  function editZone(id,patch){setDraft(d=>({...d,zones:d.zones.map(z=>z.id===id?{...z,...patch}:z)}))}
  function setRate(z,defaults,value){
    if(z)editZone(z.id,{value});
    else if(value!=="")setDraft(d=>({...d,zones:defaults.id==="domestic"?[{...defaults,value},...d.zones]:[...d.zones,{...defaults,value}]}));
  }
  function removeZone(id){
    if(overrides.some(o=>o.zoneId===id)&&!window.confirm(t("Rimuovere anche le eccezioni per prodotto di questa zona?","Remove product overrides for this zone too?")))return;
    setDraft(d=>({...d,zones:d.zones.filter(z=>z.id!==id),overrides:d.overrides.filter(o=>o.zoneId!==id)}));
  }
  function changeCountry(value){
    setDraft(d=>({...d,domesticCountry:value,zones:d.zones.map(z=>z.id===domestic?.id?{...z,countries:[value]}:z)}));
  }
  function countryName(code){return new Intl.DisplayNames([lang],{type:"region"}).of(code)||code}
  function field(label,z,defaults){
    return <label key={defaults.id}>{label} ({unitLabel(unit)})
      <input aria-label={label+" ("+unitLabel(unit)+")"} type="number" min="0" step={unit==="sats"||unit==="JPY"?"1":"0.01"} value={z?.value??""}
        placeholder={t("Non configurato","Not configured")} onChange={e=>setRate(z,defaults,e.target.value)}/>
      <small>{z&&price(z.value)!==null?fmt(price(z.value))+" sats":z?t("Verifica l’importo","Check amount"):t("Usa la tariffa di riserva, se presente.","Uses the fallback rate, if present.")}</small>
    </label>;
  }
  function addCountry(){
    const id="country-"+Date.now();
    setDraft(d=>({...d,zones:[{id,name:t("Eccezione paese","Country override"),countries:[""],value:""},...d.zones]}));
  }
  function addProductOverride(){
    if(!product||!zone||overrides.some(o=>o.productId===product&&o.zoneId===zone))return;
    setDraft(d=>({...d,overrides:[...d.overrides,{productId:product,zoneId:zone,value:""}]}));setProduct("");setZone("");
  }
  function updateOverride(i,value){setDraft(d=>({...d,overrides:d.overrides.map((o,j)=>j===i?{...o,value}:o)}))}
  function save(){
    if(!valid||!changed)return;
    // Preserve the saved ordering; newly added country exceptions take precedence.
    if(window.confirm(t("Salvare i costi di spedizione? Gli ordini già creati non cambiano.","Save shipping costs? Existing orders will not change.")))
      run("save",{...draft,token:state.token,confirm:true});
  }
  return <section className="vp vp-panel vp-shipping">
    <h2>{t("Tariffe di spedizione","Shipping rates")}</h2>
    <p>{t("Imposta una sola volta i costi nella tua valuta. Il cliente vedrà soltanto sats, calcolati al momento dell’acquisto.","Set carrier costs once in your currency. Customers see only sats, calculated at checkout.")}</p>
    <fieldset disabled={busy||dirty}>
      <div className="vp-grid vp-shipping-top">
        <label>{t("Valuta delle spedizioni","Shipping currency")}
          <select value={unit} onChange={e=>{
            if(changed&&!window.confirm(t("Cambiare valuta e ricaricare gli importi salvati?","Change currency and reload saved amounts?")))return;
            run("load",e.target.value);
          }}><option value="sats">{t("Sats fissi","Fixed sats")}</option>{currencies.map(code=><option key={code} value={code}>{code} · {new Intl.DisplayNames([lang],{type:"currency"}).of(code)}</option>)}</select>
        </label>
        <label>{t("Paese domestico","Domestic country")}<select value={domesticCountry} onChange={e=>changeCountry(e.target.value)}>{COUNTRIES.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
        {field(t("Prezzo domestico","Domestic price"),domestic,{id:"domestic",name:t("Nazionale","Domestic"),countries:[domesticCountry]})}
      </div>
      {unit!=="sats"&&<div className="vp-quote">{state.latest&&<b>1 BTC = {fmt(state.latest.rate)} {unit}</b>}<span>{state.latest?new Date(state.latest.time).toLocaleString(lang)+" · "+(state.latest.source==="studio"?t("Simulazione","Simulation"):state.latest.source==="self"?"Mempool · self-hosted":state.latest.source==="kraken"?"Kraken":"Mempool.space"):t("Quotazione non disponibile","Quote unavailable")}</span>
        {state.stale&&<p role="alert">{t("Quotazione assente o scaduta. Ricarica prima di salvare.","Missing or stale quote. Reload before saving.")}</p>}
      </div>}
      <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
        {groups.map(g=>field(t(...labels[g.key]),g.zone,{id:"ct-"+g.key,name:g.label,countries:g.countries}))}
      </div>
      <div className="vp-panel">
        <div className="vp-actions"><b>{t("Tariffe personalizzate per paese","Country overrides")}</b><button type="button" onClick={addCountry}>{t("Aggiungi paese","Add country")}</button></div>
        {exceptions.map(z=><div key={z.id} className="vp-grid"><label>{t("Paese","Country")}<select value={z.countries[0]} onChange={e=>editZone(z.id,{countries:[e.target.value],name:e.target.value?countryName(e.target.value):z.name})}><option value="">{t("Seleziona","Select")}</option>{COUNTRIES.filter(c=>c.code!==domesticCountry).map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
          {field(t("Prezzo","Price"),z,z)}<button type="button" onClick={()=>removeZone(z.id)}>{t("Rimuovi","Remove")}</button></div>)}
        {!exceptions.length&&<p>{t("Nessuna eccezione.","No country overrides.")}</p>}
      </div>
      {others.map(z=><div className="vp-grid vp-shipping-zone" key={z.id}>{field(fallback(z)?t("Resto del mondo","Rest of world"):z.name,z,z)}
        <div className="vp-shipping-action"><button type="button" onClick={()=>removeZone(z.id)}>{t("Rimuovi","Remove")}</button></div></div>)}
      {!zones.some(fallback)&&<button type="button" onClick={()=>setDraft(d=>({...d,zones:[...d.zones,{id:"all",name:t("Resto del mondo","Rest of world"),countries:["ALL"],value:""}]}))}>{t("Aggiungi tariffa resto del mondo","Add rest of world rate")}</button>}
      <details className="vp-panel"><summary>{t("Tariffe specifiche per prodotto","Product-specific rates")}</summary>
        <p>{t("Facoltative: sostituiscono la tariffa della zona per una singola opera. Zero significa spedizione gratuita.","Optional: replace the zone rate for an individual work. Zero means free shipping.")}</p>
        <div className="vp-grid"><label>{t("Prodotto","Product")}<select value={product} onChange={e=>setProduct(e.target.value)}><option value="">{t("Seleziona","Select")}</option>{state.products.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
          <label>{t("Zona","Zone")}<select value={zone} onChange={e=>setZone(e.target.value)}><option value="">{t("Seleziona","Select")}</option>{zones.filter(z=>z.countries.every(Boolean)).map(z=><option key={z.id} value={z.id}>{z.name}</option>)}</select></label>
          <button type="button" disabled={!product||!zone||overrides.some(o=>o.productId===product&&o.zoneId===zone)} onClick={addProductOverride}>{t("Aggiungi","Add")}</button></div>
        {overrides.map((o,i)=><div className="vp-grid" key={o.productId+"-"+o.zoneId}><b>{state.products.find(p=>p.id===o.productId)?.title} · {zones.find(z=>z.id===o.zoneId)?.name}</b>
          <label>{t("Costo","Cost")} ({unitLabel(unit)})<input type="number" min="0" step={unit==="sats"||unit==="JPY"?"1":"0.01"} value={o.value} onChange={e=>updateOverride(i,e.target.value)}/><small>{price(o.value)===null?"—":fmt(price(o.value))+" sats"}</small></label>
          <button type="button" onClick={()=>setDraft(d=>({...d,overrides:d.overrides.filter((_,j)=>i!==j)}))}>{t("Rimuovi","Remove")}</button></div>)}
      </details>
      <div className="vp-actions">
        <button className="vp-save" type="button" disabled={!valid||!changed} onClick={save}>{t("Salva tariffe","Save shipping rates")}</button>
        <button type="button" onClick={()=>{if(!changed||window.confirm(t("Scartare le modifiche?","Discard changes?")))run("load")}}>{changed?t("Annulla","Cancel"):t("Ricarica","Reload")}</button>
      </div>
      {changed&&<p role="status">{t("Modifiche da salvare","Unsaved changes")}</p>}
      {state.backups.length>0&&<details><summary>{t("Ripristina tariffe precedenti","Restore previous rates")}</summary>{state.backups.map(b=><button type="button" key={b.id} disabled={changed} onClick={()=>{if(window.confirm(t("Ripristinare le tariffe precedenti?","Restore previous rates?")))run("restore",{id:b.id,token:state.token,confirm:true})}}>{new Date(b.created).toLocaleString(lang)} ↶</button>)}</details>}
    </fieldset>
    {dirty&&<p>{t("Salva prima le altre preferenze.","Save other preferences first.")}</p>}
    {message&&<p role="status">{message}</p>}
  </section>;
}
