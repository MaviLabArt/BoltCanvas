import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { initialMenu, languages, label } from "../store/atelier.js";
import { useAdminI18n } from "./i18n.jsx";

export const preferencesList = {
  languages:["Lingue","Languages"], "shipping-rates":["Tariffe di spedizione","Shipping rates"],
  nostr:["Nostr e mance","Nostr and tips"], email:["Firma email","Email signature"],
  notifications:["Notifiche","Notifications"], advanced:["Avanzate","Advanced"]
};
const fields = {
  identity:[["storeName","Nome del negozio","Shop name"],["brandCaption","Motto","Tagline"]],
  intro:[["heroEyebrow","Occhiello","Eyebrow"],["heroTitleLine","Titolo","Title"],["heroTitleAccent","Seconda riga","Second line"],
    ["heroDescription","Descrizione","Description"],["heroPrimaryCtaLabel","Primo pulsante","First button"],
    ["heroPrimaryCtaHref","Destinazione","Destination"],["heroSecondaryCtaLabel","Secondo pulsante","Second button"],
    ["heroSecondaryCtaHref","Destinazione","Destination"],["heroPhotoCaption","Didascalia","Caption"],
    ["heroPhotoSignature","Firma","Signature"],["manifestoQuote","Citazione","Quote"],["manifestoSignature","Firma della citazione","Quote signature"]],
  catalogue:[["galleryTitle","Titolo catalogo","Catalogue title"],["gallerySubtitle","Sottotitolo","Subtitle"],
    ["selected","Selezione in home","Featured heading"],["available","Disponibili","Available"],["sold","Venduti","Sold"],
    ["archive","Archivio","Archive"],["searchHint","Ricerca","Search"],["purchaseArtworkLabel","Pulsante di acquisto","Purchase button"]],
  bio:[["aboutEyebrow","Occhiello","Eyebrow"],["aboutTitle","Titolo","Title"],["aboutIntro","Introduzione","Introduction"],
    ["aboutNoteHeading","Titolo della nota","Note heading"],["aboutBody","Biografia","Biography"]],
  commissions:[["commissionEyebrow","Occhiello","Eyebrow"],["commissionTitle","Titolo","Title"],
    ["commissionIntro","Introduzione","Introduction"],["commissionBody","Testo","Text"],["commissionFormButton","Pulsante","Button"]],
  delivery:[["shippingEyebrow","Occhiello","Eyebrow"],["shippingTitle","Titolo","Title"],
    ...[1,2,3].flatMap(n => [["shippingStepTitle"+n,"Passaggio "+n,"Step "+n],["shippingBullet"+n,"Testo "+n,"Text "+n]])],
  footer:[["contactNote","Nota di contatto","Contact note"]]
};
const publicKeys = [...Object.values(fields).flat().flatMap(([key]) => [key, key+"It"]),
  "homepageThoughtsEnabled","coverPhoto","atelier","logo","logoLight","logoDark","logoWidthDesktop","logoWidthMobile","aboutImage","displayFont","bodyFont",
  "manifestoEnabled","featuredProductId","featuredProductId2","lightningAddress"];
export function LiveView({ s, language, section, pages, selected, selectPage }) {
  const { t } = useAdminI18n();
  const frame = useRef(null);
  const area = useRef(null);
  const [mobile, setMobile] = useState(false);
  const [wide, setWide] = useState(false);
  const [theme, setTheme] = useState(null);
  const [width, setWidth] = useState(0);
  const [ready, setReady] = useState(false);
  const activeTheme = theme || s.atelier?.theme || "dark";
  const page = pages.find(row => row.id === selected && row.section === section)
    || pages.find(row => row.section === section && !["search","thoughts","testimonials"].includes(row.id));
  const path = page?.path || "/";
  const anchor = page?.anchor || (section==="home" ? "featured" : section==="footer" ? "footer" : "");
  useEffect(() => {
    const observe = new ResizeObserver(entries => setWidth(entries[0].contentRect.width));
    observe.observe(area.current);
    const receive = event => {
      if (event.source === frame.current?.contentWindow && event.origin === location.origin &&
        event.data?.type === "atelier-ready") setReady(true);
    };
    window.addEventListener("message", receive);
    return () => { observe.disconnect(); window.removeEventListener("message", receive); };
  }, []);
  useEffect(() => {
    if (!ready) return;
    const changes = Object.fromEntries(publicKeys.filter(k => Object.hasOwn(s,k)).map(k => [k,s[k]]));
    frame.current.contentWindow.postMessage({ type:"atelier-draft", changes, language, theme:activeTheme, path, anchor }, location.origin);
  }, [ready,s,language,activeTheme,path,anchor]);
  useEffect(() => {
    const escape = e => { if (e.key === "Escape") setWide(false); };
    window.addEventListener("keydown",escape);
    return () => window.removeEventListener("keydown",escape);
  }, []);
  const size = mobile ? 390 : 1320;
  const scale = Math.min(1, width / size);
  return <aside className={"live-view" + (wide ? " expanded" : "")}>
    <div className="desk-tools">
      <select aria-label={t("Pagina","Page")} value={page?.id || ""} onChange={e => selectPage(e.target.value)}>
        <option value="" disabled>{t("Scegli pagina","Choose page")}</option>
        {pages.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}
      </select>
      <button onClick={() => setMobile(!mobile)}>{mobile ? "Desktop" : "Mobile"}</button>
      <button onClick={() => setTheme(activeTheme==="dark"?"light":"dark")}>{activeTheme==="dark"?t("Chiaro","Light"):t("Scuro","Dark")}</button>
      <button onClick={() => setWide(!wide)}>{wide?t("Chiudi","Close"):t("Espandi","Expand")}</button>
    </div>
    <div className="live-area" ref={area}>
      {page?.path === null && <div className="link-card">
        <h3>{page.title}</h3>
        <p>{t("Puoi modificare questo collegamento. La destinazione non viene caricata in Studio.",
          "Edit this link here. Its destination is not loaded in Studio.")}</p>
        <code>{s.atelier.menu.find(row => row.id === page.id)?.href}</code>
      </div>}
      {!ready && <p role="status">{t("Caricamento…","Loading…")}</p>}
      <iframe referrerPolicy="same-origin" sandbox="allow-scripts allow-same-origin" hidden={page?.path === null} ref={frame} title={t("Anteprima negozio","Shop preview")} src="/?atelierPreview=1"
        style={{width:size,height:Math.round((area.current?.clientHeight || 650)/(scale || 1)),
          transform:"scale("+scale+")", marginLeft:Math.max(0,(width-size)/2)}} />
    </div>
  </aside>;
}

