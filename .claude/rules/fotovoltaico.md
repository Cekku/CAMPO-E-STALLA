---
paths:
  - "js/fotovoltaico.js"
  - "js/views/fotovoltaico.js"
  - "prove/fotovoltaico.test.mjs"
---

# Fotovoltaico (1.101.0, 22/12/2026, chiesto da Marco)

- Pagina `fotovoltaico` nella sezione Gestione di Campagna e Stalla, per tutti i membri. I dati entrano **solo** caricando un Excel nell'app: niente dati veri, file o identificativo dell'impianto nel repository. Il collegamento automatico con il portale è stato scartato da Marco.
- Raccolta `fotovoltaico`, un record al mese (`fv-AAAA-MM`): `giorni['01'] = { r, c, s, t, p }` in kWh (immessa in rete, consumata direttamente, non ripartita, totale, parziale).
- `leggiProduzione` cerca da sola il foglio con l'intestazione Data e le colonne di energia, in qualsiasi ordine e su tutti i fogli; il totale è il più alto fra quello scritto e la somma delle parti (nel file può essere una formula non calcolata). Energia prelevata dalla rete e consumi totali si ignorano. Unità diverse dai kWh: errore. Rilegge anche l'Excel esportato dalla pagina.
- `unisciProduzione`: niente doppioni (id fisso per mese, un valore per giorno). La produzione di un giorno può solo crescere: un valore più basso di quello salvato è un file scaricato a metà giornata, resta quello salvato e il riepilogo lo dice. Se serve correggere in giù: "Elimina i dati dell'anno" e ricaricare.
- I giorni senza dati non sono zeri: non si salvano, la pagina li elenca e la media al giorno non li conta.
- L'anno prima si confronta fino allo stesso giorno dell'ultimo dato.
- Limite noto: due dispositivi senza rete che caricano giorni diversi dello stesso mese (`giorni` è una casella sola per `unione.js`): vince l'ultimo, basta ricaricare il file.
