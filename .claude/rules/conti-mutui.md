---
paths:
  - "js/conti/mutui.js"
  - "js/conti/mutui-doc.js"
  - "js/views/conti-mutui.js"
  - "prove/mutui.test.mjs"
---

# Conti: mutui e finanziamenti (1.110.0, 31/12/2026, chiesto da Marco)

- Pagina Conti → `mutui` (gruppo Patrimonio del Bilancio, voce in `MENU`), solo titolare. Azioni `c-mt…`. Elenco con debito residuo, prossima rata e 12 mesi; rate anno per anno; scheda di un mutuo con tutte le rate. Tabelle `mtlista`, `mtanni`, `mtrate`.
- **Lettori** (`mutui-doc.js`, puri, sul testo): piano CrediFriuli, piano Banca 360 (home banking), certificazione degli interessi, rate in un prospetto del conto. Una banca nuova = un lettore nuovo in `leggiPiano`.
- **Scansioni CrediFriuli**: una riga è sicura solo se residuo + estinto = importo del mutuo. Le date si ricavano dal numero di rate e dall'ultima scadenza; una cifra sbagliata si corregge se torna con la quota capitale; il resto si ricostruisce dalle righe vicine ed è `stimata` ("circa" nella tabella). Sotto metà delle righe sicure non si legge niente.
- **Automazione `mutui`** (`auto-personale.js`, lettura in `leggiMutui` di `personale-auto.js`): tipi del catalogo in `TIPI_MUTUI`. "Finanziamento" serve: l'archivio chiama così anche i piani scansionati e i prospetti di CrediFriuli. Per far rileggere tutto: aumentare `LETTORE_MUTUI`. A mano: Carica documenti (`tipo: 'mutuo'`), solo PDF con testo; le scansioni passano dall'archivio, che ha già la lettura ottica.
- Record in `econfig`: `mt-<impronta>` (documento) e `mn-<chiave>` (nome scelto, data di estinzione). Chiave = numero senza filiale e zeri (`chiaveMutuo`).
- **Pagata**: lo dice il piano (Banca 360) o c'è l'addebito (`movimentiBanca` o prospetto, stesso mese). Se la data è passata senza prova conta lo stesso nel debito residuo e la scheda lo scrive.
- Scadenziario: con il piano le rate vengono da lì (`rateFra`) e `dubbiRate` non chiede più conferma per quel numero. `rataMutuo` legge anche "ADDEBITO RATA MUTUO *filiale/numero/rata SCAD.: CAP.: INT.:".
- Il tasso variabile non si ricalcola: valgono gli importi dell'ultimo piano letto.
