import React, { useState } from "react";
import { useAdminI18n } from "./i18n.jsx";

const fields = [
  ["heroEyebrow", "Occhiello", "Eyebrow", "Un modo più intimo di collezionare", "A quieter kind of collecting"],
  ["heroTitleLine", "Titolo", "Title", "L’arte che custodisce", "Art that holds"],
  ["heroTitleAccent", "Seconda riga", "Second line", "la luce.", "the light."],
  ["heroDescription", "Descrizione", "Description",
    "Dipinti ad olio originali, realizzati con cura e proposti direttamente. Ogni opera è un pezzo unico, dal mio studio fino a casa tua.",
    "Original oil paintings, made with care and offered directly. Each artwork is one of a kind, from my studio to your home."],
  ["heroPrimaryCtaLabel", "Pulsante principale", "Primary button", "Esplora i dipinti", "Explore paintings"],
  ["heroSecondaryCtaLabel", "Link secondario", "Secondary link", "Una nota dell’artista", "A note from the artist"]
];

export default function Masthead({ settings, update }) {
  const { t, lang } = useAdminI18n();
  const [language, setLanguage] = useState(lang);
  const [active, setActive] = useState(1);
  const italian = language === "it";
  const keyFor = key => italian ? key + "It" : key;
  const fallback = field => field[italian ? 3 : 4];
  const field = fields[active];
  const name = keyFor(field[0]);
  const href = field[0].endsWith("Label") ? field[0].replace(/Label$/, "Href") : null;
  const Control = active === 3 ? "textarea" : "input";

  return (
    <section className="atelier-editor">
      <div className="atelier-tools">
        <h3>{t("Apertura della home", "Homepage introduction")}</h3>
        <div role="group" aria-label={t("Lingua dei testi", "Content language")}>
          {["en", "it"].map(code => (
            <button type="button" key={code} aria-pressed={language === code}
              onClick={() => setLanguage(code)}>{code.toUpperCase()}</button>
          ))}
        </div>
      </div>
      {update && <p>{t("Seleziona un testo nell’anteprima per modificarlo.", "Select text in the preview to edit it.")}</p>}
      <div className="atelier-draft" lang={language}>
        {fields.map((item, index) => {
          const value = settings[keyFor(item[0])] || fallback(item);
          return update ? (
            <button type="button" key={item[0]} className={item[0]}
              aria-pressed={active === index} onClick={() => setActive(index)}>
              {value}
            </button>
          ) : <span key={item[0]} className={item[0]}>{value}</span>;
        })}
      </div>
      {update && <>
        <label>{t(field[1], field[2])} · {language.toUpperCase()}
          <Control key={name} lang={language} value={settings[name] || ""}
            placeholder={fallback(field)} onChange={event => update(name, event.target.value)} />
        </label>
        <p>{t("Se lasci il campo vuoto, apparirà il testo predefinito.", "Leave blank to show the default text.")}</p>
        {href && <label>{t("Destinazione per entrambe le lingue", "Destination for both languages")}
          <input value={settings[href] || ""} placeholder={active === 4 ? "/gallery" : "/about"}
            onChange={event => update(href, event.target.value)} />
        </label>}
      </>}
    </section>
  );
}
