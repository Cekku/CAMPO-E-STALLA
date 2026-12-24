// Estratto conto della banca in PDF (con testo o scansionato): elenco dei movimenti con data, importo e descrizione,
// riconoscimento di beneficiario/ordinante, IBAN e causale, abbinamento alle fatture e ai pagamenti del personale.
import { S } from '../state.js';
import * as store from '../store.js';
import { diff, okD } from '../util.js';
import { leggiNumero, r2 } from '../numeri.js';
import { idMovimento, cercaGiaSegnati, fatturaPer, statoPagamento, registraSuFatture } from './pagamenti-fatture.js';

export * from './pagamenti-fatture.js';

const DATA_RE = /^(\d{2})[/.-](\d{2})[/.-](\d{4})$/;
const IMP_RE = /^[-+]?\d{1,3}(?:\.\d{3})*,\d{2}$|^[-+]?\d+,\d{2}$/;
const iso = s => { const m = DATA_RE.exec(s); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };

/* ---------------- IBAN: correzione degli errori tipici della lettura ottica ---------------- */
function ibanValido(s) {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const r = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, c => String(c.charCodeAt(0) - 55));
  let m = 0; for (const ch of r) m = (m * 10 + +ch) % 97; return m === 1;
}
export function pulisciIban(s) {
  s = String(s || '').toUpperCase().replace(/[^A-Z0-9$]/g, '').replace(/^1T/, 'IT').replace(/^L T|^LT/, 'IT');
  if (ibanValido(s)) return s;
  // il CIN italiano (5° carattere) è una lettera: la lettura ottica lo scambia con cifre o simboli ($ → S, 5 → S, 0 → O, 1 → I)
  if (s.startsWith('IT') && s.length === 27) {
    for (let c = 65; c <= 90; c++) { const t = s.slice(0, 4) + String.fromCharCode(c) + s.slice(5); if (ibanValido(t)) return t; }
  }
  return s.replace(/\$/g, 'S');
}

/* ---------------- lettura della tabella dei movimenti ---------------- */
/** La descrizione di ogni movimento (anc: { top }) dalle righe di testo { top, t } della sua colonna, raggruppate in blocchi
 *  separati dagli spazi tra una riga di tabella e l'altra. '' se il blocco vicino è già di un altro movimento. */
function descrizioniDi(anc, dr) {
  const passi = dr.slice(1).map((r, i) => r.top - dr[i].top).filter(d => d > 3).sort((a, b) => a - b);
  const passo = passi.length ? passi[Math.floor(passi.length / 4)] : 10;
  const blocchi = []; for (const r of dr) { const b = blocchi[blocchi.length - 1]; if (b && r.top - b.fine <= passo * 1.6) { b.righe.push(r); b.fine = r.top; } else blocchi.push({ inizio: r.top, fine: r.top, righe: [r] }); }
  // un blocco con più date dentro (tabella senza spazi): si divide alla riga di ogni data
  const finali = [];
  for (const b of blocchi) {
    const dentro = anc.filter(a => a.top >= b.inizio - 3 && a.top <= b.fine + 3);
    if (dentro.length <= 1) { finali.push(b); continue; }
    dentro.forEach((a, i) => { const fino = dentro[i + 1] ? dentro[i + 1].top - 2 : Infinity; finali.push({ inizio: a.top, fine: a.top, righe: b.righe.filter(r => r.top >= (i ? a.top - 2 : -Infinity) && r.top < fino) }); });
  }
  const usati = new Set();
  return anc.map(a => {
    let best = null, bd = Infinity;
    for (const b of finali) { if (usati.has(b)) continue; const d = a.top < b.inizio - 3 ? b.inizio - a.top : a.top > b.fine + 3 ? a.top - b.fine : 0; if (d < bd) { bd = d; best = b; } }
    return best && bd <= passo * 2.5 ? (usati.add(best), best.righe.map(r => r.t).join(' ')) : '';
  });
}
/**
 * Dalle parole posizionate delle pagine (dal testo del PDF o dalla lettura ottica) ricava i movimenti.
 * Le righe del movimento si riconoscono dalla data a sinistra; la descrizione è la colonna a destra dell'importo
 * e può occupare più righe, sopra e sotto la riga della data.
 */
