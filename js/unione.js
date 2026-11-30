// Unione dei dati cambiati da due dispositivi senza rete (dalla 1.82.0, usata da push() in js/store.js).
// Prima vinceva l'ultimo salvataggio intero: se il telefono A cambiava la quantità e il telefono B le note dello stesso
// record, chi inviava per ultimo cancellava la modifica dell'altro. Ora si confronta casella per casella con la versione
// di partenza (base, quella che il dispositivo aveva prima di cambiare): si tiene quello che ha cambiato ognuno.
// Se tutti e due hanno cambiato la stessa casella in modo diverso vince questo dispositivo (che invia adesso) e
// il valore dell'altro finisce negli avvisi, così si può rimettere a mano.

// JSON con le chiavi in ordine: il database (jsonb) può restituire le chiavi in un altro ordine
export const stabile = v => JSON.stringify(v === undefined ? null : v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, c) => { o[c] = x[c]; return o; }, {}) : x));
const uguale = (a, b) => stabile(a) === stabile(b);

// base: dati di partenza ({} per un record che non c'era); mio: dati di questo dispositivo; altro: dati ora nel cloud.
// → { data, conflitti: [{ campo, mio, altro }] }  (mio/altro undefined = casella tolta)
export function unisci(base, mio, altro) {
  base = base || {}; mio = mio || {}; altro = altro || {};
  const data = {}, conflitti = [];
  const campi = new Set([...Object.keys(base), ...Object.keys(mio), ...Object.keys(altro)]);
  for (const c of campi) {
    const b = base[c], m = mio[c], a = altro[c];
    const cambioMio = !uguale(m, b), cambioAltro = !uguale(a, b);
    let v;
    if (cambioMio && cambioAltro && !uguale(m, a)) { v = m; conflitti.push({ campo: c, mio: m, altro: a }); }
    else v = cambioMio ? m : a;
    if (v !== undefined) data[c] = v;
  }
  return { data, conflitti };
}

// Decide cosa inviare per un record in coda.
// loc: { data, deleted, base } dalla coda (base: undefined = non si sa, null = il record non c'era o era cancellato);
// rem: riga del cloud { data, deleted } oppure null se non c'è.
// → { data, deleted, avviso: null | { tipo, conflitti } }
//   tipo 'campi'      = stessa casella cambiata da tutti e due (vince questo dispositivo)
//   tipo 'tenuto'     = qui cancellato ma l'altro l'aveva cambiato: il record resta, con i dati dell'altro
//   tipo 'rimesso'    = l'altro l'aveva cancellato ma qui è stato cambiato: il record torna, con i dati di qui
export function decidi(loc, rem) {
  const solo = { data: loc.data, deleted: !!loc.deleted, avviso: null };
  if (loc.base === undefined || !rem) return solo;          // niente base (record nuovo, copia caricata) o niente nel cloud
  const remDati = rem.deleted ? null : (rem.data || {});
  const base = loc.base;
  const cambiatoFuori = base === null ? remDati !== null : (remDati === null || !uguale(remDati, base));
  if (!cambiatoFuori) return solo;                          // nel cloud c'è ancora la versione di partenza: come prima
  if (loc.deleted) {
    if (remDati === null) return solo;                      // cancellato da tutti e due
    return { data: remDati, deleted: false, avviso: { tipo: 'tenuto', conflitti: [] } };
  }
  if (remDati === null) return { data: loc.data, deleted: false, avviso: base === null ? null : { tipo: 'rimesso', conflitti: [] } };
  const u = unisci(base || {}, loc.data, remDati);
  return { data: u.data, deleted: false, avviso: u.conflitti.length ? { tipo: 'campi', conflitti: u.conflitti } : null };
}
