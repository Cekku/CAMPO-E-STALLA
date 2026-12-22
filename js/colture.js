// Colture per annata su più campi (1.91.0, dal giro su xFarm del 14/12/2026): copia delle colture da un anno ad altri e
// modifica di più colture cambiando solo le voci scelte. Solo calcoli: le finestre sono in views/colture-piano.js.
import { yearOf } from './util.js';
import { colturaOf, pluriDi, finePluri, rotazione, campoHa } from './domain.js';

export const copreOggi = r => { const o = new Date().getFullYear(); return !!r && (+r.anno === o || (!!r.pluri && +r.anno < o && finePluri(r) >= o)); };
// la coltura "di adesso" del campo (c.coltura) dopo un salvataggio: la riga di quest'anno o la pluriennale che lo copre;
// vuota se non c'è più niente e la riga cambiata o tolta copriva quest'anno
export function allinea(upd, prima) {
  const o = new Date().getFullYear(); const e = upd.colture.find(x => +x.anno === o) || pluriDi(upd, o);
  if (e) { upd.coltura = e.coltura; upd.varieta = e.varieta || ''; }
  else if (copreOggi(prima)) { upd.coltura = ''; upd.varieta = ''; }
  return upd;
}
export const ordina = l => l.sort((p, q) => q.anno - p.anno);
const righe = c => (Array.isArray(c.colture) ? c.colture : []);

// Dati che valgono anche l'anno dopo. Non si copiano le date (semina, impianto) e quello che arriva dai file della PAC
const COPIA = ['varieta', 'resa', 'resaUnita', 'periodo', 'lotta', 'ogm', 'destinazione', 'qualita', 'uso'];
const COPIA2 = ['coltura', 'varieta', 'resa', 'destinazione', 'uso'];
const prendi = (r, ks) => { const o = {}; ks.forEach(k => { if (r[k] !== undefined && r[k] !== null && r[k] !== '') o[k] = r[k]; }); return o; };
export const stessa = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/** Una casella campo × anno di arrivo.
 *  stato: 'bloccata' = c'è una pluriennale (si cambia solo dal campo), 'occupata' = c'è già una coltura, 'nuova' = vuota.
 *  proposta = coltura dell'anno di partenza ('' se non c'è, o se è una pluriennale: quella continua da sola).
 *  Per l'anno in corso colturaOf ripiega sulla coltura "di adesso" del campo (c.coltura) anche senza riga dell'annata:
 *  la casella resta 'nuova' (a gennaio sarebbero tutte occupate) ma si propone quella, che può essere l'unico dato */
export function casella(c, da, anno) {
  const o = colturaOf(c, da), a = colturaOf(c, anno), scritta = righe(c).some(x => +x.anno === +anno && x.coltura);
  const proposta = o && !o.pluri ? o.coltura || '' : '', adesso = a && !a.pluri && !scritta ? a.coltura || '' : '';
  return { anno: +anno, stato: a && a.pluri ? 'bloccata' : scritta ? 'occupata' : 'nuova', attuale: a ? a.coltura || '' : '', proposta: proposta && adesso ? adesso : proposta };
}

/** Riga della nuova annata. Con la stessa coltura si portano dietro varietà, resa, destinazione…; con un'altra solo il nome */
export function rigaCopiata(origine, anno, coltura, conSeconda = true) {
  const nome = String(coltura || '').trim(), r = { anno: +anno, coltura: nome };
  if (!origine || origine.pluri || !stessa(origine.coltura, nome)) return r;
  Object.assign(r, prendi(origine, COPIA), { coltura: origine.coltura });
  if (conSeconda && origine.secondo && origine.secondo.coltura) r.secondo = Object.assign({ varieta: '', semina: '', destinazione: '', uso: 'Secondo raccolto' }, prendi(origine.secondo, COPIA2));
  return r;
}

/** Campo con le colture scelte aggiunte. scelte: [{ anno, coltura }] (coltura vuota = casella saltata).
 *  Non tocca mai una pluriennale; una coltura già scritta cambia solo con `sostituisci`. */
