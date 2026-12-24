// Personale: persone da unire e pagamenti registrati due volte
import { S } from '../state.js';
import * as store from '../store.js';
import { today, N } from '../util.js';
import { scartato } from './scarti.js';
import { r2 } from '../numeri.js';
import { nomeChiave, CON_DIP, stessoMovimento, pagamentiDistinti, idCoppia } from './paghe-base.js';
import { pagamenti } from './paghe-calcolo.js';

/** "È la stessa persona": unisce il dipendente (o il nome dei bonifici) `da` a quello `a`. Il nome unito diventa un nome alternativo. */
export async function unisci(da, a, nomeDa) {
  if (!da || !a || da === a) return;
  const rows = [{ col: 'paghe', id: 'u-' + da, data: { tipo: 'unione', da, a, quando: today() } }];
  if (nomeDa) {
    const { id: _o, ...e } = S.paghe.find(x => x.id === 'd-' + a) || {};
    const al = String(e.alias || '').split(',').map(x => x.trim()).filter(Boolean);
    if (!al.some(x => nomeChiave(x) === nomeChiave(nomeDa))) al.push(nomeDa);
    rows.push({ col: 'paghe', id: 'd-' + a, data: Object.assign(e, { tipo: 'dipendente', dip: a, alias: al.join(', ') }) });
  }
  await store.bulkPut(rows);
}
export async function separa(da) { await store.remove('paghe', 'u-' + da); }

/**
 * Pagamenti forse doppi (1.63): stesso tipo, stesso dipendente (o stesso beneficiario), stesso importo e stessa data.
 * - certi: lo stesso movimento (stessoMovimento: stesso CRO/TRN, o il CRO della contabile nella descrizione dell'estratto)
 *   → si tiene quello inserito a mano o con il mese indicato, altrimenti il primo, con i dati che mancano presi dall'altro;
 * - due pagamenti veri (pagamentiDistinti: righe diverse dello stesso documento, CRO diversi) → si tengono tutti e due;
 * - gli altri → dubbi, da confermare in Da controllare (scartato = sono due pagamenti veri, non si ripropone).
 * Sulle fatture: lo stesso movimento segnato due volte (stesso `mov`) è certo; due movimenti diversi con la stessa data e lo
 * stesso importo sono un dubbio.
 */
export function analizzaDoppi() {
  const risolti = new Map(pagamenti().map(p => [p.id, p]));
  const chiave = p => { const r = risolti.get(p.id) || p; const chi = CON_DIP.has(p.tipo) ? (r.dip || nomeChiave(p.beneficiario)) : ''; return CON_DIP.has(p.tipo) && !chi ? null : [p.tipo, chi, r2(N(p.importo)), p.data].join('|'); };
  const peso = p => (p.dipManuale || p.fonte === 'a mano' ? 0 : 2) + (p.comp ? 0 : 1);
  const gruppi = new Map(); for (const p of S.pagamenti) { if (!p.data) continue; const k = chiave(p); if (!k) continue; gruppi.set(k, [...(gruppi.get(k) || []), p]); }
  const certi = [], dubbi = [];
  for (const g of gruppi.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => peso(a) - peso(b) || String(a.id).localeCompare(String(b.id)));
    const tieni = [g[0]];
    for (const x of g.slice(1)) {
      const t = tieni.find(t => stessoMovimento(t, x)); if (t) { certi.push({ tieni: t, via: x }); continue; }
      const altro = tieni.find(t => !pagamentiDistinti(t, x));
      if (altro) { const id = idCoppia(altro, x); if (!scartato(id)) dubbi.push({ id, tieni: altro, via: x, dip: (risolti.get(x.id) || x).dip }); }
      tieni.push(x);
    }
  }
  const fatCerte = [], fatDubbi = [];
  for (const f of S.fatture) {
    const pb = f.pagamentiBanca || []; if (pb.length < 2) continue;
    const visti = new Set(); const tieni = pb.filter(x => { if (!x.mov) return true; if (visti.has(x.mov)) return false; visti.add(x.mov); return true; });
    if (tieni.length < pb.length) fatCerte.push({ f, tieni });
    for (let i = 0; i < tieni.length; i++) for (let j = i + 1; j < tieni.length; j++) {
      const a = tieni[i], b = tieni[j];
      if (a.data !== b.data || Math.abs(Math.abs(N(a.importo)) - Math.abs(N(b.importo))) > 0.005) continue;
      const id = `ft-doppio-${f.id}-${[a.mov || i, b.mov || j].sort().join('+')}`;
      if (!scartato(id)) fatDubbi.push({ id, f, a, b });
    }
  }
  return { certi, dubbi, fatCerte, fatDubbi };
}
/** Tiene `tieni` e toglie `via` (lo stesso pagamento registrato due volte): i dati che mancano si prendono da `via`. */
export async function unisciPagamenti(tieniId, viaId) {
  const a = S.pagamenti.find(p => p.id === tieniId), b = S.pagamenti.find(p => p.id === viaId); if (!a || !b || a === b) return false;
  const { id, ...data } = a; let cambiato = false;
  for (const k of ['idBanca', 'iban', 'causale', 'beneficiario', 'imp', 'comp']) if (!data[k] && b[k]) { data[k] = b[k]; cambiato = true; }
  if (cambiato) await store.put('pagamenti', id, data);
  await store.remove('pagamenti', b.id); return true;
}
/** Toglie da una fattura il pagamento di banca `x` segnato due volte: quello con lo stesso movimento, o l'ultimo con la stessa data e importo. */
export async function togliPagamentoFattura(fid, x) {
  const f = S.fatture.find(y => y.id === fid); if (!f || !x) return false;
  const pb = f.pagamentiBanca || []; const uguale = y => y.data === x.data && Math.abs(Math.abs(N(y.importo)) - Math.abs(N(x.importo))) < 0.005 && (!x.mov || y.mov === x.mov);
  const conta = pb.filter(y => y.data === x.data && Math.abs(Math.abs(N(y.importo)) - Math.abs(N(x.importo))) < 0.005).length; if (conta < 2) return false;
  let i = -1; for (let j = pb.length - 1; j >= 0; j--) if (uguale(pb[j])) { i = j; break; } if (i < 0) return false;
  const { id, ...data } = f; await store.put('fatture', id, Object.assign(data, { pagamentiBanca: pb.filter((_, j) => j !== i) })); return true;
}
/** Elimina solo i pagamenti doppi certi (vedi analizzaDoppi); gli altri restano e sono dubbi. Ritorna quanti ne ha tolti. */
export async function eliminaDoppi() {
  const { certi, fatCerte } = analizzaDoppi(); let n = 0;
  for (const c of certi) if (await unisciPagamenti(c.tieni.id, c.via.id)) n++;
  const rows = [];
  for (const { f, tieni } of fatCerte) { n += (f.pagamentiBanca || []).length - tieni.length; const { id, ...data } = f; rows.push({ col: 'fatture', id, data: Object.assign(data, { pagamentiBanca: tieni }) }); }
  if (rows.length) await store.bulkPut(rows);
  return n;
}
