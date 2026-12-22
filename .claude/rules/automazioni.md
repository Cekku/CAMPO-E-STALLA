---
paths:
  - "js/automazioni.js"
  - "js/automazioni-agganci.js"
  - "js/views/automatico.js"
  - "js/auto-magazzino.js"
  - "js/auto-vigore.js"
  - "js/calo.js"
---
# Centro automatico (19/11/2026, chiesto da Marco)

Punto unico da cui partono e si controllano le automazioni dell'inserimento dei dati. Decisioni di Marco: partono da sole all'apertura e ogni 30 minuti finché l'app è aperta, più i pulsanti; **un dato non sicuro non si salva mai da solo** (va fra i dubbi, con la proposta pronta).

## File

- `js/automazioni.js`: motore (iscrizione, giri, blocco, diario, dubbi, scarti, annulla, stato del ponte).
- `js/automazioni-agganci.js`: le automazioni che c'erano già, iscritte con dei contenitori (importato da `app.js`).
- `js/views/automatico.js`: pagina "Automatico" (tab `automatico`, voce in "Gestione" di ogni area, riquadro `autoCard()` nelle due dashboard), azioni `au-*`.
- `js/store.js`: `osservatori` (Set) riceve `(col, id, prima, cancellato)` a ogni scrittura locale (`put`, `remove`, `bulkPut`); le modifiche dal cloud (`applyRemote`) non passano di lì.
- Barra in alto: `#autoBtn` (fulmine con il numero dei dubbi, `autoPill()` in `app.js`); sotto 560 px si vede solo se ci sono dubbi o un giro in corso.

## Contratto `registra`

```js
import { registra } from './automazioni.js';
registra({
  id: 'latte-caseificio',            // unico
  nome: 'Latte dal caseificio',      // come lo legge Marco
  area: 'stalla',                    // conti | personale | magazzino | stalla | campagna | archivio
  descr: 'Una riga su cosa fa',
  soloTitolare: false,               // conti, personale e archivio lo sono sempre
  raccolte: ['latte'],               // raccolte che scrive: SOLO queste vanno nel diario (null = tutte)
  segui: ['invii'],                  // facoltativo: raccolte (o funzione che dà un elenco di valori) — se cambiano riparte da sola
  pronta(ctx) { return true; },      // true/undefined = parti; false = salta in silenzio; testo = salta e spiega (a mano diventa l'avviso)
  async esegui(ctx) {                // ctx = { auto, motivo: 'apertura'|'ogni30'|'pulsante'|'cambio', giro }
    return { salvati: 3, note: '3 giorni di latte salvati', dubbi: [/* … */] };
  },
  dubbi() { return [/* dubbi letti dai dati salvati: restano anche dopo aver ricaricato */]; },
  async annullato(riga, tolti) {},   // dopo l'annullamento di una sua riga del diario; tolti = [{ c, id, rec }] com'erano prima di annullare
  propri: (col, id) => id.startsWith('lt-'),   // consigliato: quali record scrive lei (vanno nel diario anche mentre si lavora a mano)
});
```

- `esegui` salva con `store.put`/`bulkPut`/`remove` come al solito: il motore cattura da solo cosa scrive (raccolta, id, versione di prima) per il diario. `salvati` è il numero da mostrare (se manca: i record scritti). Un errore lanciato finisce nell'esito e nel diario.
- Dubbio: `{ id, area?, testo, proposta, conferma?(), scarta?(), apri? }`. `id` stabile (es. `mf:<riga>`): uno scartato non torna. `conferma` esegue la proposta (quello che scrive va nel diario, motivo `conferma`); senza `conferma` la pagina mostra solo Scarta e Apri. `apri` = funzione oppure `{ area, tab, sub }`. I dubbi da `esegui` restano in memoria fino al giro dopo; quelli che devono durare vanno in `dubbi()` (letti da record salvati).
- **Mai salvare un dato non sicuro**: mettilo fra i dubbi con la proposta pronta.
- Funzioni: `avvia(id)`, `avviaArea(area)`, `avviaTutto()`, `dubbi()`, `numeroDubbi()`, `conferma(id)`, `scarta(id)`, `annulla([idRiga])`, `annullaGiro(giro)`, `controllaPonte(forza)`, `vai({area, tab, sub})`. `STATO` = `{ attivo, corrente, ultimo, esiti }`.

## Ritmo e blocco

