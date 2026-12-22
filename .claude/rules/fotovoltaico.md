---
paths:
  - "js/fotovoltaico.js"
  - "js/views/fotovoltaico.js"
  - "prove/fotovoltaico.test.mjs"
---

# Fotovoltaico (1.101.0, 22/12/2026, chiesto da Marco)

- Pagina `fotovoltaico` nella sezione Gestione di Campagna e Stalla, per tutti i membri. I dati entrano **solo** caricando un Excel nell'app: niente dati veri, file o identificativo dell'impianto nel repository. Il collegamento automatico con il portale è stato scartato da Marco.
- Raccolta `fotovoltaico`, un record al mese (`fv-AAAA-MM`): `giorni['01'] = { r, c, s, t, p }` in kWh (immessa in rete, consumata direttamente, non ripartita, totale, parziale).
- `leggiProduzione` cerca da sola il foglio con l'intestazione Data e le colonne di energia, in qualsiasi ordine; il totale si rifà dalle parti (nel file è una formula). Unità diverse dai kWh: errore. Rilegge anche l'Excel esportato dalla pagina.
- `unisciProduzione`: niente doppioni (id fisso per mese, un valore per giorno). La produzione di un giorno può solo crescere: un valore più basso di quello salvato è un file scaricato a metà giornata, resta quello salvato e il riepilogo lo dice. Se serve correggere in giù: "Elimina i dati dell'anno" e ricaricare.
- I giorni senza dati non sono zeri: non si salvano, la pagina li elenca e la media al giorno non li conta.
- L'anno prima si confronta fino allo stesso giorno dell'ultimo dato.
