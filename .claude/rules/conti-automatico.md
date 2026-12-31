---
paths:
  - "js/conti/automatico.js"
  - "js/views/conti-automatico.js"
  - "js/conti/importa.js"
  - "js/conti/originali.js"
  - "js/conti/banca.js"
---

# Conti: documenti dell'archivio caricati da soli

(Spostato da CLAUDE.md il 17/11/2026. Si carica da solo quando si lavora su questi file.)

### Documenti dell'archivio caricati da soli (1.41.0, 17/11/2026) — `conti/automatico.js`, `views/conti-automatico.js`

- Chiesto da Marco: "un programma che in locale automaticamente mi assegna i documenti al proprio posto, anche i prossimi che scaricherò". Scelte di Marco: **solo i file sul PC** (niente accesso ai siti con le sue credenziali), **sicuri salvati subito e dubbi a lui**, **quando apre l'app sul PC** (niente lavoro ad app chiusa).
- Avvio: `avviaArchivioConti()` in `app.js` dopo `initStore`, ogni 20 s per 5 minuti finché i dati sono scaricati (`sync.status === 'ok'`, niente in attesa) e `contiVisibili()`; poi `AU.avvia()`: al massimo ogni 30 minuti (`ces.auto.ultimo`), solo con il ponte che risponde e senza dati di prova. Si spegne e si sceglie la data di inizio in Conti → `automatico` ("Dall'archivio del PC", voce di `MENU` dopo Carica documenti; pulsante anche in Carica documenti). Impostazioni in `cfg.auto = { attivo, da }`; data predefinita = 1° gennaio del primo anno con fatture.
- Documenti presi (`daLeggere`): catalogo delle aree 02-05 (`caricaCatalogo`), tipi in `TIPI` (fatture, note, buste paga, bilancini paghe, estratti conto, bonifici, distinte, dichiarazioni IVA, bilanci, elenchi delle fatture), estensione con il punto nel catalogo (".pdf"), dalla data di inizio, impronta non nota (`note()`: registrazioni, `do-`, `au-`, `imp` dei pagamenti). Ordine: estratti conto (i più grandi prima), fatture, paghe, bonifici, il resto.
- Per ogni documento (`uno`): PDF di cortesia di una fattura già caricata riconosciuto dai dati del catalogo (`giaCaricata`, `puntiFattura` ≥ 8 con il numero, entro 40 giorni) → solo collegamento `ar-`; altrimenti `leggiDocumento` come Carica documenti. Sicuri: fatture XML/P7M; PDF con controllo OK, data letta e anno entro ±1 dalla data del catalogo e nessuna fattura uguale (stessa P.IVA e totale entro 60 giorni); cedolini e bilancini paghe con il mese; elenchi con l'anno; IVA di un anno che non l'ha. Dubbi: bilancini del commercialista (sostituiscono il CE), Excel, IVA già presente, fatture PDF che non tornano. Movimenti (`rigaSicura`): banca, F24/contributi/fondo, stipendi con dipendente certo (niente omonimi né nuovi), fatture per "numero e importo" o "nome e importo"; gli altri riconosciuti vanno in `dubbi` (righe snelle salvate nel record) e si rivedono con `rivediRighe` di `views/conti.js` nella tabella di Carica documenti; `salvaImport` chiama `AU.chiudi(imp)`.
- Doppioni fra estratti: `intestazione()` legge IBAN e periodo dalla prima pagina; il periodo si ricorda solo per gli estratti **completi** (almeno 8 movimenti e meno dell'85% spese della banca: la "lista movimenti" filtrata con le sole commissioni del 2024 altrimenti copriva tutto l'anno); i movimenti nei giorni coperti dello stesso conto si saltano; le spese della banca già salvate con stessa data, importo e verso si saltano anche da estratti parziali (contate una a una). Contabili e distinte nei giorni coperti da un estratto: saltate; se illeggibili e coperte → `ignorato`. Gli estratti caricati prima a mano (impronta nota) ricevono solo il periodo (`periodoDiUnoGiaCaricato`).
- Originale: `do-<imp>` con `copia: false` e il numero del catalogo (niente copia su Supabase Storage). Record `au-<imp>` in `econfig` (schema in testa al modulo).
- Altre correzioni nella stessa versione: `pareEstratto` riconosce anche la lista movimenti con la sola colonna IMPORTO e il saldo contabile in testa; `pareBanca` esclude "PRELIEVO SOCI" (non è una spesa della banca).
- Prova a secco sui documenti veri (modulo caricato come blob nella pagina pubblicata con salvataggi e collegamenti sostituiti da funzioni finte, server locale con CORS solo per la prova; niente scritto nei dati): 889 documenti dal 2024, circa 10 minuti. 33 fatture nuove (30 del 2026), 125 già presenti, 21 PDF di cortesia collegati alla fattura; cedolini di tutto il 2024 e 5 bilancini paghe; 65 stipendi 2024 pagati da contabili con il dipendente certo; 263 spese di banca (estratto 2024 con le sole commissioni e conto PSR 2026). Da controllare: 3 bilancini, 4 fatture PDF, 12 stipendi (omonimi, nuovi) e 1 pagamento di più fatture. Non letti: soprattutto PDF di buste paga della colf con il nome "Fattura" nel catalogo, note di addebito e fatture non elettroniche, contabili e distinte in un formato che l'app non legge (queste ora "lasciate fuori"). 19 file spostati dopo l'ultima scansione (410): si riprovano al giro dopo.
- Prima versione della prova trovata e corretta: l'estratto 2024 "filtrato" (solo commissioni) copriva tutto il 2024 e faceva saltare contabili e un futuro estratto completo.

