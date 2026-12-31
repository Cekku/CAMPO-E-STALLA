// Mutui e finanziamenti (1.110.0): un mutuo per numero, dai documenti letti (mutui-doc.js) e dalle rate trovate in banca.
//
// Record in econfig (riservata al titolare):
//  mt-<impronta>  { tipo: 'mutuoDoc', impronta, docId, nomeFile, tipoDoc, dataDoc, letto, lettore, esito: ok|altro|nonletto,
//                   genere: piano|certificazione|rate, doc }   i documenti (di solito dall'archivio del PC)
//  mn-<chiave>    { tipo: 'mutuoNote', chiave, nome, estinto }  quello che scrive il titolare
// Vale il piano più recente. Una rata è pagata se lo dice il piano (Banca 360) o se c'è l'addebito in banca; se la data è
// passata senza prova conta lo stesso come pagata nel debito residuo, ma la pagina lo dice.
import { S } from '../state.js';
import * as store from '../store.js';
import { N, today } from '../util.js';
import { r2 } from '../numeri.js';
import { memo } from './dati-base.js';
import { movimentiBanca } from './centri.js';
import { rataMutuo, mesiFra } from './personale-doc.js';
import { chiaveMutuo, leggiMutuo } from './mutui-doc.js';

/** Versione dei lettori: aumentandola i documenti già visti si rileggono una volta. */
export const LETTORE_MUTUI = 1;
export const TIPI_MUTUI = ['Piano-ammortamento', 'Piano-di-ammortamento', 'Finanziamento'];

/** Campi del record dal testo di un documento. */
export function classificaMutuo(testo) {
  if (!testo) return { esito: 'nonletto', motivo: 'il documento non ha testo leggibile', lettore: LETTORE_MUTUI };
  const r = leggiMutuo(testo);
  return r ? { esito: 'ok', genere: r.genere, doc: r.doc, lettore: LETTORE_MUTUI } : { esito: 'altro', motivo: 'non è un piano di ammortamento, una certificazione o un prospetto con le rate', lettore: LETTORE_MUTUI };
}
export const documentiMutui = () => S.econfig.filter(x => x.tipo === 'mutuoDoc' && x.esito === 'ok' && x.doc);

/** Rate addebitate, per numero di mutuo: dai movimenti della banca e dai prospetti del conto. */
function addebiti() {
  const per = new Map(), metti = (k, x) => { if (k && x.data) per.set(k, [...(per.get(k) || []), x]); };
  for (const m of movimentiBanca()) {
    if (m.entrata) continue; const r = rataMutuo(m.descrizione); if (!r || !r.numero) continue;
    metti(chiaveMutuo(r.numero), { data: r.scadenza || m.data, capitale: r.capitale ?? null, interessi: r.interessi ?? null, totale: N(m.importo), fonte: 'banca' });
  }
  for (const d of documentiMutui()) if (d.genere === 'rate') for (const r of d.doc.rate) metti(r.chiave, { data: r.data, capitale: r.capitale, interessi: r.interessi, totale: r.totale, fonte: 'prospetto' });
  return per;
}

