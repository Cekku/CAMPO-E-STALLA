---
paths:
  - "js/conti/proprieta.js"
  - "js/views/conti-proprieta.js"
  - "prove/proprieta.test.mjs"
---

# Proprietari dei terreni (1.93.0, 14/12/2026)

Chiesto da Marco: vedere di chi sono i terreni attorno ai suoi campi. Pagina Conti → `proprieta` (gruppo Bilancio dopo `terreni`, voce in `MENU`), azioni `c-pr…` in `onAct`/`onChange` di `views/conti.js`. Le visure le legge uno script fuori dall'app (`appunti-locali/visure`, escluso dal repository), che scrive `proprieta.json`.

- **Dati personali di terzi** (nomi, codici fiscali): solo in `econfig`, già riservata al titolare dalle regole RLS di `records` (lettura, inserimento, modifica). Per questo niente raccolta nuova e **nessuna modifica a Supabase**: una raccolta nuova, finché non si aggiornano le regole, la leggerebbero tutti i membri. Prima di salvare, con l'azienda collegata, `protetto()` controlla `ces_schema_version()` ≥ 3 e altrimenti rifiuta. `leggiFile` non mette mai un pezzo del file negli errori (il messaggio di `JSON.parse` lo contiene e finirebbe nella raccolta `errori`). Nelle prove, nella Guida e qui solo dati inventati.
- Record: `pr-<codice><sezione o _>-<foglio>` (tipo `proprieta`, `part` per particella: mq, qualita, titolari, fonte) e `prg-…` (tipo `proprieta-geo`, geometrie dal catasto, `null` = non trovata). Uno per foglio, non per particella; confini separati dai dati, così ricaricare il file non li fa riscaricare.
- Ricarico (`confronta`): per chiave, si scrivono solo i fogli cambiati; i terreni non più nel file restano, salvo la spunta "Togli anche".
- Persona = codice fiscale, senza codice il nome. Colore = gruppo con le stesse persone (le quote non contano), i più grandi con la tavolozza `TAV`.
- Ettari: `haInt` (quota ≥ 99,9%), `haCom` (terreno intero in comproprietà), `haQuota`; `haTot` = intero + quota. Quota `?` contata a parte (`ignote`); usufrutto, uso e superficiaria senza ettari; quote che superano l'intero ridotte in proporzione (`quoteStrane`). Totali generali sui terreni, mai sulla somma delle persone.
- `t.stato`: `intera`, `comune`, `ignota` (un solo proprietario con quota `?`, o solo usufrutto); `quoteMancanti` se le quote note non arrivano all'intero. Righe identiche dello stesso titolare: doppione solo se con quella si supera l'intero.
- Salvataggio con l'azienda collegata: prima `syncNow()` riuscita, perché il foglio si scrive intero con `bulkPut` (senza base, niente unione). I record `pr-`/`prg-` restano fuori dal diario del Centro (`cattura` in `automazioni.js`). `proprieta*.json` in `.gitignore`.
- Superficie: visura, oppure disegno del catasto se manca o differisce oltre il 25% e 200 m².
- Mappa: Leaflet suo (non `map.js`), in un elemento (`box`) tenuto in memoria e rimesso in `#prPosto` a ogni ridisegno; particelle su un solo canvas, campi tratteggiati in giallo sopra (`prCampi`, senza clic). I confini si cercano solo con la pagina aperta, un foglio alla volta, con `particelleFoglio`.
- Esportazione: tabelle `pr_elenco` e `pr_terreni` messe nel registro di `tabelle.js` senza disegnarle (in pagina c'è l'elenco), con i filtri della pagina.
