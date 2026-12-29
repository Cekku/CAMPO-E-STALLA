# Manuale PDF di Cecutti Hub

Chiesto da Marco il 29/12/2026: un PDF con tutte le funzioni, i lavori automatici e l'infrastruttura, aggiornato da solo a ogni modifica.

- **Rifarlo a mano**: `node strumenti/manuale/genera.mjs` (Node e Chrome o Edge, niente da installare) → `manuale/Cecutti-Hub-manuale.pdf`; con `--out file.pdf` altrove. La cartella `manuale/` non va in git.
- **Da solo**: a ogni pubblicazione lo rifà `.github/workflows/pubblica.yml` e lo mette sul sito (`manuale/Cecutti-Hub-manuale.pdf`); si scarica dalla pagina Guida dell'app.

## Che cosa si aggiorna da solo e che cosa no

| Parte | Da dove viene |
|---|---|
| Tutte le funzioni, pagina per pagina | `js/guida.js` |
| Centro automatico | i `registra({…})` nel codice (nome, area, descr) |
| Tutte le automazioni | `AUTOMAZIONI.md` (prime tre colonne; le parentesi con nomi di file si tolgono; una riga con "al gg/mm/aaaa" passato sparisce) |
| Ultime modifiche | messaggi dei commit che cominciano con la versione (`1.2.3: …`): scriverli in modo che li capisca Marco |
| Numeri, versione, data | dal codice |
| Tutto il resto | **a mano** in `testi.md` (e lo schema in `schema.svg`) |

`prove/manuale.test.mjs` (dentro `npm test`) ferma il commit se una parte nuova non è descritta. **Non può accorgersi di un comportamento cambiato** in una parte già descritta: quello si corregge in `testi.md` insieme alla modifica.

File: `contenuto.mjs` (raccoglie i pezzi, Markdown → HTML, `mancanze()`), `genera.mjs` (due stampe con Chrome: la prima serve per i numeri di pagina dell'indice), `stile.css`.

Il repository è pubblico: niente dati veri, nomi o chiavi nei testi.
