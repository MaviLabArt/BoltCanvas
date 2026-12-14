# 🖼️ bancarella.

**Your shop. Your Bitcoin. Your freedom.**

[English](#english) · [Italiano](#italiano) · [Live shop / Negozio](https://isolabellart.it.com) · [Tested source / Sorgente collaudato](https://github.com/isolabellart/Bancarella/tree/77c1c8342556a2ad9b291555d5a942d25d2a428f)

> **Development milestone / Traguardo di sviluppo — 14 December / dicembre 2026**
>
> This README describes the deployed and tested revision [`77c1c83`](https://github.com/isolabellart/Bancarella/tree/77c1c8342556a2ad9b291555d5a942d25d2a428f), not necessarily the default branch. The integration is tracked in [PR #28](https://github.com/isolabellart/Bancarella/pull/28) and [PR #29](https://github.com/isolabellart/Bancarella/pull/29). Bancarella is still under active development; packaged releases are not yet available.
>
> Questo README descrive la revisione collaudata e in produzione, non necessariamente il ramo predefinito. L'integrazione è documentata nelle PR #28 e #29. Bancarella è ancora in sviluppo attivo; i pacchetti installabili non sono ancora disponibili.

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

Bancarella is a self-hosted online shop for independent
creators, artists, artisans and small merchants.

A place to sell directly, receive Bitcoin and retain
control over your own store and data.

Developed by IsolabellArt from the foundations of
[MaviLabArt/BoltCanvas](https://github.com/MaviLabArt/BoltCanvas),
Bancarella follows its own development direction.

### The Dark Atelier

A distinctive storefront designed around simplicity,
warm tones, typography and generous space for products.

- Responsive desktop and mobile layouts, light and dark appearance.
- English and Italian storefront, persistent language choice and bilingual editorial content.
- Featured artworks, title search, Available / Sold / Archive views, price and format filters for available works, and artwork-status overlays. Sold and archived works do not display prices.
- Artwork-first grid with no cropping: panoramas span two columns where applicable, square and portrait works occupy one, with bottom alignment.
- Image zoom, lazy loading, optimized thumbnails, versioned image URLs and cache validation.
- Subtle haptic feedback on supported devices, cart feedback, a page-progress indicator and scroll restoration.
- Shopping cart, checkout, authenticated order history, shipping and commissions.
- Configurable hero, typography, palette, manifesto, navigation and editorial embeds.

#### Deep Zoom — see the brushwork

High-resolution uploads generate WebP thumbnails, detail images and a tiled image pyramid using Sharp. OpenSeadragon loads the required tiles on demand so collectors can examine brushwork on desktop and mobile. Single-frame JPEG, PNG, WebP and TIFF inputs up to 32 MiB and 80 megapixels are supported. Derivatives are capped at 6000 pixels on the longest side; artists should retain originals in their own archive. EXIF metadata is stripped, orientation is applied and colour is converted to sRGB. Tiles and metadata are stored with the persistent SQLite data.

See [Deep Zoom design and limits](https://github.com/isolabellart/Bancarella/blob/77c1c8342556a2ad9b291555d5a942d25d2a428f/docs/artwork-deep-zoom.md). Public images and tiles can still be copied or reconstructed: this is not DRM.

### Bitcoin payments

All prices are expressed in satoshis.

Lightning and on-chain providers are configured separately.

| Lightning provider | Configuration |
| --- | --- |
| LNURL (default) | lnurl |
| Blink | blink |
| LND | lnd |
| BTCPay Server | btcpay |
| Nostr Wallet Connect | nwc |

| On-chain provider | Configuration |
| --- | --- |
| XPUB (default) | xpub |
| BTCPay Server | btcpay |

LNURL requires a compatible LNURL-pay service supporting
payment verification (LNURL-verify / LUD-21).

XPUB payments go directly to addresses derived from
the merchant's Bitcoin wallet. Transactions are monitored
through an Esplora-compatible API.

A transaction in the mempool is not a confirmed payment.
By default, the full expected amount must be confirmed
before the order is marked as paid.

Historical orders from retired payment integrations are preserved. Regression tests cover late settlement, expired invoices, repeated status checks and stock changes. Provider-specific configuration and real-payment testing remain essential.

### Nostr integration

Optional features include:

- Nostr authentication and order history.
- Configurable relays and shop identity.
- NIP-05 identity and additional aliases.
- Product comments and testimonials.
- Product teaser publishing.
- Encrypted order-status notifications via Nostr direct messages.

#### Private order notifications — NIP-17 first

Payment, preparation and shipment updates are recorded in a persistent SQLite delivery queue. The authenticated buyer's Nostr identity takes precedence over a manually entered contact. Guest contacts receive a reduced status-only message.

- [NIP-17](https://github.com/nostr-protocol/nips/blob/master/17.md) private messages: NIP-44 encryption, kind 14 rumor, kind 13 seal and kind 1059 gift wrap ([NIP-59](https://github.com/nostr-protocol/nips/blob/master/59.md)).
- Signed recipient inbox lists (kind 10050), intersected with the operator's approved relay list.
- [NIP-42](https://github.com/nostr-protocol/nips/blob/master/42.md) challenge authentication when explicitly required by the relay.
- Persistent encrypted retry plans, increasing retry intervals and one job per order/status. The same signed event ID is reused during retries.
- Optional NIP-04 fallback only after complete discovery finds no inbox; no automatic downgrade when discovery fails or an inbox rejects a gift wrap.

Example (replace the illustrative URL with an approved, compatible inbox):

```dotenv
NOSTR_DM_MODE=auto
NOSTR_DM_ALLOWED_RELAYS=wss://dm.example.org
NOSTR_DM_LEGACY_FALLBACK=false
```

Set the shop's signing key privately using the environment template. Configure discovery relays separately. Author-restricted relays may reject randomly signed gift wraps even after NIP-42 authentication; select inboxes compatible with NIP-17 rather than weakening a private relay. A relay acknowledgment is not proof of client receipt. A sender copy is attempted when appropriate; its delivery is tracked separately. Never expose private keys, ciphertext or customer details in diagnostics. Changes to approved relay lists do not automatically rewrite existing encrypted retry plans.

**Production validation:** all three order-status messages were accepted by a compatible relay and displayed in [Postilla](https://github.com/isolabellart/Postilla) on December 14, 2026. Sender-copy confirmation, Android background alerts and legacy NIP-04 compatibility in Postilla remain separate checks.

### Administration

The administration area is available at /admin.

- Product and image management, including title search in the admin catalogue, hidden works, reordering and featured products.
- Responsive artwork editor with visual preview, optional bilingual subtitles and descriptions, and collapsible shipping settings.
- Artwork status independent of availability: for sale, sold, gifted, personal collection, unclassified and hidden.
- Store content and visual settings.
- Order management, courier and tracking information.
- Optional email and ntfy notifications.

#### Visual storefront editor

Sign in at `/admin` with your administrator PIN and open **Storefront**
(**La vetrina** in Italian). The workspace combines editing controls with
a live visual preview of the shop.

- Select a page or section, including the homepage, catalogue, About,
  Commissions, shipping and footer.
- Edit the shop identity, logos, typography, colours, navigation, editorial
  text and featured products. Manage the available storefront languages in
  Preferences and select the language to edit where applicable.
- Switch between desktop and mobile layouts, light and dark appearance,
  or expand the preview.
- Changes to supported visual fields appear in the preview before saving.
  Select **Save** to publish changes or **Cancel** to discard unsaved edits.

The editorial preview is part of the authenticated administration area,
including normal production builds. Do not enable the global demo flags
`VITE_PREVIEW_MODE` or `PREVIEW_MODE` on a live shop just to use this editor.
The embedded preview is intended for visual checks, not real checkout,
Lightning tips, Nostr login or sending commission requests. External
embeds and some Nostr content are intentionally limited.

Serve the admin and storefront on the same origin. If you add reverse-proxy
security headers, ensure they allow the authenticated same-origin editorial
iframe (`/?atelierPreview=1`); do not disable framing protections globally.
If the editor does not load, check the admin session, browser console and
proxy headers (in particular CSP and X-Frame-Options). Build the client
with `VITE_PREVIEW_MODE=false` for production.

#### Merchant notifications with ntfy

Bancarella supports authenticated [ntfy](https://ntfy.sh/) notifications, including a self-hosted instance. A private instance was tested with successful delivery to Android. Use a private topic, separate write-only and read-only accounts, and HTTPS for remote connections. Do not send customer/order information to an unauthenticated public topic.

```dotenv
NTFY_URL=https://ntfy.example.org
NTFY_TOPIC=shop-private
NTFY_USER=shop-publisher
NTFY_PASSWORD=
NTFY_PRIORITY=high
NTFY_TITLE_PREFIX=My shop
```

Supply real credentials privately; a same-host loopback URL is also possible when ntfy binds locally. Subscribe using a separate reader account. An accepted HTTP request does not guarantee mobile notification display. ntfy is optional and separate from Nostr DMs.

### Technology

React, Vite, Tailwind CSS, Node.js, Express,
SQLite, nostr-tools, Sharp and Vitest.

### Server requirements and hosting

For a small shop, choose an always-on Linux server with persistent local storage.
Bancarella needs a running Node.js process to check payments. SQLite stores
orders and product images in `shop.db`. Keep consistent backups off the server.

| Suggested starting point | CPU | RAM | Persistent SSD |
| --- | ---: | ---: | ---: |
| Low traffic, frontend built elsewhere | 1 vCPU | 2 GB | 20 GB |
| Small production shop, local builds and image processing | 2 vCPUs | 4 GB | 40 GB |

These are estimates for the shop alone. Allow extra space for image growth,
backups and a rollback copy. Size any self-hosted Bitcoin or Lightning node separately.

<details>
<summary>What we measured on Debian 13</summary>

On 13 December 2026, we ran [`b69592e`](https://github.com/isolabellart/Bancarella/commit/b69592e062ff73db5f68285c9d8c7967b8e81cd9)
on Debian 13 x86-64 with Node.js 24.24.0 pinned to one logical CPU.
The synthetic catalogue contained 48 WebP images (1600 × 1200, 62.3 MiB database).
Across three starts, the Node process peaked at 379–396 MiB RSS while serving
pages, thumbnails and images with four concurrent requests. We did not set a RAM limit.
This reading excludes the OS, proxy, builds, uploads and real payment traffic.

</details>

#### Free and low-cost options

Monthly examples checked on 13 December 2026. Confirm regional availability,
renewal prices, taxes and the cost of a domain, backups and outbound traffic.

| Option | Monthly cost | Best fit |
| --- | --- | --- |
| [Oracle Cloud Always Free A1](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) | €0 within the free quota | Trials. ARM64 availability varies, and Oracle can reclaim idle instances. Test native dependencies on ARM64 first. |
| [OVHcloud VPS-1, Italy](https://www.ovhcloud.com/it/vps/) | From €3.81 + VAT (€4.65 incl. Italian VAT) | 2 vCores, 4 GB RAM and 40 GB NVMe. A good starting point for a small shop. |
| [Hetzner Cloud CX23](https://www.hetzner.com/cloud/) | [€5.49](https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/) + [€0.50 for primary IPv4](https://docs.hetzner.com/cloud/servers/primary-ips/overview/), excl. VAT | 2 vCPUs, 4 GB RAM and 40 GB storage. Prices for Germany and Finland. |

Avoid static-only hosting and services with temporary disks. For example,
[Render Free](https://render.com/docs/free) sleeps after inactivity and loses
local SQLite changes on restart or redeploy.

### Installation

Supported Node.js versions for the complete application:

- Node.js 22.22.2 or later in the 22.x series.
- Node.js 24.15.0 or later in the 24.x series.
- Node.js 26 or later.

For a new test installation of the documented revision in a new directory:

```bash
git clone https://github.com/isolabellart/Bancarella.git
cd Bancarella
git checkout --detach 77c1c8342556a2ad9b291555d5a942d25d2a428f
(cd server && npm ci)
(cd client && npm ci && VITE_PREVIEW_MODE=false npm run build)
```

Use a dedicated non-production checkout and synthetic data for evaluation. Review dependencies and lifecycle scripts before installation. Never run these commands in the live application directory.

Create the server configuration without overwriting
an existing configuration:

    cd server
    umask 077
    test -e .env || cp .env.example .env

Edit server/.env before starting the application.

Configure strong, unique values for ADMIN_PIN and
SESSION_SECRET, together with the database location
and the selected payment providers.

### Payment configuration

A typical LNURL and XPUB configuration uses:

    LIGHTNING_PAYMENT_PROVIDER=lnurl
    LNURL_LIGHTNING_ADDRESS=
    ONCHAIN_PROVIDER=xpub
    ONCHAIN_ENABLED=true
    ONCHAIN_XPUB=
    ONCHAIN_AMOUNT_TOLERANCE_PCT=0

Supply your own Lightning address and wallet XPUB.

Use a dedicated wallet account with a fresh derivation
space to avoid address reuse. Verify the address type,
network and derived addresses against your wallet.

Never provide a wallet seed or private spending key.

Other provider settings are documented in the code
and server/.env.example.

BTCPay Server requires its URL, API key and store ID.
Configure the required API permissions and webhook
authentication before accepting payments.

### Running the shop

From server/:

    npm start

The server serves client/dist and exposes the API
on the configured port, normally 8080.

For production, use HTTPS through a reverse proxy
such as Caddy and a process manager such as PM2
or systemd.

Open /admin and complete the store configuration
before accepting orders.

### Commission and contact email (SMTP)

The public Commissions page includes a form that sends requests to a
merchant-controlled mailbox. Configure SMTP in the server's private
`.env` file (see [server/.env.example](https://github.com/isolabellart/Bancarella/blob/77c1c8342556a2ad9b291555d5a942d25d2a428f/server/.env.example)).
For example, with a provider using authenticated SMTP submission and STARTTLS:

```dotenv
SMTP_ENABLED=true
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=shop@example.com
SMTP_PASS=
SMTP_FROM_NAME=My Shop
SMTP_FROM_ADDRESS=shop@example.com
SMTP_ENVELOPE_FROM=shop@example.com
SMTP_COMMISSIONS_TO=commissions@example.com
```

Replace all example values with your provider's settings and supply your
SMTP password or app-specific password privately. For implicit TLS
(commonly port 465), use the provider's required port and
`SMTP_SECURE=true`. Keep TLS certificate verification enabled.

**`SMTP_COMMISSIONS_TO` is required for commission delivery.** It is a
single destination address, separate from the sender and order-status
email configuration. Leaving it empty disables delivery, even when SMTP
is otherwise enabled. The contact form may still be visible.

Bancarella uses the configured shop sender and recipient; the visitor's
email is used as Reply-To. The message includes the visitor's name,
email address and message on separate lines. Press Reply in your email
client to respond directly to the visitor.

After editing `.env`, restart only the shop process to load the new
configuration. Send one test request from the public Commissions page
using your own test details and verify delivery and Reply-To. The editorial
preview and global demo do not send real requests. SMTP acceptance alone
does not guarantee inbox delivery.

If the form reports "Unable to send your message. Please try again later",
check that SMTP is enabled and the host, TLS mode, credentials,
sender, envelope sender and commission recipient are correct. Check your
provider's logs and spam folder without exposing credentials or customer
messages. The form also validates required fields and limits attempts to
three per IP and thirty globally per 15-minute window per server process.
Avoid repeated test submissions. Keep `.env` private and never commit it.

### Security and backups

- Never commit .env files, credentials or private keys.
- Protect administrative access and session secrets.
- Back up SQLite using a consistent database snapshot.
- Preserve artwork images and persistent store data.
- Verify backup restoration procedures.
- Build updates outside the live application directory.
- Test payments before accepting real customer orders.

### Development status

Bancarella is under active development.

Features must be validated on the relevant branch
before being considered ready for production.

On December 14, 2026, revision [`77c1c83`](https://github.com/isolabellart/Bancarella/tree/77c1c8342556a2ad9b291555d5a942d25d2a428f) passed 181 server tests and 95 client tests (276 total) on Debian 13, with a successful production build and no vulnerabilities reported by npm audit at that time. The [GitHub Actions run](https://github.com/isolabellart/Bancarella/actions/runs/49372002790) passed client and server jobs; the macOS job was cancelled and the isolated Studio smoke test was subsequently passed locally on Apple Silicon. The revision was deployed on the live shop, with health checks and a real Lightning order whose three NIP-17 status updates were received in Postilla. A synthetic notification through a private ntfy instance was also received. These checks are not a security guarantee.

#### Roadmap

- Consolidate the tested changes into the default branch; continue payment, checkout-abuse, privacy and dependency audits.
- Improve private-message diagnostics, sender-copy delivery, legacy compatibility and client background notification tests.
- Continue refining artwork presentation, administration and rights-respecting discovery.
- After stabilization, investigate guided standalone installation for macOS, Windows and Linux, Docker/NAS packages, Umbrel and StartOS. These are plans, not available releases.

### Origins and license

Bancarella is an independently developed derivative of
[MaviLabArt/BoltCanvas](https://github.com/MaviLabArt/BoltCanvas).
Credit and existing copyright notices belong to the original authors,
IsolabellArt and all respective contributors; Git history records their changes.

The documented revision of Bancarella adopts the **GNU General Public License, version 3 (GPL-3.0)** for
its own software contributions and the combined covered software, subject
to the rights of the respective copyright holders. See [LICENSE](https://github.com/isolabellart/Bancarella/blob/77c1c8342556a2ad9b291555d5a942d25d2a428f/LICENSE).
BoltCanvas published the same license in
[commit c06ae2d](https://github.com/MaviLabArt/BoltCanvas/commit/c06ae2d22283c181c14f6d1550ac557f235c40d8).
Independent development does not imply a change of ownership of inherited code.

Bancarella has been modified from BoltCanvas; the dated Git history identifies
the changes. Third-party components retain their applicable licenses and notices.
Redistribution of covered binaries must comply with the GPL, including access
to the corresponding source. Store content uploaded by merchants (including
artwork, photographs and customer data) is not licensed by this software license;
no separate trademark or artwork rights are granted. Rights to existing
repository assets must be assessed individually.

The upstream license was verified on December 14, 2026. Coverage of inherited
revisions and third-party contributions must be confirmed before independent
release. See [licensing review](https://github.com/isolabellart/Bancarella/blob/77c1c8342556a2ad9b291555d5a942d25d2a428f/docs/licensing-review.md).

---

## Italiano

Bancarella è un negozio online auto-ospitato pensato
per creatori indipendenti, artisti, artigiani e piccoli
commercianti.

Un luogo dove vendere direttamente, ricevere Bitcoin
e mantenere il controllo del proprio negozio e dei dati.

Sviluppato da IsolabellArt a partire dalle fondamenta di
[MaviLabArt/BoltCanvas](https://github.com/MaviLabArt/BoltCanvas),
Bancarella segue una propria direzione di sviluppo.

### The Dark Atelier

Un'identità grafica costruita attorno alla semplicità,
ai toni caldi, alla tipografia e allo spazio dedicato
ai prodotti.

- Interfaccia responsive per computer e smartphone, con aspetto chiaro e scuro.
- Negozio in inglese e italiano, preferenza persistente e contenuti editoriali bilingui.
- Opere selezionate, ricerca per titolo, sezioni Disponibili / Venduti / Archivio, filtri per prezzo e formato delle opere disponibili e indicatori di stato. Nessun prezzo sulle opere vendute o archiviate.
- Griglia che rispetta le proporzioni: nessun ritaglio; panoramici su due colonne dove applicabile, quadrati e verticali su una, allineamento inferiore.
- Zoom, caricamento differito, miniature ottimizzate, URL versionate e validazione della cache.
- Feedback aptico discreto sui dispositivi compatibili, feedback del carrello, barra di avanzamento della pagina e ripristino dello scroll.
- Carrello, checkout, storico degli ordini autenticati, spedizioni e commissioni.
- Hero, tipografia, palette, manifesto, navigazione ed embed editoriali configurabili.

#### Deep Zoom — dentro la materia pittorica

Le immagini ad alta risoluzione generano miniature WebP, immagini di dettaglio e una piramide di tasselli tramite Sharp. OpenSeadragon carica soltanto i tasselli necessari per osservare la pennellata su computer e smartphone. Sono supportati JPEG, PNG, WebP e TIFF a fotogramma singolo fino a 32 MiB e 80 megapixel. I derivati arrivano a 6000 pixel sul lato maggiore; gli originali devono restare nell'archivio dell'artista. I metadati EXIF vengono rimossi, l'orientamento corretto e i colori convertiti in sRGB. Tasselli e metadati sono conservati nei dati SQLite persistenti.

Vedi [architettura e limiti di Deep Zoom](https://github.com/isolabellart/Bancarella/blob/77c1c8342556a2ad9b291555d5a942d25d2a428f/docs/artwork-deep-zoom.md). Immagini e tasselli pubblici possono comunque essere copiati o ricostruiti: non è un DRM.

### Pagamenti Bitcoin

Tutti i prezzi sono espressi in satoshi.

I provider Lightning e on-chain sono configurabili
separatamente.

| Provider Lightning | Configurazione |
| --- | --- |
| LNURL (predefinito) | lnurl |
| Blink | blink |
| LND | lnd |
| BTCPay Server | btcpay |
| Nostr Wallet Connect | nwc |

| Provider on-chain | Configurazione |
| --- | --- |
| XPUB (predefinito) | xpub |
| BTCPay Server | btcpay |

LNURL richiede un servizio LNURL-pay compatibile
con la verifica dei pagamenti (LNURL-verify / LUD-21).

I pagamenti XPUB arrivano direttamente agli indirizzi
derivati dal portafoglio Bitcoin del commerciante.
Le transazioni sono monitorate tramite un'API
compatibile con Esplora.

Una transazione nella mempool non è un pagamento
confermato. Per impostazione predefinita, l'intero
importo richiesto deve essere confermato prima
che l'ordine venga contrassegnato come pagato.

Gli ordini storici delle integrazioni di pagamento dismesse vengono preservati. I test di regressione coprono conferme tardive, fatture scadute, controlli ripetuti e variazioni di stock. Configurazione e collaudo dei pagamenti reali restano indispensabili.

### Integrazione Nostr

Le funzionalità facoltative comprendono:

- Autenticazione Nostr e storico degli ordini.
- Relay e identità del negozio configurabili.
- Identità NIP-05 e alias aggiuntivi.
- Commenti sui prodotti e testimonianze.
- Pubblicazione di post promozionali dei prodotti.
- Notifiche cifrate degli ordini tramite messaggi diretti Nostr.

#### Notifiche private degli ordini — priorità a NIP-17

Pagamento, preparazione e spedizione vengono registrati in una coda di consegna persistente SQLite. L'identità Nostr autenticata dell'acquirente prevale sul contatto dichiarato manualmente. Gli ospiti ricevono un messaggio ridotto al solo stato.

- [NIP-17](https://github.com/nostr-protocol/nips/blob/master/17.md): cifratura NIP-44, rumor kind 14, seal kind 13 e gift wrap kind 1059 ([NIP-59](https://github.com/nostr-protocol/nips/blob/master/59.md)).
- Liste inbox firmate dal destinatario (kind 10050), intersecate con i relay autorizzati dal gestore.
- Autenticazione challenge [NIP-42](https://github.com/nostr-protocol/nips/blob/master/42.md) quando richiesta esplicitamente dal relay.
- Piani cifrati persistenti, tentativi a intervalli crescenti e un job per ordine/stato; viene riutilizzato lo stesso ID dell'evento firmato.
- Fallback NIP-04 facoltativo solo dopo una ricerca completa senza inbox; nessun downgrade automatico quando la ricerca fallisce o un inbox rifiuta il gift wrap.

Esempio (sostituire l'URL illustrativo con un inbox compatibile e autorizzato):

```dotenv
NOSTR_DM_MODE=auto
NOSTR_DM_ALLOWED_RELAYS=wss://dm.example.org
NOSTR_DM_LEGACY_FALLBACK=false
```

Configurare privatamente la chiave di firma del negozio tramite il modello di ambiente. Configurare separatamente i relay di ricerca. Un relay con restrizioni sugli autori può rifiutare i gift wrap firmati con chiavi casuali anche dopo l'autenticazione NIP-42: scegliere inbox compatibili con NIP-17 senza indebolire il relay privato. L'accettazione del relay non equivale alla ricezione nel client. La copia al mittente viene tentata quando appropriato e monitorata separatamente. Non esporre chiavi private, contenuti cifrati o dati dei clienti nelle diagnosi. Cambiare la lista autorizzata non riscrive automaticamente i piani cifrati già in coda.

**Collaudo in produzione:** il 14 dicembre 2026 tutti e tre i messaggi di stato sono stati accettati da un relay compatibile e visualizzati in [Postilla](https://github.com/isolabellart/Postilla). Conferma della copia mittente, notifiche Android in background e compatibilità NIP-04 in Postilla restano verifiche separate.

### Amministrazione

L'area amministrativa è disponibile in /admin.

- Gestione di prodotti e immagini, ricerca per titolo nel catalogo Admin, opere nascoste, riordino e prodotti selezionati.
- Editor responsive delle opere con anteprima visuale, sottotitoli e descrizioni bilingui facoltativi e spedizioni a scomparsa.
- Stato indipendente dalla disponibilità: in vendita, venduta, regalata, collezione personale, non classificata e nascosta.
- Contenuti e impostazioni grafiche.
- Gestione degli ordini, corriere e tracciamento.
- Notifiche facoltative via email e ntfy.

#### Editor visuale della vetrina

Accedi a `/admin` con il PIN amministrativo e apri **La vetrina**
(**Storefront** in inglese). L'area di lavoro affianca i controlli di modifica
a un'anteprima visuale in tempo reale del negozio.

- Seleziona una pagina o sezione, tra cui homepage, catalogo, About,
  Commissioni, spedizioni e piè di pagina.
- Modifica identità del negozio, loghi, tipografia, colori, navigazione,
  testi editoriali e prodotti in evidenza. Gestisci le lingue disponibili
  nelle Preferenze e seleziona la lingua da modificare dove previsto.
- Passa tra layout desktop e smartphone, aspetto chiaro e scuro,
  oppure espandi l'anteprima.
- Le modifiche ai campi visuali supportati appaiono nell'anteprima prima
  del salvataggio. Seleziona **Salva** per pubblicarle o **Annulla** per
  scartare quelle non salvate.

L'anteprima editoriale fa parte dell'amministrazione autenticata, anche
nelle normali build di produzione. Non attivare i flag globali della demo
`VITE_PREVIEW_MODE` o `PREVIEW_MODE` sul negozio reale per usare l'editor.
L'anteprima incorporata serve al controllo grafico, non a checkout reali,
mance Lightning, login Nostr o invio di richieste di commissione.
Gli embed esterni e alcuni contenuti Nostr sono intenzionalmente limitati.

Servi amministrazione e vetrina dalla stessa origine. Se aggiungi
intestazioni di sicurezza al reverse proxy, assicurati che consentano
l'iframe editoriale autenticato della stessa origine
(`/?atelierPreview=1`), senza disabilitare globalmente le protezioni
contro l'incorporamento. Se l'editor non si carica, controlla sessione
Admin, console del browser e intestazioni del proxy (in particolare CSP
e X-Frame-Options). Compila il client con `VITE_PREVIEW_MODE=false` in produzione.

#### Notifiche del commerciante con ntfy

Bancarella supporta notifiche autenticate [ntfy](https://ntfy.sh/), anche tramite un'istanza auto-ospitata. È stata collaudata un'istanza privata con ricezione riuscita su Android. Utilizzare un topic privato, account separati per scrittura e lettura e HTTPS per le connessioni remote. Non inviare dati dei clienti o degli ordini a topic pubblici non autenticati.

```dotenv
NTFY_URL=https://ntfy.example.org
NTFY_TOPIC=shop-private
NTFY_USER=shop-publisher
NTFY_PASSWORD=
NTFY_PRIORITY=high
NTFY_TITLE_PREFIX=Il mio negozio
```

Inserire privatamente le credenziali reali; è possibile anche un URL loopback sullo stesso host se ntfy ascolta localmente. Iscriversi con un account di sola lettura separato. L'accettazione HTTP non garantisce la visualizzazione della notifica sul telefono. ntfy è facoltativo e distinto dai DM Nostr.

### Tecnologie

React, Vite, Tailwind CSS, Node.js, Express,
SQLite, nostr-tools, Sharp e Vitest.

### Requisiti del server e hosting

Per un piccolo negozio scegli un server Linux sempre acceso con disco locale
persistente. Bancarella usa un processo Node.js attivo per controllare i pagamenti.
SQLite conserva ordini e immagini dei prodotti in `shop.db`. Salva copie coerenti
del database anche fuori dal server.

| Configurazione consigliata | CPU | RAM | SSD persistente |
| --- | ---: | ---: | ---: |
| Basso traffico, frontend compilato altrove | 1 vCPU | 2 GB | 20 GB |
| Piccolo negozio in produzione, compilazione ed elaborazione immagini sul server | 2 vCPU | 4 GB | 40 GB |

Sono stime per il solo negozio. Lascia spazio per la crescita del catalogo,
i backup e una copia della versione precedente. Se ospiti anche un nodo Bitcoin
o Lightning, calcola a parte le risorse necessarie.

<details>
<summary>Cosa abbiamo misurato su Debian 13</summary>

Il 13 dicembre 2026 abbiamo provato [`b69592e`](https://github.com/isolabellart/Bancarella/commit/b69592e062ff73db5f68285c9d8c7967b8e81cd9)
su Debian 13 x86-64 con Node.js 24.24.0 limitato a una CPU logica.
Il catalogo sintetico conteneva 48 immagini WebP da 1600 × 1200 pixel
(database di 62,3 MiB). Su tre avvii, i picchi di memoria residente del processo
Node sono stati di 379–396 MiB servendo pagine, miniature e immagini con quattro
richieste simultanee. Non abbiamo imposto un limite alla RAM. La misura esclude
sistema operativo, proxy, compilazione, caricamenti e pagamenti reali.

</details>

#### Hosting gratuito o economico

Canoni mensili indicativi verificati il 13 dicembre 2026. Controlla disponibilità
nella tua regione, rinnovo, imposte e costi di dominio, backup e traffico in uscita.

| Servizio | Costo mensile | Quando sceglierlo |
| --- | --- | --- |
| [Oracle Cloud Always Free A1](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) | 0 € entro le quote gratuite | Per le prove. La disponibilità varia e Oracle può recuperare le istanze inattive. Verifica prima le dipendenze native su ARM64. |
| [OVHcloud VPS-1, Italia](https://www.ovhcloud.com/it/vps/) | Da 3,81 € + IVA (4,65 € IVA italiana inclusa) | 2 vCore, 4 GB di RAM e 40 GB NVMe. Una buona base per un piccolo negozio. |
| [Hetzner Cloud CX23](https://www.hetzner.com/cloud/) | [5,49 €](https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/) + [0,50 € per IPv4 primario](https://docs.hetzner.com/cloud/servers/primary-ips/overview/), IVA esclusa | 2 vCPU, 4 GB di RAM e 40 GB di disco. Prezzi per Germania e Finlandia. |

Evita gli hosting per soli siti statici e i servizi con disco temporaneo.
Per esempio, [Render Free](https://render.com/docs/free) si sospende dopo
un periodo di inattività e perde le modifiche locali a SQLite a ogni riavvio
o nuova distribuzione.

### Installazione

Versioni Node.js supportate dall'applicazione completa:

- Node.js 22.22.2 o successiva della serie 22.x.
- Node.js 24.15.0 o successiva della serie 24.x.
- Node.js 26 o successiva.

Per una nuova installazione di prova della revisione documentata in una nuova directory:

```bash
git clone https://github.com/isolabellart/Bancarella.git
cd Bancarella
git checkout --detach 77c1c8342556a2ad9b291555d5a942d25d2a428f
(cd server && npm ci)
(cd client && npm ci && VITE_PREVIEW_MODE=false npm run build)
```

Usare una copia non di produzione e dati sintetici per la valutazione. Verificare dipendenze e script di installazione prima di procedere. Non eseguire questi comandi nella directory live.

Creare la configurazione senza sovrascriverne
una eventualmente esistente:

    cd server
    umask 077
    test -e .env || cp .env.example .env

Modificare server/.env prima di avviare l'applicazione.

Configurare valori robusti e univoci per ADMIN_PIN
e SESSION_SECRET, il percorso del database e
i provider di pagamento selezionati.

### Configurazione dei pagamenti

Una configurazione tipica LNURL e XPUB utilizza:

    LIGHTNING_PAYMENT_PROVIDER=lnurl
    LNURL_LIGHTNING_ADDRESS=
    ONCHAIN_PROVIDER=xpub
    ONCHAIN_ENABLED=true
    ONCHAIN_XPUB=
    ONCHAIN_AMOUNT_TOLERANCE_PCT=0

Inserire il proprio indirizzo Lightning e lo XPUB
del proprio portafoglio.

Utilizzare un account dedicato con uno spazio di
derivazione nuovo per evitare il riutilizzo degli
indirizzi. Verificare rete, tipo di indirizzo e
indirizzi derivati con il proprio portafoglio.

Non fornire mai seed o chiavi private di spesa.

Le altre impostazioni dei provider sono documentate
nel codice e in server/.env.example.

BTCPay Server richiede URL, chiave API e identificativo
dello store. Configurare i permessi API necessari
e l'autenticazione dei webhook prima di accettare
pagamenti.

### Avvio del negozio

Dalla directory server/:

    npm start

Il server distribuisce client/dist ed espone le API
sulla porta configurata, normalmente 8080.

In produzione utilizzare HTTPS tramite un reverse
proxy come Caddy e un gestore di processi come PM2
o systemd.

Aprire /admin e completare la configurazione
prima di accettare ordini.

### Email per commissioni e contatti (SMTP)

La pagina pubblica Commissioni include un modulo che invia le richieste
a una casella controllata dal commerciante. Configura SMTP nel file
privato `.env` del server (vedi [server/.env.example](https://github.com/isolabellart/Bancarella/blob/77c1c8342556a2ad9b291555d5a942d25d2a428f/server/.env.example)).
Ad esempio, per un provider con invio SMTP autenticato e STARTTLS:

```dotenv
SMTP_ENABLED=true
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=shop@example.com
SMTP_PASS=
SMTP_FROM_NAME=Il mio negozio
SMTP_FROM_ADDRESS=shop@example.com
SMTP_ENVELOPE_FROM=shop@example.com
SMTP_COMMISSIONS_TO=commissions@example.com
```

Sostituisci tutti i valori di esempio con quelli del tuo provider e
inserisci privatamente la password SMTP o la password specifica
dell'applicazione. Per TLS implicito (di norma sulla porta 465), usa la
porta richiesta dal provider e `SMTP_SECURE=true`. Mantieni attiva la
verifica dei certificati TLS.

**`SMTP_COMMISSIONS_TO` è obbligatorio per recapitare le commissioni.**
Indica un singolo indirizzo destinatario, distinto nella configurazione
dal mittente e dalle email sullo stato degli ordini. Se lasciato vuoto,
l'invio non è disponibile anche quando SMTP è attivo. Il modulo di
contatto può rimanere visibile.

Bancarella usa il mittente e il destinatario configurati dal negozio;
l'indirizzo del visitatore è impostato come Reply-To. Il messaggio
contiene nome, indirizzo email e testo su righe separate. Premi Rispondi
nel programma di posta per rispondere direttamente al visitatore.

Dopo aver modificato `.env`, riavvia soltanto il processo del negozio
per caricare la configurazione. Invia una richiesta di prova dalla pagina
pubblica Commissioni usando i tuoi dati di test e verifica ricezione e
Reply-To. L'anteprima editoriale e la demo globale non inviano richieste
reali. L'accettazione SMTP non garantisce da sola la consegna nella casella.

Se compare "Impossibile inviare il messaggio. Riprova più tardi",
verifica l'attivazione SMTP, l'host, la modalità TLS, le credenziali,
il mittente, il mittente di busta e il destinatario delle commissioni.
Controlla i log del provider e la cartella spam senza esporre credenziali
o messaggi dei clienti. Il modulo verifica inoltre i campi obbligatori e
limita i tentativi a tre per IP e trenta globali ogni 15 minuti per processo
server. Evita invii di prova ripetuti. Mantieni `.env` privato e non
inserirlo mai nel repository.

### Sicurezza e backup

- Non committare file .env, credenziali o chiavi private.
- Proteggere accesso amministrativo e segreti di sessione.
- Eseguire backup SQLite tramite snapshot coerenti.
- Preservare immagini e dati persistenti del negozio.
- Verificare le procedure di ripristino.
- Compilare gli aggiornamenti fuori dalla directory live.
- Collaudare i pagamenti prima di accettare ordini reali.

### Stato dello sviluppo

Bancarella è in sviluppo attivo.

Le funzionalità devono essere validate sul relativo
branch prima di essere considerate pronte per
la produzione.

Il 14 dicembre 2026 la revisione [`77c1c83`](https://github.com/isolabellart/Bancarella/tree/77c1c8342556a2ad9b291555d5a942d25d2a428f) ha superato 181 test server e 95 test client (276 totali) su Debian 13, con build di produzione riuscita e nessuna vulnerabilità segnalata da npm audit in quel momento. Il [workflow GitHub Actions](https://github.com/isolabellart/Bancarella/actions/runs/49372002790) ha superato client e server; il job macOS è stato annullato e il successivo Studio smoke test isolato su Apple Silicon è riuscito localmente. La revisione è stata distribuita sul negozio reale, con health check positivi e un ordine Lightning reale i cui tre aggiornamenti NIP-17 sono stati ricevuti in Postilla. È riuscita anche la ricezione di una notifica sintetica tramite un'istanza ntfy privata. Queste verifiche non sono una garanzia assoluta di sicurezza.

#### Roadmap

- Consolidare le modifiche collaudate nel ramo predefinito; proseguire gli audit di pagamenti, abusi del checkout, privacy e dipendenze.
- Migliorare la diagnostica DM, la copia mittente, la compatibilità legacy e i test delle notifiche in background.
- Continuare a perfezionare la presentazione delle opere, l'amministrazione e l'indicizzazione rispettosa dei diritti.
- A progetto stabile, studiare installazione guidata autonoma per macOS, Windows e Linux, pacchetti Docker/NAS, Umbrel e StartOS. Sono obiettivi futuri, non release disponibili.

### Origini e licenza

Bancarella è un progetto derivato, sviluppato autonomamente a partire da
[MaviLabArt/BoltCanvas](https://github.com/MaviLabArt/BoltCanvas).
I crediti e le attribuzioni di copyright esistenti restano agli autori originali,
a IsolabellArt e ai rispettivi contributori; la cronologia Git documenta le modifiche.

La revisione documentata di Bancarella adotta la **GNU General Public License, versione 3 (GPL-3.0)** per
i propri contributi software e per il software combinato coperto dalla licenza,
nel rispetto dei diritti dei rispettivi titolari. Vedi [LICENSE](https://github.com/isolabellart/Bancarella/blob/77c1c8342556a2ad9b291555d5a942d25d2a428f/LICENSE).
BoltCanvas ha pubblicato la stessa licenza nel
[commit c06ae2d](https://github.com/MaviLabArt/BoltCanvas/commit/c06ae2d22283c181c14f6d1550ac557f235c40d8).
Lo sviluppo autonomo non comporta un cambio di titolarità del codice ereditato.

Bancarella contiene modifiche rispetto a BoltCanvas, documentate nella cronologia
Git con le relative date. I componenti di terzi mantengono le proprie licenze e
attribuzioni. La distribuzione di binari coperti deve rispettare la GPL, compresa
la disponibilità del sorgente corrispondente. I contenuti caricati dai commercianti
(comprese opere, fotografie e dati dei clienti) non sono concessi con la licenza
del software; non vengono concessi diritti separati su marchi o opere.
I diritti sulle risorse già presenti nel repository vanno valutati singolarmente.

La licenza upstream è stata verificata il 14 dicembre 2026. La copertura delle
revisioni ereditate e dei contributi di terzi deve essere confermata prima
della distribuzione indipendente. Vedi [verifica delle licenze](https://github.com/isolabellart/Bancarella/blob/77c1c8342556a2ad9b291555d5a942d25d2a428f/docs/licensing-review.md).

---

**Bancarella — Il tuo negozio. I tuoi Bitcoin. La tua libertà.**
