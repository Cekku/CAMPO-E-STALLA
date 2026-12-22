---
paths:
  - "js/conti/**"
  - "js/views/conti*.js"
  - "supabase/aggiornamento-conti.sql"
---

# Modulo Conti: struttura

(Spostato da CLAUDE.md il 17/11/2026. Si carica da solo quando si lavora su questi file.)

## Modulo Conti (`js/conti/`, viste in `js/views/conti*.js`)

Visibile solo al titolare (`contiVisibili()`); raccolte riservate: `fatture`, `bilanci`, `econfig`, `paghe`, `pagamenti`.
Con il cloud la riservatezza è garantita dalle regole RLS in `supabase/schema.sql` (e `supabase/aggiornamento-conti.sql` per i database vecchi); `ces_schema_version()` = 3, l'app avvisa se il database è più vecchio.

- `pdftext.js`: testo dei PDF con posizioni (equivalente di pdfplumber: `leggiPdf`, `parole`, `righeParole`, `testoPagina`).
- `fatture-parse.js`: fatture XML/P7M/ZIP del cassetto fiscale e PDF (AdE, TeamSystem, prospetti latte). `regole.js`: categorie automatiche.
- `iva-parse.js`: dichiarazioni IVA (telematico o PDF). `bilancino-parse.js` + `ocr-bilancino.js` + `alfabeto.js`: bilancini del commercialista (anche PDF "disegnati" senza testo).
- `schema.js`: conto economico, stato patrimoniale, cespiti, indici (righe come nel vecchio Excel). `analisi.js`: analisi della stalla da latte. `dati.js`: calcoli memorizzati; `calc(y)` usa i costi del personale dalle paghe (B.9 righe 57-59) se il CE non li ha.
- `importa.js`: "Carica documenti" riconosce da solo il tipo di file (fatture, IVA, bilancini, cedolini, bilancini paghe, contabili di bonifico, estratti conto).
- `tabelle.js`: tabelle ordinabili con esportazione **Excel / CSV / stampa-PDF**; `xlsx.js`, `zip.js` scritti a mano.
- Fatture mancanti (`elenco.js`, vista `views/conti-verifiche.js`) e reddito lordo standard (`rls.js`): vedi `.claude/rules/conti-controllo-rls.md`.

## Gruppi del Bilancio e filtri sul telefono (fase 6 del piano, 22/12/2026)

- Approvati da Marco sulle immagini. `BILANCIO` in `views/conti.js` = Risultati, Patrimonio, IVA, Controlli: le 14 pagine di prima, nessuna tolta. `GRUPPI[1]` si ricava da lì (lo usano il menu in alto e la barra in basso). **Una pagina nuova del Bilancio va in uno dei quattro gruppi**, oltre che in `SUBS` e `MENU`.
- `schedeBilancio(sub)`: riga dei gruppi (`.gruppi`) e sotto le schede del gruppo; il gruppo riapre la sua ultima pagina vista (`ultimaBil`).
- Filtri di Fatture e Prodotti: `.toolbar.filtri` con `.fi-piu` (tendine e chip). Fino a 640 px stanno dietro `bottoneFiltri` (aperto = `UI.f.cf_aperti` / `cp_aperti`, con il numero dei filtri accesi); sopra, `display: contents` e si vedono tutti. Ricerca e Acquisti/Vendite restano sempre in vista.
- Prove: `prove/conti-schede.test.mjs`.

## Regime IVA: ordinario o speciale (1.44.0, 17/11/2026) — `conti/regime.js`, `views/conti-regime.js`

