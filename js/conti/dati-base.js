// Conti, primo piano: impostazioni, regole, fatture con le righe, bilanci scritti, memoria dei calcoli. Non richiama gli altri calcoli.
import { S, azienda } from '../state.js';
import * as store from '../store.js';
import { N, okD, yearOf } from '../util.js';
import { REGOLE_PREDEFINITE, RETTIFICA, CAT_RETTIFICA, CAT_LATTE, CAT_PREMI, DA_CLASSIFICARE } from './regole.js';

export const RISERVATE = ['fatture', 'bilanci', 'econfig', 'paghe', 'pagamenti'];
// L'impostazione dei Conti si legge per ogni riga di fattura: si cerca in econfig (migliaia di registrazioni) solo quando l'elenco cambia
// (store.js fa sempre un elenco nuovo a ogni scrittura).
/** @type {any} */ let CFG = {};
let cfgDi = null;
export const cfg = () => { if (cfgDi !== S.econfig) { CFG = S.econfig.find(x => x.id === 'cfg') || {}; cfgDi = S.econfig; } return CFG; };
export const regole = () => (cfg().regole && cfg().regole.length ? cfg().regole : REGOLE_PREDEFINITE);
export const pivaPropria = () => { const c = cfg(); const a = String(azienda().iva || '').replace(/\D/g, ''); return c.piva || (a.length >= 11 ? a.slice(-11) : ''); };

// memoria dei calcoli: si ricalcola solo quando cambiano le raccolte usate
const cache = new Map();
export function memo(key, deps, fn) {
  const c = cache.get(key); if (c && c.deps.length === deps.length && c.deps.every((d, i) => d === deps[i])) return c.v;
  const v = fn(); cache.set(key, { deps, v }); return v;
}

/** Fatture ordinate per data, con i campi derivati. */
export const fatture = () => memo('fatture', [S.fatture], () => [...S.fatture].map(f => Object.assign({}, f, { anno: yearOf(f.data), mese: okD(f.data) ? +f.data.slice(5, 7) : null })).sort((a, b) => (a.data || '').localeCompare(b.data || '') || (a.controparte || '').localeCompare(b.controparte || '')));

/** Tutte le righe, con le righe di rettifica (differenza tra imponibile e somma delle righe lette). */
export const righe = () => memo('righe', [S.fatture], () => {
  const out = [];
  for (const f of fatture()) {
    let somma = 0;
    (f.righe || []).forEach((r, i) => { somma += N(r.importo); out.push(Object.assign({}, r, { fid: f.id, i, data: f.data, anno: f.anno, mese: f.mese, tipo: f.tipo, controparte: f.controparte, piva: f.piva, numero: f.numero, tipoDoc: f.tipoDoc })); });
    const d = Math.round((N(f.imponibile) - somma) * 100) / 100;
    if (Math.abs(d) >= 0.01) out.push({ fid: f.id, i: -1, rett: true, data: f.data, anno: f.anno, mese: f.mese, tipo: f.tipo, controparte: f.controparte, piva: f.piva, numero: f.numero, tipoDoc: f.tipoDoc, codice: '', descrizione: `${RETTIFICA} Differenza tra imponibile e righe lette (spese accessorie, arrotondamenti o righe non lette)`, categoria: CAT_RETTIFICA, quantita: null, um: '', prezzo: null, sconto: '', aliquota: '', importo: d, ddt: '' });
  }
  return out;
});

/** Le righe di un anno solo: l'elenco per anno si prepara una volta, non si rilegge tutto a ogni anno. Da non modificare. */
export const righeAnno = y => memo('righeAnno', [S.fatture], () => { const m = new Map(); for (const r of righe()) { const a = m.get(r.anno); if (a) a.push(r); else m.set(r.anno, [r]); } return m; }).get(y) || [];

export const anniFatture = () => memo('anniF', [S.fatture], () => [...new Set(fatture().map(f => f.anno).filter(Boolean))].sort());
export const bilancio = y => S.bilanci.find(b => b.id === String(y)) || null;
export const anniBilancio = () => memo('anniB', [S.bilanci], () => S.bilanci.map(b => +b.id).filter(Boolean).sort());

export { DA_CLASSIFICARE, CAT_LATTE, CAT_PREMI, CAT_RETTIFICA };
/** Cambia solo le voci di `patch` nelle impostazioni dei Conti. */
export async function salvaCfg(patch) { await store.put('econfig', 'cfg', Object.assign({}, cfg(), patch)); }
/** Fattura letta senza problemi. */
export const letturaOk = f => String(f.controllo || '').startsWith('OK');
