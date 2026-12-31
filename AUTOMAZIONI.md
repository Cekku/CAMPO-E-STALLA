# Automazioni di Campo e Stalla

Elenco di **tutto quello che parte da solo**: dove gira, quando, cosa fa e come si ferma.
Chiesto da Marco il 26/11/2026: "voglio sapere quali sono le automazioni che abbiamo impostato".
**Regola: chi crea, cambia o toglie un'automazione aggiorna questo file nella stessa volta.**

Ultimo aggiornamento: 29/12/2026.

## 1. Attività di Claude sul PC (app Claude, sezione "Pianificate" / "Scheduled")

Partono solo se l'app Claude è aperta; se era chiusa, partono alla prima apertura. Ognuna scrive un resoconto e **non cambia niente da sola**: chiede prima a Marco. Le istruzioni sono in `%USERPROFILE%\.claude\scheduled-tasks\<nome>\SKILL.md`; si fermano, si cambiano o si avviano subito ("Esegui ora") dalla sezione Pianificate dell'app.

| Nome | Quando | Cosa fa | Resoconto |
|---|---|---|---|
| Controllo settimanale dell'app e delle pubblicazioni (`controllo-settimanale-app`, dal 26/11/2026) | lunedì alle 8:30 | Pubblicazioni dei 7 giorni (sito e APK riusciti o falliti e perché, sito alla versione giusta, sito nascosto ai motori di ricerca), `npm test` su una copia pulita di main, giro di tutte le pagine del sito pubblicato da computer e da telefono (`strumenti/prove/giro-pagine.mjs`), cause probabili e correzioni proposte | `%USERPROFILE%\ArchivioAzienda\controlli-settimanali\AAAA-MM-GG.md` |
| Piano 10/10 (`piano-10-su-10`, dal 26/11/2026 al 30/11/2026, poi si spegne da sola) | ogni 2 ore (:45) | Porta avanti un passo alla volta della lista "10/10" in una chat nuova, solo se il consumo di Claude lo permette (limite di 5 ore quasi libero, settimanale dentro la quota del giorno); domande per Marco nello stato. **Questa cambia il codice**: commit e push solo se prove, collaudo e revisione passano | `%USERPROFILE%\ArchivioAzienda\piano-10\stato.md` |
| Ricerca settimanale modelli IA per il PC (`ricerca-modelli-ia-pc`, dal 24/11/2026) | lunedì alle 8:00 | Cerca su siti indipendenti modelli locali migliori per LM Studio; non scarica e non prova niente | `%USERPROFILE%\ArchivioAzienda\prove-ia\ricerca-modelli\AAAA-MM-GG.md` |

## 2. Attività di Windows sul PC (Utilità di pianificazione)

Dell'utente, senza privilegi. Si vedono e si fermano da "Utilità di pianificazione" di Windows.
**Dalla 1.86.0, con il programma per il PC installato (sezione 2b), le prime tre (file nuovi, scansioni vecchie, ponte) sono spente** e i lavori li fa il programma, con gli stessi orari; la rilettura delle scansioni vecchie è una volta al giorno invece che a ogni accesso. Si riaccendono da icona → Impostazioni → "Ridai i lavori alle attività di Windows".

| Nome | Quando | Cosa fa | Note |
|---|---|---|---|
| Archivio documenti - file nuovi | ogni 2 ore dalle 7 alle 21 | Cerca i documenti nuovi sul PC, li legge, li classifica e propone la cartella per quelli in Download (non li sposta: lo fa solo il clic in Archivio → File nuovi) (`archivio.py nuovi`) | non parte a batteria; registro `ArchivioAzienda\aggiorna-log.txt` (`.claude/rules/archivio-pc.md`) |
| Archivio documenti - scansioni vecchie | 10 minuti dopo l'accesso a Windows | Rilegge con la lettura ottica le scansioni vecchie, al massimo 2 ore | registro `ArchivioAzienda\ocr-avvio-log.txt` |
| Archivio documenti - ponte | all'accesso e poi ogni 15 minuti | Tiene acceso il ponte fra l'app e l'archivio (porta 1236); ogni 10 minuti chiude i programmi rimasti accesi per sbaglio (server delle prove da più di 6 ore, processi orfani) | registro `ArchivioAzienda\ponte-log.txt`; spegnere con `Archivio - ponte spegni.bat` |
| Campo e Stalla - sicurezza del PC | lunedì alle 7:00 | Controlla Python, pacchetti, porte aperte, Defender, firewall, aggiornamenti di Windows e dati a rischio nel repository; manda il risultato al controllo di Supabase | resoconto in app: Archivio → Sicurezza (`.claude/rules/sicurezza.md`) |

## 2b. Programma per il PC (dalla 1.86.0, `app-pc/`, Electron)

Parte con Windows, nascosto vicino all'orologio, e resta acceso anche a finestra chiusa. Al primo avvio dell'installato spegne (senza cancellarle) le tre attività di Windows dei documenti.