- Chiesto da Marco: "mi conviene stare in ordinario o passare al forfettario?". Il forfettario L. 190/2014 non vale per le società semplici e le imposte sul reddito sono già catastali: l'unica scelta vera è l'IVA, regime speciale art. 34 (compensazione) contro ordinario (opzione art. 34 c. 11, vincolo 3 anni). La pagina lo spiega nella scheda "E il forfettario delle imposte?".
- Pagina Conti → `regime` (gruppo Bilancio dopo `iva`, voce in `MENU`). Azioni `c-rg…` in `onAct`/`onChange` di `views/conti.js`.
- Calcolo per anno (`anno(y)`): vendite divise in gruppi dalla categoria delle righe (`GRUPPI`: latte 10%, bovini 7% dal 2023, cereali e foraggi 4%, altro 0%; righe di differenza nel gruppo della prima riga della fattura); compensazione = Σ imponibile × %. IVA vendite/acquisti dalla dichiarazione IVA dell'anno, che fa fede: righi `vl1` (debito) e `vl2` (detraibile), con il reverse charge in tutti e due (nello speciale resta dovuto senza detrazione); poi `ve_iva`/`vf_iva` (il lettore PDF spesso non legge VF27), se c'è, altrimenti `f.iva` delle fatture. Ordinario = vendite − acquisti; speciale = max(0, vendite − compensazione). IVA degli investimenti = righe con centro `inv` (aliquota × imponibile della riga: l'IVA per riga non è salvata).
- Rettifica (`rettifica(Y)`, art. 19-bis2): beni del registro ≥ 516,46 €, esclusi terreni, comprati prima di Y (e dopo `inizio` se impostato): IVA × anni che restano / 5 (10 per i fabbricati); IVA dalle righe collegate o stimata 22% (bestiame 10%). Un bene che entra in funzione dall'anno Y in poi ma ha fatture di prima di Y (es. stalla nuova costruita prima e messa in funzione dopo) va nella rettifica per intero (10/10 o 5/5); se non ha fatture di prima, la sua IVA conta come persa nell'anno della data (scenari). Entrano anche gli investimenti previsti negli anni prima di Y (`cat` fabbricati = 10 anni) e l'IVA delle scorte scritta a mano. `libero` = primo anno senza beni in controllo: l'esito dice "conviene, ma beni in controllo" (alcuni commentatori dicono che l'uscita non è ammessa: avviso, non blocco). `vincolo`: se c'è `inizio`, prima di `inizio + 3` il cambio non si può fare e lo scenario è escluso.
- Scenari (`scenari`): anno tipo = media degli ultimi 2 anni interi, senza investimenti; per ogni anno di cambio dal prossimo: risparmio dei 3 anni (con gli investimenti previsti) − rettifica. Impostazioni in `econfig` id `regime-iva` (`perc`, `inizio`, `scorte`, `inv`).
- Fonti delle percentuali (da ricontrollare a ogni decreto nuovo): latte 10% DM 26/1/2016; bovini 7% (9,5% non prorogato oltre il 2022); suini 7,3%.

## Valuta un terreno (1.49.0, 18/11/2026) — `conti/terreni.js`, `views/conti-terreni.js`

- Chiesto da Marco: valutare se conviene comprare o prendere in affitto un terreno in zona. Pagina Conti → `terreni` (gruppo Bilancio dopo `cespiti`, voce in `MENU`); azioni `c-vt…`. Dalla Mappa: pulsante "Valuta" sulla scheda della particella (solo `contiVisibili()`, azione `catValuta` → `MAP.particellaScelta()` → `daParticella`).
- Dati in `econfig`: valutazioni `vt-<uid>` (schema in testa a `conti/terreni.js`), impostazioni `terreni-conf` (`vam` per coltura, `notaio`, `tassoRif`, `costoKm`, `passaggi`). Nessuna modifica allo schema Supabase.
- Valori di zona predefiniti: VAM 2025 provincia di Udine, regione agraria n. 11 (Povoletto), letti dal PDF dell'Agenzia delle Entrate (seminativo 35.000, irriguo 37.000, prato 15.000 €/ha…). I vigneti (45.000 / DOC 90.000) erano in una pagina a due colonne letta male: da ricontrollare. Si cambiano nella pagina.
- Calcolo (`calcola`): reddito = margine €/ha (vuoto = `margineCampi`: ricavi − costi dei tuoi campi dello stesso tipo, seminativo o prato, ultimi 3 anni, solo con ricavi) × (1 − 5% forma irregolare − 10% accesso scomodo) × ha + vantaggio stalla − viaggi (km × 2 × passaggi × €/km; km = linea d'aria dal centro aziendale × 1,3; €/km = media `costoOra` dei mezzi ÷ 20) − altre spese. Acquisto: imposte con PPC (CD/IAP) 200 + 200 + 1%, senza 15% (min 1.000) + 50 + 50, più notaio e mediatore; prezzo dal reddito = valore al saggio di mercato meno le spese (`prezzoDaValore`; fino alla 1.51 era un 2% scelto a mano, `tassoRif`, ora ignorato: vedi 1.52.0); `confinanti`: vertici entro 10 m dai lati. Affitto: canone massimo = reddito; verde se resta almeno il 20%. Mutuo: rata costante.
- **1.51.0** (chiesto da Marco: il pulsante "Scegli la particella sulla mappa" non faceva nulla, e "Valuta" anche sui suoi campi). Causa: `render()` in `app.js` riporta su Conti ogni pagina che non è dell'area Conti, quindi `nav` verso `mappa` dall'area Conti non va. Ora azione `vtMappa` (area Campagna + `MAP.sceltaParticella()`: accende le particelle, riquadro `.vt-scelta` con "Cerca con foglio e mappale", che si chiude quando si apre un campo, `select`). Pulsante "Valuta" sulla scheda del campo (`views/campi.js`) e "Valuta o prezzo d'acquisto" sulla scheda del campo in mappa, solo `contiVisibili()`: azione `campoValuta` → `daCampo(c)` (valutazione con `campoId`, riaperta se c'è già; foglio e particella letti da `c.catasto`). Provato con clic veri (computer e 375 px), catasto vero di Povoletto compreso.
- **1.52.0** (Marco ha chiesto da dove veniva il 2%: era una scelta a mano, non una fonte). Ora: saggio di mercato = affitto di un seminativo in zona (`canone`, 450 €/ha di partenza: canoni CREA 2020 pianura UD 300-550) ÷ VAM del seminativo (≈1,29%); canone di zona del terreno = VAM × saggio. Acquisto: costo di tenerlo = costo totale × interesse (`denaro`, 3,5%) − prezzo × crescita (`riv`, 2%), confrontato con l'affitto di un terreno simile (`controAffitto`); prezzo massimo = `prezzoPareggioAffitto` (comprare costa come affittare; Infinity se la crescita è almeno l'interesse → massimo dal reddito al saggio di mercato, o il valore di zona senza margine; `maxFonte` = affitto|reddito|zona|confina); se confina almeno il valore di zona. Rendimento con il valore che resta (`rendTot`) e anni per recuperare le spese dell'atto (`anniSpese`). Semaforo: verde ≤ massimo, giallo ≤ +15%, rosso oltre; verde → giallo se il reddito è negativo. `tassoRif` non si usa più. Fonti: CREA 2025 (la terra non è ad alto rendimento, tiene il valore), tesi UniPD (prezzi sopra la redditività). Provato nel browser: 2 ha a 70.000 €, margine 800, 3 km → affitto simile 900, costo di tenerlo 1.176, massimo 52.020, rendimento 2% (3,9% col valore che resta), uguali al conto a mano.