- `avviaCentro()` (dal boot di `app.js`, dopo `initStore`): aspetta i dati pronti (`UI.loaded` e, con l'azienda collegata, sincronizzazione `ok` senza modifiche in attesa), poi giro completo se l'ultimo ha più di 5 minuti; poi controlla ogni minuto e rifà il giro dopo 30 minuti (`ces.centro.ultimo` in localStorage, per dispositivo). `dopoDisegno()` (in `render()`) fa ripartire, 1,5 s dopo, le automazioni con `segui` i cui dati sono cambiati.
- `segui` (1.64.1): due valori sono uguali anche se sono oggetti semplici nuovi con lo stesso contenuto (`uguale` in `automazioni.js`). Prima `MF.stato()` senza record dava un `{}` nuovo a ogni disegno: il giro ripartiva ogni ~2 s e la pagina lampeggiava (le caselle perdevano il cursore). Un `segui` deve dare valori stabili fra un disegno e l'altro.
- Un solo giro alla volta (`STATO.attivo`), anche per conferma e annulla. Sola lettura (`lettore`): niente parte.
- Ha sostituito: `avviaArchivioConti` (15 s e poi ogni 20 s, in `app.js`), `autoSeServe` e `abbinaFitoSeServe` a ogni disegno, `avviaScaricoRazioni` (ogni ora). `autoSeServe` e `avviaScaricoRazioni` tolte nella 1.98.3. Il controllo dei 30 minuti di `conti/automatico.js` (`avvia`, `ces.auto.ultimo`) non si usa più: il contenitore chiama `esegui` con le stesse condizioni (attivo, sincronizzato, niente dati di prova, ponte acceso).

## Diario

- Una riga per automazione e giro: id `ad-<giro>-<automazione>`, `{ tipo: 'diario', giro, aut, nome, area, quando, motivo, salvati, note, errore, scritti: [{ c, id, n?: 1 (nuovo) | p: versione di prima, h: impronta di quella scritta }] }`. Solo se ha scritto qualcosa o c'è un errore.
- Dove: `econfig` (riservata al titolare dalle regole RLS, come le fatture) per le automazioni `soloTitolare`; `config` (la vedono i collaboratori) per le altre. Si tengono 30 giorni. Una riga oltre ~700 000 caratteri lascia fuori le versioni di prima più grandi (quei record non si rimettono).
- **Scritture a mano durante un giro**: `app.js` segna ogni azione a mano (`mano(promessa)` per i clic che non sono `au-`, `segnaMano()` per change/input/submit/drop); mentre ce n'è una in corso e per 2 s dopo, si registra solo quello che l'automazione dichiara suo con `propri(col, id)`. Senza `propri` (oggi solo l'archivio dei Conti) quelle scritture si saltano e la riga dice quante (`aMano`): Annulla non le tocca. Un'automazione non riservata non può mettere nel diario (in `config`) record delle raccolte riservate (`RISERVATE` di `conti/dati.js`).
- Annulla: toglie i record nuovi e rimette la versione di prima; un record che dopo il giro è cambiato (impronta diversa, chiavi ordinate, quindi uguale anche dopo il giro dal cloud) resta com'è. La riga resta con `annullato`, `quanti` ed `esito` `{ fatti, cambiati, persi }`.
- Annullare una riga sola di un giro può lasciare effetti legati (es. carichi in magazzino delle fatture appena lette): la Guida consiglia "Annulla il giro".
- Scarti: `ad-scarti` `{ tipo: 'scarti', ids: { idDubbio: quando } }` in `econfig` o `config`, massimo 3000.

## Agganci (`automazioni-agganci.js`)

| id | area | cosa | annullare |
|---|---|---|---|
| `conti-archivio` | conti | `conti/automatico.js` `esegui`; dubbi = documenti `dubbi`/`nonletto` (cedolini e bilancini paghe in area personale), Apri porta a "Dall'archivio del PC" e apre la revisione (`c-auRivedi`), Scarta = `segnaStato(…,'ignorato')`; niente Conferma (la revisione è nella pagina) | il documento resta `ignorato` ("annullato dal Centro"), così non si rilegge |
| `mag-fatture` | magazzino (solo titolare) | **dalla 1.66.0 in `js/auto-magazzino.js`** (vedi `magazzino.md`): `pulisciSeServe` in `pronta` + `caricaPronte` (solo righe certe); dubbi = `elenco().daFare` con proposta (prodotto e quantità, o crea nuovo), alternative, resi e correzioni di prezzo delle note di credito | le righe caricate dal giro (e le correzioni di prezzo `r>`) vanno fra le "non caricare" (`togli`); annullando una conferma la riga torna da fare |
| `fito-abbina` | magazzino | `abbinaFitoSeServe`; segue prodotti e banca dati | il prodotto torna senza numero e con `nRegAuto`: non si riabbina |
| `razioni` | stalla | `scaricaRazioni`; segue razioni | `autoFino` non è nel diario: lo scarico annullato non torna |
| `paghe-controlli` | personale | `dubbiPaghe()` di `conti/dubbi.js` (doppioni incerti, cedolini in attesa `ca-…`, abbinamenti incerti); `esegui` non salva, conta | conferma/alternativa nel diario |
| `fatture-controlli` | conti | `dubbiFatture()` (segno delle note di credito, righe che non tornano, pagamenti doppi) | conferma/alternativa nel diario |

Dalla 1.63.0 (revisione): una `conferma()` che restituisce `false` (dati cambiati nel frattempo) è un errore, non "Confermato"; `scarta()` gira dentro `cattura` e scrive una riga di diario (motivo `scarta`, campo `dubbio`): annullandola torna quello che lo scarto ha tolto (es. il cedolino in attesa `ca-…`) e l'id esce da `ad-scarti`, così il dubbio ricompare. Conferma, alternativa e scarto usano `cattura(d, true)`: registrano tutto quello che si scrive in quel momento, anche entro i 2 s di un'azione a mano (prima la riga restava vuota e non si annullava).

Facoltativo `apriPagina: { tab, sub }` (dal report del mese, `js/auto-report.js`): nella pagina Automatico la riga dell'automazione ha anche il pulsante Apri.

Dubbi con più scelte (1.63.0): facoltativi `alternative: [{ testo, conferma() }]` (pulsanti accanto a Conferma, azione `au-alt`, funzione `alternativa(id, i)`: va nel diario come una conferma) e `dettagli: [[voce, già salvato, arrivato adesso]]` (tabellina `.au-det` sotto il testo).

Iscritte nei loro file (1.66.0, ognuna con la nota della sua area): `latte-caseificio` e `latte-caseificio-conti` (`auto-latte.js`, `latte.md`), `f24-contributi`, `dipendenti-schede`, `scadenze` (`auto-personale.js`, solo titolare, `conti-banca-paghe.md`), `sialleva-report` e `gasolio-mezzi` (`auto-stalla.js`, `stalla.md`, `mezzi-3d.md`), report del mese (`auto-report.js`, `report.md`), `mag-fatture` spostata in `auto-magazzino.js`.

In `magfatture.js` aggiunte solo `pulisciSeServe()` e `occupato()` (per il contenitore).

## Calo del vigore (`vigore-calo`, 1.97.0, 19/12/2026)

- `js/calo.js` = regole senza rete né DOM (`SOGLIE`, `MATURA`), `js/auto-vigore.js` = scarichi e iscrizione. Scelta di fondo: meglio un avviso in meno che uno falso.
- **Quando avvisa** (`caloDi`): media del campo scesa di almeno 0,15 (o il quinto più debole di 0,20: calo di una zona) e di un quinto, da un valore di almeno 0,45; salto di 0,12 già nella prima data bassa (un calo lento è maturazione); **due date basse di fila**, distanti almeno 3 giorni (provato su 16 terreni a caso della pianura, marzo-novembre 2025, 83 date: le velature non viste dalla maschera abbassano una data sola, le raccolte si vedono tutte, un solo calo di zona prima della maturazione); al massimo 25 giorni di buco e 50 in tutto; non se sta ricrescendo. Medica, prati, loiessa: 15 giorni senza ricrescita (sfalcio non scritto). Poi `doveSceso` guarda i punti nelle tre date: almeno 15% del campo e 0,15 ha, da 70% «tutto il campo».
- **Quando tace**: `spiegato` (Raccolta, Sfalcio, Lavorazione, Semina da 10 giorni prima, Diserbo da 25, liquami, trinciature scritte nel sottotipo, pesate, date delle colture, cambio di coltura; anche attività pianificate), `matura` (da una data per coltura a fine anno, secondo raccolto +25 giorni; senza coltura, o con una coltura non in elenco, niente), colture di primavera solo dopo la semina scritta o dal 1° giugno (`inizio`: prima il verde è di loiessa, cover crop o erbe), `RIPOSO` 15/11-28/2, nuvole oltre 5%, neve (SCL 11), almeno due campi con la stessa coltura scesi altrettanto (`piu` 0,10).
- **Più dispositivi**: raccolta `satellite` sincronizzata: `giro` `{ giorno }` = già fatto oggi da qualcuno, `vg-<campo>` `{ f, u, serie, avviso?, no? }`. Nei record niente ore né dispositivi: due che fanno lo stesso conto scrivono la stessa cosa (`bulkPut` non salva la base: vale l'ultimo che invia, un avviso perso così torna al giro completo dopo). `raccolte: []`: niente nel diario. `satellite` non conta fra i dati dell'utente (`NON_SUOI` in `store.js`). Nel giro automatico al massimo 45 s, il resto al giro dopo; un'immagine guasta si salta (recente: si riprova; dopo 2 giorni si lascia perdere) e dopo due giri con errori la giornata si chiude lo stesso; con «risparmio dati» acceso solo a mano.
- L'avviso si legge dal record (`dubbi()`, id `calo:<campo>:<ultima data buona>`): sparisce da solo se si registra il lavoro, se il campo si riprende o dopo 30 giorni. «Apri» = `showNdvi(id, { data, cfr })`.
- **Notifica sul telefono non fatta**: i tipi ammessi stanno in `_shared/avvisi.js` (`PERMESSI`), usato dalla funzione pubblicata: servirebbe un tipo nuovo lì e ripubblicarla.
- Prove: `prove/vigore.test.mjs` (satellite finto).

## Provato

Vedi il collaudo del 19/11/2026 nel commit: pulsanti Avvia tutto, area, singola, Conferma, Scarta, Annulla, anche da collaboratore; 375 px e tema scuro.

Prove automatiche del motore (27/11/2026): `prove/automazioni.test.mjs`, 79 prove con automazioni finte (diario, annulla, dubbi, a mano, riservate, collaboratore); cosa c'è e cosa manca in `prove.md`.
