// Conti, secondo piano: conto economico e stato patrimoniale dell'anno, dati tecnici, indici.
// Usa dati-base.js, paghe e beni; reddito lordo standard (rls.js) e centri di costo (centri.js) partono da qui.
import { S, D } from '../state.js';
import { N, diff, yearOf, addDays, today, okD } from '../util.js';
import { campoHa, cropOf } from '../domain.js';
import { calcolaAnno, indici } from './schema.js';
import { DATI } from './analisi.js';
import { costiAnno } from './paghe.js';
import { annoRegistro } from './beni.js';
import { memo, bilancio, righeAnno, CAT_LATTE, CAT_PREMI } from './dati-base.js';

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
/** Ultimo giorno del conto economico quando il bilancino è di metà anno ("… AL 30.09" nel nome del file); '' se è dell'anno intero. */
export function ceAl(y) {
  const m = /(?:^|[^A-Za-z])AL[\s._-]*(\d{1,2})[\s._/-](\d{1,2})(?!\d)/i.exec(((bilancio(y) || {}).bilancino || {}).file || ''); if (!m) return '';
  const d = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; return okD(d) && d < `${y}-12-31` ? d : '';
}
/** Dati tecnici fino a un giorno: litri e giorni dello stesso periodo del conto economico, le vacche restano la media dell'anno. */
export function datiFino(y, al) {
  const { val, da } = datiTecnici(y); const gg = diff(`${y}-01-01`, al) + 1; const quota = v => (v == null ? null : v * gg / val.giorni);
  const latte = S.latte.filter(l => yearOf(l.data) === y && l.data <= al).reduce((t, l) => t + N(l.litri), 0);
  const ven = righeAnno(y).filter(r => r.tipo === 'Vendita' && r.categoria === CAT_LATTE && r.data <= al).reduce((t, r) => t + litriRiga(r), 0);
  return Object.assign({}, val, { giorni: gg, lav_fam: N(val.lav_fam) * gg / 365 || null, tasso_cap: N(val.tasso_cap) * gg / 365 || null, latte_prod: da.latte_prod === 'registro del latte' ? latte || null : quota(val.latte_prod), latte_ven: da.latte_ven === 'fatture' ? ven || null : quota(val.latte_ven) });
}
export const dim = y => { const d = datiTecnici(y).val; return { sau: d.sau, ula: d.ula, capi: d.capi }; };
export const ind = y => memo('ind' + y, [S.bilanci, S.paghe, S.econfig, S.capi, S.eventi, S.campi, S.latte, S.fatture], () => indici(calc(y), dim(y)));
/** Tutte le raccolte da cui dipendono i prospetti dell'anno (conto economico, dati tecnici, fatture, scelte del titolare). */
export const dipendenze = () => [S.bilanci, S.paghe, S.capi, S.eventi, S.campi, S.latte, S.fatture, S.config, S.econfig];
