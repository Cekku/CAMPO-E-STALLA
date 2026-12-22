---
paths:
  - "supabase/functions/sicurezza/**"
  - "supabase/functions/_shared/sicurezza.js"
  - "supabase/aggiornamento-sicurezza.sql"
  - "strumenti/sicurezza/**"
  - "js/views/sicurezza.js"
---

# Controllo della sicurezza (1.74.0, 24/11/2026)

Chiesto da Marco: un'automazione che controlli le falle di sicurezza di tutte le parti del progetto, cerchi le notizie in rete e consigli come risolverle. Scelte di Marco: **Supabase + PC**, **ogni settimana**. Il vecchio `Desktop\CONTROLLO SICUREZZA\controllo_sicurezza.py` (avviso su Telegram) su questo PC non c'era più: sostituito da questo.

## Dove sta

- `supabase/functions/_shared/sicurezza.js` (JS puro, lo usano funzione e app): `LIBRERIE` (pacchetto npm, versione di riserva, file e espressione per leggere la versione dal file pubblicato su GitHub; **da aggiornare quando si cambia una libreria in `vendor/`**; shpjs senza versione nel file → si guardano tutte le falle del pacchetto), `FONTI_NOTIZIE` (feed provati il 24/11/2026; Red Hot Cyber e CSIRT/ACN non hanno un feed leggibile), `KEV` (elenco CISA delle falle già sfruttate), `PAROLE` (filtro delle notizie sulle parti che usiamo), lettori OSV (`gravitaOsv`, `rimedioVersione`, `azioneColpita` per i tag `@v5` delle GitHub Actions: colpita solo se la falla non è riparata nella stessa serie), `pacchettiLock`, `azioniDa`, `ruoloJwt`, `sceltaNotizie`/`sceltaKev`, per Claude `SCHEMA`, `ISTRUZIONI`, `messaggioUtente`, `componi` (link, titoli e dettagli li rimette il codice: Claude risponde con i numeri), `resocontoAutomatico` (senza chiave di Claude), `problemiPc`.
- `supabase/functions/sicurezza/index.ts` (`verify_jwt = false`): lavora **solo per l'azienda del segreto `SICUREZZA_FARM`** (dopo la revisione: `create_farm` è aperta a tutti gli utenti, quindi chiunque si registri sarebbe "titolare" di un'azienda sua e leggerebbe il resoconto e la parte del PC, e farebbe partire Claude). Con l'intestazione `x-sicurezza-segreto` = `SICUREZZA_SEGRETO` (almeno 20 caratteri) → giro del lunedì (pg_cron) se c'è `sicurezza/attivo`, oppure `{pc: {...}}` dal PC → `sicurezza/pc`. Dall'app solo il titolare di quell'azienda (`rpc/is_owner`); prima di rispondere 202 controlla l'SQL (409) e i 15 minuti dall'ultimo giro (429), così l'app mostra l'errore. Scrive prima il resoconto automatico, poi lo rifà con Claude nel tempo che resta (140 s in tutto). **Non scrive niente** se la regola `records_select` non contiene `'sicurezza'` (letta da `ces_controllo_sicurezza`). Una voce per pacchetto con tutte le sue falle (alias GHSA/CVE contati una volta). Pacchetti di sviluppo dell'APK → gravità bassa.
  - Controlli: librerie (OSV npm), `app-android/package-lock.json`, `.github/workflows/apk.yml` (azioni e `permissions`), database (`ces_controllo_sicurezza`: tabelle senza RLS, regole di `records`, funzioni security definer senza `search_path` o eseguibili da `anon`, viste senza `security_invoker`, secchi pubblici, estensioni), prove con la sola chiave anon (ogni tabella dell'OpenAPI, elenco di `allegati`), `auth/v1/settings` (conferma dell'email), funzioni `chiedi`/`rassegna` senza permesso → 401, `catasto` con un altro sito → 403, sito (noindex, script esterni senza `integrity`, CSP, robots.txt, HTTP→HTTPS, ruolo della chiave in `js/config.js`).
  - Claude: `SICUREZZA_MODELLO` (predefinito `claude-opus-5-5`), effort basso, json_schema; costo in `costo`.
