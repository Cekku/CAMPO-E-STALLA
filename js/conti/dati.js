// Dati del modulo Conti: configurazione, fatture con righe, bilanci per anno, dati tecnici automatici
import { S, D, azienda } from '../state.js';
import * as store from '../store.js';
import { N, okD, diff, yearOf, addDays, today } from '../util.js';
import { campoHa, cropOf } from '../domain.js';
import { REGOLE_PREDEFINITE, RETTIFICA, CAT_RETTIFICA, CAT_LATTE, CAT_PREMI, DA_CLASSIFICARE } from './regole.js';
import { calcolaAnno, indici } from './schema.js';
import { DATI, calcolaParametri } from './analisi.js';
import { costiAnno } from './paghe.js';
import { rls } from './rls.js';
import { centri } from './centri.js';
import { annoRegistro } from './beni.js';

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
/** Conto economico dell'anno; se B.9 è vuoto e ci sono le paghe, salari, oneri e TFR arrivano dai bilancini paghe.
 *  Se il CE non ha ammortamenti e c'è il registro dei beni, le quote (righe 63-66) e i cespiti arrivano dal registro (`amm`). */
export const calc = y => memo('calc' + y, [S.bilanci, S.paghe, S.econfig], () => {
  const b = bilancio(y) || {}; const ce = b.ce || {};
  const p = [57, 58, 59].some(r => N(ce[r])) ? null : costiAnno(y);
  const R = annoRegistro(y);
  const ammCe = [63, 64, 65, 66, 67].some(r => N(ce[r]));
  const cespMan = Object.values(b.cespiti || {}).some(o => o && (N(o.c) || N(o.f) || N(o.a)));
  const usaAmm = R.n && !ammCe && R.tot > 0, usaCesp = R.n && !cespMan;
  if (!p && !usaAmm && !usaCesp) return calcolaAnno(b);
  const ce2 = Object.assign({}, ce);
  if (p) Object.assign(ce2, { 57: p.salari, 58: p.oneri || 0, 59: p.tfr || 0 });
  if (usaAmm) for (const [r, v] of Object.entries(R.ce)) ce2[r] = v;
  const rec = Object.assign({}, b, { ce: ce2 }, usaCesp ? { cespiti: R.cesp } : {});
  const out = calcolaAnno(rec);
  out.has.ce = Object.values(ce).some(v => N(v) !== 0);
  out.has.sp = Object.values(b.sp || {}).some(v => N(v) !== 0) || cespMan; // i soli cespiti del registro non fanno uno stato patrimoniale
  if (p) out.paghe = p;
  if (usaAmm || usaCesp) out.amm = { registro: true, ce: usaAmm, cesp: usaCesp, tot: R.tot, n: R.n };
  else if (ammCe) out.amm = { registro: false };
  return out;
});
export const personaleDaPaghe = y => costiAnno(y);

/* ---------- dati tecnici automatici (stalla, campi, fatture) ---------- */
const fineAnno = y => { const f = `${y}-12-31`; const t = today(); return t < f ? t : f; };
function presenza(da, a, y) {
  const i = `${y}-01-01`, f = fineAnno(y);
  const s = !da || da < i ? i : da, e = !a || a > f ? f : a;
  if (s > e) return 0; return diff(s, e) + 1;
}
function stalla(y) {
  const gA = Math.max(1, diff(`${y}-01-01`, fineAnno(y)) + 1); let vacche = 0, latt = 0, capi = 0;
  for (const c of S.capi) {
    const ev = (D.evBy && D.evBy[c.id]) || [];
    const usc = ev.find(e => e.tipo === 'Uscita'); const fine = usc ? usc.data : null;
    const inizio = c.ingresso || c.nascita || null;
    capi += presenza(inizio, fine, y);
    if (c.sesso === 'M') continue;
    const parti = ev.filter(e => e.tipo === 'Parto').map(e => e.data).sort();
    const vaccaDa = N(c.lattazioniPrecedenti) > 0 ? (inizio || parti[0] || null) : parti[0] || null;
    if (vaccaDa || N(c.lattazioniPrecedenti) > 0) vacche += presenza(vaccaDa && inizio && vaccaDa < inizio ? inizio : vaccaDa, fine, y);
    // lattazione: da ogni parto alla messa in asciutta successiva (o al parto successivo, o all'uscita)
    const asc = ev.filter(e => e.tipo === 'Messa in asciutta').map(e => e.data).sort();
    parti.forEach((p, k) => {
      const prossimo = parti[k + 1] || null; const a = asc.find(x => x > p && (!prossimo || x < prossimo));
      let f = a ? addDays(a, -1) : prossimo ? addDays(prossimo, -1) : fine; if (fine && (!f || f > fine)) f = fine;
      latt += presenza(p, f, y);
    });
  }
  const latte = S.latte.filter(l => yearOf(l.data) === y);
  return {
    giorni: gA, giorni_latte: new Set(latte.filter(l => N(l.litri) > 0).map(l => l.data)).size,
    vacche: vacche ? Math.round(vacche / gA * 10) / 10 : null, vacche_latt: latt ? Math.round(latt / gA * 10) / 10 : null, capi: capi ? Math.round(capi / gA * 10) / 10 : null,
    latte_prod: latte.length ? Math.round(latte.reduce((t, l) => t + N(l.litri), 0)) : null,
    latte_conf: latte.some(l => N(l.conferiti)) ? Math.round(latte.reduce((t, l) => t + N(l.conferiti), 0)) : null,
  };
}
/** Media dei controlli funzionali AIA dell'anno (Si@lleva, config 'aia'): vacche presenti, in lattazione, latte al giorno.
 *  Serve quando il registro dei capi è stato compilato da poco: con meno di 3 controlli nell'anno ritorna null. */
