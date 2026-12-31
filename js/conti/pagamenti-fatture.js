// Pagamenti della banca e fatture: numeri e date nelle causali, fattura giusta per un movimento, segno di "pagata".
// Lo usano banca.js (estratti conto) e paghe.js (contabili): qui non si richiama nessuno dei due.
import { S } from '../state.js';
import * as store from '../store.js';
import { N, diff, okD, today } from '../util.js';
import { r2 } from '../numeri.js';

/* ---------------- abbinamento alle fatture ---------------- */
const VUOTE = new Set(['SRL', 'SPA', 'SNC', 'SAS', 'SS', 'SOC', 'SOCIETA', 'COOP', 'COOPERATIVA', 'AGRICOLA', 'AZIENDA', 'AZ', 'AGR', 'DI', 'DEL', 'DELLA', 'DEI', 'E', 'ED', 'IN', 'ITALIA', 'S', 'R', 'L', 'P', 'A', 'ARL', 'UNIPERSONALE', 'GROUP', 'SERVIZI', 'IMPRESA', 'DITTA', 'FRATELLI', 'F', 'LLI', 'CONSORZIO', 'SOCIALE', 'SEMPLICE']);
export const parole = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(w => w.length >= 3 && !VUOTE.has(w));
const numFatt = s => String(s || '').toUpperCase().replace(/^0+/, '').replace(/[^A-Z0-9]/g, '');

// numero di fattura come gruppi di cifre in ordine, senza zeri davanti, lettere e anno ("FA/0321/2020" → 321, "2/03" → 2 3)
const gruppi = s => { const g = (String(s || '').match(/\d+/g) || []).map(x => x.replace(/^0+/, '')).filter(Boolean); const senza = g.filter(x => !/^20\d\d$/.test(x)); return senza.length ? senza : g; };
const gruppoUguale = (a, b) => a === b || [[a, b], [b, a]].some(([x, y]) => x.length > y.length + 1 && new RegExp('^20\\d\\d0*' + y + '$').test(x));   // "2022000827" = 827 del 2022
/** Stesso numero: tutti i gruppi uguali, oppure uno è scritto corto ("6" per "6/001", "006808" per "GEN25AG-006808"). */
function stessoNumero(a, b) {
  if (a.length === b.length) return a.every((x, i) => gruppoUguale(x, b[i]));
  const [corto, lungo] = a.length < b.length ? [a, b] : [b, a]; if (corto.length !== 1) return false;
  return gruppoUguale(corto[0], lungo[0]) || (corto[0].length >= 3 && gruppoUguale(corto[0], lungo[lungo.length - 1]));
}
/** Le due ditte hanno almeno una parola in comune nel nome. */
export const nomeInComune = (a, b) => { const y = new Set(parole(b)); return parole(a).some(w => y.has(w)); };
/** Il numero scritto nella causale dopo "fattura" è quello della fattura? true, false, o null se la causale non ha un numero. */
export function numeroTorna(causale, numero) {
  const x = /(?:\bFATT(?!OR)\w*|\bFT\b|\bDOCUMENT\w*\s+N)(.*)$/i.exec(String(causale || '')); if (!x) return null;
  // le date e i codici lunghi della banca non sono numeri di fattura; un anno da solo ("saldo ft mese di maggio 2025") non dice che è un'altra
  const scritti = x[1].replace(/\b\d{1,2}[/.-]\d{1,2}[/.-](?:20)?\d{2}\b/g, ' ').split(/[\s,;]+/).filter(w => /[1-9]/.test(w)); const suoi = gruppi(numero);
  const numeri = scritti.filter(w => !/^20\d\d$/.test(w)); if (!suoi.length || !scritti.length) return null;
  const torna = (numeri.length ? numeri : scritti).some(w => stessoNumero(gruppi(w), suoi)); return torna || (numeri.some(w => !/\d{18}/.test(w)) ? false : null);
}

