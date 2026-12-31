// RiBa pagate e fatture (1.111): per ogni effetto di una distinta (effetti-parse.js) la fattura, o le fatture con le loro note di
// credito, della stessa ditta. La distinta si firma di solito 0-25 giorni prima della scadenza e la banca addebita alla scadenza,
// con un movimento solo e senza numeri: perciò il pagamento prende la data di scadenza della fattura, la stessa che avrebbe
// dall'estratto conto, e così non si registra due volte.
import { S } from '../state.js';
import { N, diff, today } from '../util.js';
import { r2 } from '../numeri.js';
import { statoPagamento, movimentiSegnati, dueContabili, voceProposta, parole, somma } from './pagamenti-fatture.js';
import { idPagamento, segnaDoppi } from './paghe-movimenti.js';

const PRIMA = 12, DOPO = 45; // giorni fra la distinta e la scadenza della fattura
const idEffetto = e => 'b' + idPagamento({ data: e.id, importo: 0, descrizione: 'effetto' }).slice(1);
const scad = f => f.scadenza || f.data || '';
const vicina = (d, data) => { const g = diff(data, d); return g >= -PRIMA && g <= DOPO; };
const lontana = (d, data) => { const g = diff(data, d); return g >= -3 ? Math.abs(g) : 100 - g; }; // prima quelle che scadono dopo la distinta

// sigle scritte con i punti o gli spazi: "CO.PRO." = COPRO, "F I N T A" = FINTA (le forme societarie restano fuori con parole())
const sigle = s => String(s || '').toUpperCase().replace(/\bS\.?\s?(?:R\.?\s?L|P\.?\s?A|N\.?\s?C|A\.?\s?S|S)\b\.?/g, ' ').replace(/\b(?:(?:[A-Z]{1,3}\.){2,}|(?:[A-Z]{1,2}[. ]\s?){2,}(?![A-Z]{3})(?:[A-Z]{1,2}\b)?)/g, m => ' ' + m.replace(/[^A-Z]/g, '') + ' ');
/** È la stessa ditta? Tutte le parole di uno dei due nomi, almeno due in comune, o la sigla fatta con le iniziali ("AGS"). */
export function stessaDitta(ditta, effetto) {
  const a = parole(sigle(ditta)), b = parole(sigle(effetto)); const hit = a.filter(w => b.includes(w));
  if (hit.length) return hit.length >= 2 || hit.length === a.length || hit.length === b.length;
  return b.length === 1 && b[0].length <= 4 && a.length === b[0].length && a.map(w => w[0]).join('') === b[0];
}

