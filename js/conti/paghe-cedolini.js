// Personale: salvataggio dei cedolini e dei bilancini paghe, con conferma quando un cedolino cambia
import { S } from '../state.js';
import * as store from '../store.js';
import { N, today } from '../util.js';
import { verificaCedolino } from './paghe-parse.js';
import { r2 } from '../numeri.js';
import { periodo, chiaveDip } from './paghe-base.js';

/* ---------------- salvataggio ---------------- */
// numeri che dicono se due cedolini sono lo stesso (lo stesso PDF caricato due volte)
const NUMERI_CED = ['netto', 'lordo', 'totComp', 'totTratt', 'ore', 'irpef', 'ritPrev'];
const ugualeCed = (a, b) => (a.cf || '') === (b.cf || '') && NUMERI_CED.every(k => Math.abs(N(a[k]) - N(b[k])) < 0.005);
const cedDelMese = per => S.paghe.filter(p => p.tipo === 'cedolino' && periodo(p.anno, p.mese) === per);
/**
 * I cedolini di un mese contro il bilancino paghe dello stesso mese: true se lordi e netti tornano, false se non tornano
 * e i cedolini sono tanti quanti i dipendenti del bilancino, null se non si può dire (niente bilancino, cedolini mancanti).
 */
export function quadraBilancino(per, cs) {
  const b = S.paghe.find(x => x.tipo === 'bilancino' && periodo(x.anno, x.mese) === per); if (!b) return null;
  const sN = r2(cs.reduce((t, c) => t + N(c.netto), 0)), sL = r2(cs.reduce((t, c) => t + N(c.lordo), 0));
  const ok = (!N(b.netto) || Math.abs(sN - N(b.netto)) <= 0.05) && (!N(b.lordo) || Math.abs(sL - N(b.lordo)) <= 0.05);
  if (ok) return true;
  return b.nDip && cs.length === b.nDip ? false : null;
}
/** Cedolini arrivati ma non salvati: diversi da quello già salvato per lo stesso mese, o che non passano i controlli. */
export const cedoliniInAttesa = () => S.paghe.filter(x => x.tipo === 'cedolinoAttesa');
/**
 * Salva i cedolini letti (1.63: senza perdere né rovinare quelli già salvati).
 * - lo stesso cedolino già salvato (stessi numeri): niente da fare;
 * - un cedolino diverso per lo stesso dipendente e mese lo sostituisce solo se passa i controlli (verificaCedolino) ed è
 *   davvero un rifacimento: quello salvato non li passava, oppure con il nuovo il mese torna con il bilancino paghe e con
 *   il vecchio no. Altrimenti resta "in attesa" (paghe, id ca-<mese>-<dipendente>) con i due a confronto in Da controllare;
 * - un cedolino nuovo si salva; con { auto: true } (automatico dei documenti) solo se passa i controlli e il mese non
 *   litiga con il bilancino, altrimenti resta in attesa.
 * Ritorna { nuovi, sostituiti, uguali, inAttesa }.
 */
