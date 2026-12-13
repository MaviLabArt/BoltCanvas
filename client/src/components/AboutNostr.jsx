import { inFrame } from "../store/atelier.js";
import React, { useEffect, useMemo, useState } from "react";
import { nip19 } from "nostr-tools";
import { normalizePubkey, resolveRelays } from "../nostr/config.js";
import { fetchProfilesForEvents } from "../nostr/profiles.js";
import "./AboutNostr.css";

const preview = inFrame || import.meta.env.VITE_PREVIEW_MODE === "true";
function identity(key, address, fallback) {
  const hex = normalizePubkey(String(key || "").trim().toLowerCase());
  if (!/^[a-f0-9]{64}$/.test(hex)) return null;
  return { hex, npub:nip19.npubEncode(hex), address, fallback };
}

function Profile({ row, profile, it }) {
  const [copy,setCopy] = useState("");
  const [failed,setFailed] = useState("");
  const name = [profile?.display_name,profile?.name,row.fallback,row.address]
    .find(v=>typeof v==="string" && v.trim())?.trim() || "Nostr";
  const picture = profile?.picture;
  const showImage = !preview && typeof picture==="string" && /^https:\/\//i.test(picture) && picture!==failed;
  useEffect(()=>{
    if (copy!=="ok") return;
    const timer=setTimeout(()=>setCopy(""),2500);
    return ()=>clearTimeout(timer);
  },[copy]);
  async function copyKey() {
    try {
      await navigator.clipboard.writeText(row.npub);
      setCopy("ok");
    } catch { setCopy("manual"); }
  }
  return <article className="about-profile">
    {showImage ? <img src={picture} referrerPolicy="no-referrer" loading="lazy"
      alt="" onError={()=>setFailed(picture)}/> :
      <span className="profile-letter" aria-hidden="true">{Array.from(name)[0].toUpperCase()}</span>}
    <div className="profile-info">
      <strong dir="auto">{name}</strong>
      <span dir="ltr">{row.address && row.address!==name ? row.address : row.npub.slice(0,12)+"…"+row.npub.slice(-6)}</span>
    </div>
    <div className="profile-actions">
      <a href={"https://njump.me/"+row.npub} target="_blank" rel="noopener noreferrer">
        {it?"Apri su Nostr":"Open on Nostr"} ↗
      </a>
      <button type="button" onClick={copyKey} aria-label={(it?"Copia npub di ":"Copy npub for ")+name}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <rect x="8" y="8" width="12" height="13" rx="2"/><path d="M5 16H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v1"/>
        </svg>
        <span aria-live="polite">{copy==="ok" ? (it?"Copiata":"Copied") : (it?"Copia npub":"Copy npub")}</span>
      </button>
    </div>
    {copy==="manual" && <label>{it?"Copia la chiave pubblica":"Copy the public key"}
      <input readOnly value={row.npub} onFocus={e=>e.target.select()}/></label>}
  </article>;
}

export default function AboutNostr({settings,language}) {
  const it = language==="it";
  const [profiles,setProfiles] = useState({});
  const {nostrNip05,nostrNpub,aboutNostrProfiles,storeName,nostrRelays}=settings;
  const address=String(nostrNip05 || "").trim();
  const rows=useMemo(()=>{
    const primary=identity(nostrNpub,address,storeName);
    const domain=preview ? address.split("@")[1] : window.location.hostname;
    const aliases=(aboutNostrProfiles || []).map(({name,npub})=>
      identity(npub, domain ? name+"@"+domain : name,name));
    return [primary,...aliases].filter(Boolean);
  },[nostrNpub,address,storeName,aboutNostrProfiles]);

  useEffect(()=>{
    if (preview || !rows.length) return;
    let active=true;
    fetchProfilesForEvents(rows.map(row=>({pubkey:row.hex})),resolveRelays(nostrRelays))
      .then(data=>{if(active) setProfiles(data);}).catch(()=>{});
    return ()=>{active=false;};
  },[rows,nostrRelays]);

  if (!rows.length && !address) return null;
  return <section className="about-nostr">
    <h2>{it?"Seguimi su Nostr":"Follow me on Nostr"}</h2>
    {address && !rows.some(row=>row.address===address) && <div dir="ltr">{address}</div>}
    {rows.map(row=><Profile key={row.hex} row={row} profile={profiles[row.hex]} it={it}/>)}
  </section>;
}