/** Fatture per un effetto: { scelte, motivo, data, proposte } oppure { doppio, scelte } se il pagamento c'è già. */
export function fatturaEffetto(e, gia = new Set(), usati = new Set(), propri = new Set()) {
  const sue = S.fatture.filter(f => f.tipo === 'Acquisto' && f.data && f.data <= e.data && diff(f.data, e.data) <= 730 && stessaDitta(f.controparte, e.beneficiario));
  const aperte = sue.filter(f => !gia.has(f.id)).map(f => ({ f, res: r2((N(f.totale) < 0 ? -1 : 1) * statoPagamento(f).residuo) })).filter(x => Math.abs(x.res) > 0.01);
  const uguale = v => Math.abs(v - e.importo) < 0.01;
  const proposte = aperte.filter(x => x.res > 0).sort((a, b) => lontana(scad(a.f), e.data) - lontana(scad(b.f), e.data)).slice(0, 25).map(x => voceProposta(x.f, x.res));
  const esatte = aperte.filter(x => uguale(x.res)).sort((a, b) => lontana(scad(a.f), e.data) - lontana(scad(b.f), e.data));
  const buona = esatte.find(x => vicina(scad(x.f), e.data));
  // già pagata da un altro documento (di solito l'estratto conto, con la data dell'addebito): vale se è più vicina di quella aperta
  const pag = movimentiSegnati().filter(x => x.tipo === 'Acquisto' && !usati.has(x.mov) && !propri.has(x.mov) && !dueContabili(x.mov, idEffetto(e)) && uguale(x.importo) && vicina(x.data, e.data) && x.fatture.some(f => stessaDitta(f.controparte, e.beneficiario)))
    .sort((a, b) => lontana(a.data, e.data) - lontana(b.data, e.data))[0];
  if (pag && (!buona || lontana(pag.data, e.data) <= lontana(scad(buona.f), e.data) + 3)) {
    usati.add(pag.mov); return { scelte: pag.fatture.map(f => f.id), proposte: [], motivo: '', doppio: `già registrato il ${pag.data.split('-').reverse().join('/')}${pag.fonte ? ' da ' + pag.fonte : ''}` };
  }
  const esito = (xs, motivo) => ({ scelte: xs.map(x => x.f.id), motivo, proposte, data: dataAddebito(xs.map(x => x.f), e.data) });
  if (buona) return esito([buona], 'scadenza e importo');
  // tutte le fatture (e le note di credito) che scadono lo stesso giorno
  const giorni = new Map(); for (const x of aperte) if (vicina(scad(x.f), e.data)) giorni.set(scad(x.f), [...(giorni.get(scad(x.f)) || []), x]);
  const insieme = [...giorni].filter(([, xs]) => xs.length > 1 && uguale(r2(xs.reduce((t, x) => t + x.res, 0)))).sort((a, b) => lontana(a[0], e.data) - lontana(b[0], e.data))[0];
  if (insieme) return esito(insieme[1], 'scadenza e importo');
  // due o tre documenti vicini (anche una nota di credito) che fanno l'importo al centesimo: valgono da soli se c'è un modo solo
  const vic = aperte.filter(x => vicina(scad(x.f), e.data) && x.res > 0).sort((a, b) => scad(a.f).localeCompare(scad(b.f))).slice(-12);
  const note = aperte.filter(x => x.res < 0 && diff(x.f.data, e.data) <= 200).slice(-6); const cent = v => Math.round(v * 100), tot = cent(e.importo);
  const modi = []; const tutti = [...vic, ...note];
  const cerca = (i, sel, t) => { if (sel.length > 1 && t === tot && sel[0].res > 0) modi.push(sel); if (sel.length < 3) for (let k = i; k < tutti.length; k++) cerca(k + 1, [...sel, tutti[k]], t + cent(tutti[k].res)); };
  cerca(0, [], 0);
  const giorniFra = xs => { const d = xs.filter(x => x.res > 0).map(x => scad(x.f)).sort(); return diff(d[0], d[d.length - 1]); };
  if (modi.length) { modi.sort((a, b) => a.length - b.length || giorniFra(a) - giorniFra(b)); return esito(modi[0], modi.length === 1 && giorniFra(modi[0]) <= 15 ? 'scadenza e importo' : `${modi[0].length} documenti insieme`); }
  const b = somma(vic.map(x => cent(x.res)), tot); if (b) return esito(b.map(i => vic[i]), `${b.length} fatture insieme`);
  if (esatte.length) return esito([esatte[0]], "importo, ma la scadenza è lontana");
  return { scelte: [], motivo: '', proposte, data: e.data };
}
/** La data dell'addebito: la scadenza più lontana fra le fatture vere, mai prima della distinta né nel futuro. */
function dataAddebito(fs, data) {
  const s = fs.filter(f => N(f.totale) > 0).map(scad).filter(d => vicina(d, data)).sort().pop() || data;
  return s > data && s <= today() ? s : data;
}

/** Righe da rivedere o da salvare, come quelle delle contabili di bonifico. Gli effetti rifiutati non sono pagamenti. */
export function righeEffetti(eff, file) {
  const presenti = new Set(S.fatture.flatMap(f => (f.pagamentiBanca || []).map(p => p.mov))); const propri = new Set(eff.map(idEffetto)); const gia = new Set(), usati = new Set();
  return segnaDoppi(eff.map(e => {
    const id = idEffetto(e); const descrizione = `${e.beneficiario || 'Ditta non letta'} · RiBa ${e.id}`;
    const base = { id, data: e.data, importo: r2(e.importo), descrizione, beneficiario: e.beneficiario, iban: '', causale: `${e.rifiutato ? 'RiBa rifiutata' : 'RiBa'} ${e.id}`, modalita: 'riba', idBanca: e.id, fonte: file, comp: '', fatt: [], proposte: [], motivo: '', gia: presenti.has(id), sel: false, tipo: 'ignora', effetto: true };
    if (e.rifiutato) return Object.assign(base, { rifiutato: true, altro: true });
    if (presenti.has(id)) return Object.assign(base, { tipo: 'fattura', fatt: S.fatture.filter(f => (f.pagamentiBanca || []).some(p => p.mov === id)).map(f => f.id) });
    const c = fatturaEffetto(e, gia, usati, propri); base.proposte = c.proposte;
    if (c.doppio) return Object.assign(base, { tipo: 'fattura', fatt: c.scelte, doppio: c.doppio, gia: true });
    if (!c.scelte.length) return base;
    c.scelte.forEach(x => gia.add(x)); return Object.assign(base, { tipo: 'fattura', fatt: c.scelte, motivo: c.motivo, data: c.data, sel: true });
  }));
}
