# 🖼️ bancarella.

**Your shop. Your Bitcoin. Your freedom.**

[English](#english) · [Italiano](#italiano) · [Live shop / Negozio](https://isolabellart.it.com)

---

<!-- bancarella-screenshots:start -->
## Screenshots / Schermate

The Dark Atelier — IsolabellArt storefront and Bancarella administration. Click an image to enlarge it.

<table>
  <tr>
    <td width="33%" align="center"><a href="docs/screenshots/dark-atelier/01-home.webp"><img src="docs/screenshots/dark-atelier/01-home.webp" width="280" alt="Home"></a><br><sub>Home</sub></td>
    <td width="33%" align="center"><a href="docs/screenshots/dark-atelier/02-paintings.webp"><img src="docs/screenshots/dark-atelier/02-paintings.webp" width="280" alt="Paintings / Dipinti"></a><br><sub>Paintings / Dipinti</sub></td>
    <td width="33%" align="center"><a href="docs/screenshots/dark-atelier/03-about.webp"><img src="docs/screenshots/dark-atelier/03-about.webp" width="280" alt="About / Chi sono"></a><br><sub>About / Chi sono</sub></td>
  </tr>
  <tr>
    <td width="33%" align="center"><a href="docs/screenshots/dark-atelier/04-commissions.webp"><img src="docs/screenshots/dark-atelier/04-commissions.webp" width="280" alt="Commissions / Commissioni"></a><br><sub>Commissions / Commissioni</sub></td>
    <td width="33%" align="center"><a href="docs/screenshots/dark-atelier/05-admin-overview.webp"><img src="docs/screenshots/dark-atelier/05-admin-overview.webp" width="280" alt="Admin · Overview / Panoramica"></a><br><sub>Admin · Overview / Panoramica</sub></td>
    <td width="33%" align="center"><a href="docs/screenshots/dark-atelier/06-admin-catalogue.webp"><img src="docs/screenshots/dark-atelier/06-admin-catalogue.webp" width="280" alt="Admin · Catalogue / Catalogo"></a><br><sub>Admin · Catalogue / Catalogo</sub></td>
  </tr>
  <tr>
    <td width="33%" align="center"><a href="docs/screenshots/dark-atelier/07-admin-storefront.webp"><img src="docs/screenshots/dark-atelier/07-admin-storefront.webp" width="280" alt="Admin · Storefront / Vetrina"></a><br><sub>Admin · Storefront / Vetrina</sub></td>
    <td width="33%" align="center"><a href="docs/screenshots/dark-atelier/08-admin-services.webp"><img src="docs/screenshots/dark-atelier/08-admin-services.webp" width="280" alt="Admin · Services / Servizi"></a><br><sub>Admin · Services / Servizi</sub></td>
    <td width="33%" align="center"><a href="docs/screenshots/dark-atelier/09-admin-preferences.webp"><img src="docs/screenshots/dark-atelier/09-admin-preferences.webp" width="280" alt="Admin · Preferences / Preferenze"></a><br><sub>Admin · Preferences / Preferenze</sub></td>
  </tr>
</table>

IsolabellArt paintings © IsolabellArt. All visual content retains its respective rights; the software GPL does not grant rights to the artworks or photographs.

<!-- bancarella-screenshots:end -->

## English

Bancarella is a self-hosted Bitcoin shop for artists, artisans, independent creators and small merchants.

A place to sell directly, present your work with care and retain control over your shop, payments and data. Built on the foundations of [BoltCanvas](https://github.com/MaviLabArt/BoltCanvas), with its own identity and development direction.

### The Dark Atelier

- Responsive storefront with light and dark themes, English and Italian.
- Featured works, searchable catalogue, availability and archive views.
- Image layouts that preserve original proportions, without cropping.
- **Deep Zoom**: discover brushwork and fine details through high-resolution, on-demand image tiles.
- Customizable typography, colours, homepage, editorial content and navigation.
- Subtle haptic feedback on compatible devices, cart feedback and scroll restoration.

### Your Bitcoin

- Prices in satoshis, with Lightning and on-chain checkout.
- Lightning: LNURL, Blink, LND, BTCPay Server and Nostr Wallet Connect.
- On-chain: XPUB-derived addresses or BTCPay Server.
- Order history, shipping, tracking and payment verification.

Payments use the merchant's configured provider. Never share your wallet seed or private spending keys.

### Your Nostr identity

- Nostr login, profiles, NIP-05 identities and additional aliases.
- Product comments, testimonials and promotional posts.
- Private order updates via **NIP-17**, with NIP-44 encryption, NIP-42 relay authentication and a persistent retry queue.
- Optional NIP-04 compatibility under an explicit fallback policy.

Nostr notifications require compatible, approved inbox relays.

### Bancarella Studio

A visual administration area for managing the shop, not just its settings.

- Search, reorder and edit products, including hidden artworks.
- Bilingual descriptions, image management and artwork status.
- Live storefront preview for desktop and mobile, with configurable layout and appearance.
- Orders, shipping, commission requests and email notifications.
- Optional private, self-hosted [ntfy](https://ntfy.sh/) notifications.

### Valuation & Pricing

[Valuation & Pricing](docs/artwork-pricing.md) is optional. Keep fixed sats, choose a private reference value or set a floor. Artists can use a coefficient and preview a batch before approval. Customers pay only in Bitcoin.

### Getting started

Bancarella is built with React, Vite, Tailwind CSS, Node.js, Express, SQLite, nostr-tools, Sharp and OpenSeadragon.

Use Node.js 24 LTS (24.15 or later), persistent storage and a server you control. A small production shop can start with 2 vCPUs, 4 GB RAM and 40 GB SSD; allow additional space for images and backups.

The features described here are available in the [deployed development revision](https://github.com/isolabellart/Bancarella/tree/77c1c8342556a2ad9b291555d5a942d25d2a428f); integration into the default branch is ongoing. The project is still in active development.

- [Installation and configuration guide](https://github.com/isolabellart/Bancarella/blob/1de28f01e3f6c5e1cdc7c5667b5378b42a70b32e/README.md) — payments, SMTP, Nostr, ntfy and hosting.
- [Environment template](https://github.com/isolabellart/Bancarella/blob/77c1c8342556a2ad9b291555d5a942d25d2a428f/server/.env.example) — keep real credentials outside Git.
- [Deep Zoom documentation](https://github.com/isolabellart/Bancarella/blob/77c1c8342556a2ad9b291555d5a942d25d2a428f/docs/artwork-deep-zoom.md).

Use synthetic data for evaluation. Configure HTTPS, protect administrative access, keep consistent SQLite backups and verify payments before going live.

### Roadmap

Further improvements to privacy, payment reliability, notifications, artwork presentation and the administration experience. Once the project is stable, the goal is to offer guided installation for macOS, Windows, Linux, Docker/NAS, Umbrel and StartOS. Packaged releases are not yet available.

### Origins & license

Developed by **[IsolabellArt](https://isolabellart.it.com)** from [MaviLabArt/BoltCanvas](https://github.com/MaviLabArt/BoltCanvas), with thanks to its original authors and contributors.

The documented revision adopts the [GNU General Public License v3.0](https://github.com/isolabellart/Bancarella/blob/77c1c8342556a2ad9b291555d5a942d25d2a428f/LICENSE), following the [upstream license](https://github.com/MaviLabArt/BoltCanvas/commit/c06ae2d22283c181c14f6d1550ac557f235c40d8). Existing copyright notices and third-party licenses are preserved. See the [licensing review](https://github.com/isolabellart/Bancarella/blob/77c1c8342556a2ad9b291555d5a942d25d2a428f/docs/licensing-review.md) for inherited-code and redistribution considerations. Store content, artwork and trademarks are not granted under the software license.

---

## Italiano

Bancarella è un negozio Bitcoin auto-ospitato per artisti, artigiani, creatori indipendenti e piccoli commercianti.

Un luogo dove vendere direttamente, presentare con cura il proprio lavoro e mantenere il controllo del negozio, dei pagamenti e dei dati. Nasce dalle fondamenta di [BoltCanvas](https://github.com/MaviLabArt/BoltCanvas), con una propria identità e direzione di sviluppo.

### The Dark Atelier

- Vetrina responsive, modalità chiara e scura, inglese e italiano.
- Opere in evidenza, ricerca nel catalogo, disponibilità e archivio.
- Immagini nelle proporzioni originali, senza ritagli.
- **Deep Zoom**: osservare la materia pittorica e i dettagli attraverso tasselli ad alta risoluzione caricati quando servono.
- Tipografia, colori, homepage, contenuti editoriali e navigazione personalizzabili.
- Feedback aptico discreto sui dispositivi compatibili, feedback del carrello e ripristino dello scroll.

### I tuoi Bitcoin

- Prezzi in satoshi, pagamenti Lightning e on-chain.
- Lightning: LNURL, Blink, LND, BTCPay Server e Nostr Wallet Connect.
- On-chain: indirizzi derivati da XPUB oppure BTCPay Server.
- Storico degli ordini, spedizioni, tracciamento e verifica dei pagamenti.

I pagamenti utilizzano il provider configurato dal commerciante. Non condividere mai seed o chiavi private di spesa.

### La tua identità Nostr

- Accesso Nostr, profili, identità NIP-05 e alias aggiuntivi.
- Commenti sui prodotti, testimonianze e post promozionali.
- Aggiornamenti privati degli ordini tramite **NIP-17**, con cifratura NIP-44, autenticazione NIP-42 e coda persistente di consegna.
- Compatibilità NIP-04 facoltativa, secondo una politica di fallback esplicita.

Le notifiche Nostr richiedono relay inbox compatibili e autorizzati.

### Bancarella Studio

Un ambiente di amministrazione visuale per gestire il negozio, non soltanto le sue impostazioni.

- Ricerca, riordino e modifica dei prodotti, comprese le opere nascoste.
- Descrizioni bilingui, gestione immagini e stato delle opere.
- Anteprima della vetrina per computer e smartphone, con layout e aspetto configurabili.
- Ordini, spedizioni, richieste di commissione e notifiche email.
- Notifiche facoltative tramite un'istanza privata [ntfy](https://ntfy.sh/).

### Valutazione e prezzi

[Valutazione e prezzi](docs/artwork-pricing.md) è facoltativa. Mantieni i sats fissi, scegli un valore di riferimento privato o imposta un minimo. Puoi usare il coefficiente d’artista e controllare ogni conversione prima di confermarla. I clienti pagano solo in Bitcoin.

### Per iniziare

Bancarella utilizza React, Vite, Tailwind CSS, Node.js, Express, SQLite, nostr-tools, Sharp e OpenSeadragon.

Utilizza Node.js 24 LTS (24.15 o successivo), spazio persistente e un server sotto il tuo controllo. Per un piccolo negozio, 2 vCPU, 4 GB di RAM e 40 GB SSD sono una base indicativa; prevedi spazio aggiuntivo per immagini e backup.

Le funzionalità descritte sono disponibili nella [revisione di sviluppo in produzione](https://github.com/isolabellart/Bancarella/tree/77c1c8342556a2ad9b291555d5a942d25d2a428f); l'integrazione nel ramo predefinito è in corso. Il progetto è ancora in sviluppo attivo.

- [Guida all'installazione e alla configurazione](https://github.com/isolabellart/Bancarella/blob/1de28f01e3f6c5e1cdc7c5667b5378b42a70b32e/README.md) — pagamenti, SMTP, Nostr, ntfy e hosting.
- [Modello di configurazione](https://github.com/isolabellart/Bancarella/blob/77c1c8342556a2ad9b291555d5a942d25d2a428f/server/.env.example) — mantieni le credenziali reali fuori da Git.
- [Documentazione Deep Zoom](https://github.com/isolabellart/Bancarella/blob/77c1c8342556a2ad9b291555d5a942d25d2a428f/docs/artwork-deep-zoom.md).

Usa dati sintetici per le prove. Configura HTTPS, proteggi l'amministrazione, conserva backup SQLite coerenti e verifica i pagamenti prima di aprire il negozio.

### Roadmap

Ulteriori miglioramenti alla privacy, all'affidabilità dei pagamenti, alle notifiche, alla presentazione delle opere e all'esperienza amministrativa. A progetto consolidato, l'obiettivo è offrire un'installazione guidata per macOS, Windows, Linux, Docker/NAS, Umbrel e StartOS. I pacchetti installabili non sono ancora disponibili.

### Origini e licenza

Sviluppato da **[IsolabellArt](https://isolabellart.it.com)** a partire da [MaviLabArt/BoltCanvas](https://github.com/MaviLabArt/BoltCanvas), con gratitudine verso gli autori originali e i contributori.

La revisione documentata adotta la [GNU General Public License v3.0](https://github.com/isolabellart/Bancarella/blob/77c1c8342556a2ad9b291555d5a942d25d2a428f/LICENSE), seguendo la [licenza upstream](https://github.com/MaviLabArt/BoltCanvas/commit/c06ae2d22283c181c14f6d1550ac557f235c40d8). Le attribuzioni e le licenze dei componenti di terzi sono preservate. Vedi la [verifica delle licenze](https://github.com/isolabellart/Bancarella/blob/77c1c8342556a2ad9b291555d5a942d25d2a428f/docs/licensing-review.md) per le condizioni relative al codice ereditato e alla redistribuzione. Contenuti del negozio, opere e marchi non sono concessi con la licenza del software.

---

**Bancarella — Il tuo negozio. I tuoi Bitcoin. La tua libertà.**
