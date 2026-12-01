---
paths:
  - "app-telefono/**"
  - "js/nativo.js"
  - ".github/workflows/apk.yml"
  - ".github/workflows/iphone.yml"
  - "supabase/functions/_shared/pushnativa.js"
  - "supabase/aggiornamento-avvisi-app.sql"
  - "prove/pushnativa.test.mjs"
---

# App per telefono, Android e iPhone (app-telefono/, Capacitor, dalla 1.88.0, 1/12/2026)

Chiesto da Marco il 30/11/2026: "un'app vera sia per Android sia per iPhone". Un solo progetto Capacitor 8.5.3 in `app-telefono/` (fino alla 1.87.0 `app-android/`, solo Android) con le cartelle `android/` e `ios/`.

## Scelte di Marco (1/12/2026)
- **Pagine dentro l'app** (non il sito con `server.url`, che era la mia proposta): si apre anche senza rete dalla prima volta e Apple la accetta più facilmente.
- **App nuova a ogni versione** (non le pagine scaricate da sole, che avevo proposto): `apk.yml` e `iphone.yml` partono a ogni cambio di `js/version.js`. Su Android l'avviso "C'è l'app nuova" (`controllaAggiornamento`, ora solo Android) a ogni versione; su iPhone l'aggiornamento lo propone TestFlight.
- Funzioni del telefono: **tutte e quattro** (notifiche native, fotocamera, GPS, senza rete).
- Account Apple: **più avanti** (lo crea Marco). Progetto iPhone e workflow pronti; senza i segreti `iphone.yml` si ferma con un avviso, senza errore.
- Distribuzione iPhone: **TestFlight interno** (fino a 100 persone del team di App Store Connect, nessuna revisione di Apple; ogni build scade dopo 90 giorni → `iphone.yml` rifà la build ogni due mesi anche senza versioni nuove).

## Cosa cambia con le pagine dentro
- `copia-web.mjs` copia in `www/` come `app-pc/prepara.mjs` (`index.html`, `manifest`, `css`, `js`, `data`, `fonts`, `icons`, `modelli`, `vendor`, `supabase/functions/_shared`; niente `sw.js`): **una cartella nuova del sito caricata dalle pagine va aggiunta qui e in `prepara.mjs`**. Scrive anche `www/telefono.json` = `{ firebase: true/false }` (c'è `android/app/google-services.json`?).
- Origine: Android `https://localhost`, iPhone `capacitor://localhost`. Dati locali (IndexedDB, accesso) separati da quelli dell'app 1.70-1.87 (che apriva il sito): al passaggio si rifà l'accesso e i dati non ancora sincronizzati restano nella vecchia origine. L'avviso dell'app vecchia lo dice ("aspetta che i dati siano sincronizzati").
- `offline.html` e `server.url` tolti. Il service worker nell'app non si registra (`app.js`: `nativa && hostname === 'localhost'`).
- `capacitor.config.json`: iPhone `contentInset: never` (i bordi li gestisce già il CSS con `--sat`/`--sab`, `viewport-fit=cover`), `PushNotifications.presentationOptions` per vedere la notifica anche con l'app aperta.

## Funzioni del telefono (`js/nativo.js`)
- `piattaforma` ('android'/'ios'/'web'), `telefono()` (legge `telefono.json`).
- **GPS** `posizione()` → `{lat, lon, precisione}`: plugin Geolocation nell'app, `navigator.geolocation` nel browser; errori già in italiano. Usata da `gpsAzienda` (app.js), "Usa la mia posizione" delle note (forms.js) e `locate()` della mappa (map.js; nell'app fa `setView` + `fire('locationfound')`, stesso punto blu).
- **Fotocamera**: clic su un `<input type=file capture>` nell'app → `Camera.getPhoto` (source CAMERA) → `File` messo nella casella con `DataTransfer` + evento `change`: le pagine non cambiano. Oggi c’è "Fotografa" negli allegati delle manutenzioni dei mezzi (`libretto.js`). Per un'altra pagina basta un input con `capture`.
- **Senza rete** `avviaRete()` (dal boot di `app.js`, anche nel sito): striscia `#senzaRete` sotto la barra in alto (CSS `.senza-rete`); nell'app la rete la dice il plugin Network e al ritorno manda l'evento `online` (che fa partire `syncNow` di `store.js`).
- **Stampa**: plugin dell'app `Stampa.html({html, titolo, orizzontale})`: Android `StampaPlugin.java`, iPhone `ios/App/App/StampaPlugin.swift` (`UIMarkupTextPrintFormatter`), registrato da `ViewController` (sottoclasse di `CAPBridgeViewController`): la finestra la crea `SceneDelegate.swift` con `ViewController()` (con `CAPBridgeViewController()` del modello il plugin non c'era: trovato dalla revisione).
- File salvati: Android Documenti/Cecutti Hub; iPhone cartella dell'app, visibile nell'app File (`UIFileSharingEnabled`, `LSSupportsOpeningDocumentsInPlace`).

