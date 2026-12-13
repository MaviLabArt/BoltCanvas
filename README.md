# 🖼️ bancarella.

**Your shop. Your Bitcoin. Your freedom.**

[English](#english) · [Italiano](#italiano)

---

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

- Responsive desktop and mobile layouts.
- English and Italian storefront.
- Light and dark appearance.
- Featured products and searchable catalogue.
- Product galleries and image zoom.
- Shopping cart, checkout and order history.
- Configurable shipping and editorial content.
- Optimized image delivery.

Desktop and mobile screenshots will be added after
production deployment.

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

Boltz swap integration has been retired.
Historical order data is preserved.

### Nostr integration

Optional features include:

- Nostr authentication and order history.
- Configurable relays and shop identity.
- NIP-05 identity and additional aliases.
- Product comments and testimonials.
- Product teaser publishing.
- Order-status notifications via Nostr direct messages.

Publishing and notifications require the appropriate
configuration and authorization.

### Administration

The administration area is available at /admin.

- Product and image management.
- Product availability and artwork status.
- Catalogue ordering and featured products.
- Store content and visual settings.
- Order management, courier and tracking information.
- Optional email and ntfy notifications.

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

For a new installation, from the repository root:

    (cd server && npm ci)
    (cd client && npm ci && npm run build)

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

At `b69592e`, 242 automated tests passed and the production
frontend built successfully in an isolated environment. Real payment and deployment validation
remain separate steps.

### Origins and license

Bancarella originates from
[MaviLabArt/BoltCanvas](https://github.com/MaviLabArt/BoltCanvas).

Credit is retained for the original project and its
contributors.

No repository-level license has been identified in
either repository as of December 12, 2026.

The applicable rights and permissions for independent
redistribution must be clarified. No new license is
asserted for inherited code.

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

- Interfaccia responsive per computer e smartphone.
- Negozio in inglese e italiano.
- Aspetto chiaro e scuro.
- Prodotti selezionati e catalogo ricercabile.
- Gallerie fotografiche e ingrandimento delle immagini.
- Carrello, checkout e storico degli ordini.
- Spedizioni e contenuti editoriali configurabili.
- Distribuzione ottimizzata delle immagini.

Le schermate desktop e smartphone saranno aggiunte
dopo la messa in produzione.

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

L'integrazione degli swap Boltz è stata dismessa.
I dati degli ordini storici vengono preservati.

### Integrazione Nostr

Le funzionalità facoltative comprendono:

- Autenticazione Nostr e storico degli ordini.
- Relay e identità del negozio configurabili.
- Identità NIP-05 e alias aggiuntivi.
- Commenti sui prodotti e testimonianze.
- Pubblicazione di post promozionali dei prodotti.
- Notifiche degli ordini tramite messaggi diretti Nostr.

Pubblicazione e notifiche richiedono configurazione
e autorizzazioni appropriate.

### Amministrazione

L'area amministrativa è disponibile in /admin.

- Gestione dei prodotti e delle immagini.
- Disponibilità dei prodotti e stato delle opere.
- Ordinamento del catalogo e prodotti selezionati.
- Contenuti e impostazioni grafiche.
- Gestione degli ordini, corriere e tracciamento.
- Notifiche facoltative via email e ntfy.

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

Per una nuova installazione, dalla radice del repository:

    (cd server && npm ci)
    (cd client && npm ci && npm run build)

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

In ambiente isolato la versione `b69592e` ha superato
242 test automatici e la compilazione del frontend per
la produzione. Il collaudo dei pagamenti reali e del deploy
rimane una fase separata.

### Origini e licenza

Bancarella nasce da
[MaviLabArt/BoltCanvas](https://github.com/MaviLabArt/BoltCanvas).

Viene mantenuto il riconoscimento del progetto
originale e dei suoi contributori.

Al 12 dicembre 2026 non è stata individuata una
licenza a livello di repository in entrambi i progetti.

I diritti e le autorizzazioni per la redistribuzione
indipendente devono essere chiariti. Non viene
attribuita una nuova licenza al codice ereditato.

---

**Bancarella — Il tuo negozio. I tuoi Bitcoin. La tua libertà.**
