---
paths:
  - "app-pc/**"
  - ".github/workflows/app-pc.yml"
  - "js/nativo.js"
---
# Programma per il PC (app-pc/, Electron, dalla 1.86.0, 30/11/2026)

Chiesto da Marco il 30/11/2026: "un eseguibile che parta senza .bat". Scelte di Marco: **Electron** (contro Tauri: tutto in JavaScript, aggiornamenti dalle Release già pronti; Tauri più leggero ma con Rust e una chiave di firma in più), **pagine dentro il programma** (non il sito), **tutto al programma** (ponte e giri dell'archivio; le attività di Windows si spengono).

## File
- `main.js`: protocollo `campoestalla://app` (schema privilegiato standard+secure, file da `sito/` con il tipo giusto, `.mjs` compresi; niente uscita dalla cartella), finestra (grandezza ricordata, menu "Vista" nascosto con Alt, finestre `about:blank`/`blob:` dell'app permesse per la stampa, siti fuori nel browser), icona vicino all'orologio con menu e stato, un solo programma alla volta, `--nascosto` all'avvio di Windows (`setLoginItemSettings`, messo al primo avvio dell'installato), aggiornamenti con `electron-updater` (controllo dopo 1 minuto e ogni 3 ore, scarica da solo, si mette quando la finestra è chiusa da 10 minuti o con "Aggiorna ora", o all'uscita).
- `lavori.js`: impostazioni in `%APPDATA%\Campo e Stalla\impostazioni.json` (cartella del progetto, Python, finestra, `ultimi` giri con codice, `ponteSpento`, `attivitaSpente`, `ocrGiorno`, `avviato`); cartella del progetto trovata dalla cartella di lavoro dell'attività "Archivio documenti - ponte", poi dai posti soliti, se no la chiede; Python = `pythonw` (PATH o attività). Ponte: avvia `ponte-guardiano.py` staccato (il guardiano ha il suo mutex: lanciarlo due volte non fa danni), controlla `/stato` ogni minuto con `Origin: campoestalla://app`; 403 = ponte acceso prima della 1.86.0 → lo riaccende una volta. Spegni/riaccendi come i .bat. Giri: `archivio.py nuovi --log` quando sono passate 2 ore dall'ultimo (suo o `ultimo_aggiornamento` di `/stato`) fra le 7 e le 21:30; `ocr-avvio --minuti 120` una volta al giorno 10 minuti dopo l'avvio; a mano scansiona (+ doppioni), rileggi (10 ore). Registro in `ArchivioAzienda\programma-pc-log.txt` (si accorcia sopra 300 KB). Attività di Windows: `Disable-`/`Enable-ScheduledTask` (non si cancellano), da Impostazioni nel menu.
- `icona.js`: icona dell'app con pallino (verde/rosso/grigio/giallo) disegnato sui pixel.
- `prepara.mjs` copia in `sito/` le cartelle del sito (`index.html`, `manifest`, `css`, `js`, `data`, `fonts`, `icons`, `modelli`, `vendor`, `supabase/functions/_shared`): **un file o una cartella nuova del sito caricata dalle pagine va aggiunta qui**. Niente `sw.js`.
- `installatore.mjs`: electron-builder con la versione di `js/version.js` (programma e pagine hanno lo stesso numero). NSIS per l'utente (senza amministratore), `Campo-e-Stalla-PC-Setup.exe`, installato in `%LOCALAPPDATA%\Programs\campo-e-stalla-pc` (dal nome del pacchetto), collegamenti "Campo e Stalla" sul desktop e nel menu Start. Con `/S` (senza domande) si installa e parte da solo. Non firmato: al primo avvio Windows SmartScreen chiede "Esegui comunque".
- Versioni (uscite da almeno due settimane il 30/11): Electron 45.3.3, electron-builder 26.18.0, electron-updater 6.8.11. Con npm 11 lo script di installazione di Electron non parte da solo (allowScripts): per provarlo in locale `node node_modules/electron/install.js`; electron-builder scarica Electron per conto suo.

## Pagine dentro il programma: cosa cambia
- Origine `campoestalla://app`: dati locali (IndexedDB, accesso) suoi, separati dal browser: al primo avvio si rifà l'accesso. Supabase e funzioni hanno CORS `*`.
- `js/nativo.js` esporta `pc` (protocollo `campoestalla:`); `indirizzoPubblico()` dà il sito anche nel programma (link delle email). `js/avvisi.js`: nel programma niente Web Push (niente service worker), rimanda al telefono.
- Ponti: `campoestalla://app` in `ORIGINI` di `ponte-archivio.py` (VERSIONE 7) e `ponte-lmstudio.py`.
- Ogni versione del sito fa una Release (workflow `app-pc.yml`, su Windows, dopo "Prove e pubblicazione" riuscito, se la Release non ha già `latest.yml`). L'avviso "C'è l'app nuova" dell'APK (`controllaAggiornamento`) guarda solo le Release con un `.apk` dentro.

## Cose da sapere (revisione del 30/11)
- **Il ponte gira dalla cartella del progetto**, non dal programma: se il programma è alla 1.86.0 ma la cartella del PC è ancora a una versione prima (ponte `VERSIONE` 6) il ponte rifiuta `campoestalla://app` con 403; il programma lo riaccende una volta, poi l'icona resta rossa ("versione vecchia"). Dopo ogni rilascio che tocca `strumenti/` la cartella del progetto sul PC va aggiornata (git pull in `main`).
- I lavori dell'archivio partono staccati con l'uscita in `ArchivioAzienda\programma-pc-<lavoro>.txt`: continuano anche se il programma si chiude o si aggiorna (l'aggiornamento automatico aspetta comunque che finiscano quelli partiti da lui). Dopo un riavvio del programma un lavoro ancora in corso non compare come "in corso".
- "Rileggi le scansioni" non prende il blocco `aggiorna.lock`: i giri dei file nuovi possono partire durante la rilettura (come con i .bat). Un giro che esce subito per il blocco conta come fatto.
- Le Release: `app-pc.yml` e `apk.yml` creano la Release se manca; se l'altro flusso l'ha appena creata, caricano il file con `upload --clobber`.
- Dopo un aggiornamento a finestra chiusa il programma riparte nascosto (`riapriNascosto` nelle impostazioni); partito nascosto conta come finestra chiusa per l'aggiornamento automatico.

## Prove
- Avvio in prova: `npm install` in `app-pc/`, `node node_modules/electron/install.js`, `node prepara.mjs`, `node_modules/electron/dist/electron.exe . --remote-debugging-port=9333`, poi CDP da Node (`/json/list`, `Runtime.evaluate`). Il programma in prova usa le stesse impostazioni dell'installato (`%APPDATA%\Campo e Stalla`): per usare gli script di un worktree scrivere lì `cartella`, e alla fine toglierla. In prova le attività di Windows non si spengono e l'avvio con Windows non si mette (solo se `app.isPackaged`).
- Provato il 30/11: pagine senza errori, ponte raggiungibile dalla pagina (200), worker di pdf.js (modulo) e Tesseract (lettura di una riga vera), IndexedDB, `pc` e `indirizzoPubblico`. Installatore creato sul PC in ~1 minuto.
- **Prova sul PC di Marco (30/11/2026)**: installato `Campo-e-Stalla-PC-Setup.exe` della Release v1.86.0 (130 MB). Al primo avvio ha trovato da sola la cartella del progetto (dall'attività del ponte), spento le tre attività di Windows (stato `Disabled`), messo l'avvio con Windows e acceso il ponte; `/stato` con `Origin: campoestalla://app` → 200, ponte `VERSIONE` 7 dalla cartella principale. Non provati a mano: i clic sul menu dell'icona (permesso di guardare lo schermo non dato) e l'aggiornamento automatico (serve la Release successiva).