/** Tutti i mutui, aperti prima. Si rifanno solo se cambiano i dati o il giorno: il risultato non va modificato. */
export const mutui = () => memo('mutui', [S.econfig, today()], calcola);
function calcola() {
  const T = today(), D = documentiMutui(), A = addebiti(), piani = new Map(), cert = new Map();
  const quando = x => x.doc.situazione || x.dataDoc || '';
  for (const d of D) if (d.genere === 'piano') { const o = piani.get(d.doc.chiave); if (!o || quando(d) > quando(o) || (quando(d) === quando(o) && String(d.letto) > String(o.letto))) piani.set(d.doc.chiave, d); }
  for (const d of D) if (d.genere === 'certificazione') for (const c of d.doc.mutui) cert.set(c.chiave, [...(cert.get(c.chiave) || []), Object.assign({ nomeFile: d.nomeFile, impronta: d.impronta }, c)]);
  const out = [];
  for (const [chiave, d] of piani) {
    const p = d.doc, note = S.econfig.find(x => x.id === 'mn-' + chiave) || {}, add = A.get(chiave) || [], usati = new Set();
    const rate = p.rate.map(r => {
      const a = add.find(x => !usati.has(x) && mesiFra(x.data, r.data) === 0); if (a) usati.add(a);
      // l'addebito vero vale più del piano: con il tasso variabile la rata cambia
      return Object.assign({}, r, a ? { totale: a.totale, ...(a.interessi != null && a.fonte === 'prospetto' ? { interessi: a.interessi } : {}) } : {}, { prova: a ? 'banca' : r.pagata ? 'piano' : '', fatta: !!a || !!r.pagata || r.data < T });
    });
    let k = -1; rate.forEach((r, i) => { if (r.fatta) k = i; });
    const provata = rate.filter(r => r.prova).pop() || null, estinto = note.estinto || null, chiuso = !!(estinto && estinto <= T);
    const residuo = chiuso ? 0 : k < 0 ? p.erogato : rate[k].residuo, future = chiuso ? [] : rate.slice(k + 1).filter(r => r.totale > 0);
    const C = (cert.get(chiave) || []).map(c => { const r = rate.filter(x => x.data <= c.al).pop(); return Object.assign({}, c, { piano: r ? r.residuo : p.erogato, torna: Math.abs((r ? r.residuo : p.erogato) - c.residuo) < 0.02 }); }).sort((a, b) => b.al.localeCompare(a.al));
    out.push({
      chiave, id: d.id, nome: note.nome || `${p.banca} n. ${chiave}`, note, banca: p.banca, numero: p.numero, importo: p.importo, erogato: p.erogato, tasso: p.tasso, mesi: p.mesi, stipula: p.stipula || (C.find(c => c.stipula) || {}).stipula || null, scadenza: p.scadenza,
      rate, residuo, prossima: future[0] || null, mancano: future.length, interessiFuturi: r2(future.reduce((s, r) => s + r.interessi, 0)), chiuso, estinto, aperto: !chiuso && residuo > 0.005,
      provataFino: provata ? provata.data : null, senzaProva: rate.filter(r => r.fatta && !r.prova && r.totale > 0 && (!provata || r.data > provata.data)).length, stimate: p.stimate || 0, nonTorna: p.torna === false,
      certificati: C, piano: { nomeFile: d.nomeFile, impronta: d.impronta, docId: d.docId, situazione: quando(d) || null },
      daErogare: p.importo - p.erogato > 0.005 ? r2(p.importo - p.erogato) : 0,
    });
  }
  return out.sort((a, b) => Number(b.aperto) - Number(a.aperto) || b.residuo - a.residuo);
}
export const mutuo = chiave => mutui().find(m => m.chiave === chiave) || null;
/** Il mutuo con questo numero ha già il suo piano? (allora le rate vengono da lì) */
export const conPiano = numero => !!numero && mutui().some(m => m.chiave === chiaveMutuo(numero));
/** Numeri di mutuo visti in banca ma senza un piano di ammortamento letto. */
export const senzaPiano = () => [...addebiti().keys()].filter(k => !mutui().some(m => m.chiave === k));

/** Rate ancora da pagare fra due date, di tutti i mutui aperti. */
export const rateFra = (da, a) => mutui().filter(m => m.aperto).flatMap(m => m.rate.filter(r => !r.fatta && r.totale > 0 && r.data >= da && r.data <= a).map(r => ({ m, r }))).sort((x, y) => x.r.data.localeCompare(y.r.data));

/** Anno per anno da quello in corso: rate, quote, debito a fine anno. L'anno in corso conta tutte le sue rate. */
export function perAnno() {
  const L = mutui().filter(m => m.aperto); if (!L.length) return [];
  const y0 = +today().slice(0, 4), y1 = Math.max(...L.map(m => +m.scadenza.slice(0, 4))), out = [];
  for (let y = y0; y <= y1; y++) {
    const rs = L.flatMap(m => m.rate.filter(r => +r.data.slice(0, 4) === y)), s = k => r2(rs.reduce((t, r) => t + N(r[k]), 0));
    const fine = r2(L.reduce((t, m) => { const r = m.rate.filter(x => x.data <= `${y}-12-31`).pop(); return t + (r ? r.residuo : m.erogato); }, 0));
    out.push({ anno: y, totale: s('totale'), capitale: s('capitale'), interessi: s('interessi'), residuo: fine });
  }
  return out;
}

const vivi = o => Object.fromEntries(Object.entries(o).filter(([k, v]) => k !== 'id' && v !== '' && v != null));
export async function salvaNote(chiave, patch) {
  const old = S.econfig.find(x => x.id === 'mn-' + chiave) || {};
  await store.put('econfig', 'mn-' + chiave, vivi(Object.assign({}, old, { tipo: 'mutuoNote', chiave }, patch)));
}
/** Documento caricato a mano (Carica documenti). */
export async function salvaDocumento(x) {
  await store.put('econfig', 'mt-' + x.imp, { tipo: 'mutuoDoc', impronta: x.imp, nomeFile: x.nome, tipoDoc: '', dataDoc: x.doc.situazione || '', letto: today(), lettore: LETTORE_MUTUI, esito: 'ok', genere: x.genere, doc: x.doc });
}