function Menu({ a, lang, patch, edit }) {
  const { t } = useAdminI18n();
  const menu = a.menu || initialMenu;
  const drag = useRef(null);
  function move(from,to) {
    if (!Number.isInteger(from) || from<0 || to<0 || to>=menu.length || from===to) return;
    const list = [...menu];
    list.splice(to,0,list.splice(from,1)[0]);
    patch({ menu:list });
  }
  const change = (index, fields) => patch({ menu:menu.map((r,i) => i===index ? {...r,...fields} : r) });
  return <>
    <p>{t("Trascina le voci o usa le frecce. Sul desktop le ultime sezioni informative restano nel menu laterale.",
      "Drag items or use arrows. On desktop information links stay in the drawer.")}</p>
    {menu.map(({ id, hidden, href }, i) => <div key={id} id={"menu-"+id} className="menu-line" draggable
      onDragStart={() => drag.current=i} onDragEnd={() => drag.current=null} onDragOver={e=>e.preventDefault()}
      onDrop={e => {e.preventDefault(); move(drag.current,i);}}>
      <div className="desk-tools">
        <label><input type="checkbox" checked={!hidden} onChange={() => change(i,{hidden:!hidden})}/>
          {label({},lang,id,t("Link","Link"))}</label>
        <button disabled={!i} aria-label={t("Sposta su","Move up")} onClick={()=>move(i,i-1)}>↑</button>
        <button disabled={i===menu.length-1} aria-label={t("Sposta giù","Move down")} onClick={()=>move(i,i+1)}>↓</button>
        {href!==undefined && <button onClick={()=>patch({menu:menu.filter(r=>r.id!==id)})}>{t("Rimuovi","Remove")}</button>}
      </div>
      <input aria-label={t("Etichetta ","Label ")+id} value={a.copy?.[lang]?.[id] || ""}
        placeholder={label(a,lang,id,href)} onChange={e=>edit(id,e.target.value)}/>
      {["thoughts","testimonials"].includes(id) && <Link to={"/admin/dashboard/preferences?section="+(id==="thoughts"?"nostr":"advanced")}>
        {id==="thoughts"?t("Preferenze → Nostr e mance","Preferences → Nostr and tips"):t("Preferenze → Avanzate","Preferences → Advanced")}
      </Link>}
      {href!==undefined && <input aria-label="URL" value={href} placeholder="https://" onChange={e=>change(i,{href:e.target.value})}/>}
    </div>)}
    <button disabled={menu.length>=12} onClick={()=>patch({menu:[...menu,{id:"link"+Date.now(),hidden:false,href:"/"}]})}>
      + {t("Aggiungi link","Add link")}</button>
    <button onClick={()=>{if(confirm(t("Ripristinare il menu originale?","Reset navigation?"))) {
      const copy=Object.fromEntries(Object.entries(a.copy||{}).map(([code,dict])=>[code,
        Object.fromEntries(Object.entries(dict).filter(([id])=>!menu.some(row=>row.id===id)))]));
      patch({menu:initialMenu,copy});
    }}}>{t("Ripristina menu","Reset menu")}</button>
  </>;
}