| Nome | Quando | Cosa fa |
|---|---|---|
| Ponte dell'archivio | controllato ogni minuto | Avvia il ponte (`ponte-guardiano.py`) e lo riaccende se è caduto; "Spegni" dall'icona lo lascia spento finché non lo riaccendi |
| File nuovi dell'archivio | ogni 2 ore dalle 7 alle 21:30 | Cerca i documenti nuovi sul PC, li legge, li classifica e propone la cartella per quelli in Download (non li sposta: lo fa solo il clic in Archivio → File nuovi), come l'attività di Windows (`archivio.py nuovi --log`; registro dei giri `ArchivioAzienda\programma-pc-log.txt`) |
| Scansioni vecchie | una volta al giorno, 10 minuti dopo l'avvio | Rilegge con la lettura ottica le scansioni vecchie, al massimo 2 ore (`archivio.py ocr-avvio --minuti 120`) |
| Controllo aggiornamenti | ogni 3 ore | Cerca una versione nuova nelle Release; la mette quando la finestra è chiusa da 10 minuti, o subito con "Aggiorna ora" dall'icona |

## 3. Supabase (nel cloud, anche a PC spento)

Programmate con `pg_cron`; per vederle: `select * from cron.job;` nell'editor SQL di Supabase.

Attivate davvero solo il 1/12/2026: fino ad allora mancavano pg_cron e tutti i segreti delle funzioni (rassegna, sicurezza e avvisi non erano mai partiti da soli; le rassegne del 23-24/11 erano fatte a mano). Segreti messi da Marco in Edge Functions → Secrets; `ANTHROPIC_API_KEY` non ancora messa: senza, Chiedi va solo con l'IA del PC e la rassegna esce senza riassunto (`motore: nessuno`). Prova a mano del 1/12: rassegna (29 articoli, prezzi aggiornati) e avvisi rispondono 202.

| Nome | Quando | Cosa fa | Dove si vede |
|---|---|---|---|
| `rassegna-mattino` | ogni giorno alle 5:00 UTC (6:00 d'inverno, 7:00 d'estate) | Rassegna del giorno dai portali di settore e prezzi di latte, alimenti, concimi e gasolio (funzione `rassegna`) | app: Notizie e mercati (`supabase/aggiornamento-rassegna.sql`) |
| `avvisi-mattino` | ogni giorno alle 6:00 UTC (7:00 d'inverno, 8:00 d'estate) | Avvisi sul telefono anche ad app chiusa: carenze, mezzi, magazzino, fatture (solo al titolare); una notifica per telefono, solo se c'è qualcosa (funzione `avvisi`). Spegnere per tutti: `select cron.unschedule('avvisi-mattino')` | app: La mia azienda → Avvisi sul telefono (`supabase/aggiornamento-avvisi.sql`, `.claude/rules/avvisi.md`) |
| `sicurezza-lunedi` | lunedì alle 6:30 UTC | Controllo settimanale delle falle: librerie, notizie di sicurezza, consigli di Claude (funzione `sicurezza`) | app: Archivio → Sicurezza (`supabase/aggiornamento-sicurezza.sql`) |

## 4. GitHub (nel cloud)

| Nome | Quando | Cosa fa |
|---|---|---|
| Prove e pubblicazione (`.github/workflows/pubblica.yml`) | a ogni invio su `main` | Mette TypeScript (`npm ci`) e fa girare `npm test`, compreso il controllo dei tipi dei Conti e dei lettori (`prove/tipi.test.mjs`, dal 27/11/2026); **il sito si pubblica solo se le prove passano**, altrimenti resta com'era e arriva una email. Dal 22/12/2026 anche il giro di tutte le pagine con l'azienda finta (`npm run giro`), su computer e telefono: errori, pagine vuote o troppo larghe, tempi oltre il limite. I tempi di ogni pagina restano fra gli allegati del giro su GitHub |
| Manuale PDF dell'app (`strumenti/manuale/genera.mjs`, dentro `pubblica.yml`, dal 29/12/2026) | a ogni pubblicazione del sito | Rifà il manuale con le funzioni, le automazioni e le ultime versioni lette dal codice e lo mette sul sito; si scarica dalla pagina Guida |
| APK Android (`.github/workflows/apk.yml`) | a ogni invio che tocca `app-android/`, o a mano | Crea e firma l'app Android e la mette nella Release della versione |
| Programma per il PC (`.github/workflows/app-pc.yml`) | dopo ogni pubblicazione riuscita del sito su `main`, o a mano (Run workflow) | Crea l'installatore Windows e lo mette nella Release `v<versione>` con `latest.yml`, se non c'è già |
| Sito di prova (Cloudflare Pages, progetto `campo-e-stalla-prova`, dal 22/12/2026) | a ogni invio sul ramo `prova` | Pubblica su https://campo-e-stalla-prova.pages.dev una copia dell'app con dati finti, staccata da Supabase, avvisi e ponte del PC (`strumenti/sito-prova/LEGGIMI.md`). Si ferma da Cloudflare → progetto → Settings → Branch control |