/** Data della fattura scritta nella causale ("Saldo fattura n. 2 del 31/12/2025"), o ''. */
export function dataInCausale(causale) {
  const x = /(?:\bFATT(?!OR)\w*|\bFT\b).*?\bDEL\s*(\d{1,2})[/.-](\d{1,2})[/.-]((?:20)?\d{2})(?!\d)/i.exec(String(causale || '')); if (!x) return '';
  const d = `${x[3].length === 2 ? '20' + x[3] : x[3]}-${x[2].padStart(2, '0')}-${x[1].padStart(2, '0')}`; return okD(d) ? d : '';
}

/** Pagamenti già segnati sulle fatture, uno per movimento: un movimento che paga più fatture ha la somma delle sue parti. */
export function movimentiSegnati() {
  const g = new Map();
  for (const f of S.fatture) for (const p of f.pagamentiBanca || []) {
    if (!p.mov || !p.data) continue;
    const k = f.tipo + '|' + p.mov; const x = g.get(k) || { mov: p.mov, tipo: f.tipo, data: p.data, importo: 0, fonte: p.fonte || '', descrizione: p.descrizione || '', fatture: [] };
    x.importo = r2(x.importo + Math.abs(N(p.importo))); x.fatture.push(f); g.set(k, x);
  }
  return [...g.values()];
}
const distanza = (a, b) => Math.abs(diff(a, b));
export const contabile = id => /^[bp]/.test(String(id)); // id dei bonifici letti dalle contabili (paghe.js); quelli degli estratti iniziano con m
/** Due contabili con id diversi sono due bonifici veri, anche con la stessa ditta e lo stesso importo. */
export const dueContabili = (a, b) => a !== b && contabile(a) && contabile(b);
export const voceProposta = (f, residuo) => ({ id: f.id, testo: `${f.controparte} n. ${f.numero} del ${String(f.data || '').split('-').reverse().join('/')} · ${residuo.toLocaleString('it-IT', { minimumFractionDigits: 2 })} €` });
// una RiBa letta dalla distinta ha la data della scadenza: l'addebito vero può arrivare fino a due settimane dopo
// (se la distinta è stata letta prima della scadenza il pagamento ha la data della distinta: si guarda anche la scadenza delle fatture)
const deRiba = x => /\bRiBa 20\d\dA\d{7}/.test(x.descrizione);
const quantoLontano = (x, m) => distanza(x.data, m.data) <= 5 || (deRiba(x) && !contabile(m.id) && [x.data, ...x.fatture.map(f => f.scadenza)].some(d => d && distanza(d, m.data) <= 16));
/** Per i movimenti di un documento (ids: i loro codici): cerca se il pagamento è già sulle fatture da un altro documento
 *  (contabile prima, estratto conto dopo, o al contrario): stesso importo, data entro 5 giorni, stessa ditta. Ogni pagamento
 *  già segnato vale una volta sola. Ritorna una funzione (m, file) → { fatture, certo, altro, testo } o null.
 *  certo = è lo stesso pagamento; altro = quello segnato dice nella sua causale il numero di un'altra fattura. */
