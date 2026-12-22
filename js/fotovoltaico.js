// Produzione del fotovoltaico: lettura dell'Excel giorno per giorno, unione senza doppioni, totali.
// Un record al mese nella raccolta `fotovoltaico`, id `fv-AAAA-MM`: { anno, mese, giorni: { '01': { r, c, s, t, p } }, file, caricato }
// r = immessa in rete, c = consumata direttamente, s = non ripartita, t = totale (sempre presente), p = 1 se la giornata è parziale. Tutto in kWh.
import { S } from './state.js';
import { minuscolo, okD, today, addDays, has } from './util.js';
import { leggiNumero, r2 } from './numeri.js';
import { serialeAData } from './conti/xlsx.js';

export const idMese = (anno, mese) => `fv-${anno}-${String(mese).padStart(2, '0')}`;
const MASSIMO = 50000;   // kWh in un giorno: oltre è un file con un'altra unità di misura

// la prima che va bene vince. L'energia comprata ("Prelevata dalla rete") e i consumi totali non sono produzione: colonne ignorate
const COLONNE = [
  ['data', /^(data|giorno)\b/], ['nota', /^nota/], [null, /%|prelev|acquist|\bdalla rete\b/], ['s', /non ripartit/], ['c', /consumat\w* dirett|autoconsum/], ['r', /immess|(nella|alla|verso la) rete\b/], ['t', /produzione|prodott|^totale/],
];

