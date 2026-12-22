---
paths:
  - "js/numeri.js"
  - "js/filtri.js"
  - "prove/filtri.test.mjs"
  - "js/util.js"
  - "js/librerie3d.js"
  - "js/conti/tabelle.js"
  - "js/**/*-parse.js"
  - "prove/numeri.test.mjs"
---

# Codice comune: una sola copia (1.98.3, 22/12/2026, fase 3 del piano di battaglia)

Prima di scrivere una piccola funzione, guardare se c'è già qui.

- **Numeri scritti all'italiana**: solo `leggiNumero` di `js/numeri.js` (prima 22 letture diverse). Un punto solo con tre cifre dopo = migliaia ("1.234" = 1234), salvo che cominci per 0 ("0.500" = 0,5). `{ decimali: true }` per ettari e prezzi per unità ("1.250" = 1,25: `pac.js`, `preventivi.js`); `{ resto: true }` per quello che si scrive a mano ("12 ha"). `N` di `util.js` è un'altra cosa: legge i valori già salvati (lì "1.500" è 1,5).
- I lettori tengono il loro controllo della forma prima di chiamarla: `latte-fattura.js` ("5," non conta fra i valori della riga), `iva-parse.js` ("1,234" all'inglese = 1234).
- Le funzioni Supabase (`supabase/functions/_shared/mercati.js`) hanno ancora la loro lettura: si pubblicano a parte.
- **Arrotondamenti** `r1`-`r4` e `mediana`: `numeri.js`. In `report.js` e `chiedi/strumenti.js` `r2` passa da `N` (valori anche come testo): voluto.
- **Testi, mesi, date**: `util.js` (`minuscolo`, `maiuscolo`, `soloParole`, `compatto`, `soloCifre`, `MESI_*`, `mesePrima`, `dataIntera`, `dataOra`, `due`, `euroDue`, `plural`, `hash`…). `hash` entra negli id salvati: non cambiarla.
- **Pezzi delle pagine dei Conti**: `conti/tabelle.js` (`kpi`, `card`, `nota`, `e0`, `num2`); `cfg`, `salvaCfg`, `letturaOk` in `conti/dati.js`.
- Uguali solo in apparenza, lasciate doppie: `recDi`/`record` e `tutti`/`originali` (prefissi diversi), `setRender`, `adatta` e `sospendi` del 3D (stato del loro file).
- Risultati cambiati rispetto a prima (solo casi in cui prima era sbagliato): "0.500 KG" in una descrizione era 500 kg, ora 0,5; "1.500" scritto a mano come importo di un pagamento, o come testo in un elenco fatture, era 1,5, ora 1500; "1.234.50" ora 1234,50; il meno in coda o le parentesi ("12-", "(12,00)") ora valgono anche nelle caselle scritte a mano, nell'elenco fatture e nei report della stalla; un testo senza numero in "Valuta un terreno" lascia vuoto invece di salvare 0.

## Filtri ed elenchi lunghi: `js/filtri.js` (1.100.2, fase 6 del piano, 22/12/2026, approvata da Marco sulle immagini)

- **Filtri dietro un pulsante sul telefono** (fino a 640 px): `<div class="toolbar ${barraFiltri('x_aperti')}">` con ricerca, `bottoneFiltri('x_aperti', quanti)` e `<div class="fi-piu">` con tendine e chip. Sul computer `.fi-piu` è `display: contents` e si vede tutto. Usati in Fatture, Prodotti, Mandria, Campi, Attività, Magazzino, Note: una barra nuova con più di due filtri va fatta così.
- **Elenchi a pezzi**: `aPezzi(lista, 'campo di UI.f', passo, nome)` dà `vista` e il pulsante `altri`. Mandria 50 capi, Campi 24 per gruppo (sul telefono da 45 a 8 e da 28 a 10 schermate). Si taglia dopo ricerca e filtri. Le tabelle dei Conti hanno il loro taglio in `tabella()`.
- **Pulsanti**: quello che aggiunge è rosso (`action`, predefinito di `newBtn`), gli altri bianchi, quelli che salvano scuri (`primary`). Sul telefono `.btn.sm` e `.btn.xs` sono alti 42 px, chip e `.mini-tabs` 40.
- **Notizie**: niente schede nella pagina, le voci sono solo nel menu (`TOP`, `MENU`, `BNAV`); il titolo in alto è quello della pagina aperta.