## Notifiche native (avvisi del mattino, vedi anche `avvisi.md`)
- Nell'app la Web Push non c'è: `js/avvisi.js` usa `pushRegistra`/`pushAscolta` di `nativo.js`. Codice del telefono in `push_iscrizioni.endpoint` come `fcm:<codice>` (Android) o `apns:<codice>` (iPhone), `p256dh`/`auth` vuote, codice ricordato in localStorage `ces.avvisi.codice` e rinnovato una volta per apertura (`rinnovaCodice`: Firebase può cambiarlo). Uscita e "Spegni" fanno anche `pushTogli()` (`unregister`): senza rete la riga resta, ma il codice non vale più e la funzione la toglie al primo invio. Permesso riletto tornando sull'app (`visibilitychange`). Chiavi di Firebase/Apple mancanti su Supabase (`stato 0`): l'iscrizione non conta errori e resta. Notifica toccata → `apri(go)`; su Android con l'app aperta → `toast`. Canale Android `avvisi` (creato da `pushRegistra`), icona `res/drawable/ic_avviso.xml`.
- **Android senza Firebase**: il plugin fa chiudere l'app a `register()`, quindi la sezione lo usa solo se `telefono.json` dice `firebase: true`; altrimenti scrive "non ancora pronte".
- Invio: `supabase/functions/_shared/pushnativa.js` (Web Crypto + fetch, niente librerie): Firebase HTTP v1 (JWT RS256 del service account → token di Google tenuto in memoria per un'ora → `messages:send`, `data.go` in JSON) e Apple (JWT ES256 della chiave .p8, riusato 40 minuti, `api.push.apple.com/3/device/<codice>`, `apns-collapse-id` = tag ≤ 64). Codice tolto se Firebase dice 404/UNREGISTERED/token non valido o Apple 410/BadDeviceToken; errori della nostra chiave (401/403) non tolgono l'iscrizione. `avvisi/index.ts` sceglie con `tipoDi(endpoint)`.
- SQL `supabase/aggiornamento-avvisi-app.sql` (da eseguire una volta dopo `aggiornamento-avvisi.sql`): `p256dh`/`auth` facoltative, endpoint = indirizzo dei browser **o** codice nei due formati (uguali a `CODICE` in `pushnativa.js`, lo controlla la prova), chiavi obbligatorie solo per i browser.

## Cosa deve fare Marco (non lo fa Claude: account e chiavi sono suoi)
1. **Supabase, SQL Editor**: eseguire `supabase/aggiornamento-avvisi-app.sql`.
2. **Notifiche Android (Firebase, gratis)**: console.firebase.google.com → nuovo progetto → aggiungi app Android con pacchetto `it.cecutti.campoestalla` → scaricare `google-services.json` → GitHub, segreto `FIREBASE_ANDROID` (il contenuto del file). Poi Impostazioni progetto → Account di servizio → "Genera nuova chiave privata" → Supabase, Edge Functions → Secrets, `FCM_SERVIZIO` (il contenuto del JSON). Mai nel repository (`google-services.json` è in `.gitignore`).
3. **iPhone**: Apple Developer Program (99 $/anno; a nome dell'azienda serve il D-U-N-S). In App Store Connect: creare l'app con bundle `it.cecutti.campoestalla`; Utenti e accesso → Integrazioni → Chiavi API del team, ruolo **Admin** → GitHub, segreti `ASC_CHIAVE` (file .p8), `ASC_ID_CHIAVE`, `ASC_EMITTENTE` (Issuer ID), `APPLE_TEAM` (Team ID). Per le notifiche: Certificates, IDs & Profiles → Keys → chiave con "Apple Push Notifications service" → Supabase, segreti `APNS_CHIAVE` (testo del .p8), `APNS_ID_CHIAVE`, `APNS_TEAM`. Poi Actions → App iPhone → Run workflow; in TestFlight aggiungere i tester interni (persone del team di App Store Connect).

## Workflow
- `apk.yml` (Ubuntu): **dopo ogni pubblicazione riuscita del sito** (`workflow_run` di "Prove e pubblicazione", come `app-pc.yml`: un rilascio con una prova fallita non finisce nell'APK), solo se la Release della versione non ha ancora `Campo-e-Stalla.apk`; o a mano. Firma con `APK_CHIAVE`/`APK_PASSWORD` (chiave del 23/11/2026, **non cambiarla**), `google-services.json` dal segreto (controlla il pacchetto), `npm run sync`, Release `v<versione>` (stessa Release del programma per il PC, `--clobber`). Da un altro ramo (`gh workflow run apk.yml --ref <ramo>`) niente Release: APK fra i file del lavoro ("apk-di-prova", 7 giorni).
- `iphone.yml` (macOS, Xcode più recente): dopo ogni pubblicazione riuscita, se la Release non ha il segno `TestFlight-iPhone.txt` (lo mette lui dopo l'invio), + ogni due mesi, o a mano; a TestFlight solo da `main`; `set -o pipefail` sull'archivio. Firma automatica di Xcode con la chiave API (`-allowProvisioningUpdates -authenticationKey…`, certificato gestito da Apple), versione da `js/version.js`, build `1000 + run_number`, esporta con `destination upload` + `testFlightInternalTestingOnly`. Schema condiviso `App.xcscheme` aggiunto a mano (il modello di Capacitor non lo ha). Repository pubblico = minuti di macOS gratis.
- `crea-apk.bat` (sul PC, se ci sono Java 21 in `Desktop\.jdk` e l'SDK di Android): APK locale. Il 1/12/2026 sul PC non c'erano.

## Progetto iPhone (`ios/`, creato con `npx cap add ios` su Windows: Capacitor 8 usa Swift Package Manager, niente CocoaPods)
- `Info.plist`: permessi in italiano (fotocamera, foto, posizione), `UIBackgroundModes` remote-notification, `ITSAppUsesNonExemptEncryption` false (niente domanda sulla crittografia in TestFlight), `arm64` al posto di `armv7`, lingua `it`.
- `App.entitlements` con `aps-environment` development (come il profilo della firma automatica: l'esportazione per App Store Connect lo cambia in production, il servizio di TestFlight), `CODE_SIGN_ENTITLEMENTS` nelle due configurazioni; `AppDelegate.swift` passa il codice delle notifiche a Capacitor; solo iPhone (`TARGETED_DEVICE_FAMILY = 1`).
- Icona 1024 senza trasparenza da `icons/maskable-512.png` su carta `#F3EFE4`, schermata d'avvio con la mucca al centro.
- Aggiungere un plugin: `npm install` in `app-telefono/` (versione uscita da almeno due settimane, stessa famiglia 8.x), poi `npx cap sync` (riscrive `CapApp-SPM/Package.swift` e `capacitor.build.gradle`) e, se serve, permessi in `Info.plist`/`AndroidManifest.xml`. Aggiornare anche `LIBRERIE`/controlli in `supabase/functions/_shared/sicurezza.js` se cambia qualcosa (legge `app-telefono/package-lock.json`).

## Prove
- `prove/pushnativa.test.mjs` (52): codici, JWT di Google e Apple verificati con node:crypto, messaggi, errori che tolgono o no, invio con fetch finto (token riusato, sandbox solo con `APNS_SVILUPPO`, collapse-id, codice non valido senza richieste), SQL uguale al codice. Controprova 1/12: 8 rotture tutte viste.
- Collaudo nel browser con un Capacitor finto (1/12: striscia senza rete, GPS di azienda, note e mappa, "Fotografa" in una manutenzione, sezione avvisi; console pulita, 375 px chiaro e scuro).
- APK compilato e firmato dal ramo il 1/12/2026 (`gh workflow run apk.yml --ref <ramo>`, run 46644858232: BUILD SUCCESSFUL in 2m 11s, `telefono.json` = firebase false, Release saltata).
- **Non provati**: l'APK nuovo su un telefono vero, progetto iPhone compilato (serve macOS: `iphone.yml` con l'account), Firebase e Apple veri, la funzione pubblicata, la stampa su iPhone.
