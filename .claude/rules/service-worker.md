---
paths:
  - "sw.js"
  - "js/version.js"
  - "js/app/aggiornamenti.js"
  - ".githooks/controlla-versione.py"
---

# Service worker e arrivo delle versioni nuove

- **Service worker** (`sw.js`, dalla 1.76.0, chiesto da Marco il 25/11/2026 "più veloce"): i file dell'app si danno dalla copia `ces-<versione>` (prima "prima la rete" con `no-cache` su ~150 file a ogni apertura: con poco segnale l'app restava ferma). Install senza `skipWaiting` (copia con `cache: 'no-cache'`, i file uguali rispondono 304); la pagina (`boot()` in `app.js`) mette il service worker nuovo all'apertura se era già in attesa, tornando all'app dopo 10 minuti senza fogli aperti né cursore in una casella (`libera()`), o con "Aggiorna ora" (`showUpdate`); `reg.update()` ogni ora e al ritorno sull'app (al massimo ogni 30 minuti); a `controllerchange` (anche messo da un'altra scheda) la ricarica aspetta che il foglio aperto si chiuda; niente ricarica alla prima installazione. "Prima la rete" restano, nella cache `ces-runtime`: `data/fitosanitari.json` e le letture con `fetch` (`destination` vuota) con `cache: 'no-cache'`; pagine, moduli, CSS e caratteri mai, anche se ricaricando il browser li chiede `no-cache`. Librerie e modelli fuori da `SHELL` (`vendor/tesseract`, `vendor/three`, `vendor/shpjs`, caratteri di pdf.js, `modelli/*.glb`) in `LIB_CACHE` (`ces-librerie-1`), che resta fra le versioni: **cambiarne il nome quando si aggiorna una di quelle librerie**. Caratteri in `fonts/` (Newsreader, IBM Plex Sans/Mono, latin e latin-ext, licenza OFL in `fonts/OFL-*.txt`; prima da Google Fonts, che bloccava il disegno della pagina finché la rete non rispondeva). Misurato in locale: pagina pronta in 78 ms dalla copia contro 340 ms senza.
- Dopo un rilascio la versione nuova si scarica da sola e si mette alla prossima apertura dell'app, oppure subito con "Aggiorna ora" (dalla 1.76.0; prima Ctrl+Shift+R o chiudere e riaprire).  Dalla 1.88.1 anche "Cerca aggiornamenti" in La mia azienda → App sul telefono (`cercaAggiornamenti` in `app.js`: `reg.update()`, poi "Aggiorna ora" con `showUpdate`; nel programma per il PC rimanda al menu dell'icona).
- Service worker nelle prove sul PC: su `http://localhost`/`127.0.0.1` si registra solo con `localStorage` `ces.prova.sw` = `1`. Finite le prove togliere la chiave e ricaricare: senza la chiave la pagina annulla da sola la registrazione e cancella le cache `ces-1.*` e `ces-librerie-*` (altrimenti le prove dopo vedrebbero i file vecchi della copia).