## 5. Dentro l'app (sui dispositivi, mentre l'app è aperta)

| Nome | Quando | Cosa fa |
|---|---|---|
| Centro automatico (pagina Automatico) | all'apertura e ogni 30 minuti | Documenti dell'archivio nei Conti, magazzino dalle fatture, fitofarmaci, scarico delle razioni, controlli di paghe e fatture, report del mese; i dati non sicuri vanno in "Da controllare", ogni passo si può annullare dal diario (`.claude/rules/automazioni.md`) |
| Campi riuniti (Centro automatico, `campi-riuniti`, dalla 1.92.0) | quando cambiano campi o divisioni, e ogni 30 minuti | Dopo «Annulla la divisione»: se un altro dispositivo senza rete rimette un pezzo tolto, lo toglie e passa i suoi lavori al campo intero |
| Mutui dai documenti (Centro automatico, `mutui`, dalla 1.110.0) | all'apertura e ogni 30 minuti, sul PC del titolare con il ponte acceso | Legge dall'archivio i piani di ammortamento e le certificazioni di CrediFriuli e Banca 360, anche scansionati, e aggiorna Conti → Mutui (`.claude/rules/conti-mutui.md`) |
| Calo del vigore dal satellite (Centro automatico, `vigore-calo`, dalla 1.97.0) | una volta al giorno per tutta l'azienda (il primo dispositivo che apre l'app; se i campi sono tanti continua al giro dopo), fermo dal 15 novembre a fine febbraio | Guarda le immagini nuove di Sentinel-2 sui campi con una coltura: se il vigore scende di colpo in due date di fila e nessun lavoro registrato lo spiega, lo mette in «Da controllare». Salva solo i suoi conti (raccolta `satellite`) |
| Copia di sicurezza sul PC (Centro automatico, `copia-pc`, dalla 1.80.0) | una volta alla settimana, con l'app aperta sul PC del titolare e il ponte acceso | Manda tutte le registrazioni e gli allegati al ponte, che li salva in `ArchivioAzienda\copie-sicurezza` (8 settimanali + 12 mensili); una volta al mese il ponte lancia la prova di ripristino (`strumenti/copie/prova-ripristino.mjs`: browser vuoto, conta registrazioni e allegati). Esito in La mia azienda → Dati (`.claude/rules/archivio-ponte.md`) |
| Scansioni dal telefono (Centro automatico, `scansioni`, dalla 1.112.0) | quando arriva una scansione, e a ogni giro del Centro | Dal telefono manda le scansioni online; dal PC con il ponte acceso le mette in Download, fa partire la ricerca dei file nuovi e sposta in archivio quelle sicure o confermate da Marco (si annulla dalla pagina Scansioni) (`.claude/rules/scansioni.md`) |
| Proposte del lettore (Centro automatico, `lettore-conteggio`, dalla 1.116.0) | con il giro del Centro sul PC, al massimo ogni 6 ore | Legge dal ponte quante proposte di cartella e nome erano giuste, mese per mese, e le tiene per il Report del mese (solo numeri) |
| Elenco degli avvisi per il telefono (`js/avvisi.js`) | 15 secondi dopo l'apertura, ogni 2 minuti e dopo la sincronizzazione | Prepara i prossimi avvisi (60 giorni) e li salva in `config/avvisi-coda` e, per il titolare, `econfig/avvisi-coda`, solo se cambiano; li manda la funzione `avvisi` |
| Aggiornamento dell'app | ogni ora e al ritorno sull'app | Scarica la versione nuova e la mette alla prossima apertura (o con "Aggiorna ora") |
| Registro degli errori | sempre | Annota gli errori di ogni dispositivo, ripuliti dai dati; si vedono in Archivio → Errori dell'app |

## 6. Controlli prima di ogni salvataggio del codice (sul PC, per chi lavora al codice)

| Nome | Quando | Cosa fa |
|---|---|---|
| `.githooks/controlla-versione.py` | prima di ogni commit | Ferma il commit se manca il cambio di versione o se `sw.js` non è in ordine |
| `.githooks/prove.py` | prima di ogni commit che tocca il codice | Fa girare `npm test` |
| Promemoria della chat (`.claude/hooks/promemoria.py`) | all'inizio di ogni chat con Claude | Ricorda le regole di lavoro fra i modelli |
| Controllo del manuale (`prove/manuale.test.mjs`, dentro `npm test`) | prima di ogni commit che tocca il codice | Ferma il commit se nell'app c'è una parte nuova (raccolta dei dati, funzione online, libreria, servizio esterno, area) che il manuale non descrive |
