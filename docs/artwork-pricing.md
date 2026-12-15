# Artwork pricing · Valutazione e prezzi

## English

Open **Admin → Preferences → Valuation & Pricing**. The two switches are independent and off initially. Fixed sats remain the default. The mode selector only supplies a default for new products. Turning on the artist tool alone lets you calculate a suggestion and freeze it as an exact sats amount. Gallery calculations stay in the browser.

In the product editor use the existing width and height in cm. A blank override inherits the artist coefficient. The suggestion follows the dimensions and the coefficient until you choose an amount. Saving a dynamic price approves that amount in the reference currency. Changing the global coefficient later changes suggestions only. Use **Restore suggestion** to approve a new calculation. Hybrid takes the larger of the manual sats base and the converted minimum. Fixed sats are never rounded. A floor applies at verified observations, with no guarantee of a rate between observations or during payment.

**Bulk price management** lists all visible, available, in-stock products explicitly marked for sale, including existing automatic prices. **Revalue all works** selects up to 500 valid artist suggestions; review or edit the reference amounts before confirming. Fixed works switch to the selected mode; existing automatic works keep their mode and hybrid base. **Update all sats prices** selects automatic works only and uses the latest verified cached quote without changing approved amounts. Fixed works stay unchanged. Select up to 500 works per batch. For fixed works the initial equivalent rounds up to cents (whole yen for JPY). Restore a batch under **Restore prices**. A conflict aborts the entire operation. Review changed or sold products individually. Return automatic products to fixed pricing before changing currencies or disabling automatic pricing.

## Italiano

Apri **Admin → Preferenze → Valutazione e prezzi**. Le due opzioni sono indipendenti e inizialmente spente. Il prezzo resta fisso in sats. La modalità scelta vale come proposta per i nuovi prodotti. Con il solo coefficiente puoi calcolare un suggerimento e fissarlo in sats. Il simulatore delle commissioni rimane nel browser.

Usa larghezza e altezza già presenti nella scheda. Lascia il coefficiente personale vuoto per ereditare quello globale. La proposta segue le misure e il coefficiente fino alla scelta di un importo. Salvando il prezzo dinamico approvi quel valore nella valuta scelta. Cambiare il coefficiente globale aggiorna i suggerimenti. **Ripristina il suggerimento** consente di adottare il nuovo calcolo. Il prezzo ibrido sceglie il maggiore fra base in sats e minimo convertito. Il prezzo manuale in sats resta intero e invariato. Il minimo vale alla quotazione verificata. Il mercato può variare tra due controlli o durante il pagamento.

**Gestione collettiva dei prezzi** elenca tutti i prodotti visibili, disponibili, in stock e classificati in vendita, anche quelli già automatici. **Rivaluta tutte le opere** seleziona fino a 500 suggerimenti validi; controlla i valori, correggili se necessario e conferma. Le opere fisse passano alla modalità scelta; quelle automatiche conservano modalità e base ibrida. **Aggiorna tutti i prezzi in sats** seleziona solo le opere automatiche e applica l’ultima quotazione verificata in cache senza alterare i valori approvati. Le opere fisse restano invariate. Per le opere fisse il controvalore iniziale sale al centesimo successivo, allo yen intero per JPY. **Ripristina prezzi** annulla un lotto. Un conflitto annulla l’intera operazione. Controlla singolarmente i prodotti modificati o venduti. Riporta a prezzo fisso i prodotti automatici prima di cambiare valuta o disattivare la funzione.

## Sources and limits · 2026-12-15

