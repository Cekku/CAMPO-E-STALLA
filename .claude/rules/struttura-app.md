---
paths:
  - "js/app.js"
  - "js/app/**"
  - "js/forms.js"
  - "js/moduli/**"
  - "js/map.js"
  - "js/mappa/**"
  - "prove/pulsanti.test.mjs"
  - "strumenti/prove/confronto-pulsanti.mjs"
---

# Struttura di app.js (1.102.0, fase 7 del piano di battaglia)

`js/app.js` faceva tutto (860 righe). Ora è solo l'avvio; il codice è stato **spostato così com'era** in `js/app/`. Le note più vecchie dicono ancora "`app.js`" per cose che stanno qui:

| File di `js/app/` | Cosa c'è |
|---|---|
| `menu.js` | `MENU`, `TOP`, `BNAV`, cassetto, menu in alto, barra in basso, `pagineChat` |
| `pagine.js` | `VIEWS`, `TITLES`, `YEARLY` (seguono l'annata), `TAB_OF` |
| `disegno.js` | `render`, `schedule`, `bus.render`, attesa mentre si scrive, `mostraSync`, `barre`, tabelle larghe |
| `stato-barra.js` | pulsanti della sincronizzazione e del Centro automatico |
| `naviga.js` | `setTab`, `openDetail`, `goBack`, `drawer`, `saveUI` |
| `clic.js` | il clic: trova l'azione di un `data-act`; `PREFISSI` delle pagine (`c-`, `ar-`, `fv-`…) |
| `azioni-pagine.js`, `azioni-registro.js`, `azioni-mappa.js`, `azioni-azienda.js` | le azioni con un nome loro, una riga ciascuna |
| `caselle.js` | `change`, `input`, `drop`, `keydown` |
| `moduli.js` | `submit` (`data-form-act`) |
| `registra.js`, `cerca.js`, `esporta.js` | foglio Registra, ricerca, CSV e registri |
| `errori-azioni.js` | `nonRiuscita`, `fileNonValido`, `traduci`, `attesa` |
| `aggiornamenti.js` | service worker, "Cerca aggiornamenti", "Aggiorna ora" |

- In `app.js` restano avvisi della dashboard, `onSync`, `boot`, `setNaviga`. `store.js` e `avvio-veloce.js` non sono stati toccati (apertura veloce in prova).
- **Niente giri fra i file**: `naviga` → `disegno` → `menu`, `pagine`, `stato-barra`; le azioni usano tutti, nessuno usa le azioni (tranne `clic.js`, e `caselle.js` per `restore`).
- **Pagina nuova**: `VIEWS` e `TITLES` in `pagine.js`, voce in `MENU` (e `TOP`, `BNAV`) in `menu.js`, file in `SHELL`, scheda nella Guida.
- **Pulsante nuovo**: una riga in `azioni-*.js`, o il prefisso della pagina in `PREFISSI`. Con `await` dentro va scritto `attesa(async …)`: senza, un errore dopo l'attesa non mostrerebbe il messaggio. `prove/pulsanti.test.mjs` ferma i pulsanti senza azione.
- **Spostare codice senza cambiare niente**: `git worktree add /tmp/prima origin/main`, poi `node strumenti/prove/confronto-pulsanti.mjs /tmp/prima .` (e `--telefono`; `--parte=1/4` … `4/4` in quattro processi). Gli stessi gesti su due copie: pagine, pulsanti veri, ogni azione del codice, caselle, moduli, tasti.
- **Intrecci sciolti nella 1.103.0** (Conti, più mezzi e magazzino): nessun file ne richiama un altro che a giro richiama lui. Lo controlla `prove/intrecci.test.mjs`, che vieta anche a `js/conti/` di richiamare le pagine `js/views/`. Se si ferma: il pezzo usato da tutti e due va in un file suo, più in basso.

## I file più grandi, divisi

Stesso metodo: codice spostato com'era. Il file di prima resta come **porta unica** (riesporta i nomi): chi importa non cambia, e le note più vecchie che lo nominano valgono ancora.

- **`js/forms.js`** (1.104.0) → `openEdit` e l'elenco `SPEC`; le definizioni dei moduli sono in `js/moduli/`: `campi.js` (campi, suolo), `attivita.js` (operazioni, carichi, con meteo, orari, etichetta), `magazzino.js` (prodotti, movimenti), `mezzi.js` (mezzi, manutenzioni, operatori, strutture), `stalla.js` (silos, capi, eventi, latte, razioni), `note.js`, `coltura.js` (coltura per annata, più campi insieme), `aiuti.js` (elenchi a scelta). Un modulo nuovo: la definizione nel file della sua area e una voce in `SPEC`.
- **`js/map.js`** (1.105.0) → `buildMap`, `showMap`, pannelli (livelli, ricerca del luogo, aggiungi). In `js/mappa/`: `stato.js`, `strati.js` (sfondi, catasto a immagini), `rotella.js`, `colori.js` (colore dei campi, legenda), `campi.js` (disegno, campo scelto, scheda, più campi, `endMode`), `disegno.js` (nuovo confine, modifica, divisione), `particella.js` (catasto toccato o cercato), `vigore.js` (NDVI), `punto.js` (punto della nota), `importa.js` (file dei confini, `fitAll`). Le variabili in comune (`map`, `mode`, `selected`, `multi`…) stanno nell'oggetto `MP` di `stato.js`: un file non può riassegnare la variabile di un altro, quindi si scrive `MP.mode = …`. Una parte non richiama mai `map.js`.
- **`js/conti/paghe.js`** (1.106.0) → solo porta unica. `paghe-base.js` (mesi, tipi di pagamento, nomi, quando due movimenti sono lo stesso) → `paghe-calcolo.js` (dovuto, abbinamento, prestiti, versamenti, controlli; uno solo perché condividono la memoria dei calcoli) → `paghe-cedolini.js` (salvataggio), `paghe-movimenti.js` (CSV, Excel, contabili, nomi), `paghe-doppi.js` (persone da unire, doppioni). Una parte non richiama mai `paghe.js`.
