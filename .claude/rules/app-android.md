---
paths:
  - "app-android/**"
  - "js/nativo.js"
  - ".github/workflows/apk.yml"
---

# App Android

- **App Android** (`app-android/`, Capacitor): dalla 1.70.0 l'app apre il sito (`server.url` in `capacitor.config.json`, `offline.html` se manca la rete alla prima apertura) e usa il service worker anche lei (`app.js`: niente SW solo se `nativa` su `localhost`), quindi le pagine si aggiornano da sole. L'avviso "C'è l'app nuova" (`controllaAggiornamento` in `nativo.js`) confronta la Release con la versione dell'APK (`App.getInfo`). Passando da un APK con le pagine dentro (fino alla 1.69.0, origine `https://localhost`) alla 1.70.0 cambia l'origine: IndexedDB, accesso e `ces.*` restano nella vecchia, si rifà l'accesso. **Ogni modifica in `app-android/` va con un cambio di versione**, altrimenti l'APK sostituisce quello della stessa Release e nessuno riceve l'avviso. L'APK lo crea GitHub Actions (`.github/workflows/apk.yml`: da solo a ogni push che tocca `app-android/`, oppure `gh workflow run apk.yml -f note="..."`), che lo firma con i segreti `APK_CHIAVE`/`APK_PASSWORD` e lo mette nella Release `v<versione>` (se c'è già, sostituisce il file). Copia della chiave in `Desktop\chiave-android` (fuori dal repository). La chiave vecchia si è persa: dal 23/11/2026 (1.69.0) chiave nuova, chi aveva la 1.25.0 deve disinstallare prima. Prima della 1.70.0 l'APK conteneva le pagine e restava indietro (la 1.25.0 chiedeva `join_code` e dalla 1.26.0 non trovava più l'azienda). Provato da Marco sul suo telefono il 23/11/2026: l'app 1.70.0 si apre e trova l'azienda. Basato sul codice di Capacitor 8.5.3 (`Bridge.java`: bridge con `addDocumentStartJavaScript` sull'origine del sito, richieste del service worker passate al server locale).
- **Link "Scarica l'app Android" in `README.md`**: punta alla Release precisa che ha dentro l'APK (`releases/download/v1.87.0/…`), mai a `releases/latest/download/…`: dalla 1.88.0 ogni versione ha una Release con il solo programma per il PC, quindi `latest` dava 404 (segnalato da Marco il 28/12/2026). Quando esce un APK nuovo, aggiornare versione nel link e nel testo sotto; finché non si fa, il link vecchio funziona lo stesso.
