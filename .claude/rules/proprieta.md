---
paths:
  - "js/conti/proprieta.js"
  - "js/views/proprieta.js"
  - "js/proprietamappa.js"
  - "prove/proprieta.test.mjs"
---

# Proprietari dei terreni (1.93.0, spostati in Campagna nella 1.94.0, 14/12/2026)

Chiesto da Marco: vedere di chi sono i terreni attorno ai suoi campi. Nella 1.93.0 era in Conti → Bilancio con una mappa sua; Marco l'ha voluta in **Campagna → Proprietari** (tab `proprieta`, `js/views/proprieta.js`), con elenchi filtrabili e i proprietari sulla **Mappa vera** (`js/proprietamappa.js`). La voce resta del solo titolare: `SOLO_TITOLARE`/`permessa` in `app.js` (menu, barra, ricerca, chat), `titolare: true` nella scheda della Guida, `contiVisibili()` in pagina, azioni e livello. Le azioni `c-pr…` passano ancora da `onAct`/`onChange` di `views/conti.js` (come `tsort` e `texp` delle tabelle). Le visure le legge uno script fuori dall'app (`appunti-locali/visure`, escluso dal repository), che scrive `proprieta.json`.

- **Dati personali di terzi** (nomi, codici fiscali): solo in `econfig`, già riservata al titolare dalle regole RLS di `records` (lettura, inserimento, modifica). Per questo niente raccolta nuova e **nessuna modifica a Supabase**: una raccolta nuova, finché non si aggiornano le regole, la leggerebbero tutti i membri. Prima di salvare, con l'azienda collegata, `protetto()` controlla `ces_schema_version()` ≥ 3 e altrimenti rifiuta. `leggiFile` non mette mai un pezzo del file negli errori (il messaggio di `JSON.parse` lo contiene e finirebbe nella raccolta `errori`). Nelle prove, nella Guida e qui solo dati inventati.
- Record: `pr-<codice><sezione o _>-<foglio>` (tipo `proprieta`, `part` per particella: mq, qualita, titolari, fonte) e `prg-…` (tipo `proprieta-geo`, geometrie dal catasto, `null` = non trovata). Uno per foglio, non per particella; confini separati dai dati, così ricaricare il file non li fa riscaricare.
- Ricarico (`confronta`): per chiave, si scrivono solo i fogli cambiati; i terreni non più nel file restano, salvo la spunta "Togli anche".
- Persona = codice fiscale, senza codice il nome. Colore = gruppo con le stesse persone (le quote non contano), i più grandi con la tavolozza `TAV`.
- Ettari: `haInt` (quota ≥ 99,9%), `haCom` (terreno intero in comproprietà), `haQuota`; `haTot` = intero + quota. Quota `?` contata a parte (`ignote`); usufrutto, uso e superficiaria senza ettari; quote che superano l'intero ridotte in proporzione (`quoteStrane`). Totali generali sui terreni, mai sulla somma delle persone.
- `t.stato`: `intera`, `comune`, `ignota` (un solo proprietario con quota `?`, o solo usufrutto); `quoteMancanti` se le quote note non arrivano all'intero. Righe identiche dello stesso titolare: doppione solo se con quella si supera l'intero.
- Salvataggio con l'azienda collegata: prima `syncNow()` riuscita, perché il foglio si scrive intero con `bulkPut` (senza base, niente unione). I record `pr-`/`prg-` restano fuori dal diario del Centro (`cattura` in `automazioni.js`). `proprieta*.json` in `.gitignore`.
- Superficie: visura, oppure disegno del catasto se manca o differisce oltre il 25% e 200 m².
- **Pagina**: schede `titolari` e `terreni` (`UI.sub.proprieta`). Filtri in `UI.f.pr_*`, letti da `filtri()` di `proprietamappa.js` perché valgono anche sulla mappa: comune, foglio, posizione, grandezza (`GRANDEZZE`), qualità (`nomeQualita`, senza la classe), proprietà, persone o ditte (`tipoPersona`, dal codice fiscale). Ordine in `UI.f.ts_pr_elenco`/`ts_pr_terreni` ("colonna|verso"): lo stesso stato per la tendina "Ordina per" e per i titoli delle colonne. Da 900 px in su `tabella()`, sotto righe. Si mostrano 100 righe alla volta, nel registro dell'esportazione vanno tutte.
- **Vicinanza** (`segnaVicini`): `mio` = almeno il 15% del terreno dentro a un campo (griglia 10×10; `t.parte`: `haMio` conta solo quella), o campo tutto dentro al terreno, `confina` ≤ 15 m, `vicino` ≤ 300 m, `oltre`; '' senza confini. Si rifà solo se cambiano i terreni o i campi.
- **Mappa**: livello `prefs.prop` (pulsante `#propBtn`, pannello dei livelli, "Vedi sulla mappa"); con le superfici PAC si escludono a vicenda. Riquadro `prop` 405 in SVG (con un canvas i tocchi fuori dalle particelle non arriverebbero ai campi), contorno giallo dei campi `propCampi` 412, nomi da zoom 16 `propNomi` 640 (solo se la particella è grande abbastanza, al massimo 120). Mentre si disegna, si divide o si scelgono più campi i tocchi li salta il CSS (`.has-bar`, `.map-pick`). L'elenco a sinistra è per gruppo di comproprietari (= un colore). `mostra(sel)` + `accendiProprietari()` (`map.js`) aprono la mappa su una scelta anche se non è ancora stata creata.
- Confini: si cercano solo con la pagina o il livello aperti, un foglio alla volta, con `particelleFoglio`.
- Esportazione: tabelle `pr_elenco` e `pr_terreni`, con filtri e ordine della pagina.