export function movimentiDaParole(pagine) {
  const out = [];
  for (const pg of pagine) {
    const ws = pg.words.map(w => Object.assign({}, w, { text: String(w.text || '').replace(/[|¦]/g, '').trim() })).filter(w => w.text);
    if (!ws.length) continue;
    const W = pg.width || 595;
    // righe di parole
    const righe = []; for (const w of [...ws].sort((a, b) => a.top - b.top || a.x0 - b.x0)) { const r = righe[righe.length - 1]; if (r && Math.abs(r.top - w.top) < 4.5) { r.w.push(w); r.top = Math.min(r.top, w.top); } else righe.push({ top: w.top, w: [w] }); }
    righe.forEach(r => r.w.sort((a, b) => a.x0 - b.x0));
    // intestazione con le colonne (solo se leggibile)
    const intest = righe.find(r => r.w.some(w => /^DARE$|^USCITE$|^ADDEBITI$/i.test(w.text)) && r.w.some(w => /^AVERE$|^ENTRATE$|^ACCREDITI$/i.test(w.text)));
    const xDare = intest ? ((a => (a.x0 + a.x1) / 2)(intest.w.find(w => /^DARE$|^USCITE$|^ADDEBITI$/i.test(w.text)))) : null;
    const xAvere = intest ? ((a => (a.x0 + a.x1) / 2)(intest.w.find(w => /^AVERE$|^ENTRATE$|^ACCREDITI$/i.test(w.text)))) : null;
    // movimenti: una data nella parte sinistra e l'importo alla sua altezza. Si cerca attorno alla data e non nelle righe
    // di sopra: in certe stampe data, importo e descrizione hanno altezze un po' diverse e finivano in righe separate
    const anc = [];
    const date = ws.filter(w => DATA_RE.test(w.text) && w.x0 < W * 0.45).sort((a, b) => a.top - b.top || a.x0 - b.x0);
    const gruppi = []; for (const w of date) { const g = gruppi[gruppi.length - 1]; if (g && Math.abs(g[0].top - w.top) < 4.5) g.push(w); else gruppi.push([w]); }
    for (const g of gruppi) {
      g.sort((a, b) => a.x0 - b.x0);
      const vicine = ws.filter(w => g.some(d => Math.abs(w.top - d.top) < 4.5)).sort((a, b) => a.x0 - b.x0);
      const iImp = vicine.findIndex(w => IMP_RE.test(w.text.replace(/€$/, '')) && w.x0 > g[g.length - 1].x1 && w.x0 < W * 0.75);
      if (iImp < 0) continue;
      const iw = vicine[iImp]; const prima = vicine[iImp - 1];
      let segno = /^\+/.test(iw.text) ? 1 : /^-/.test(iw.text) ? -1 : 0;
      if (!segno && prima && prima.x1 > iw.x0 - 12 && !DATA_RE.test(prima.text)) segno = /\+/.test(prima.text) ? 1 : /[-–—=~"]/.test(prima.text) ? -1 : 0;
      const xImp = (iw.x0 + iw.x1) / 2;
      if (xDare != null && xAvere != null) segno = Math.abs(xImp - xAvere) < Math.abs(xImp - xDare) ? 1 : -1;
      const dopo = vicine.slice(iImp + 1).filter(w => w.text !== '€' && w.x0 > iw.x1 + 4);
      // recuperato: il lettore fino alla 1.101.2 lo perdeva (data e importo in righe diverse), serve a chi rilegge un estratto già letto
      const recuperato = !righe.some(r => r.w.includes(iw) && g.some(d => r.w.includes(d)));
      anc.push({ top: righe.find(r => r.w.includes(g[0])).top, accanto: dopo.map(w => w.text).join(' '), data: iso(g[0].text), valuta: iso((g[1] || g[0]).text), importo: Math.abs(leggiNumero(iw.text)), segno, xImp, xDesc: dopo.length ? dopo[0].x0 : null, recuperato });
    }
    if (!anc.length) continue;
    // colonna della descrizione: inizio più frequente delle parole a destra degli importi
    const xs = anc.map(a => a.xDesc).filter(x => x != null).sort((a, b) => a - b);
    const xDesc = xs.length ? xs[Math.floor(xs.length / 2)] - 6 : W * 0.5;
    // segno mancante: due colonne di importi (dare a sinistra, avere a destra) oppure uscita
    const xMin = Math.min(...anc.map(a => a.xImp)), xMax = Math.max(...anc.map(a => a.xImp));
    for (const a of anc) if (!a.segno) a.segno = xMax - xMin > 40 && a.xImp > (xMin + xMax) / 2 ? 1 : -1;
    const testoRiga = r => ({ top: r.top, t: r.w.filter(w => w.x0 >= xDesc).map(w => w.text).join(' ').trim() });
    const descrizioni = descrizioniDi(anc, righe.map(testoRiga).filter(r => r.t));
    // per i recuperati le righe della descrizione si raggruppano da sole: mescolate con data e importo se ne perdeva una parte.
    // Gli altri restano come li leggeva il lettore vecchio, perché dalla descrizione viene il loro codice
    const sole = []; for (const w of ws.filter(w => w.x0 >= xDesc).sort((a, b) => a.top - b.top)) { const r = sole[sole.length - 1]; if (r && Math.abs(r.top - w.top) < 3.5) r.w.push(w); else sole.push({ top: w.top, w: [w] }); }
    sole.forEach(r => r.w.sort((a, b) => a.x0 - b.x0)); const daSole = anc.some(a => a.recuperato) ? descrizioniDi(anc, sole.map(testoRiga)) : [];
    anc.forEach((a, i) => {
      let desc = a.recuperato ? daSole[i] || descrizioni[i] : descrizioni[i];
      // in una tabella senza spazi il blocco può essere già di un altro movimento: vale il testo accanto all'importo
      if (!desc && a.accanto) { desc = a.accanto; a.recuperato = true; }
      out.push({ data: a.data, valuta: a.valuta, importo: r2(a.segno * a.importo), descrizione: desc.replace(/\s+/g, ' ').trim(), ...(a.recuperato ? { recuperato: true } : {}) });
    });
  }
  // le righe del saldo iniziale e finale ("+ 588.262,49 €" senza descrizione) non sono movimenti
  return out.filter(m => m.data && m.importo && !/^[\s+\-–€\d.,]*$|^SALDO\b/i.test(m.descrizione));
}

/** Beneficiario o ordinante, IBAN, causale e tipo di operazione dalla descrizione del movimento. */
export function arricchisci(m) {
  const d = m.descrizione || ''; const g = re => { const x = re.exec(d); return x ? x[1].trim() : ''; };
  const controparte = g(/(?:A\s+FAVORE\s+DI|A\s*fav\.?:?|BENEFICIARIO:?)\s*(.+?)(?:\s+-\s+|\s+ID\.MSG|\s+ID\.END|\s+RICON|\s+(?:STIPEND|SALARI|RETRIBU|MENSILIT|ACCONTO|ANTICIPO|SALDO|CAUSALE|PER\s)|\s+(?:IBAN|IT\d\d[A-Z])|\s+(?:VIA|VIALE|V\.LE|PIAZZA|P\.ZZA|CORSO|LOC\.?|LOCALITA|FRAZ\.?|STRADA)\s|$)/i) || g(/Ordinante:\s*(.+?)(?:\s+Causale|\s+IBAN|\s+Data|$)/i) || g(/Benef\.\s*(.+?)(?:\s+Comp\.|\s+Spese|$)/i)
    || g(/CRED\.\s*(.+?)(?:\s+ID\.?\s*MANDATO|\s+RIF\.|$)/i) || g(/PRESSO:\s*(.+?)(?:\s+VIA|\s+CARTA|\s+V\.LE|\s+PIAZZA|$)/i) || g(/Pag\.\s*:\s*(.+)$/i);
  const iban = pulisciIban(g(/(?:Coordinate\s+benef\.?|IBAN\s+ordinante|IBAN\s+benef\w*|IBAN):?\s*([A-Z0-9$]{2}\s?\d{2}[A-Z0-9$ ]{11,34}?)(?=\s|$)/i));
  const causale = g(/RICON\.?\s*1?\.?:?\s*(.+)$/i) || g(/Causale:\s*(.+?)(?:\s+\d{15,}|\s+Data ordine|\s+IBAN|$)/i);
  const tipoOp = /BONIFIC/i.test(d) ? 'bonifico' : /S\.?D\.?D|R\.?I\.?D/i.test(d) ? 'addebito diretto' : /\bPOS\b/i.test(d) ? 'POS' : /ASSEGNO/i.test(d) ? 'assegno' : /\bF24\b|DELEGA/i.test(d) ? 'F24' : /COMMISS|IMPOSTA DI BOLLO|SPESE|CANONE|INTERESS/i.test(d) ? 'spese bancarie' : /PRELIEV|BANCOMAT|ATM/i.test(d) ? 'prelievo' : /Ordinante/i.test(d) ? 'bonifico' : 'altro';
  return Object.assign(m, { controparte: controparte.replace(/\s+/g, ' '), beneficiario: m.importo < 0 && tipoOp !== 'spese bancarie' ? controparte : '', iban: iban.length >= 15 ? iban : '', causale, tipoOp });
}

/* ---------------- stampa dello sportello Intesa Sanpaolo ---------------- */
// Righe a larghezza fissa: "- 16.01   DEL.FISCO/INPS/REG   16.01.25   200,00-   773,50": giorno senza anno, valuta, importo
// con il meno in fondo per le uscite, saldo solo sull'ultima riga del giorno
const RE_SPORTELLO = /^-?\s*(\d{2})\.(\d{2})\s+(\S.*?)\s+(\d{2})\.(\d{2})\.(\d{2})\s+(\d[\d.]*,\d{2})(-?)(?:\s+(\d[\d.]*,\d{2})(-?))?$/;
export const pareSportello = t => /SALDO\s+CONT\./i.test(t) && String(t).split('\n').filter(r => RE_SPORTELLO.test(r.trim())).length >= 2;
// le abbreviazioni della banca scritte per esteso, così si riconoscono F24 e spese
/** @type {[RegExp, string][]} */
const ESTESE = [[/^DEL\.FISCO\/INPS\/REG\b/, 'DELEGA F24 DEL.FISCO/INPS/REG'], [/^COMM\.\s*/, 'COMMISSIONI '], [/^BOLLO E\/C REND\./, 'IMPOSTA DI BOLLO E/C'], [/^PAG\.BOLL\./, 'PAGAMENTO BOLLETTINO '], [/^ACCR BON\b/, 'ACCREDITO BONIFICO']];
export function movimentiSportello(righe) {
  const out = []; let saldo = null, giorno = 0;
  for (const riga of righe) {
    const x = String(riga).trim(), m = RE_SPORTELLO.exec(x);
    if (!m) {
      if (/^-\s*\d{2}\.\d{2}\s/.test(x)) throw new Error('Una riga dei movimenti non si legge bene: ' + x.slice(0, 60));
      const fin = saldo !== null && /^SALDO\s+CONTABILE\s+AL\b.*?\s(\d[\d.]*,\d{2})(-?)$/i.exec(x);
      if (fin && Math.abs(saldo + giorno - (fin[2] ? -1 : 1) * leggiNumero(fin[1])) > 0.01) throw new Error('Il saldo finale non torna con i movimenti letti.');
      continue;
    }
    const valuta = iso(`${m[4]}.${m[5]}.20${m[6]}`); if (!valuta) continue;
    // l'anno del movimento è quello che lo mette più vicino alla valuta (3 gennaio con valuta 31 dicembre)
    const y = +valuta.slice(0, 4); const data = [y, y + 1, y - 1].map(a => `${a}-${m[2]}-${m[1]}`).filter(okD).sort((a, b) => Math.abs(diff(a, valuta)) - Math.abs(diff(b, valuta)))[0]; if (!data) continue;
    const importo = r2((m[8] ? -1 : 1) * leggiNumero(m[7])); let d = m[3].replace(/\s+/g, ' '); for (const [re, x] of ESTESE) d = d.replace(re, x);
    out.push({ data, valuta, importo, descrizione: d.trim() }); giorno = r2(giorno + importo);
    if (m[9]) {
      const s = r2((m[10] ? -1 : 1) * leggiNumero(m[9]));
      if (saldo !== null && Math.abs(saldo + giorno - s) > 0.01) throw new Error(`Il saldo del ${data.split('-').reverse().join('/')} non torna con i movimenti letti.`);
      saldo = s; giorno = 0;
    }
  }
  return out;
}

/* ---------------- lettura del PDF ---------------- */
// anche la "lista movimenti" con una sola colonna IMPORTO (segno davanti) e il saldo contabile in testa (1.41.0)
export const pareEstratto = t => (/DARE|AVERE|ADDEBITI|ACCREDITI|USCITE|ENTRATE/i.test(t) || (/SALDO\s+CONTABILE/i.test(t) && /DATA\s+MOV\.?\s+VALUTA\s+IMPORTO/i.test(t))) && /(DESCRIZIONE|OPERAZIONE|CAUSALE)/i.test(t) && /\d{2}\/\d{2}\/\d{4}/.test(t) && /(ESTRATTO|MOVIMENT|SALDO|VALUTA)/i.test(t);

/** Legge un estratto conto in PDF; se le pagine sono immagini usa la lettura ottica (serve la connessione la prima volta). */
export async function leggiEstrattoPdf(bytes, avanzamento = () => { }) {
  const { leggiPdf, parole, testoPagina } = await import('./pdftext.js');
  const pagine = await leggiPdf(bytes);
  const testo = pagine.map(testoPagina).join('\n'); if (pareSportello(testo)) return movimentiSportello(testo.split('\n')).map(arricchisci);
  if (pagine.some(p => p.chars.length > 50)) return movimentiDaParole(pagine.map(p => ({ width: p.width, height: p.height, words: parole(p) }))).map(arricchisci);
  const { ocrPagine } = await import('./ocr-testo.js');
  return movimentiDaParole(await ocrPagine(bytes, avanzamento)).map(arricchisci);
}

/* ---------------- righe da rivedere prima di salvare ---------------- */
export const TIPI_MOV = { stipendio: 'Stipendio', anticipo: 'Anticipo sullo stipendio', prestito: 'Prestito al dipendente', rimborso: 'Restituzione di prestito', f24: 'F24 (ritenute)', contributi: 'Contributi INPS agricoli', fondo: 'Fondo pensione', fattura: 'Fattura', banca: 'Banca e finanza (spese, interessi, rate)', ignora: 'Non registrare' };
/** Dai movimenti dell'estratto conto: righe con il tipo proposto (stipendio di un dipendente, F24, fattura…). */
export async function righeEstratto(movs, file) { const P0 = await import('./paghe.js'); return P0.segnaDoppi(await righeEstratto0(movs, file)); }
async function righeEstratto0(movs, file) {
  const P = await import('./paghe.js'); const { competenzaDaCausale } = await import('./bonifici-parse.js'); const CD = await import('./centri.js');
  const usati = new Set([...S.pagamenti.map(p => p.id), ...S.econfig.filter(x => x.tipo === 'banca').map(x => x.id.slice(3)), ...S.fatture.flatMap(f => (f.pagamentiBanca || []).map(p => p.mov))]);
  const gia = new Map(); const dips = P.dipendenti(); const visti = new Set();
  // prima quelli che anche il lettore vecchio trovava: fra movimenti identici i loro codici restano gli stessi
  for (const m of [...movs.filter(m => !m.recuperato), ...movs.filter(m => m.recuperato)]) { let id = idMovimento(m); while (visti.has(id)) id += 'x'; visti.add(id); m.id = id; }
  const cerca = cercaGiaSegnati([...visti]);
  return movs.map(m => {
    const id = m.id;
    const base = { id, data: m.data, importo: Math.abs(m.importo), entrata: m.importo > 0, descrizione: m.descrizione, beneficiario: m.beneficiario, iban: m.iban, causale: m.causale, fonte: file, gia: usati.has(id), modalita: m.tipoOp === 'assegno' ? 'assegno' : m.tipoOp === 'POS' ? 'carta' : 'bonifico', comp: competenzaDaCausale(m.causale, m.data) || competenzaDaCausale(m.descrizione, m.data, true), fatt: [], proposte: [], motivo: '', ...(m.recuperato ? { recuperato: true } : {}) };
    if (CD.pareBanca(m)) return Object.assign(base, { tipo: 'banca', voce: CD.voceBanca(m), sel: !base.gia });
    let r = null;
    if (m.importo < 0 && m.tipoOp !== 'spese bancarie') r = P.riconosci({ descrizione: m.descrizione, beneficiario: m.beneficiario, iban: m.iban }, dips);
    if (r && r.tipo === 'stipendio' && !r.dip && !r.ambigui) r = m.beneficiario ? { tipo: 'stipendio', dip: P.chiaveDip({ nome: m.beneficiario }), nuovo: true } : null;
    if (r) return Object.assign(base, r, { sel: !base.gia && !(P.CON_DIP.has(r.tipo) && !r.dip) && !r.incerto });
    const c = m.tipoOp === 'spese bancarie' ? { scelte: [], proposte: [] } : fatturaPer(m, file, gia, cerca);
    base.proposte = c.proposte;
    if (c.doppio || c.salvato) return Object.assign(base, { tipo: 'fattura', fatt: c.scelte, sel: false, gia: true, ...(c.doppio ? { doppio: c.doppio } : {}) });
    if (c.scelte.length) {
      let resto = Math.abs(m.importo); for (const fid of c.scelte) { const f = S.fatture.find(x => x.id === fid); const res = statoPagamento(f).residuo - (gia.get(fid) || 0); const v = Math.min(resto, res); gia.set(fid, (gia.get(fid) || 0) + v); resto -= v; }
      return Object.assign(base, { tipo: 'fattura', fatt: c.scelte, motivo: c.motivo, sel: !base.gia });
    }
    return Object.assign(base, { tipo: 'ignora', sel: false, altro: true });
  }).reduce((t, r) => (t.push(r), t), []);
}
/** Salva le righe scelte: pagamenti del personale e pagamenti/incassi delle fatture. */
export async function salvaRighe(sel, fonte) {
  const P = await import('./paghe.js'); let nP = 0, nF = 0;
  sel = sel.filter(r => !r.stessoGiorno);
  const pag = sel.filter(r => r.tipo !== 'fattura' && r.tipo !== 'ignora' && r.tipo !== 'banca' && !r.entrata);
  const ban = sel.filter(r => r.tipo === 'banca');
  if (ban.length) { const CD = await import('./centri.js'); await store.bulkPut(ban.map(r => ({ col: 'econfig', id: 'bk-' + r.id, data: CD.datiBanca(Object.assign({ fonte }, r)) }))); }
  if (pag.length) { await store.bulkPut(pag.map(r => ({ col: 'pagamenti', id: r.id, data: P.datiPagamento(Object.assign({ fonte }, r)) }))); nP = pag.length; await P.imparaNomi(pag); }
  for (const r of sel.filter(r => r.tipo === 'fattura' && r.fatt && r.fatt.length)) { await registraSuFatture({ id: r.id, data: r.data, importo: r.entrata ? r.importo : -r.importo, descrizione: r.descrizione }, r.fatt, r.fonte || fonte, r.imp); nF++; }
  const nD = await P.eliminaDoppi();
  return { nP, nF, nD, nB: ban.length };
}