- `supabase/aggiornamento-sicurezza.sql`: segreto nel Vault in un blocco `do` (si ferma se è rimasto il segnaposto, lo cambia se c'è già), `'sicurezza'` nelle regole di `records`, `ces_schema_version` = 7 (anche in `schema.sql`), `ces_controllo_sicurezza()` (security definer, solo `service_role`), `sicurezza_segreto`, pg_cron `sicurezza-lunedi` alle 6:30 UTC del lunedì.
- `strumenti/sicurezza/sicurezza-pc.py` (solo libreria standard): Python (endoflife.date), pacchetti pip anche di `ArchivioAzienda\librerie` (OSV PyPI, una voce per pacchetto), porte 1234/1235/1236 e 8765-8799 dei server delle prove delle chat (aperto = tutto quello che non è 127.0.0.1 o [::1]; il primo giro ha trovato il server delle prove su tutta la rete: da allora `.claude/launch.json` usa `--bind 127.0.0.1`), Defender, firewall, ultimo aggiornamento di Windows, repository pubblico (file tracciati a rischio, chiavi/IBAN/codici fiscali/JWT service_role nei file e in `git log --all -p` senza vendor e modelli; valori mai scritti interi, di IBAN e codici fiscali solo la lunghezza). Resoconto e registro in `%LOCALAPPDATA%\CampoEStalla\`, segreto in `sicurezza.json` lì (fuori dal repository). Attività "Campo e Stalla - sicurezza del PC" ogni lunedì alle 7:00 (`attivita.ps1 installa`), prima del giro di Supabase.
- App: pagina `sicurezza` nell'area Archivio (solo titolare), raccolta `sicurezza` in `COLS`; mostra il codice dell'azienda da mettere in `SICUREZZA_FARM`; pulsanti spenti finché lo schema non è 7 (riprova da sola dopo 30 s se il database non risponde); avviso nel cruscotto se l'ultimo resoconto è rosso; PDF con il piè di pagina suo (`piede` nella definizione delle tabelle di `conti/tabelle.js`).

## Prove (24/11/2026)

- Funzione provata in Node (`--experimental-strip-types`) con un finto Supabase e tutto il resto vero (GitHub, OSV, sito, feed, CISA): giro in 2 s; librerie tutte senza falle note; trovati glob, minimatch e uuid (pacchetti per creare l'APK), manca la CSP; 9-10 notizie filtrate. `messaggioUtente` e `componi` provati con una risposta finta.
- Script del PC provato sul PC vero: Pillow 12.3.0 (12 falle) e pypdf 6.19.0 (12) da aggiornare, PyPDF2 3.0.1 senza riparazione, Python 3.14.8 → 3.14.10; porte, antivirus, firewall, Windows e repository a posto.
- Dopo la revisione: azienda diversa → 403, segreto sbagliato → 401, parte del PC salvata solo nell'azienda del segreto; collaudo della pagina nel browser con dati finti (escape, link solo https, ordine, tendina, esportazioni, avviso, Guida, 375 px, tema scuro).
- 24/11 dopo il rilascio: aggiornati Pillow 12.3.0 → 13.0.0 e pypdf 6.19.0 → 7.1.1 (nessun file del progetto importa pypdf o PyPDF2; `pip check` pulito). Python 3.14.10 non installato: servono chiusi tutti i programmi Python (ponte, avanzi fermi della lettura ottica del 19 e 21/11 rimasti senza padre, server delle prove di altre chat su 8769/8791 aperti a tutta la rete).
- **Non provato**: la funzione pubblicata, pg_cron, Claude vero, l'invio dal PC a Supabase.

## Spostato da CLAUDE.md (22/12/2026)

- Controllo del 26/10/2026: regole RLS corrette, nella storia git solo la chiave anon, librerie in `vendor/` senza problemi noti dopo l'aggiornamento di supabase-js (prima 2.45.4 con auth-js 2.65.0, avviso GHSA-8r88-6cj9-9fh5). La nuova build UMD è un solo file (`591.supabase.js` tolto) e crea lo stesso `window.supabase`.