export function Editor({ section, s, setS, lang, pickAbout, pickCover }) {
  const { t } = useAdminI18n();
  const a = s.atelier || {};
  const update = data => setS(prev => ({...prev,...data}));
  const patch = data => update({atelier:{...a,...data}});
  const edit = (key,text) => patch({copy:{...a.copy,[lang]:{...a.copy?.[lang],[key]:text}}});
  const link = a.menu?.find(row => row.id === section && section.startsWith("link"));
  if (link) return <>
    <label>{t("Nome nel menu","Menu label")}
      <input value={a.copy?.[lang]?.[section] || ""} placeholder={label(a,lang,section,link.href)}
        onChange={event => edit(section,event.target.value)}/>
    </label>
    <label>{t("Destinazione","Destination")}
      <input value={link.href} onChange={event => patch({menu:a.menu.map(row =>
        row.id===section ? {...row,href:event.target.value} : row)})}/>
    </label>
  </>;
  if (section==="navigation") return <Menu a={a} lang={lang} patch={patch} edit={edit}/>;
  if (section==="languages") return <label>{t("Seconda lingua del negozio","Second shop language")}
    <select value={a.secondary ?? "it"} onChange={e=>patch({secondary:e.target.value})}>
      <option value="">{t("Solo inglese","English only")}</option>
      {Object.entries(languages).slice(1).map(([key,name])=><option key={key} value={key}>{name}</option>)}
    </select>
    <p>{t("L’inglese resta la lingua iniziale. I testi già inseriti vengono conservati. Per le lingue diverse da IT ed EN le parti non tradotte restano in inglese.",
      "English is the default. Translations are retained. For languages other than IT and EN, untranslated text stays in English.")}</p>
  </label>;
  if (section==="appearance") return <>
    <label>{t("Tema iniziale","Default theme")}
      <select value={a.theme || "dark"} onChange={e=>patch({theme:e.target.value})}>
        <option value="dark">{t("Scuro","Dark")}</option><option value="light">{t("Chiaro","Light")}</option>
      </select>
    </label>
    {["displayFont","bodyFont"].map((key,i) => <label key={key}>{i?t("Testi","Body"):t("Titoli","Headings")}
      <select value={a.fonts?s[key]:i?"dm-sans":"playfair-display"} onChange={e=>update({
        ...(!a.fonts ? {displayFont:"playfair-display",bodyFont:"dm-sans"} : {}),[key]:e.target.value,atelier:{...a,fonts:true}
      })}>
        {(i?["DM Sans","Inter","Lato","Manrope","Source Sans 3"]:["Playfair Display","Space Grotesk","Fraunces","Cormorant Garamond","Lora"])
          .map(font=><option key={font} value={font.toLowerCase().replaceAll(" ","-")}>{font}</option>)}
      </select></label>)}
    <label>{t("Colore di accento","Accent colour")}
      <input type="color" value={a.accent || "#b8734f"} onChange={e=>patch({accent:e.target.value})}/>
    </label>
    <button onClick={()=>patch({fonts:false,theme:"dark",accent:undefined})}>{t("Ripristina The Dark Atelier","Restore The Dark Atelier")}</button>
  </>;
  return <>
    {section==="footer" && <>
      <label>{t("Testo del link","Link label")}<input value={a.copy?.[lang]?.footer || ""} onChange={e=>edit("footer", e.target.value)}/></label>
      <label>URL<input value={a.footerLink || ""} placeholder="https://" onChange={e=>patch({footerLink:e.target.value})}/></label>
    </>}
    {section==="intro" && <label><input type="checkbox" checked={s.manifestoEnabled!==false}
      onChange={e=>update({manifestoEnabled:e.target.checked})}/>{t("Mostra citazione","Show quote")}</label>}
    {section==="catalogue" && <label><input type="checkbox" checked={a.shapes!==false}
      onChange={e=>patch({shapes:e.target.checked})}/>{t("Filtra per formato","Filter by shape")}</label>}
    {(fields[section]||[]).map(([id,it,en])=>{
      const shared = id==="storeName" || id.endsWith("Href");
      const key = id + (lang==="it" && !shared ? "It" : "");
      const custom = !shared && (!["en","it"].includes(lang) || (section==="catalogue" && id!=="purchaseArtworkLabel"));
      const Control = /Body|Description|Intro|Quote|Bullet|Note$/.test(id) ? "textarea" : "input";
      return <label key={id}>{t(it,en)}
        <Control value={(custom?a.copy?.[lang]?.[id]:s[key]) ?? ""}
          placeholder={custom?label(a,lang,id,s[id]):({heroTitleLine:lang==="it"?"L’arte che custodisce":"Art that holds",heroTitleAccent:lang==="it"?"la luce.":"the light.",heroPrimaryCtaHref:"/gallery",heroSecondaryCtaHref:"/about"})[id]}
          onChange={e=>custom?edit(id,e.target.value):update({[key]:e.target.value})}/>
      </label>;
    })}
    {section==="intro" && <>
      <label>{t("Foto di copertina","Cover photo")}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={pickCover}/></label>
      {s.coverPhoto && <button onClick={()=>update({coverPhoto:""})}>{t("Ripristina foto originale","Restore original cover")}</button>}
    </>}
    {section==="bio" && <>
      <label>{t("Fotografia","Photograph")}<input type="file" accept="image/*" onChange={pickAbout}/></label>
      {s.aboutImage && <button onClick={()=>update({aboutImage:""})}>{t("Rimuovi foto","Remove photo")}</button>}
    </>}
  </>;
}