### Contabili con "fattura" nella causale e rilettura una volta sola (1.100.3, 22/12/2026, chiesto da Marco)

- Prima `pareBonifico` scartava ogni testo con la parola "fattura", quindi tutti i bonifici ai fornitori ("Saldo fattura n. …"): finivano `ignorato`. Dettagli del lettore e degli abbinamenti in `conti-banca-paghe.md`.
- **Rilettura**: `daRileggere(r)` prende solo Bonifico e Distinta-bonifici `ignorato` con uno dei due messaggi `NON_LETTA` / `NON_LETTA_COPERTA` (all'inizio del testo: quelli annullati dal Centro no) e `lettore` minore di `LETTORE_BONIFICI` (`bonifici-parse.js`). `note()` non li conta fra i conosciuti, il record nuovo tiene `lettore`. Se il file non si trova il record non cambia e si riprova. Per far rileggere di nuovo le contabili fuori: aumentare `LETTORE_BONIFICI`.
- **Giorni coperti da un estratto** (scelta di Marco): la contabile si salta se il pagamento è già registrato; se la sua fattura risulta ancora da pagare vale come le altre. Motivo: fino alla 1.101.2 `movimentiDaParole` perdeva circa 4 movimenti su 10 delle liste movimenti (corretto nella 1.101.3, qui sotto).
- Righe rimaste in `dubbi`: alla revisione (`c-auRivedi`) `aggiornaDaControllare` segna quelle arrivate intanto da un altro documento.
- Prova a secco sulla copia di sicurezza e sui PDF veri (copie in AZIENDA ORGANIZZATA: tutti trovati, impronta uguale): 569 riletti, 173 collegati, 35 da controllare, 272 in formati che l'app non legge (soprattutto distinte di effetti).
- Prove: `prove/contabili-fatture.test.mjs` (45, ponte finto).

### Rilettura una volta sola degli estratti conto (1.101.3, 22/12/2026, chiesto da Marco)

- `estrattoDaRileggere(r)`: Estratto-conto in PDF, non `ignorato`, con `lettore` minore di `LETTORE_ESTRATTI` (2). `note()` li toglie dai conosciuti anche se i loro movimenti sono già salvati. Per farli rileggere di nuovo: aumentare `LETTORE_ESTRATTI` (ma `recuperato` in `banca.js` dice solo che cosa perdeva il lettore 1).
- `soloRecuperati`: valgono solo i movimenti `recuperato` non ancora registrati né in attesa in altri documenti (stesso giorno, importo, verso e persona: `dip` uguale, o IBAN, o due parole del nome). Un pagamento registrato senza data vale con lo stesso importo e la stessa persona. Banca contata una a una.
- Rilettura non riuscita: il record resta com'era, cambia solo `lettore`. File non trovato: si riprova. Le righe già da controllare restano.
- `unaSolaPersona`: una lista filtrata su una persona o ditta (oltre l'80% dei movimenti) è `parziale`, non copre il periodo.
- I movimenti che non sono né persone, né fatture, né banca non si registrano e non si segnalano: come per ogni estratto.
- Prova a secco sui dati veri: 637 recuperati, 138 pagamenti di fatture, 72 F24, 29 di banca, 43 da controllare, nessun doppione.
- **1.101.4** (24/12/2026): `LETTORE_ESTRATTI` = 3, ma la rilettura con il 3 vale solo per i record `nonletto`; quelli già letti dalla 1.101.3 (`lettore` 2) non si toccano. La stampa dello sportello Intesa dà il conto `filiale/categoria/numero` e resta `parziale`: non copre il periodo per gli altri documenti. Lo stesso conto scritto come IBAN si riconosce (`stessoConto`: l'IBAN finisce con categoria e numero). F24, contributi e fondo pensione già salvati con stessa data e importo non si ripetono (`giaPers`, come `giaBanca` per le spese).

### Fatture prese per copie, dettaglio movimento e ritenuta (1.106.4, 29/12/2026, scelto da Marco: "prima i dati")

- **Difetto**: `fatturaSimile` diceva "copia" con stessa ditta e stesso importo entro 60 giorni, e `giaCaricata` si fidava del nome del file senza leggere il PDF ("1-10" preso per la n. 1). Così canoni, rate e fatture uguali non entravano, e il PDF finiva collegato alla fattura sbagliata.
- **Ora** il PDF si legge sempre. `fatturaSimile` dà `copia` solo con lo stesso numero (senza segni e zeri davanti, o scritto corto con la stessa data) e `altra` se è simile con un altro numero: se l'elenco del portale di quell'anno c'è e non ha la fattura va nei dubbi (versione sostituita); senza elenco va nei dubbi se ha anche la stessa data. `giaCaricata` vale solo se il PDF non si legge.
- **Rilettura una volta sola**: `copiaDaRileggere` (stato fatto, msg "copia della/di una fattura", senza `copie`). Il record nuovo tiene `copie: 2`. Il collegamento alla fattura sbagliata si toglie, gli altri collegamenti del documento restano.
- **Contabile "dettaglio movimento"** (`pareMovimento`, `leggiMovimento`; `LETTORE_BONIFICI` 3): beneficiario dopo "A fav:", causale dopo "RICON.1.:". Solo Dare. Se il catalogo ha tolto il tipo a un documento da rileggere vale quello del record.
- **Ritenuta d'acconto**: `ritenutaTrattenuta` (quella della fattura, o 20% dell'imponibile tolta la cassa 2/4/5% e il bollo; senza cassa solo TD03/TD06, se no è un acconto) sta sul pagamento (`pagamentiBanca[].ritenuta`) e conta in `statoPagamento`. La fattura può avere una data fino a 15 giorni dopo il bonifico (pagato l'avviso di parcella).
- `numeroTorna`: legge anche "document nr 42/00" e non scambia un nome di ditta che comincia per "Fattor" con la parola fattura.
- `spostaPagamenti()`, una volta sola (`cfg.auto.spostati`, così le scelte a mano restano): un pagamento la cui causale dice il numero di un'altra fattura della stessa ditta, con lo stesso importo e tutta da pagare, passa a quella.
- Prova a secco sui dati veri: 394 documenti riletti, 24 fatture nuove, nessun doppione, secondo giro vuoto. Prove: `prove/copie-archivio.test.mjs`. Le distinte di effetti (RiBa) si leggono dalla 1.111.0: `conti-banca-paghe.md`.

### Paghe ed elenchi non letti (1.114.0, 31/12/2026)

- `LETTORE_PAGHE` 2: `Busta-paga`, `Bilancino-paghe` ed `Elenco-fatture*` in `nonletto` si riprovano una volta sola (`versione(tipo)`).
- Mese con la quattordicesima ("Marzo - 14^", "14^ Mens.op.fissi"): sul modulo non c'è l'anno, si prende dalla data di stampa.
- In `ignorato`: colf e badanti (rapporto privato), buste paga di un altro datore di lavoro (senza la nostra P.IVA e senza nessuna parola del nome dell'azienda: una nostra letta male resta fra le non lette), riepiloghi in Excel senza la colonna Numero (`elencoBreve`: per il confronto c'è l'elenco completo).
- Prova a secco sulla copia del 29/12: dei 447 documenti non letti ne restano 21 (4 paghe scansionate del 2022, conteggi, DDT, avvisi di parcella, offerte) più 20 contabili, che non servono perché il pagamento arriva dall'estratto conto. Il conto comprende quello che leggono la 1.111.0 e la 1.113.0.

### Fatture non lette: rilettura, copie dal testo, documenti di altri (1.113.0, 31/12/2026)

- `LETTORE_FATTURE` 2: fatture e note `nonletto` si riprovano una volta sola (`fatturaDaRileggere`). Chi aggiunge un formato di fattura alza il numero.
- `fatturaNelTesto(testo)`: se nessun lettore riesce, dal testo dell'archivio si cerca la fattura già caricata. Data e totale sempre; poi P.IVA e numero (anche le sole ultime cifre), oppure numero intero con la serie se la P.IVA manca; per una nostra vendita basta la P.IVA del cliente (conteggio di macellazione). Una sola candidata, altrimenti niente.
- Le note di credito si abbinano solo a fatture con totale negativo; un numero di 1-2 cifre vale solo dopo "n." o "fattura", o con la sua serie.
- Senza la nostra P.IVA, senza il nome dell'azienda e con il codice fiscale di una persona il documento va in `ignorato` ("intestata a una persona, non all'azienda"). Una fattura PDF con la P.IVA cliente di un'altra ditta va nei dubbi.
- `fattureArrivate(r)`: una distinta con "RiBa senza fattura" si rilegge quando entra una fattura con quell'importo; `provate` nel record tiene quelle già tentate, così non gira a vuoto. Le distinte messe da parte (`ignorato`) non si riaprono.
- Prova a secco sui dati veri: 49 fatture nuove da 45 documenti, tutte con i conti che tornano, 52 copie collegate, nessun doppione, secondo giro vuoto; 5 RiBa su 6 dell'associazione allevatori trovano la fattura. Prove: `prove/addebiti.test.mjs`.
