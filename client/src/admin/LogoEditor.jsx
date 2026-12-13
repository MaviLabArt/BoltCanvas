import React, { useRef, useState } from "react";
import { useAdminI18n } from "./i18n.jsx";

function ArtworkActions({ title, value, upload, remove }) {
  const { t } = useAdminI18n();
  const file = useRef(null);
  const action = value ? t("Sostituisci","Replace") : t("Carica","Upload");
  const clear = t("Rimuovi","Remove");
  return <div className="logo-actions">
    <input hidden ref={file} type="file" accept="image/*" aria-label={title}
      onChange={event => { upload(event); event.target.value = ""; }} />
    <button type="button" aria-label={action+" · "+title} onClick={()=>file.current.click()}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <path d="M12 16V4m-6 6 6-6 6 6M4 15v5h16v-5"/>
      </svg>{action}
    </button>
    {value && <button type="button" aria-label={clear+" · "+title} onClick={remove}>{clear}</button>}
  </div>;
}

export default function LogoEditor({ s, setS, pickLogoImage, pickLogoLightImage, pickFaviconImage }) {
  const { t } = useAdminI18n();
  const [device, setDevice] = useState("logoWidthDesktop");
  const sizes = [
    ["logoWidthDesktop","Desktop",120,300,220],
    ["logoWidthMobile",t("Smartphone","Mobile"),80,220,160]
  ];
  const width = ([key,,min,max,base]) => Math.max(min, Math.min(max,Number(s[key]) || base));
  const active = sizes.find(row=>row[0]===device);
  const dark = s.logoDark || s.logo;
  const light = s.logoLight;
  const clear = fields => setS(prev=>({...prev,...fields}));
  const icon = t("Icona del sito","Site icon");
  return <section id="logo" className="logo-editor">
    <p>{t("Un solo logo vale per entrambi i temi. Senza logo appare il nome del negozio.",
      "One logo works for both themes. Without a logo, the shop name appears.")}</p>
    {[
      ["dark",t("Tema scuro","Dark theme"),dark,light,pickLogoImage,{logo:"",logoDark:""}],
      ["light",t("Tema chiaro","Light theme"),light,s.logo || dark,pickLogoLightImage,{logoLight:""}]
    ].map(([tone,title,value,other,upload,fields]) =>
      <div key={tone} role="group" aria-label={title}>
        <h3>{title}</h3>
        <div className="logo-sample" data-tone={tone}>
          {value || other ? <img src={value || other} alt={title} style={{width:width(active)}} />
            : <span>{s.storeName || "Bancarella"}</span>}
        </div>
        {other && !value && <p>{t("Usa il logo dell’altro tema.","Using the other theme’s logo.")}</p>}
        <ArtworkActions title={title} value={value} upload={upload} remove={()=>clear(fields)} />
      </div>
    )}
    <div className="logo-sizes">
      <h3>{t("Larghezza del logo","Logo width")}</h3>
      {sizes.map(row=>{
        const [key,label,min,max] = row;
        return <label key={key}>
          <span>{label}</span><output>{width(row)} px</output>
          <input type="range" min={min} max={max} step={10} value={width(row)}
            aria-label={label} aria-valuetext={width(row)+" px"} onFocus={()=>setDevice(key)}
            onChange={e=>{setDevice(key); const next=Number(e.target.value); setS(prev=>({...prev,[key]:next}));}} />
        </label>;
      })}
      <button type="button" onClick={()=>clear({logoWidthDesktop:220,logoWidthMobile:160})}>
        {t("Ripristina misure","Reset sizes")}
      </button>
      <p>{t("Consigliamo un PNG trasparente da 800 × 400 px.","A transparent 800 × 400 px PNG works best.")}</p>
    </div>
    <div className="logo-icon">
      <h3>{icon}</h3>
      <p>{t("Appare nella scheda del browser. Usa un PNG quadrato da 32 o 64 px.",
        "Shown in the browser tab. Use a square 32 or 64 px PNG.")}</p>
      {s.favicon && <img width="32" height="32" src={s.favicon} alt={icon}/>}
      <ArtworkActions title={icon} value={s.favicon} upload={pickFaviconImage} remove={()=>clear({favicon:""})}/>
    </div>
  </section>;
}