export async function salvaCedolini(x, { auto = false } = {}) {
  const rows = []; let uguali = 0; const attesa = []; const togli = new Set();
  const presenti = new Map(S.paghe.filter(p => p.tipo === 'cedolino').map(p => [p.id, p]));
  const scelte = [];
  for (const c of x.cedolini) {
    const dip = chiaveDip(c); const per = periodo(c.anno, c.mese); const id = `c-${per}-${dip}`;
    const old = presenti.get(id); const v = verificaCedolino(c);
    const data = Object.assign({ tipo: 'cedolino', dip, file: x.nome, ...(x.imp ? { imp: x.imp } : {}), caricato: today() }, c);
    const s = { id, dip, per, c: data, old, v };
    // lo stesso cedolino: i numeri non cambiano, si aggiornano solo gli altri campi letti (scadenze, voci, impronta)
    if (old && ugualeCed(old, c)) { uguali++; const { id: _i, ...vecchi } = old; rows.push({ col: 'paghe', id, data: Object.assign(vecchi, data, { caricato: old.caricato || data.caricato, ...(old.imp && !x.imp ? { imp: old.imp } : {}) }) }); togli.add(`ca-${per}-${dip}`); continue; }
    if (old) {
      // il mese con il nuovo al posto del vecchio, e con il vecchio
      const altri = cedDelMese(per).filter(p => p.id !== id);
      const conNuovo = quadraBilancino(per, [...altri, data]), conVecchio = quadraBilancino(per, [...altri, old]);
      const rifacimento = v.ok && (!verificaCedolino(old).ok || (conNuovo === true && conVecchio !== true));
      if (rifacimento) scelte.push(Object.assign(s, { sost: true })); else attesa.push(Object.assign(s, { motivo: 'diverso' }));
      continue;
    }
    if (v.ok || !auto) scelte.push(s); else attesa.push(Object.assign(s, { motivo: 'controlli' }));
  }
  // automatico: se con i nuovi il mese non torna con il bilancino (e ci sono tutti), niente di quel mese si salva da solo
  if (auto) for (const per of [...new Set(scelte.map(s => s.per))]) {
    const delMese = scelte.filter(s => s.per === per); const ids = new Set(delMese.map(s => s.id));
    if (quadraBilancino(per, [...cedDelMese(per).filter(p => !ids.has(p.id)), ...delMese.map(s => s.c)]) !== false) continue;
    for (const s of delMese) { scelte.splice(scelte.indexOf(s), 1); attesa.push(Object.assign(s, { motivo: s.old ? 'diverso' : 'controlli', bilancino: true })); }
  }
  for (const s of scelte) { rows.push({ col: 'paghe', id: s.id, data: s.c }); togli.add(`ca-${s.per}-${s.dip}`); }
  for (const s of attesa) {
    const problemi = [...s.v.problemi, ...(s.bilancino ? ['i totali dei cedolini del mese non tornano con il bilancino paghe'] : [])];
    rows.push({ col: 'paghe', id: `ca-${s.per}-${s.dip}`, data: { tipo: 'cedolinoAttesa', dip: s.dip, periodo: s.per, motivo: s.motivo, problemi, avvisi: s.v.avvisi, vecchio: s.old ? s.id : '', vecchioNum: s.old ? Object.fromEntries([...NUMERI_CED, 'cf'].map(k => [k, s.old[k] ?? null])) : null, file: x.nome, ...(x.imp ? { imp: x.imp } : {}), caricato: today(), cedolino: s.c } });
  }
  // i totali generali del PDF solo se almeno un suo cedolino è salvato (o era già uguale)
  if (x.totali && (scelte.length || uguali)) rows.push({ col: 'paghe', id: `t-${periodo(x.totali.anno, x.totali.mese)}`, data: Object.assign({ tipo: 'totali', file: x.nome, ...(x.imp ? { imp: x.imp } : {}) }, x.totali) });
  // un cedolino salvato chiude l'attesa dello stesso dipendente e mese (non deve poterlo sovrascrivere dopo)
  for (const s of attesa) togli.delete(`ca-${s.per}-${s.dip}`);
  if (rows.length) await store.bulkPut(rows);
  for (const id of togli) if (S.paghe.some(p => p.id === id)) await store.remove('paghe', id);
  return { nuovi: scelte.filter(s => !s.sost).length, sostituiti: scelte.filter(s => s.sost).length, uguali, inAttesa: attesa.length };
}
/** Conferma un cedolino in attesa: prende il posto di quello salvato per lo stesso dipendente e mese. */
export async function confermaCedolino(idAttesa) {
  const a = S.paghe.find(x => x.id === idAttesa && x.tipo === 'cedolinoAttesa'); if (!a || !a.cedolino) return false;
  // solo se il cedolino salvato è ancora quello di quando è nata l'attesa (nessuno, o lo stesso di allora)
  const ora = S.paghe.find(x => x.id === `c-${a.periodo}-${a.dip}` && x.tipo === 'cedolino');
  if (a.vecchio ? !ora || !a.vecchioNum || !ugualeCed(ora, a.vecchioNum) : !!ora) return false;
  await store.put('paghe', `c-${a.periodo}-${a.dip}`, a.cedolino); await store.remove('paghe', idAttesa); return true;
}
/** Scarta un cedolino in attesa: resta quello già salvato. */
export async function scartaCedolino(idAttesa) { await store.remove('paghe', idAttesa); }
export async function salvaBilancinoPaghe(x) {
  const { voci, ...b } = x.bil;
  await store.put('paghe', `b-${periodo(b.anno, b.mese)}`, Object.assign({ tipo: 'bilancino', file: x.nome, ...(x.imp ? { imp: x.imp } : {}), caricato: today(), voci }, b));
}