export function conCopia(c, da, scelte, { sostituisci = false, seconda = true } = {}) {
  const origine = colturaOf(c, da); let list = righe(c).slice(), nuove = 0, sostituite = 0;
  for (const s of scelte) {
    if (!String(s.coltura || '').trim() || +s.anno === +da) continue;
    const k = casella(c, da, s.anno);
    if (k.stato === 'bloccata' || (k.stato === 'occupata' && !sostituisci)) continue;
    if (k.stato === 'occupata') sostituite++; else nuove++;
    const nuova = rigaCopiata(origine, s.anno, s.coltura, seconda), vecchia = list.find(x => +x.anno === +s.anno);
    // coltura di adesso senza riga: tiene la sua varietà; stessa coltura già scritta: restano semina, seconda coltura e il resto
    if (!vecchia && stessa(k.attuale, nuova.coltura) && c.varieta && !nuova.varieta) nuova.varieta = c.varieta;
    list = list.filter(x => +x.anno !== +s.anno); list.push(vecchia && stessa(vecchia.coltura, nuova.coltura) ? Object.assign({}, vecchia, nuova, vecchia.secondo ? { secondo: vecchia.secondo } : {}) : nuova);
  }
  return { campo: nuove + sostituite ? allinea(Object.assign({}, c, { colture: ordina(list) }), null) : c, nuove, sostituite };
}
/** Ristoppio negli anni chiesti e nell'anno subito dopo, se ha già una coltura */
export const ristoppi = (c, anni) => [...new Set(anni.flatMap(a => [+a, +a + 1]))].map(a => ({ anno: a, r: rotazione(c, a) })).filter(x => x.r);

/* ---------- modifica di più colture ---------- */
/** Colture di un'annata con i campi che le hanno, dalla più grande */
export function coltureDi(campi, anno) {
  const m = new Map();
  campi.forEach(c => { const e = colturaOf(c, anno); if (!e || !e.coltura) return; const k = e.coltura; if (!m.has(k)) m.set(k, { coltura: k, ids: [], ha: 0 }); const g = m.get(k); g.ids.push(c.id); g.ha += campoHa(c); });
  return [...m.values()].sort((a, b) => b.ha - a.ha);
}
/** Cosa c'è scritto adesso per una voce: "P1 (3), vuoto (2)", fra parentesi il numero di campi */
export function valoriDi(campi, anno, k) {
  const m = new Map(); campi.forEach(c => { const e = colturaOf(c, anno); const x = e ? e[k] : null; const v = x === undefined || x === null ? '' : typeof x === 'number' ? String(x).replace('.', ',') : String(x); m.set(v, (m.get(v) || 0) + 1); });
  const l = [...m.entries()].sort((a, b) => b[1] - a[1]);
  if (l.length === 1) return { uguale: true, valore: l[0][0], testo: l[0][0] };
  return { uguale: false, valore: '', testo: l.slice(0, 3).map(([v, n]) => `${v || 'vuoto'} (${n})`).join(', ') + (l.length > 3 ? '…' : '') };
}
/** Campo con le sole voci date cambiate nella coltura di quell'annata (null toglie la voce). Con una pluriennale si
 *  cambia la riga dell'impianto, quindi tutti i suoi anni. null se il campo non ha una coltura in quell'anno. */
export function conVoci(c, anno, voci) {
  const e = colturaOf(c, anno); if (!e || !e.coltura) return null;
  const y = +(e.daAnno || anno), st = righe(c);
  const r = Object.assign({}, st.find(x => +x.anno === y) || { anno: y, coltura: e.coltura, varieta: e.varieta || '' });
  Object.keys(voci).forEach(k => { if (voci[k] === null) delete r[k]; else r[k] = voci[k]; });
  return allinea(Object.assign({}, c, { colture: ordina(st.filter(x => +x.anno !== y).concat([r])) }), null);
}

/** Annata di una coltura annuale dalla semina: da settembre in poi è quella dell'anno dopo (cereali e loiessa d'autunno) */
export const annataSemina = data => yearOf(data) + (+String(data).slice(5, 7) >= 9 ? 1 : 0);
/** Prima coltura di un campo appena creato: riga dell'annata dai dati del modulo del campo (interruttore pluriennale) */
export function primaColtura(v) {
  const p = v.pluri === 'Sì', nome = String(v.coltura || '').trim();
  const r = { anno: p ? yearOf(v.impianto) : +v.annata || new Date().getFullYear(), coltura: nome, varieta: v.varieta || '', resaUnita: 't/ha' };
  if (p) Object.assign(r, { pluri: true, semina: v.impianto, estirpo: '' }); else if (v.semina) r.semina = v.semina;
  return r;
}