export function aiaAnno(y) {
  const a = S.config.find(x => x.id === 'aia'); const c = ((a && a.storia) || []).filter(x => yearOf(x.data) === y && N(x.presenti) > 0);
  if (c.length < 3) return null;
  const m = f => c.reduce((t, x) => t + f(x), 0) / c.length; const r1 = v => Math.round(v * 10) / 10;
  const kg = c.every(x => N(x.latte) && N(x.controllate)) ? m(x => N(x.latte) * N(x.controllate)) : null;
  return { vacche: r1(m(x => N(x.presenti))), vacche_latt: r1(m(x => N(x.presenti) - N(x.asciutte))), litriGiorno: kg ? kg / 1.032 : null, controlli: c.length };
}
const FORAGGERE = /trinciat|insil|erba|medica|prat|loiess|foragg|sorgo|erbai|fieno|pascol|trifoglio/i;
function campi(y) {
  if (!S.campi.length) return { sau: null, sup_for: null };
  const sau = S.campi.reduce((t, c) => t + campoHa(c), 0);
  const fo = S.campi.filter(c => FORAGGERE.test(cropOf(c, y) || '')).reduce((t, c) => t + campoHa(c), 0);
  return { sau: Math.round(sau * 100) / 100, sup_for: fo ? Math.round(fo * 100) / 100 : null };
}
/** Litri di una riga di latte: il caseificio può fatturare in litri, kg, ettolitri o quintali (1 litro = 1,032 kg). */
export const litriRiga = r => { const q = N(r.quantita), u = String(r.um || '').trim().toLowerCase(); return /^(kg|chil)/.test(u) ? q / 1.032 : /^(hl|ett)/.test(u) ? q * 100 : /^(q|ql|qli|quint)\b/.test(u) ? q * 100 / 1.032 : q; };
/** Riepilogo delle vendite di latte, vitelli e bovini dalle fatture. */
export function fattureStalla(y) {
  const rs = righeAnno(y).filter(r => r.tipo === 'Vendita');
  const s = (cat, campo) => rs.filter(r => r.categoria === cat).reduce((t, r) => t + N(r[campo]), 0);
  const lit = Math.round(rs.filter(r => r.categoria === CAT_LATTE).reduce((t, r) => t + litriRiga(r), 0));
  return { latteLitri: lit || null, latteEuro: s(CAT_LATTE, 'importo') + s(CAT_PREMI, 'importo'), vitelli: s('Vitelli', 'quantita') || null, bovini: s('Bovini', 'quantita') || null };
}
/** Dati tecnici di un anno: { auto, man, val, src } per ogni voce. */
export function datiTecnici(y) {
  return memo('tec' + y, [S.capi, S.eventi, S.latte, S.campi, S.fatture, S.bilanci, S.config], () => {
    const st = stalla(y), ca = campi(y), fa = fattureStalla(y), aia = aiaAnno(y);
    const b = bilancio(y) || {}; const man = Object.assign({}, b.dim || {}, b.analisi || {});
    const stimaAia = !st.latte_prod && aia && aia.litriGiorno ? Math.round(aia.litriGiorno * st.giorni) : null;
    const auto = { vacche: aia ? aia.vacche : st.vacche, vacche_latt: aia ? aia.vacche_latt : st.vacche_latt, capi: st.capi, latte_prod: st.latte_prod || stimaAia, latte_ven: fa.latteLitri || st.latte_conf, sau: ca.sau, sup_for: ca.sup_for, vitelli: fa.vitelli, bovini: fa.bovini };
    const src = { vacche: aia ? 'controlli AIA' : 'stalla', vacche_latt: aia ? 'controlli AIA' : 'stalla', capi: 'stalla', latte_prod: stimaAia ? 'controlli AIA (stima)' : 'registro del latte', latte_ven: fa.latteLitri ? 'fatture' : st.latte_conf ? 'registro (conferiti)' : '', sau: 'campi', sup_for: 'campi', vitelli: 'fatture', bovini: 'fatture' };
    const val = {}, da = {};
    for (const [k] of DATI) {
      if (man[k] !== undefined && man[k] !== null && man[k] !== '') { val[k] = N(man[k]); da[k] = 'inserito'; }
      else if (auto[k] != null) { val[k] = auto[k]; da[k] = src[k] || 'automatico'; }
      else { val[k] = null; da[k] = ''; }
    }
    // giorni del periodo (l'anno in corso arriva fino a oggi) e giorni con il latte registrato
    val.giorni = st.giorni; val.giorni_latte = st.giorni_latte;
    return { auto, man, val, da, F: fa };
  });
}
export const dim = y => { const d = datiTecnici(y).val; return { sau: d.sau, ula: d.ula, capi: d.capi }; };
export const ind = y => memo('ind' + y, [S.bilanci, S.paghe, S.econfig, S.capi, S.eventi, S.campi, S.latte, S.fatture], () => indici(calc(y), dim(y)));
/** Tutte le raccolte da cui dipendono i prospetti dell'anno (conto economico, dati tecnici, fatture, scelte del titolare). */
export const dipendenze = () => [S.bilanci, S.paghe, S.capi, S.eventi, S.campi, S.latte, S.fatture, S.config, S.econfig];
export const parametri = y => memo('par' + y, dipendenze(), () => { const t = datiTecnici(y); return calcolaParametri(calc(y), ind(y), t.val, Object.assign({}, t.F, plvAnno(y))); });