export function cercaGiaSegnati(ids = []) {
  const propri = new Set(ids); const tutti = movimentiSegnati().filter(x => !propri.has(x.mov)); const usati = new Set();
  return (m, file) => {
    if (!m.data) return null;
    const tipo = m.importo < 0 ? 'Acquisto' : 'Vendita'; const imp = Math.abs(m.importo);
    const desc = ' ' + [m.beneficiario, m.descrizione].join(' ').toUpperCase().replace(/[^A-Z0-9]+/g, ' ') + ' ';
    const trovati = tutti.filter(x => !usati.has(x) && x.tipo === tipo && x.mov !== m.id && Math.abs(x.importo - imp) < 0.01 && quantoLontano(x, m) && (!file || x.fonte !== file) && !dueContabili(x.mov, m.id)
      && x.fatture.some(f => { const ws = parole(f.controparte); const hit = ws.filter(w => desc.includes(' ' + w + ' ')); return hit.length >= 2 || (hit.length && (hit.length === ws.length || hit[0].length >= 5)); }))
      .map(x => { const n = x.fatture.map(f => numeroTorna(m.descrizione, f.numero)); return { x, num: n.includes(true) ? 2 : n.includes(false) ? 0 : 1 }; })
      .sort((a, b) => b.num - a.num || distanza(a.x.data, m.data) - distanza(b.x.data, m.data));
    if (!trovati.length) return null;
    const { x, num } = trovati[0];
    // fra due estratti conto è certo solo nello stesso giorno (lo stesso movimento in due stampe): se no possono essere due pagamenti veri
    const certo = num > 0 && (contabile(x.mov) !== contabile(m.id) || x.data === m.data); if (certo) usati.add(x);
    return { certo, altro: num === 0 && x.fatture.some(f => numeroTorna(x.descrizione, f.numero) === true), fatture: x.fatture, testo: `già registrato il ${x.data.split('-').reverse().join('/')}${x.fonte ? ' da ' + x.fonte : ''}` };
  };
}
/** Fattura proposta per un movimento, tenendo conto dei pagamenti già segnati da questo o da altri documenti.
 *  Se resta un dubbio lo dice il motivo: l'automatico salva da solo solo "numero e importo" e "nome e importo". */
export function fatturaPer(m, file, gia, cerca) {
  const sue = S.fatture.filter(f => (f.pagamentiBanca || []).some(p => p.mov === m.id));
  if (sue.length) return { scelte: sue.map(f => f.id), proposte: sue.map(f => voceProposta(f, Math.abs(N(f.totale)))), motivo: '', salvato: true };
  const g = cerca(m, file);
  if (g && g.certo) return { scelte: g.fatture.map(f => f.id), proposte: g.fatture.map(f => voceProposta(f, Math.abs(N(f.totale)))), motivo: '', doppio: g.testo };
  const c = candidateFatture(m, gia); if (!/^(numero|nome) e importo$/.test(c.motivo)) return c;
  const fs = c.scelte.map(id => S.fatture.find(f => f.id === id)); const dc = dataInCausale(m.descrizione);
  if (g && !(g.altro && c.motivo === 'numero e importo')) c.motivo = 'stessa ditta e importo di un pagamento già registrato';
  else if (c.motivo === 'nome e importo' && fs.every(f => numeroTorna(m.descrizione, f.numero) === false)) c.motivo += ', ma la causale ha un altro numero';
  else if (dc && !fs.some(f => distanza(f.data, dc) <= 60)) c.motivo += ", ma la causale ha un'altra data";
  else if (c.motivo === 'nome e importo' && !dc && fs.every(f => distanza(f.data, m.data) > 365 && numeroTorna(m.descrizione, f.numero) !== true)) c.motivo += ", ma la fattura è di più di un anno prima";
  return c;
}
/** Righe rimaste da controllare: nel frattempo il pagamento può essere arrivato da un altro documento. */
export function aggiornaDaControllare(righe) {
  const cerca = cercaGiaSegnati(righe.map(r => r.id)); const segnati = new Set(S.fatture.flatMap(f => (f.pagamentiBanca || []).map(p => p.mov)));
  return righe.map(r => {
    if (r.tipo !== 'fattura' || r.gia) return r;
    if (segnati.has(r.id)) return Object.assign({}, r, { gia: true, sel: false });
    const g = cerca({ id: r.id, data: r.data, importo: r.entrata ? r.importo : -r.importo, descrizione: r.descrizione, beneficiario: r.beneficiario }, r.fonte);
    return g && g.certo ? Object.assign({}, r, { gia: true, sel: false, doppio: g.testo }) : r;
  });
}

