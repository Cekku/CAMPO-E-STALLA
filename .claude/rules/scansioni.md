---
paths:
  - "js/scansioni.js"
  - "js/views/scansioni.js"
  - "js/pdf-foto.js"
  - "strumenti/archivio/scansioni.py"
  - "prove/scansioni.test.mjs"
  - "prove/prova_scansioni.py"
---

# Scansioni dal telefono (1.112.0, 31/12/2026)

Chiesto da Marco: "un pulsante sull'app del telefono che in automatico faccio una scansione a un documento […] lo rinomina e sposta in automatico sul pc e quindi sull'app". Lettura, cartella, nome (ed eventuale passaggio a Claude) sono del lettore (`archivio.py`, `smista.py`): qui solo scansione, trasporto e risposta di Marco.

- **Giro** (`js/scansioni.js`, record `econfig` `scn-<id>`, stati in testa al file): telefono → bucket `allegati` in `conti/scan-<id>` (solo titolare, serve lo schema 6) → l'app aperta sul PC → `POST /scansione` → Download → `/smista/cerca` → proposta riportata nel record → `/smista/sposta`. Il ponte non ha accesso a Supabase: **serve Cecutti Hub aperto sul PC** (basta il programma nascosto vicino all'orologio).
- **Da sole** vanno in archivio solo le proposte `sicuro`, appena arrivate; dopo un Annulla si aspetta la conferma. I file scaricati restano invece solo al clic (decisione del 29/12). I moduli "sicuri" di `smista.py` sono documenti digitali, quindi quasi tutte le scansioni chiedono la conferma.
- La copia online e quella del dispositivo si cancellano solo quando il file è al suo posto sul PC. Dopo tre ricerche senza proposta (per esempio un `riservato`) lo stato è `aparte`: il file resta in Download.
- `scansioni.py`: nome `Scansione <id>.pdf` **senza data** (la lettura la prenderebbe per quella del documento) e data del file 2 minuti indietro (`_finito` salta i file toccati da meno di un minuto). La stessa scansione consegnata due volte resta una.
- `scansioni-cartelle` in `econfig`: cartelle vere dell'archivio, per sceglierle dal telefono.
- **Scanner**: `@capacitor-mlkit/document-scanner` 8.2.2 (Capacitor 8; la 9 vuole Capacitor 9), nell'APK dalla 1.112.0. Dove manca (sito, APK vecchio) una foto per pagina e `pdf-foto.js` fa il PDF.
- **Invio che non parte (1.115.0)**: alla prima prova vera (31/12/2026) la scansione restava "parte appena c'è rete" con la rete presente. Quel testo copriva ogni causa: errore di `upload` solo in console, `schemaVersion()` che su un errore di rete valeva 1 o null, un file rifiutato in testa alla coda che fermava gli altri, nessun nuovo tentativo fino al giro della mezz'ora. Ora `allegati.motivo(id)` tiene l'errore, `perche()` lo traduce nel campo `errore`, `riprovaPoi()` ripete (15 s, 1, 3, 10 minuti; subito a rete tornata o app riaperta) e c'è "Riprova ora". Le scansioni passano prima degli altri file; un file rifiutato si rimanda dopo 10 minuti; ogni richiesta ha un tempo massimo. Controllato dal PC: lo spazio `allegati` esiste e lo schema è 7. Causa vera, detta da Marco: sul telefono non era entrato con il suo account (`sync.user` nullo; l'azienda collegata resta e la pagina Scansioni si apre lo stesso). Sul PC invece la scansione aspettava la fine della sincronizzazione, che durante la rilettura dell'archivio ricomincia a ogni documento salvato, e il giro del Centro automatico: dalla 1.115.3 bastano dati sincronizzati da meno di 2 minuti e il ritiro parte da `onSync`. Sul telefono il motivo lo dice e dopo l'accesso parte da sola (`onSync`).
- **Un tocco al posto di una correzione (1.117.0, chiesto da Marco il 31/12/2026)**: con le scansioni il limite è la qualità dell'immagine, quindi si chiede a Marco quello che sa già.
  - *Tipo* (`TIPI`, campo `genere` del record; `tipo` del record vale già 'scansione'): finestra dopo lo scatto, la scansione è già salvata e parte lo stesso. Va al PC con `/scansione` (`tipo`) o, se scelto dopo, con `/scansione/tipo` (ponte `VERSIONE` 10) seguito da `/smista/cerca`. `generePC` = quello detto al PC; la proposta nuova è pronta quando `p.tipo` è uguale (al massimo 3 ricerche). Il tipo da solo non rende mai sicura una proposta.
  - *Quattro cartelle*: `[cartella, ...altre]`. Una proposta rifatta dal PC aggiorna quella già mostrata (`base` = com'era quella del PC), senza spostare niente da sola.
  - *Originale*: `p.simile` con `originale: true` e `impronta`. In Download: cartella e nome vengono dalla proposta dell'originale, "Archivia l'originale" sposta lui e mette la scansione in `/smista/salta`; l'annulla fa il contrario. Già in archivio: si salta solo la scansione. Nessun file si cancella.
  - *Anno* (1.117.2): `anno_letto: false` nella proposta = la cartella ha l'anno di arrivo; la scheda chiede l'anno (ultimi 4) e senza il tocco non si conferma. `conAnno` cambia il pezzo /20xx/.
  - Timbri di protocollo e firme stanno solo sulla scansione: lo scambio con l'originale non è mai automatico.
  - Misura sul PC (100 scansioni vere, senza tipo → con il tipo): cartella giusta alla prima 49 → 52, fra le quattro 67 → 70. Il tipo aiuta poco e lo si è misurato quasi solo sul Personale.