// alimenti comprati: categorie delle fatture di acquisto (mangimi, materie prime, integratori, foraggi)
const ALIMENTI = /mangim|materie prime|integrat|additiv|foragg|alimen/i;
/** PLV, spese varie, reddito lordo standard e costi della campagna dell'anno (dalle fatture e dai centri di costo). */
export const plvAnno = y => Object.assign({}, memo('plv' + y, dipendenze(), () => calcolaPlv(y)));
function calcolaPlv(y) {
  const r = rls(y); if (!r.plv) return {};
  const alimAcq = righeAnno(y).filter(x => x.tipo === 'Acquisto' && ALIMENTI.test(x.categoria || '')).reduce((t, x) => t + N(x.importo), 0);
  let campagna = null; try { campagna = centri(y).R.campagna.costi; } catch (e) { campagna = null; }
  return { plv: r.plv, sv: r.sv, rls: r.rls, pac: r.pac, alimAcq: alimAcq || null, campagna };
}

/** Anni da mostrare nei prospetti: quelli con dati, fino all'anno scelto (al massimo 5). */
export function anniProspetto(fino, conFatture = false) {
  const tutti = [...new Set([...anniBilancio(), ...(conFatture ? anniFatture() : []), fino])].filter(y => y <= fino).sort((a, b) => a - b);
  const out = tutti.slice(-5); if (!out.length) out.push(fino);
  return out;
}
export { DA_CLASSIFICARE, CAT_LATTE, CAT_PREMI, CAT_RETTIFICA };
/** Cambia solo le voci di `patch` nelle impostazioni dei Conti. */
export async function salvaCfg(patch) { await store.put('econfig', 'cfg', Object.assign({}, cfg(), patch)); }
/** Fattura letta senza problemi. */
export const letturaOk = f => String(f.controllo || '').startsWith('OK');