/** Stato del pagamento di una fattura dai movimenti abbinati. */
export function statoPagamento(f) {
  // `nota` = parte chiusa con una nota di credito invece che con i soldi (e, sulla nota, la parte usata)
  // la ritenuta d'acconto trattenuta al professionista chiude la fattura come il resto: il bonifico è al netto
  const tot = Math.abs(N(f.totale)); const pag = r2((f.pagamentiBanca || []).reduce((t, p) => t + N(p.importo) + N(p.ritenuta) + N(p.nota), 0));
  if (!tot) return { pagato: pag, residuo: 0, stato: pag ? 'pagata' : '' };
  const residuo = r2(tot - pag);
  return { pagato: pag, residuo, stato: residuo <= 0.01 ? 'pagata' : pag > 0 ? 'in parte' : f.scadenza && f.scadenza < today() ? 'scaduta' : 'da pagare' };
}
/** Fra fatture uguali della stessa ditta (canoni): la più vecchia ancora aperta, ma se è di oltre sei mesi prima vale quella
 *  con la scadenza più vicina al pagamento: le vecchie sono state pagate in anni di cui mancano gli estratti conto. */
function tempoGiusto(dallaPiuNuova, data) {
  const vecchia = dallaPiuNuova[dallaPiuNuova.length - 1]; if (distanza(vecchia.f.data, data) <= 183) return vecchia;
  const quando = x => distanza(x.f.scadenza || x.f.data, data); return [...dallaPiuNuova].sort((a, b) => quando(a) - quando(b))[0];
}
/** Ritenuta d'acconto (20% del compenso, senza la cassa del 2, 4 o 5% e senza il bollo da 2 €) se spiega giusto la differenza fra fattura e bonifico; se no 0. */
export function ritenutaTrattenuta(f, pagato) {
  const tot = N(f.totale), imp = N(f.imponibile), manca = r2(tot - pagato);
  if (f.tipo !== 'Acquisto' || (f.pagamentiBanca || []).length || tot <= 0 || manca <= 0) return 0;
  if (N(f.ritenuta)) return Math.abs(tot - imp - N(f.iva)) <= 2.01 && Math.abs(N(f.ritenuta) - manca) <= 0.02 ? manca : 0; // totale al netto: non manca niente
  // ritenuta non letta: senza cassa un acconto dell'80% sarebbe uguale, quindi vale solo per una parcella
  const casse = /^TD0[36]/.test(f.tipoDoc || '') ? [1, 1.02, 1.04, 1.05] : [1.02, 1.04, 1.05];
  return [0, 2].some(bollo => casse.some(c => Math.abs((imp - bollo) / c * 0.2 - manca) <= 0.02)) ? manca : 0;
}
/** Fatture candidate per un movimento: stessa controparte, importo uguale al totale (o alla somma di più fatture), numero nella causale. */
export function candidateFatture(m, gia = new Map()) {
  const tipo = m.importo < 0 ? 'Acquisto' : 'Vendita'; const imp = Math.abs(m.importo);
  const desc = ' ' + String(m.descrizione || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ') + ' ';
  const descN = String(m.descrizione || '').toUpperCase();
  const aperte = S.fatture.filter(f => f.tipo === tipo && (f.data || '') <= m.data && (f.data || '') >= String(+m.data.slice(0, 4) - 2) + m.data.slice(4)).map(f => { const st = statoPagamento(f); return { f, residuo: r2(st.residuo - (gia.get(f.id) || 0)) }; }).filter(x => x.residuo > 0.01);
  const conNome = aperte.map(x => { const ws = parole(x.f.controparte); const hit = ws.filter(w => desc.includes(' ' + w + ' ')).length; return Object.assign(x, { hit, nomeOk: ws.length && (hit === ws.length || hit >= 2 || (hit === 1 && ws.find(w => desc.includes(' ' + w + ' ')).length >= 5)) }); });
  // molte ditte ripartono da 1 ogni anno: a parità di numero vale la fattura con la data scritta nella causale
  const dc = dataInCausale(m.descrizione); const lontana = x => (dc ? distanza(x.f.data, dc) : 0);
  // numero della fattura scritto nella causale
  const conNumero = conNome.filter(x => { const n = numFatt(x.f.numero); return n.length >= 2 && new RegExp('(?:FATT\\w*|FT|N)\\.?\\s*(?:N\\.?|NR\\.?|NUM\\.?)?\\s*0*' + String(x.f.numero).replace(/^0+/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![0-9])', 'i').test(descN); });
  const esatti = x => Math.abs(x.residuo - imp) < 0.01;
  let scelta = null, motivo = '';
  const n1 = conNumero.filter(esatti).sort((a, b) => Number(!!b.nomeOk) - Number(!!a.nomeOk) || lontana(a) - lontana(b)); if (n1.length) { scelta = [n1[0]]; motivo = 'numero e importo'; }
  // con più fatture dello stesso importo vince quella con il numero scritto nella causale (anche di una cifra sola)
  if (!scelta) { const tutte = conNome.filter(x => x.nomeOk && esatti(x)); const col = tutte.filter(x => numeroTorna(m.descrizione, x.f.numero) === true); const c = (col.length ? col : tutte).sort((a, b) => lontana(b) - lontana(a) || (b.f.data || '').localeCompare(a.f.data || '')); if (c.length) { scelta = [col.length || dc ? c[c.length - 1] : tempoGiusto(c, m.data)]; motivo = 'nome e importo'; } }
  // professionista pagato al netto della ritenuta: la fattura può arrivare qualche giorno dopo il pagamento dell'avviso di parcella
  if (!scelta && tipo === 'Acquisto') { const c = S.fatture.filter(f => nomeInComune(f.controparte, m.descrizione) && !gia.get(f.id) && diff(m.data, f.data) <= 15 && diff(f.data, m.data) <= 183 && ritenutaTrattenuta(f, imp)); if (c.length === 1) { scelta = [{ f: c[0], residuo: N(c[0].totale) }]; motivo = 'nome e importo'; } }
  if (!scelta && conNumero.length === 1) { scelta = conNumero; motivo = 'numero nella causale'; }
  if (!scelta) {
    // più fatture della stessa controparte pagate insieme
    const st = conNome.filter(x => x.nomeOk).sort((a, b) => (a.f.data || '').localeCompare(b.f.data || '')).slice(-14);
    const cent = Math.round(imp * 100); const best = somma(st.map(x => Math.round(x.residuo * 100)), cent);
    if (best) { scelta = best.map(i => st[i]); motivo = best.length > 1 ? `${best.length} fatture insieme` : 'nome e importo'; }
  }
  if (!scelta) { const c = conNome.filter(esatti); if (c.length === 1) { scelta = c; motivo = 'solo importo'; } }
  const proposte = [...new Set([...conNumero, ...conNome.filter(x => x.nomeOk), ...conNome.filter(x => Math.abs(x.residuo - imp) <= Math.max(1, imp * 0.03))])].slice(0, 25);
  return { tipo, scelte: scelta ? scelta.map(x => x.f.id) : [], motivo, proposte: proposte.map(x => voceProposta(x.f, x.residuo)) };
}
// sottoinsieme di importi (in centesimi) che dà esattamente il totale: il più recente possibile, al massimo 14 elementi
export function somma(v, t) {
  const n = v.length; if (!n || t <= 0) return null;
  let best = null;
  const rec = (i, s, sel) => { if (best) return; if (s === t) { best = [...sel]; return; } if (i < 0 || s > t) return; sel.push(i); rec(i - 1, s + v[i], sel); sel.pop(); rec(i - 1, s, sel); };
  rec(n - 1, 0, []); return best ? best.sort((a, b) => a - b) : null;
}

/** Registra il pagamento (o l'incasso) sulle fatture scelte, ripartendo l'importo in ordine di data. */
export async function registraSuFatture(m, ids, fonte, imp) {
  const rows = []; const tutte = ids.map(id => S.fatture.find(f => f.id === id)).filter(Boolean).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
  // note di credito tolte dal pagamento: si chiudono qui, e il loro importo chiude la stessa parte delle fatture
  const note = tutte.filter(f => N(f.totale) < 0), fs = note.length && note.length < tutte.length ? tutte.filter(f => !note.includes(f)) : tutte; let credito = 0;
  if (fs !== tutte) for (const f of note) {
    const { id, ...data } = f; const pb = (data.pagamentiBanca || []).filter(p => p.mov !== m.id); const v = statoPagamento({ ...f, pagamentiBanca: pb }).residuo; credito = r2(credito + v);
    pb.push({ mov: m.id, data: m.data, importo: 0, nota: v, descrizione: String(m.descrizione || '').slice(0, 160), fonte, ...(imp ? { imp } : {}) }); rows.push({ col: 'fatture', id, data: Object.assign(data, { pagamentiBanca: pb }) });
  }
  let resto = r2(Math.abs(m.importo) + credito);
  fs.forEach((f, i) => {
    const st = statoPagamento(f); const v = i === fs.length - 1 ? resto : Math.min(resto, Math.max(0, st.residuo)); resto = r2(resto - v);
    const { id, ...data } = f; const pb = (data.pagamentiBanca || []).filter(p => p.mov !== m.id); const nota = Math.min(v, credito); credito = r2(credito - nota); const rit = fs.length === 1 && !nota && m.importo < 0 ? ritenutaTrattenuta(Object.assign({}, f, { pagamentiBanca: pb }), v) : 0;
    pb.push({ mov: m.id, data: m.data, importo: r2(v - nota), ...(nota ? { nota: r2(nota) } : {}), descrizione: String(m.descrizione || '').slice(0, 160), fonte, ...(rit ? { ritenuta: rit } : {}), ...(imp ? { imp } : {}) });
    rows.push({ col: 'fatture', id, data: Object.assign(data, { pagamentiBanca: pb }) });
  });
  if (rows.length) await store.bulkPut(rows);
}
/** Pagamenti finiti sulla fattura sbagliata fra due uguali della stessa ditta: la causale dice il numero dell'altra, che è
 *  ancora tutta da pagare con lo stesso importo. Si spostano su quella. Ritorna quanti. */
export async function spostaPagamenti() {
  let n = 0;
  for (const f of [...S.fatture]) for (const p of f.pagamentiBanca || []) {
    if (numeroTorna(p.descrizione, f.numero) !== false) continue;
    const dc = dataInCausale(p.descrizione);
    const altre = S.fatture.filter(x => x.id !== f.id && x.tipo === f.tipo && x.piva && x.piva === f.piva && !(x.pagamentiBanca || []).length && Math.abs(Math.abs(N(x.totale)) - N(p.importo)) < 0.01 && (x.data || '') <= p.data && distanza(x.data, p.data) <= 366 && (!dc || distanza(x.data, dc) <= 5) && numeroTorna(p.descrizione, x.numero) === true);
    if (altre.length !== 1) continue;
    const via = S.fatture.find(x => x.id === f.id); const { id, ...da } = via; const { id: id2, ...a } = altre[0];
    await store.bulkPut([{ col: 'fatture', id, data: Object.assign(da, { pagamentiBanca: da.pagamentiBanca.filter(x => x.mov !== p.mov) }) }, { col: 'fatture', id: id2, data: Object.assign(a, { pagamentiBanca: [Object.assign({}, p, { spostato: f.numero })] }) }]); n++;
  }
  return n;
}
/** Toglie un pagamento da una fattura. Se comprende una nota di credito si toglie da tutte le fatture e note che lo condividono:
 *  a metà il credito risulterebbe usato e insieme ancora libero. */
export async function togliPagamentoFattura(fid, mov) {
  const con = S.fatture.filter(f => (f.pagamentiBanca || []).some(p => p.mov === mov)); const nota = con.some(f => f.pagamentiBanca.some(p => p.mov === mov && p.nota));
  const rows = con.filter(f => nota || f.id === fid).map(f => { const { id, ...data } = f; data.pagamentiBanca = data.pagamentiBanca.filter(p => p.mov !== mov); return { col: 'fatture', id, data }; });
  if (rows.length) await store.bulkPut(rows);
}
export const idMovimento = m => { const k = [m.data, r2(m.importo), String(m.descrizione || '').replace(/\s/g, '').slice(0, 60)].join('|'); let h = 0x811c9dc5; for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return 'm' + h.toString(36); };