function giornoDi(v) {
  if (typeof v === 'number') return serialeAData(v);
  const t = String(v ?? '').trim(); let m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t))) return esiste(m[1], m[2], m[3]);
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t))) return esiste(m[3], m[2], m[1]);
  return null;
}
function esiste(a, m, g) {
  const s = `${a}-${String(m).padStart(2, '0')}-${String(g).padStart(2, '0')}`, d = new Date(s + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : null;
}
const valore = v => { if (!has(v)) return null; const n = typeof v === 'number' ? v : leggiNumero(v); return n !== null && isFinite(n) ? n : NaN; };

/** Legge i fogli dati da leggiXlsx: trova da sola il foglio con una riga di intestazione "Data" e almeno una colonna di energia. */
export function leggiProduzione(fogli) {
  const tutto = { giorni: new Map(), senza: 0, scartate: 0 }; let trovato = false;
  fogli: for (const celle of Object.values(fogli || {})) {
    const righe = new Map();
    for (const [k, v] of Object.entries(celle)) { const m = /^([A-Z]+)(\d+)$/.exec(k); if (!m) continue; const n = +m[2]; if (!righe.has(n)) righe.set(n, {}); righe.get(n)[m[1]] = v; }
    const numeri = [...righe.keys()].sort((a, b) => a - b);
    for (const n of numeri.slice(0, 30)) {
      const col = {};
      for (const [lettera, v] of Object.entries(righe.get(n))) {
        if (typeof v !== 'string') continue;
        const nome = minuscolo(v).trim(), c = COLONNE.find(([k, re]) => !col[k] && re.test(nome)); if (!c || !c[0]) continue;
        if (c[0] !== 'data' && /\(?\b(mwh|wh)\b\)?/.test(nome)) throw new Error('I valori devono essere in kWh: nel file la colonna "' + v + '" ha un\'altra unità.');
        col[c[0]] = lettera;
      }
      if (!col.data || !(col.t || (col.c && col.r))) continue;   // con una parte sola la produzione non si sa
      leggiRighe(numeri.filter(x => x > n).map(x => righe.get(x)), col, tutto); trovato = true;
      continue fogli;   // un foglio per anno: si leggono tutti
    }
  }
  if (!trovato) throw new Error('Non trovo la produzione giorno per giorno: serve un foglio con la colonna Data e i kWh prodotti (oppure consumati direttamente e immessi in rete).');
  if (!tutto.giorni.size) throw new Error('Nel file non ci sono giorni con la produzione.');
  return tutto;
}
function leggiRighe(righe, col, tutto) {
  const { giorni } = tutto; let senza = 0, scartate = 0;
  for (const r of righe) {
    if (!has(r[col.data])) continue;
    const g = giornoDi(r[col.data]);
    if (!g) { if (!/^totale/.test(minuscolo(r[col.data]))) scartate++; continue; }
    const v = {}; let sbagliata = g > today();
    for (const k of ['r', 'c', 's', 't']) { const x = col[k] ? valore(r[col[k]]) : null; if (x === null) continue; if (!(x >= 0 && x <= MASSIMO)) sbagliata = true; else v[k] = r2(x); }
    if (sbagliata) { scartate++; continue; }
    const parti = ['r', 'c', 's'].filter(k => k in v);
    // il totale scritto può essere una formula non calcolata (0): vale la somma delle parti se è più alta
    if (parti.length) v.t = Math.max(v.t || 0, r2(parti.reduce((t, k) => t + v[k], 0)));
    if (!col.c && 'r' in v) v.c = r2(v.t - v.r - (v.s || 0)); else if (!col.r && 'c' in v) v.r = r2(v.t - v.c - (v.s || 0));   // manca una colonna: è la differenza
    if (!('t' in v)) { senza++; continue; }
    if (!parti.length && !v.t && col.nota && /nessun dato/.test(minuscolo(r[col.nota]))) { senza++; continue; }
    if (col.nota && /parzial/.test(minuscolo(r[col.nota]))) v.p = 1;
    const gia = giorni.get(g); if (!gia || v.t >= gia.t) giorni.set(g, v);
  }
  tutto.senza += senza; tutto.scartate += scartate;
}

const divisa = v => 'r' in v || 'c' in v;
const stessi = (a, b) => (divisa(a) && !divisa(b) && Math.abs(a.t - b.t) <= a.t * 0.005) || /* il file ha solo il totale: resta la divisione salvata */ ['r', 'c', 's', 't', 'p'].every(k => (a[k] ?? null) === (b[k] ?? null));
/** Confronta i giorni letti con quelli già salvati. La produzione di un giorno può solo crescere: se il file ha un valore più
 *  basso (scaricato a metà giornata) resta quello salvato. Dà i record da scrivere, solo per i mesi che cambiano. */
export function unisciProduzione(letti, salvati = S.fotovoltaico) {
  const esito = { nuovi: 0, aggiornati: 0, uguali: 0, tenuti: 0, mesi: [] }, mesi = new Map();
  for (const [g, v] of [...letti].sort((a, b) => a[0].localeCompare(b[0]))) {
    const id = idMese(g.slice(0, 4), g.slice(5, 7)), gg = g.slice(8);
    if (!mesi.has(id)) { const c = salvati.find(x => x.id === id); mesi.set(id, { id, anno: +g.slice(0, 4), mese: +g.slice(5, 7), giorni: Object.assign({}, c && c.giorni), cambia: false }); }
    const m = mesi.get(id), gia = m.giorni[gg];
    if (!gia) esito.nuovi++; else if (stessi(gia, v)) { esito.uguali++; continue; } else if (v.t < gia.t) { esito.tenuti++; continue; } else esito.aggiornati++;
    m.giorni[gg] = v; m.cambia = true;
  }
  esito.mesi = [...mesi.values()].filter(m => m.cambia).map(({ cambia, ...m }) => m);
  return esito;
}

/** Tutti i giorni salvati, in ordine: [{ data, r, c, s, t, p }]. */
export function giorniProduzione(salvati = S.fotovoltaico) {
  return salvati.flatMap(m => Object.entries(m.giorni || {}).map(([g, v]) => Object.assign({ data: m.id.slice(3) + '-' + g }, v))).filter(x => okD(x.data)).sort((a, b) => a.data.localeCompare(b.data));
}
export function totali(giorni) {
  const t = { n: giorni.length, r: 0, c: 0, s: 0, t: 0 };
  for (const g of giorni) { t.r += g.r || 0; t.c += g.c || 0; t.s += g.s || 0; t.t += g.t || 0; }
  for (const k of ['r', 'c', 's', 't']) t[k] = r2(t[k]);
  return t;
}
/** Giorni senza dati fra il primo e l'ultimo salvati. */
export function giorniMancanti(giorni) {
  if (giorni.length < 2) return [];
  const ci = new Set(giorni.map(g => g.data)), fuori = [], fine = giorni[giorni.length - 1].data;
  for (let d = giorni[0].data; d < fine; d = addDays(d, 1)) if (!ci.has(d)) fuori.push(d);
  return fuori;
}
