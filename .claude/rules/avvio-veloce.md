---
paths:
  - "js/avvio-veloce.js"
  - "js/store.js"
  - "strumenti/prove/avvio-veloce.mjs"
---

# Apertura veloce (1.100.1, fase 4 del piano, in prova)

- **Interruttore per dispositivo**, spento per tutti: `ces.avvioVeloce` (La mia azienda → App sul telefono, solo titolare). Spento = lettura unica come prima. Sul sito vero perché l'archivio del browser è legato all'indirizzo: solo lì si prova con i dati veri.
- `initStore` (`store.js`) legge in **una sola transazione** (stessa fotografia dell'archivio) coda, `lastSync`, azienda e le raccolte non riservate, mostra la pagina, poi legge `COLS_DOPO` (`state.js`, uguale a `RISERVATE` di `conti/dati.js`: lo controlla `prove/avvio-veloce.test.mjs`).
- Fra le due letture `UI.parziale` = true. **In quel momento niente scritture e niente sincronizzazione**: `put`, `remove`, `bulkPut`, `scriviInsieme`, `exportAll` aspettano `store.tutto`; `initCloud`, Centro automatico e avvisi partono dopo. Il pericolo è un'automazione che crede vuoti i Conti e registra due volte.
- `cancello()` ferma pulsanti, caselle e moduli (non la navigazione) e li ripete quando i dati sono completi. Pagine mostrabili subito: `PRIME` e `PRIME_STALLA`; le altre dicono "Carico i dati…".
- **Una pagina di quell'elenco non deve leggere fatture, bilanci, econfig, paghe, pagamenti** senza guardare `UI.parziale` (agenda, dubbi e riquadro del report lo fanno).
- Lettura non riuscita: `ces.avvioVeloce` = `guasto`, ricarica e apertura di sempre; il guasto va nel registro degli errori.
- Prove: `strumenti/prove/avvio-veloce.mjs` (Playwright, Supabase finto in memoria: lettura tenuta ferma, doppioni a confronto con l'apertura di sempre, due dispositivi senza rete, guasto) e `giro-pagine.mjs --azienda --veloce`. Misure del 22/12/2026 con l'azienda finta: prima pagina 1,5 → 0,45 s sul computer, 3,4 → 1,1 s sul telefono simulato.
- File vecchi e nuovi insieme durante una pubblicazione: con il service worker l'app si apre dalla copia di una sola versione, scaricata con `no-cache`; può capitare solo a chi apre il sito senza copia (prima apertura) nei 10 minuti della copia di GitHub Pages.
