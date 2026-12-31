# Campo e Stalla — note di progetto per Claude Code

**Nome dell'app dalla 1.87.0: "Cecutti Hub"** (prima "Campo e Stalla", nome che resta nel codice, nelle note e nelle cartelle; dettagli in `app-pc.md`).
Gestionale dell'azienda agricola e zootecnica (vacche da latte) di Marco, Az. Agr. Cecutti Stefano e Silvano s.s., Povoletto (UD).
App web installabile (PWA), **local-first**, scritta in JavaScript puro (moduli ES, nessun build, nessun framework).
Questo file si rilegge a ogni chat: qui solo quello che vale per tutto il progetto, il resto nelle note delle aree. La guida per l'utente è in `LEGGIMI.md`.

**Organizzazione del lavoro fra i modelli**: `.claude/rules/organizzazione.md` (chat principale Opus; agenti `esploratore` Haiku, `esecutore` e `collaudatore` Sonnet, `revisore` Opus in `.claude/agents/`). Seguirla in ogni chat: all'inizio di ognuna l'hook `SessionStart` (`.claude/settings.json` → `.claude/hooks/promemoria.py`) la ricorda in breve.

- Repository: `github.com/Cekku/CAMPO-E-STALLA` (ramo `main`; il ramo `conti` è tenuto allineato a `main` con `git branch -f conti main && git push -f origin conti`).
- Pubblicazione: **GitHub Pages** (https://cekku.github.io/CAMPO-E-STALLA/) da GitHub Actions dopo le prove automatiche (`.github/workflows/pubblica.yml`): se una prova non passa il sito resta com'era. Il sito ha `noindex` e `robots.txt`: non deve comparire sui motori di ricerca.
- Versione attuale: **1.113.0** (`js/version.js`) — a ogni rilascio aggiornare `js/version.js` e `VERSION` in `sw.js` (es. `ces-1.8.0`), e aggiungere i file nuovi alla lista `SHELL` del service worker. **Ogni modifica ai file del sito va con un cambio di versione**, altrimenti non arriva a nessuno (l'app si apre dalla copia). Lo controlla `.githooks/controlla-versione.py` (pre-commit, attivo con `git config core.hooksPath .githooks`): ferma il commit se manca il cambio di `VERSION`, se `version.js` e `sw.js` non sono uguali, se un file `js/` non è in `SHELL` o se cambia una libreria fuori da `SHELL` senza cambiare `LIB_CACHE`. Per un commit di soli commenti: `CES_SENZA_VERSIONE=1 git commit …`.
- Lingua dell'interfaccia e dei testi: **italiano semplice**, rivolto a un agricoltore, niente gergo tecnico.

## Architettura

- `index.html` + `css/app.css` + `js/app.js` (solo avvio) + `js/app/` (menu, disegno, navigazione, azioni dei pulsanti `data-act`, caselle, moduli: vedi `struttura-app.md`).
- Stato: `js/state.js` (`S` = raccolte in memoria, `UI` = filtri e navigazione, `COLS` = elenco delle raccolte).
- Archivio: `js/store.js` — IndexedDB locale (un'unica tabella `records`), sincronizzazione facoltativa con **Supabase** (tabella `records` con RLS). Funzioni: `put`, `remove`, `bulkPut`, `cloudConfig`, `schemaVersion`.
- UI: `js/ui.js` (`openSheet`, `closeSheet`, `toast`, `arm` conferma in due tocchi, `tabs`, `empty`), `js/icons.js` (Lucide).
- **Guida** d'uso nell'app: `js/guida.js` (testi, una scheda per pagina: `cosa`, `passi`, `consigli`, `parole`, `vai`) e `js/views/guida.js` (ricerca senza accenti, scelta dell'area, `guVai` apre la pagina nella sua area); voce "Guida" in fondo a ogni area del menu. Pulsante ? nella barra in alto (`#helpBtn`, azione `guApri`): apre la scheda della pagina aperta, scelta da `schedaDi(tab, sub, area)` in base a `vai` (una pagina nuova senza scheda non ha il ?). Schede di Conti e Archivio solo per il titolare.
- Aree: **Campagna** (campi, mappa, attività, magazzino, mezzi, meteo, note), **Stalla** (capi, eventi, latte, razioni, box/silos), **Notizie e mercati** (per tutti), **Conti** e **Archivio** (documenti sul PC; tutte e due riservate al titolare).
- Mappa: `js/map.js` (Leaflet + Geoman, sfondi Foto AGEA 2023 / Foto Regione / Stradale / Rilievo, catasto AdE WMS, NDVI Sentinel-2), `js/geo.js` (aree, centroidi, import KML/GeoJSON/shapefile).
- Blocco con codice: `js/lock.js` (PIN con PBKDF2 in localStorage `ces.lock`).
- Librerie in `vendor/`: leaflet, geoman, supabase-js 2.117.3 (build UMD da npm), **pdf.js 4.10.38 legacy** (`vendor/pdfjs`), **Tesseract.js 6** con lingua italiana (`vendor/tesseract`, lettura ottica in locale), **three.js r128** (`vendor/three`, con GLTFLoader, OrbitControls e RoomEnvironment: solo per il 3D del libretto dei trattori).

## Dove sono le note di ogni area

Le note lunghe di ogni area sono in `.claude/rules/`: ognuna si carica da sola quando si leggono i file di quell'area (`paths:` in testa al file). Se serve un'area senza aver ancora aperto i suoi file, leggi la nota direttamente.

| Area | Nota | Cosa c'è |
|---|---|---|
| Struttura di app.js | `struttura-app.md` | cosa sta in ogni file di `js/app/`, come aggiungere una pagina o un pulsante, confronto prima/dopo |
| Interfaccia | `interfaccia.md` | stile Quaderno, menu, dashboard e agenda |
| Codice comune | `codice-comune.md` | lettura dei numeri, arrotondamenti, testi e pezzi di pagina da riusare (non riscriverli) |
| Service worker | `service-worker.md` | copia dell'app, arrivo delle versioni nuove, prove sul PC |
| Apertura veloce | `avvio-veloce.md` | lettura in due tempi, cancello dei Conti, interruttore di prova, come provarla |
| Mappa e catasto | `mappa-catasto.md` | confini, catasto, PAC, colture, divisione dei campi, satellite, zone deboli |
| Chiedi | `chiedi.md` | chat con Claude e IA sul PC |
| Mezzi e 3D | `mezzi-3d.md` | libretto dei trattori, stalla in 3D |
| Stalla | `stalla.md` | stress da caldo, Si@lleva / AIA |
| Latte dal caseificio | `latte.md` | fatture mensili del latte: consegne, prezzi, qualità |
| Fotovoltaico | `fotovoltaico.md` | produzione giorno per giorno dall'Excel |
| Azoto e nitrati | `nitrati.md` | bilancio dell'azoto, limiti ZVN |
| Tracciabilità | `tracciabilita.md` | registri per il caseificio |
| Quaderno di campagna | `quaderno.md` | norma, codici EPPO, quaderno automatico |
| Magazzino | `magazzino.md` | carico dalle fatture, scarico delle razioni, inventario, fitosanitari |
| Conti | `conti.md` | struttura del modulo, raccolte riservate, regime IVA, valuta un terreno |
| Conti: bilancio | `conti-bilancio.md` | RICA, beni e ammortamenti, grafici, salute, centri di costo |
| Conti: fatture | `conti-fatture.md` | regole, lettore, preventivi, originali, in sospeso, sistemazione |
| Conti: controlli | `conti-controllo-rls.md` | elenco delle fatture e reddito lordo standard |
| Conti: personale e banca | `conti-banca-paghe.md` | cedolini, pagamenti, estratti conto |
| Conti: automatico | `conti-automatico.md` | documenti dell'archivio caricati da soli |
| Conti: mutui | `conti-mutui.md` | piani di ammortamento, debito residuo, rate |
| Proprietari dei terreni | `proprieta.md` | dalle visure, elenchi e mappa (solo titolare) |
| Supabase e dati | `supabase-dati.md` | progetto, accesso, unione dei dati, copia di sicurezza |
| Archivio sul PC | `archivio-pc.md` | catalogo Python, OCR, IA sul PC, lavori fuori dall'app, cartella `00 DA APRIRE` |
| Ponte archivio | `archivio-ponte.md` | richieste alla porta 1236 |
| Archivio nell'app | `archivio-app.md` | pagine e collegamenti dei documenti |
| Scansioni dal telefono | `scansioni.md` | dal telefono all'archivio del PC, scanner Android |
| Centro automatico | `automazioni.md` | motore delle automazioni, diario con annulla, Da controllare |
| Report del mese | `report.md` | controllo di completezza, istantanee, aggancio `aggiungiSezione` |
| Notizie e mercati | `notizie-mercati.md` | rassegna del giorno, prezzi e grafici |
| Sicurezza | `sicurezza.md` | controllo settimanale delle falle |
| Errori dell'app | `errori.md` | registro degli errori di tutti i dispositivi |
| Avvisi sul telefono | `avvisi.md` | notifiche ad app chiusa |
| Programma per il PC | `app-pc.md` | eseguibile Electron "Cecutti Hub" |
| App Android | `app-android.md` | APK con Capacitor, firma, Release |
| Manuale PDF | `strumenti/manuale/LEGGIMI.md` | manuale completo, rifatto da solo a ogni pubblicazione; testi da aggiornare in `testi.md` |
| Prove automatiche | `prove.md` | `npm test`, giro delle pagine, controllo prima del commit |
| Sito di prova | `strumenti/sito-prova/LEGGIMI.md` | copia dell'app con dati finti su Cloudflare (https://campo-e-stalla-prova.pages.dev), dal ramo `prova`; non prova accesso, sincronizzazione, avvisi, archivio |
| Organizzazione | `organizzazione.md` | chi fa cosa fra i modelli (sempre caricata) |

Quando aggiungi una funzione nuova: le note vanno nel file della sua area (e i file nuovi nei suoi `paths:`); qui solo se cambia qualcosa che vale per tutto il progetto. **E aggiorna sempre la Guida** (`js/guida.js`, chiesto da Marco il 17/11/2026): una scheda nuova per una pagina nuova, i passi cambiati per una funzione nuova o cambiata, parole chiave per la ricerca. **E il manuale PDF** (`strumenti/manuale/testi.md`, chiesto da Marco il 29/12/2026: "ogni volta me lo devi aggiornare"): Guida, automazioni e versioni ci entrano da sole; a mano si aggiorna quello che cambia nel funzionamento dietro le pagine, nell'infrastruttura, nei permessi o nei servizi esterni. Un'area nuova = un file nuovo in `.claude/rules/` e una riga in questa tabella.

Supabase in breve: progetto `vamcoyvunyjqgzxujsal`, URL e chiave anon in `js/config.js`, i dati li proteggono le regole RLS (dettagli in `supabase-dati.md`).


## Sicurezza

- **Il repository è pubblico** (GitHub Pages gratuito): niente nomi di dipendenti, codici fiscali, IBAN, importi o dati veri in questi file, nei commenti o negli esempi.
- Le librerie in `vendor/` si aggiornano a mano: scegliere versioni uscite da almeno due settimane e confrontare il file con il pacchetto npm (integrità sha512). Se la libreria non è in `SHELL` di `sw.js`, cambiare anche il nome di `LIB_CACHE`.
- Controllo settimanale automatico della sicurezza: funzione Supabase `sicurezza` + `strumenti/sicurezza/sicurezza-pc.py`, resoconto in Archivio → Sicurezza (vedi `.claude/rules/sicurezza.md`). Se aggiungi o aggiorni una libreria in `vendor/`, aggiorna `LIBRERIE` in `supabase/functions/_shared/sicurezza.js`.
- Codice di invito dell'azienda: vale finché il titolare non lo rigenera; rigenerarlo quando un collaboratore lascia l'azienda.

## Come lavorare

- Server locale per le prove: `python3 -m http.server 8765 --bind 127.0.0.1` nella cartella del progetto (senza `--bind` la cartella, con i file locali non pubblicati, si apre a tutta la rete: lo segnala il controllo della sicurezza). **A fine lavoro si chiude sempre** (preview_stop, o il programma avviato con Bash), chiesto da Marco il 24/11/2026; rete di sicurezza: il guardiano del ponte chiude i server delle prove (porte 8765-8799) accesi da più di 6 ore e i processi di lavoro di Python rimasti senza padre (`archivio-pc.md`).
- Prove nel browser con Playwright (Chromium headless): caricare file con `set_input_files` sull'input `data-act=c-files` (Carica documenti) o `c-pMovFile` (Pagamenti); azioni simulate creando un bottone con `data-act`. Moduli testabili anche in Node (pdf.js da `pdfjs-dist/legacy`, `globalThis.localStorage` finto, `S` da `js/state.js`).
- Nelle prove nel browser integrato i pulsanti PDF aprono la vera finestra di stampa di Windows: prima mettere `localStorage` `ces.prova.nostampa` = `1` (lo leggono `conti/tabelle.js`, `registro.js`, `tracciabilita.js`) e toglierlo alla fine.
- **Prove automatiche: `npm test`** prima di ogni commit che tocca il codice (lo fa da solo `.githooks/prove.py`) e su GitHub prima di pubblicare; dettagli, cosa c'è e come scriverne di nuove in `.claude/rules/prove.md`. Una funzione nuova dei Conti va con le sue prove.
- Controllo sintassi: `node --input-type=module --check < file.js` (Node: quello installato o quello di LM Studio, vedi `prove.md`).
- Commit con `git -c user.name="Claude" -c user.email="noreply@anthropic.com"` e righe finali `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; dopo il push su `main` attendere la pubblicazione di GitHub Pages (`gh api repos/Cekku/CAMPO-E-STALLA/actions/runs?per_page=1`).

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
- Idee valutate e messe da parte (repository privato, caricamento a pezzi): `docs/idee-valutate.md`.
- Fotovoltaico: lettura dalla Solar API dell'inverter Fronius e previsione della produzione con il meteo.