- [Mempool REST](https://mempool.space/docs/api/rest) and [prices](https://mempool.space/api/v1/prices). Two unauthenticated HTTP 200 samples returned Unix seconds and numeric EUR, USD, CHF, GBP, CAD, AUD and JPY rates with different timestamps. These observations do not establish uptime or update frequency. The documentation mentions throttling and HTTP 429 without a numeric allowance for this route. The [published terms source](https://github.com/mempool/mempool/blob/master/frontend/src/app/components/terms-of-service/terms-of-service.component.html), dated 2024-07-10, covers associated APIs and disclaims availability and accuracy. No explicit general commercial data licence was identified. Check the applicable conditions before commercial use.
- For a private instance, configure both PRICING_MEMPOOL_HOST and PRICING_MEMPOOL_IPV4 on the server. Select the named source in Admin. Only HTTPS port 443 at /api/v1/prices is used, with certificate validation, a pinned IPv4, no redirects or user URLs. Keep the address restricted to a trusted server with an egress firewall. LAN addresses require deliberate operator configuration. No loopback or link-local endpoints. Public sources support the Node global HTTPS agent (including NODE_USE_ENV_PROXY=1 where supported). The private source bypasses this agent to preserve the address pin.
- [Kraken API conditions](https://docs-legacy.kraken.com/api/docs/guides/global-intro/) require prior permission for non-personal commercial use of public data. Keep PRICING_KRAKEN_AUTHORIZED unset unless that permission has been obtained. [AssetPairs](https://api.kraken.com/0/public/AssetPairs) returned XBT pairs for all seven currencies. The fallback uses the [latest public trade](https://api.kraken.com/0/public/Trades?pair=XBTEUR&count=1), with its timestamp. A trade and an aggregate rate can differ. No mandatory subscription, keys or visitor-side calls.
- **Uso commerciale** · Mempool indica limiti senza una quota numerica verificata per questa rotta e senza garanzie di disponibilità o precisione. Non ho individuato una licenza commerciale generale esplicita per i dati. Verificare le condizioni applicabili. Attivare Kraken esclusivamente dopo aver ottenuto il permesso richiesto. Per l’istanza privata configurare sul server il nome DNS e l’IPv4 autorizzato indicati sopra, con certificato HTTPS valido.

## Storage and timing

The backend reads one shared rate per shop. Default checks every 15 minutes (5–1440), regular refresh every 24 hours (1–720), early refresh at ±5% (0.01–30) versus each applied rate. A hybrid shortfall is corrected at the next valid observation even below the threshold. Whole sats or steps of 100, 1000 (default), 5000 and 10000 use integer ceiling division. Coefficients and dimensions accept up to four decimals. Prices in reference currency use two decimals except JPY. Sats are limited to 12 digits. The gallery tool rounds up after dividing net by one minus the effective fee, with percentages to two decimals.

A new observation must be at most one hour old, at most one minute ahead and no older than the previous one. Reject changes of 30% or more from the previous observation and rates outside 1000–1000000 per BTC (JPY ×100). These conservative limits can pause legitimate extreme markets. Verify the feed before recovery. Timeout 7 s per attempt, backoff 1 and 3 s for transient errors, no immediate retry on 429. An error retains the last good quote. After 48 hours by default (1–720), new purchases of indexed products pause. Fixed products remain available. Rate age uses source time, not fetch time. Run one pricing worker per database. During a source change indexed sales pause until a fresh quote arrives.

SQLite adds valuation_state (config and cache), valuation_rules (approved amount, override and applied rate per product, cascading on product deletion) and valuation_backups (pre-conversion snapshots). Existing products and orders are not rewritten at initialization. Conversion checks product hashes, settings revision, rate, availability and recalculated sats inside one immediate transaction. Restore verifies batch ownership, skips no conflicts and only writes pricing fields. Public reads continue to use products.priceSats. A changed cart requires acceptance. Checkout verifies prices before provider calls. Orders and payment requests use their frozen sats amounts. Previously published Nostr posts remain historical. Order messages use the saved order. Include client/src/admin/valuationMath.js in server packages.

## Collaudo locale · Local Studio

Use a fresh checkout and a temporary home. These commands install locked dependencies only in that copy. No production environment files. Node 24 and npm are required.

```sh
(
  set -eu
  umask 077
  testdir=$(mktemp -d)
  git clone --single-branch --branch feat/artwork-pricing https://github.com/isolabellart/Bancarella.git "$testdir/app"
  cd "$testdir/app"
  git rev-parse HEAD
  for dir in server client; do
    (cd "$dir" && npm ci --ignore-scripts --include=dev --include=optional --no-fund --no-audit && npm audit)
  done
  mkdir "$testdir/home"
  HOME="$testdir/home" node server/studio.mjs
)
```

1. Apri http://127.0.0.1:8080/admin con il PIN temporaneo del terminale. Studio usa dati sintetici, backend di test con lista di rotte consentite e VITE_PREVIEW_MODE=true. PREVIEW_MODE=true sul server è riservato alla vetrina in sola lettura e blocca Admin. Studio blocca le fatture reali. Non esporlo su internet.
2. Attiva entrambe le opzioni, EUR e coefficiente 6. Conferma che il catalogo sia invariato. Modifica Demo 01, usa 50 × 40 cm e scegli dinamico. A 78000 EUR simulati ottieni 540 EUR e 693000 sats. Prova 585 EUR, salva e riapri. Verifica 750000 sats. Ripristina il suggerimento.
3. Prova la conversione di Demo 02 e Demo 03. Ripristina, verifica Deep Zoom e controlla il carrello. Nel simulatore prova 540, 35 e 22. Il prezzo minimo è 942,41 EUR. Chiudi Studio con Ctrl+C.

## Rollback · Ripristino

Before a separately authorized rollout, back up the running SQLite database using its online backup API, verify integrity_check on the copy and record release, environment and file location. Keep code and data separate. Use **Restore prices** for an unchanged batch. To retire the feature, freeze active products at reviewed fixed prices, verify outstanding invoices and then return to the previous compatible release. Leave the three additive tables in place. Reconcile any later product changes before enabling the feature again.

Prima di un eventuale rilascio autorizzato, crea una copia SQLite coerente con l’API di backup, verifica integrity_check e registra versione e percorsi. Per tornare indietro usa **Ripristina prezzi** o fissa i prezzi verificati, controlla i pagamenti aperti e ripristina la release precedente compatibile, lasciando le tre tabelle aggiuntive. Una copia vecchia può perdere gli ordini successivi. Ripristinare l’intero database solo dopo riconciliazione e autorizzazione separata.
