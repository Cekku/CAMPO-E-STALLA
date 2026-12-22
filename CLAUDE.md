# Campo e Stalla — note di progetto per Claude Code

**Nome dell'app dalla 1.87.0: "Cecutti Hub"** (prima "Campo e Stalla", nome che resta nel codice, nelle note e nelle cartelle; dettagli in `app-pc.md`).
Gestionale dell'azienda agricola e zootecnica (vacche da latte) di Marco, Az. Agr. Cecutti Stefano e Silvano s.s., Povoletto (UD).
App web installabile (PWA), **local-first**, scritta in JavaScript puro (moduli ES, nessun build, nessun framework).
Questo file riassume tutto il lavoro fatto e come proseguire. La guida per l'utente è in `LEGGIMI.md`.

**Organizzazione del lavoro fra i modelli**: `.claude/rules/organizzazione.md` (chat principale Opus; agenti `esploratore` Haiku, `esecutore` e `collaudatore` Sonnet, `revisore` Opus in `.claude/agents/`). Seguirla in ogni chat: all'inizio di ognuna l'hook `SessionStart` (`.claude/settings.json` → `.claude/hooks/promemoria.py`) la ricorda in breve.

- Repository: `github.com/Cekku/CAMPO-E-STALLA` (ramo `main`; il ramo `conti` è tenuto allineato a `main` con `git branch -f conti main && git push -f origin conti`).
- Pubblicazione: **GitHub Pages** (https://cekku.github.io/CAMPO-E-STALLA/) da GitHub Actions dopo le prove automatiche (`.github/workflows/pubblica.yml`, dal 25/11/2026; prima dal ramo `main`): se una prova non passa il sito resta com'era. Il sito ha `noindex` e `robots.txt`: non deve comparire sui motori di ricerca.
- Versione attuale: **1.99.0** (`js/version.js`) — a ogni rilascio aggiornare `js/version.js` e `VERSION` in `sw.js` (es. `ces-1.8.0`), e aggiungere i file nuovi alla lista `SHELL` del service worker. **Dalla 1.76.0 ogni modifica ai file del sito va con un cambio di versione**, altrimenti non arriva a nessuno (l'app si apre dalla copia). Lo controlla `.githooks/controlla-versione.py` (pre-commit, attivo con `git config core.hooksPath .githooks`): ferma il commit se manca il cambio di `VERSION`, se `version.js` e `sw.js` non sono uguali, se un file `js/` non è in `SHELL` o se cambia una libreria fuori da `SHELL` senza cambiare `LIB_CACHE`. Per un commit di soli commenti: `CES_SENZA_VERSIONE=1 git commit …`.
- **Service worker** (`sw.js`, dalla 1.76.0, chiesto da Marco il 25/11/2026 "più veloce"): i file dell'app si danno dalla copia `ces-<versione>` (prima "prima la rete" con `no-cache` su ~150 file a ogni apertura: con poco segnale l'app restava ferma). Install senza `skipWaiting` (copia con `cache: 'no-cache'`, i file uguali rispondono 304); la pagina (`boot()` in `app.js`) mette il service worker nuovo all'apertura se era già in attesa, tornando all'app dopo 10 minuti senza fogli aperti né cursore in una casella (`libera()`), o con "Aggiorna ora" (`showUpdate`); `reg.update()` ogni ora e al ritorno sull'app (al massimo ogni 30 minuti); a `controllerchange` (anche messo da un'altra scheda) la ricarica aspetta che il foglio aperto si chiuda; niente ricarica alla prima installazione. "Prima la rete" restano, nella cache `ces-runtime`: `data/fitosanitari.json` e le letture con `fetch` (`destination` vuota) con `cache: 'no-cache'`; pagine, moduli, CSS e caratteri mai, anche se ricaricando il browser li chiede `no-cache`. Librerie e modelli fuori da `SHELL` (`vendor/tesseract`, `vendor/three`, `vendor/shpjs`, caratteri di pdf.js, `modelli/*.glb`) in `LIB_CACHE` (`ces-librerie-1`), che resta fra le versioni: **cambiarne il nome quando si aggiorna una di quelle librerie**. Caratteri in `fonts/` (Newsreader, IBM Plex Sans/Mono, latin e latin-ext, licenza OFL in `fonts/OFL-*.txt`; prima da Google Fonts, che bloccava il disegno della pagina finché la rete non rispondeva). Misurato in locale: pagina pronta in 78 ms dalla copia contro 340 ms senza.
- Lingua dell'interfaccia e dei testi: **italiano semplice**, rivolto a un agricoltore, niente gergo tecnico.

