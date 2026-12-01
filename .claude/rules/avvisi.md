---
paths:
  - "js/avvisi.js"
  - "supabase/functions/avvisi/**"
  - "supabase/functions/_shared/avvisi.js"
  - "supabase/functions/_shared/webpush.js"
  - "supabase/aggiornamento-avvisi.sql"
  - "prove/avvisi.test.mjs"
  - "supabase/functions/_shared/pushnativa.js"
  - "sw.js"
---

# Avvisi sul telefono ad app chiusa (passo 10 del piano 10/10, 30/11/2026)

Chiesto da Marco: "tutti e 4 subito" (carenze, mezzi, magazzino, fatture). Progetto con le scelte in `ArchivioAzienda\piano-10\passo10-avvisi.md` (fuori dal repository).

## Come funziona

- **L'app calcola, Supabase manda.** `js/avvisi.js` → `vociTutti()` (carenze da `campoInfo`, mezzi, magazzino da `previsione`/`giac`) e `vociConti()` (fatture d'acquisto non pagate con `statoPagamento`, solo titolare). `aggiornaCoda()` le salva in `config/avvisi-coda` e `econfig/avvisi-coda` (riservata: RLS) solo se cambiano o ogni 3 giorni (`calcolato` dice alla funzione quanto è vecchia). Gira 15 s dopo l'avvio, ogni 2 minuti e dopo la sincronizzazione (`avviaAvvisi` dal boot di `app.js`), solo con l'azienda collegata e permesso di scrivere. Così i calcoli non si riscrivono in Deno.
- Voce: `{ k, t, d, fino, tx, quando?, go, scaduta? }` — chiave stabile, tipo, primo giorno, ultimo giorno utile, testo, data a cui si riferisce (il "fra 7 giorni" lo scrive la funzione il giorno dell'invio), pagina da aprire (`go` dei pulsanti dell'app, solo tipo e id).
- Regole comuni in `supabase/functions/_shared/avvisi.js` (JS puro, in `SHELL`): `vociScadenza` (anticipi; quello passato più vicino si manda subito; scaduta = una voce per 30 giorni), `PERMESSI` per ruolo (fatture solo `titolare`), `daMandare` (giorno, tipi scelti, già mandate negli ultimi 30 giorni, scadute solo il lunedì con chiave `ft:scadute:<giorno>`), `componi` (UNA notifica: una voce = quella voce; di più = "N cose per oggi" con al massimo 6 righe; fatture generiche senza fornitore né importo se `scelte.dettagli` non è acceso).
- Anticipi: revisione, assicurazione, scadenze del libretto 30/7/0; controllo funzionale 60/7/0; pezzi a calendario 7/0; carenza il giorno dopo la fine; magazzino 7 e 3 giorni prima della fine con le razioni (chiavi senza data `mg:<id>:7`), sotto la scorta minima; fatture 3/0, scadute il lunedì. Tagliandi a ore non ci sono (non hanno una data).
- **Iscrizione**: La mia azienda → "Avvisi sul telefono" (`avvisiSection`, dopo Aspetto; azioni `av-*` nel click e nel change di `app.js`). `PushManager.subscribe` con la chiave VAPID pubblica chiesta alla funzione (`{chiave: true}`, tenuta in `ces.avvisi.chiave`): **nel repository non c'è nessuna chiave**. Riga in `push_iscrizioni` (RLS: ognuno solo le sue; `endpoint` unico). Scelte per tipo, "Prova un avviso" (`{prova, farm, endpoint}` con l'accesso), pausa di 7 giorni, spegni. Nell'app per telefono (dalla 1.88.0) notifiche native: endpoint `fcm:<codice>`/`apns:<codice>`, invio con `_shared/pushnativa.js`, SQL `aggiornamento-avvisi-app.sql`, segreti `FCM_SERVIZIO` e `APNS_*`: dettagli in `app-telefono.md`. Fino alla 1.87.0 la sezione nell'APK mandava al sito installato da Chrome.
- **Service worker** (`sw.js`): `push` → `showNotification` (tag del giorno); `notificationclick` → finestra aperta + `postMessage({ces:'avviso', go})`, altrimenti `./?avviso=<go>`; `apri(go)` in `avvisi.js` fa un pulsante `data-act=go` nascosto e lo preme.
- **Funzione** `supabase/functions/avvisi/index.ts` (`verify_jwt = false`, controlli suoi): pg_cron con `x-avvisi-segreto` = `AVVISI_SEGRETO` → giro: per ogni azienda membri, le due code, `avvisi_inviati` degli ultimi 30 giorni; iscrizione di chi non è più membro tolta; coda dei Conti passata solo per il titolare; dopo l'invio righe in `avvisi_inviati` (pulite dopo 90 giorni); 404/410 o 5 errori di fila → iscrizione tolta. Coda più vecchia di 7 giorni → riga "apri l'app per aggiornarlo".
- **Web Push senza librerie**: `_shared/webpush.js` (Web Crypto): `cifra` (aes128gcm, RFC 8291/8188, rs 4096, messaggio < ~3990 byte), `vapid` (JWT ES256, 12 ore), `manda`, `nuoveChiavi` (per creare la coppia VAPID).
- **SQL** `supabase/aggiornamento-avvisi.sql`: tabelle `push_iscrizioni` e `avvisi_inviati` (RLS senza regole: solo la chiave di servizio), segreto `avvisi_segreto` nel Vault, cron `avvisi-mattino` alle 6:00 UTC (7 d'inverno, 8 d'estate).
- Segreti di Supabase (mai nei file): `VAPID_PUBBLICA`, `VAPID_PRIVATA`, `VAPID_SOGGETTO` (indirizzo del sito, non l'email), `AVVISI_SEGRETO`.

## Prove

- `prove/avvisi.test.mjs` (73): regole comuni, coda con dati finti (carenza, mezzi, magazzino con razioni e scorta minima, fatture pagate/in parte/vendite/senza data), percorso completo titolare e membro, cifratura decifrata da un ricevitore indipendente con `node:crypto` (`hkdfSync`, `aes-128-gcm`), firma VAPID controllata con Web Crypto e `node:crypto` (`ieee-p1363`). Controprova 30/11: 15 rotture (info, nonce, HKDF, rs, scadenza JWT, fatture al membro, anticipo passato, scadute ogni giorno, importi visibili, doppioni, carenza un giorno prima, effluenti, pagate, vendite) tutte viste; dopo la revisione altre 5 (due voci per un prodotto quasi finito, scorta e fine insieme, chiave senza ultimo carico, servizi ammessi troppo larghi, invio senza controllo del servizio) tutte viste.
- Revisione del 30/11 (corretta): una voce sola per prodotto e giorno, chiave del magazzino con l'ultimo carico o inventario (un prodotto ricomprato avvisa di nuovo), `avvisiEsci()` prima di Esci e Scollega (toglie riga e iscrizione del browser), invii con tempo massimo di 10 s e solo verso i servizi di Chrome, Firefox, Safari ed Edge (`SERVIZI`, anche nel controllo SQL), avvisi segnati subito dopo ogni invio, stato della sezione riletto se cambiano utente, azienda o cloud, chiave pubblica chiesta a ogni attivazione, coda confrontata con `stabile`, vecchiaia anche della coda dei Conti, segreto del Vault aggiornato rieseguendo l'SQL, confronto del segreto a tempo costante.
- **Non provati**: un servizio push vero (FCM/Mozilla/Apple), la funzione pubblicata (Deno non c'è sul PC), pg_cron, l'iscrizione in un telefono vero.
