# Bancarella Studio · 14 dicembre 2026

Branch dedicato `preview/mac-atelier-unified-20261214`. Base #27 con descrizioni HTML e editor di #23–24. Include #21, #22, #25 e la proposta di licenza #26. Nessun aggiornamento del negozio Debian o della demo pubblica.

## Avvio isolato

Usare una copia Git separata e verificare lo SHA della PR. Con Node 24, installare in client e server con `npm ci --include=dev --include=optional --ignore-scripts --no-fund --no-audit` e controllare `npm audit`. Dalla radice eseguire `node server/studio.mjs`. Aprire http://127.0.0.1:8080/admin e usare il PIN temporaneo mostrato nel Terminale. Chiudere con Ctrl+C. Per riaprire basta ripetere il comando Node dalla stessa cartella.

Dati sintetici in `~/Library/Application Support/Bancarella/Studio-Unified-20261214/shop-studio.sqlite`. Ogni riapertura produce un backup SQLite verificato nella stessa cartella. Controllare lo spazio dopo molte prove. Conservare i backup. Le versioni precedenti restano separate. Non copiare configurazioni o dati reali. In Studio il server opera in modalità test con un elenco limitato di route locali e il client usa VITE_PREVIEW_MODE. Il checkout reale è bloccato. La demo pubblica rimane distinta.

Verificare ricerca anche tra le opere nascoste, anteprima delle modifiche, salvataggio e riapertura. Cambiare lingua e tema. Provare una fotografia di prova come immagine principale e aprirla nella vetrina. Vedi [Deep Zoom](artwork-deep-zoom.md).

## Notifiche

In Admin → Servizi, scegliere **Prova messaggi privati** per ripetere la verifica. Demo 03 è già predisposta per lo zoom. All'avvio Studio esegue un collaudo su WebSocket loopback con chiavi effimere e database in memoria. Verifica le firme e decifra sul lato destinatario, anche dopo un errore della copia mittente. Il comando `node server/studio-smoke.mjs` usa una home temporanea per verificare anche login, upload, isolamento e riavvio. Richiede la porta 8080 libera.

Fuori da Studio le transizioni PAID, PREPARATION e SHIPPED accodano una sola notifica per ordine e stato. Nessun invio retroattivo. L'account firmato ha precedenza. Un contatto ospite riceve soltanto lo stato. Per un alias ospite configurare esclusivamente domini HTTPS affidabili in NOSTR_DM_NIP05_DOMAINS. La risoluzione viene fissata al checkout e non autentica l'ospite.

In modalità auto, i relay configurati vengono interrogati per gli eventi firmati 10050. Aggiungere a NOSTR_DM_ALLOWED_RELAYS gli ulteriori inbox WSS autorizzati. Se nessun inbox pubblicizzato è autorizzato, l'invio resta bloccato. Il worker non gestisce challenge relay AUTH. Con NOSTR_DM_LEGACY_FALLBACK=true il formato NIP-04 viene scelto solo dopo risposte complete senza inbox. NOSTR_DM_MODE=nip04 forza esplicitamente il formato legacy per il negozio. Evitare di modificare la politica mentre ci sono ordini in corso.

La tabella order_delivery conserva l'evento cifrato durante i retry e riutilizza lo stesso ID. Sono previsti sei tentativi con attese crescenti. Lo stato accepted richiede almeno un OK per il destinatario, non prova la lettura nel suo client. Una copia mittente dovuta ma respinta viene ritentata separatamente. Per diagnosi usare solo aggregati, senza esportare contenuti o identificatori.

    SELECT status,state,count(*) FROM order_delivery GROUP BY status,state;

Prima di qualsiasi pubblicazione verificare ancora la ricezione con due client controllati, le autorizzazioni dei relay, l'aspetto delle fotografie reali, i backup e [le attribuzioni](licensing-review.md).