## Architettura

- `index.html` + `css/app.css` + `js/app.js` (router, menu per area, azioni globali con `data-act`, eventi `click/change/submit`).
- Stato: `js/state.js` (`S` = raccolte in memoria, `UI` = filtri e navigazione, `COLS` = elenco delle raccolte).
- Archivio: `js/store.js` — IndexedDB locale (un'unica tabella `records`), sincronizzazione facoltativa con **Supabase** (tabella `records` con RLS). Funzioni: `put`, `remove`, `bulkPut`, `cloudConfig`, `schemaVersion`.
- UI: `js/ui.js` (`openSheet`, `closeSheet`, `toast`, `arm` conferma in due tocchi, `tabs`, `empty`), `js/icons.js` (Lucide).
- **Guida** d'uso nell'app (dalla 1.43.0): `js/guida.js` (testi, una scheda per pagina: `cosa`, `passi`, `consigli`, `parole`, `vai`) e `js/views/guida.js` (ricerca senza accenti, scelta dell'area, `guVai` apre la pagina nella sua area); voce "Guida" in fondo a ogni area del menu. Pulsante ? nella barra in alto (`#helpBtn`, azione `guApri`): apre la scheda della pagina aperta, scelta da `schedaDi(tab, sub, area)` in base a `vai` (una pagina nuova senza scheda non ha il ?). Schede di Conti e Archivio solo per il titolare.
- Aree: **Campagna** (campi, mappa, attività, magazzino, mezzi, meteo, note), **Stalla** (capi, eventi, latte, razioni, box/silos), **Notizie e mercati** (dalla 1.72.0 area a parte per tutti: panoramica, rassegna, prezzi e grafici, portali; dalla 1.73.0 ultima nel menu, dopo Archivio), **Conti** e **Archivio** (documenti sul PC, dalla 1.27.0; tutte e due riservate al titolare).
- Mappa: `js/map.js` (Leaflet + Geoman, sfondi Ortofoto FVG / Stradale / Rilievo, catasto AdE WMS, NDVI Sentinel-2), `js/geo.js` (aree, centroidi, import KML/GeoJSON/shapefile).
- Blocco con codice: `js/lock.js` (PIN con PBKDF2 in localStorage `ces.lock`).
- Librerie in `vendor/`: leaflet, geoman, supabase-js 2.117.3 (build UMD da npm), **pdf.js 4.10.38 legacy** (`vendor/pdfjs`), **Tesseract.js 6** con lingua italiana (`vendor/tesseract`, lettura ottica in locale), **three.js r128** (`vendor/three`, con GLTFLoader, OrbitControls e RoomEnvironment: solo per il 3D del libretto dei trattori).

## Dove sono le note di ogni area

Le note lunghe di ogni area sono in `.claude/rules/`: ognuna si carica da sola quando si leggono i file di quell'area (`paths:` in testa al file). Se serve un'area senza aver ancora aperto i suoi file, leggi la nota direttamente.

| Area | Nota | Cosa c'è |
|---|---|---|
| Interfaccia | `interfaccia.md` | stile Quaderno, menu in alto (`TOP`/`MENU`), ritocchi di impaginazione, dashboard e agenda |
| Mappa e catasto | `mappa-catasto.md` | import dei confini, elenco campi, aspetto e selezione dei campi, catasto WFS/WMS, sfondi e ortofoto, elenchi delle attività da xFarm (`elenchi.js`, 1.67.0), più prodotti per attività (`prodottiOp`, 1.68.0), particelle e dati PAC dei campi (`particelle.js`, 1.69.0), superfici PAC di un anno dal brogliaccio sulla mappa (`pac.js`, `pacmappa.js`, raccolta `pac`, 1.88.0), cover crop SRA06 dalla domanda PAC (1.90.0), copia e modifica di più colture e analisi del suolo (`colture.js`, `suolo.js`, 1.91.0), divisione di un campo in campi veri con annullamento (`taglio.js`, `dividi.js`, 1.92.0), dati del satellite solo dentro i campi scelti: NDVI, NDRE, acqua, ristagni, coperto/nudo, foto, confronto fra date (`ndvi.js`, `ndvimappa.js`, 1.95.0 e 1.96.0), zone sempre deboli e calo del vigore (`zone.js`, `calo.js`, `auto-vigore.js`, 1.97.0) |
| Chiedi | `chiedi.md` | chat con Claude e IA sul PC, strumenti, funzione Supabase `chiedi` |
| Mezzi e 3D | `mezzi-3d.md` | libretto dei trattori, stalla del progetto in 3D |
| Stalla | `stalla.md` | stress da caldo (THI), Si@lleva / AIA, report Si@lleva dall'archivio nel Centro (1.66.0) |
| Latte dal caseificio | `latte.md` | fatture mensili del latte lette dall'archivio: consegne giorno per giorno nel registro, prezzi e qualità per il titolare, controlli e prove (1.66.0) |
| Azoto e nitrati | `nitrati.md` | bilancio dell'azoto per campo e della stalla, limiti ZVN, valori di riferimento (1.53.0) |
| Tracciabilità | `tracciabilita.md` | registri per il caseificio: approvvigionamenti dalle fatture e alimenti autoprodotti (1.42.0), autoprodotti da soli dalla campagna senza il venduto (1.64.0) |
| Conti | `conti.md` | struttura del modulo, file e raccolte riservate, regime IVA, valuta un terreno (1.49.0, 1.51.0, 1.52.0) |
| Proprietari dei terreni | `proprieta.md` | Campagna → Proprietari (solo titolare): di chi sono i terreni attorno ai campi dalle visure, elenchi per titolare e per terreno con filtri e ordine, proprietari colorati sulla Mappa con l'elenco (1.93.0 nei Conti, 1.94.0 in Campagna) |
| Conti: bilancio | `conti-bilancio.md` | RICA, registro dei beni e ammortamenti, grafici, salute, centri di costo |
| Conti: fatture | `conti-fatture.md` | regole e lettore delle fatture, preventivi, originali, fatture mancanti, in sospeso, sistemazione |
| Conti: controlli | `conti-controllo-rls.md` | elenco delle fatture e reddito lordo standard |
| Conti: personale e banca | `conti-banca-paghe.md` | cedolini, pagamenti e abbinamenti, estratti conto, documenti della banca dall'archivio |
| Conti: automatico | `conti-automatico.md` | documenti dell'archivio caricati da soli (1.41.0) |
| Supabase e dati | `supabase-dati.md` | progetto Supabase, azienda dopo l'accesso, archiviazione permanente, copia di sicurezza |
| Archivio sul PC | `archivio-pc.md` | catalogo Python, OCR, classificazione, nomi, IA sul PC (LM Studio), lavori fuori dall'app |
| Ponte archivio | `archivio-ponte.md` | contratto delle richieste alla porta 1236 |
| Archivio nell'app | `archivio-app.md` | pagine dell'Archivio e collegamenti dei documenti |
| Quaderno di campagna | `quaderno.md` | norma (Reg. UE 2023/564, digitale dal 1/1/2027), codici EPPO, superficie trattata, quaderno automatico nel Centro (1.65.0) |
| Magazzino | `magazzino.md` | carico dalle fatture di sementi, concimi, fitofarmaci e gasolio (1.59.0), scarico automatico delle razioni e avviso "sta per finire" (1.60.0), tutte le categorie riconosciute e note di credito (`magriconosci.js`, `auto-magazzino.js`, 1.66.0), inventario e campi nuovi di prodotti e movimenti (1.69.0) |
| Centro automatico | `automazioni.md` | motore delle automazioni (`registra`, giri all'apertura e ogni 30 minuti, diario con annulla, lista Da controllare), pagina Automatico, agganci di archivio Conti, magazzino dalle fatture, fitofarmaci, razioni e controlli di paghe e fatture (1.63.0, 19/11/2026) |
| Report del mese | `report.md` | pagina Report del mese con controllo di completezza, istantanee salvate dal Centro (`report-mese`), esportazione, aggancio `aggiungiSezione` per le altre parti (20/11/2026) |
| Notizie e mercati | `notizie-mercati.md` | rassegna del giorno dai portali di settore con riassunto, analisi e prospettive (funzione Supabase `rassegna` con pg_cron, Claude o IA del PC), prezzi di latte, alimenti, concimi e gasolio da CLAL e Teseo con grafici e legami fra le serie (1.71.0) |
| Sicurezza | `sicurezza.md` | controllo settimanale delle falle (funzione Supabase `sicurezza` con pg_cron, notizie di sicurezza, consigli di Claude; script del PC `strumenti/sicurezza/`), pagina Archivio → Sicurezza (1.74.0) |
| Errori dell'app | `errori.md` | registro degli errori di tutti i dispositivi (raccolta `errori`, testo ripulito dai dati), pagina Archivio → Errori dell'app, avviso nel cruscotto (1.77.0) |
| Avvisi sul telefono | `avvisi.md` | notifiche Web Push ad app chiusa (carenze, mezzi, magazzino, fatture solo al titolare): coda calcolata dall'app, funzione Supabase `avvisi` con pg_cron, Web Push senza librerie (30/11/2026) |
| Programma per il PC | `app-pc.md` | eseguibile Electron (`app-pc/`, "Cecutti Hub.exe" dalla 1.87.0): finestra con le pagine dentro (`campoestalla://app`), icona vicino all'orologio, ponte e giri dell'archivio al posto dei .bat e delle attività di Windows, aggiornamenti dalle Release, installatore da GitHub Actions (1.86.0, 30/11/2026) |
| Prove automatiche | `prove.md` | `npm test`, impianto in `prove/` (archivio e pagina finti), prove dei Conti e dei lettori dei documenti (PDF, XML e P7M finti in `prove/documenti/`), controllo prima del commit e pubblicazione solo se passano (25/11/2026) |
| Organizzazione | `organizzazione.md` | chi fa cosa fra i modelli (sempre caricata) |

Quando aggiungi una funzione nuova: le note vanno nel file della sua area (e i file nuovi nei suoi `paths:`); qui solo se cambia qualcosa che vale per tutto il progetto. **E aggiorna sempre la Guida** (`js/guida.js`, chiesto da Marco il 17/11/2026): una scheda nuova per una pagina nuova, i passi cambiati per una funzione nuova o cambiata, parole chiave per la ricerca. Un'area nuova = un file nuovo in `.claude/rules/` e una riga in questa tabella.

Supabase in breve: progetto `vamcoyvunyjqgzxujsal`, URL e chiave anon in `js/config.js`, i dati li proteggono le regole RLS (dettagli in `supabase-dati.md`).


## Sicurezza

- **Il repository è pubblico** (GitHub Pages gratuito): niente nomi di dipendenti, codici fiscali, IBAN, importi o dati veri in questi file, nei commenti o negli esempi. Il nome di un dipendente comparso in CLAUDE.md è stato tolto nella 1.11.3 (resta nella storia dei commit).
- Controllo del 26/10/2026: regole RLS corrette, nella storia git solo la chiave anon, librerie in `vendor/` senza problemi noti dopo l'aggiornamento di supabase-js (prima 2.45.4 con auth-js 2.65.0, avviso GHSA-8r88-6cj9-9fh5). La nuova build UMD è un solo file (`591.supabase.js` tolto) e crea lo stesso `window.supabase`.
- Le librerie in `vendor/` si aggiornano a mano: scegliere versioni uscite da almeno due settimane e confrontare il file con il pacchetto npm (integrità sha512). Se la libreria non è in `SHELL` di `sw.js`, cambiare anche il nome di `LIB_CACHE`.
- Controllo settimanale automatico della sicurezza (dalla 1.74.0, sostituisce il vecchio `Desktop\CONTROLLO SICUREZZA\` che non c'è più): funzione Supabase `sicurezza` + `strumenti/sicurezza/sicurezza-pc.py`, resoconto in Archivio → Sicurezza (vedi `.claude/rules/sicurezza.md`). Se aggiungi o aggiorni una libreria in `vendor/`, aggiorna `LIBRERIE` in `supabase/functions/_shared/sicurezza.js`.
- Codice di invito dell'azienda: vale finché il titolare non lo rigenera; rigenerarlo quando un collaboratore lascia l'azienda.

## Come lavorare

- Server locale per le prove: `python3 -m http.server 8765 --bind 127.0.0.1` nella cartella del progetto (senza `--bind` la cartella, con i file locali non pubblicati, si apre a tutta la rete: lo segnala il controllo della sicurezza). **A fine lavoro si chiude sempre** (preview_stop, o il programma avviato con Bash), chiesto da Marco il 24/11/2026; rete di sicurezza: il guardiano del ponte chiude i server delle prove (porte 8765-8799) accesi da più di 6 ore e i processi di lavoro di Python rimasti senza padre (`archivio-pc.md`).
- Prove nel browser con Playwright (Chromium headless): caricare file con `set_input_files` sull'input `data-act=c-files` (Carica documenti) o `c-pMovFile` (Pagamenti); azioni simulate creando un bottone con `data-act`. Moduli testabili anche in Node (pdf.js da `pdfjs-dist/legacy`, `globalThis.localStorage` finto, `S` da `js/state.js`).
- Nelle prove nel browser integrato i pulsanti PDF aprono la vera finestra di stampa di Windows: prima mettere `localStorage` `ces.prova.nostampa` = `1` (lo leggono `conti/tabelle.js`, `registro.js`, `tracciabilita.js`) e toglierlo alla fine.
- **Prove automatiche: `npm test`** prima di ogni commit che tocca il codice (lo fa da solo `.githooks/prove.py`) e su GitHub prima di pubblicare; dettagli, cosa c'è e come scriverne di nuove in `.claude/rules/prove.md`. Una funzione nuova dei Conti va con le sue prove.
- Controllo sintassi: `node --input-type=module --check < file.js` (Node: quello installato o quello di LM Studio, vedi `prove.md`).
- Service worker nelle prove sul PC: su `http://localhost`/`127.0.0.1` si registra solo con `localStorage` `ces.prova.sw` = `1`. Finite le prove togliere la chiave e ricaricare: senza la chiave la pagina annulla da sola la registrazione e cancella le cache `ces-1.*` e `ces-librerie-*` (altrimenti le prove dopo vedrebbero i file vecchi della copia).
- Commit con `git -c user.name="Claude" -c user.email="noreply@anthropic.com"` e righe finali `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; dopo il push su `main` attendere la pubblicazione di GitHub Pages (`gh api repos/Cekku/CAMPO-E-STALLA/actions/runs?per_page=1`).
- **App Android** (`app-android/`, Capacitor): dalla 1.70.0 l'app apre il sito (`server.url` in `capacitor.config.json`, `offline.html` se manca la rete alla prima apertura) e usa il service worker anche lei (`app.js`: niente SW solo se `nativa` su `localhost`), quindi le pagine si aggiornano da sole. L'avviso "C'è l'app nuova" (`controllaAggiornamento` in `nativo.js`) confronta la Release con la versione dell'APK (`App.getInfo`). Passando da un APK con le pagine dentro (fino alla 1.69.0, origine `https://localhost`) alla 1.70.0 cambia l'origine: IndexedDB, accesso e `ces.*` restano nella vecchia, si rifà l'accesso. **Ogni modifica in `app-android/` va con un cambio di versione**, altrimenti l'APK sostituisce quello della stessa Release e nessuno riceve l'avviso. L'APK lo crea GitHub Actions (`.github/workflows/apk.yml`: da solo a ogni push che tocca `app-android/`, oppure `gh workflow run apk.yml -f note="..."`), che lo firma con i segreti `APK_CHIAVE`/`APK_PASSWORD` e lo mette nella Release `v<versione>` (se c'è già, sostituisce il file). Copia della chiave in `Desktop\chiave-android` (fuori dal repository). La chiave vecchia si è persa: dal 23/11/2026 (1.69.0) chiave nuova, chi aveva la 1.25.0 deve disinstallare prima. Prima della 1.70.0 l'APK conteneva le pagine e restava indietro (la 1.25.0 chiedeva `join_code` e dalla 1.26.0 non trovava più l'azienda). Provato da Marco sul suo telefono il 23/11/2026: l'app 1.70.0 si apre e trova l'azienda. Basato sul codice di Capacitor 8.5.3 (`Bridge.java`: bridge con `addDocumentStartJavaScript` sull'origine del sito, richieste del service worker passate al server locale).
- **Cartella `00 DA APRIRE`** (30/11/2026, chiesta da Marco: "in primo piano quello che apro io, il resto nelle cartelle"): collegamenti numerati a quello che Marco apre a mano (sito, ponte riaccendi/spegni, archivio aggiorna/scansiona/rileggi, ponte LM Studio, Excel dell'archivio, copie di sicurezza, ArchivioAzienda, stato del piano, LEGGIMI, registro del ponte) e `LEGGIMI - cosa apro e quando.txt`; creata dallo script in `strumenti/cartella-da-aprire.ps1`, fuori dal repository (percorsi del PC). Un `.bat` nuovo da usare a mano va aggiunto lì (e allo script). File di prova e appunti locali in `appunti-locali/` (esclusa anche lei). I file del sito restano nella radice: non spostarli.
- Dopo un rilascio la versione nuova si scarica da sola e si mette alla prossima apertura dell'app, oppure subito con "Aggiorna ora" (dalla 1.76.0; prima Ctrl+Shift+R o chiudere e riaprire).  Dalla 1.88.1 anche "Cerca aggiornamenti" in La mia azienda → App sul telefono (`cercaAggiornamenti` in `app.js`: `reg.update()`, poi "Aggiorna ora" con `showUpdate`; nel programma per il PC rimanda al menu dell'icona).

## Preferenze dell'utente

- Vuole tutto in un unico software (sostituisce i vecchi file Excel di conto economico e gli estrattori Python).
- I dati economici e del personale devono restare privati (solo titolare, sito non pubblico).
- Ogni tabella esportabile in Excel, CSV e PDF.
- I controlli non devono dare incongruenze: abbinamenti dei pagamenti per data e causale, niente doppioni.

## Automazioni

**Elenco di tutto quello che parte da solo in `AUTOMAZIONI.md`** (attività di Claude e di Windows, pg_cron di Supabase, GitHub Actions, Centro automatico, controlli prima del commit), chiesto da Marco il 26/11/2026. Chi crea, cambia o toglie un'automazione lo aggiorna nella stessa volta. Controllo settimanale dell'app (lunedì 8:30, attività di Claude `controllo-settimanale-app`): pubblicazioni, `npm test` su una copia pulita di main e giro di tutte le pagine del sito con `strumenti/prove/giro-pagine.mjs` (vedi `prove.md`).

## Lavori fuori dall'app

Timestral (previsioni), analisi del meteo di Povoletto, fotovoltaico Fronius e l'archivio dei documenti in Python: vedi `.claude/rules/archivio-pc.md`.


## Idee e punti aperti

- Visura catastale in PDF: leggerla (comune, foglio, particella, intestatari con quote, qualità, classe, superficie, redditi) e collegarla a particella e campo, così il proprietario compare al tocco della particella. Serve un PDF vero dell'Agenzia come esempio prima di scrivere il lettore.
- Estratti conto di altre banche e distinte con più bonifici: adattare i lettori su esempi reali.
- Integrazioni stalla (Alpro, MooMonitor, Si@lleva, SCR, carro miscelatore) per una dashboard unica.
- Fotovoltaico: lettura dalla Solar API dell'inverter Fronius e previsione della produzione con il meteo.
- Repository privato (chiesto e messo da parte il 26/11/2026): con il piano gratuito GitHub Pages vuole il repository pubblico. Strada proposta: pubblicare su Cloudflare Pages (gratis, va con repository privati) da GitHub Actions. Comporta indirizzo nuovo (si rifà l'accesso, prima sincronizzare), APK con `server.url` nuovo, indirizzo nuovo in Supabase Auth, Release per l'avviso dell'APK, account Cloudflare di Marco.
- Caricamento a pezzi (valutato il 25/11/2026, non fatto): all'avvio si caricano 139 moduli su 143 (2,5 MB), perché una ventina di file importano solo `contiVisibili` da `views/conti.js` (che trascina tutti i Conti), più `automazioni.js` → `conti/dati.js` (`RISERVATE`), `views/oggi.js` → `views/report.js` (`reportCard`), gli `auto-*.js` e `agenda.js` (personale, preventivi). Spostando `contiVisibili` in un file piccolo e caricando le aree a richiesta si scende a ~100 moduli e 1,5 MB. Dalla copia del service worker l'avvio costa già solo ~80 ms sul PC: guadagno stimato ~0,1 s sul telefono, rischio alto (funzioni sincrone da rendere asincrone). Da fare solo se il telefono resta lento.