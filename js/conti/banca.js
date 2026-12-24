// Estratto conto della banca in PDF (con testo o scansionato): elenco dei movimenti con data, importo e descrizione,
// riconoscimento di beneficiario/ordinante, IBAN e causale, abbinamento alle fatture e ai pagamenti del personale.
import { S } from '../state.js';
import * as store from '../store.js';
import { N, diff, okD, today } from '../util.js';
import { leggiNumero, r2 } from '../numeri.js';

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
  const x = /(?:\bFATT\w*|\bFT\b)(.*)$/i.exec(String(causale || '')); if (!x) return null;
  // le date e i codici lunghi della banca non sono numeri di fattura; un anno da solo ("saldo ft mese di maggio 2025") non dice che è un'altra
  const scritti = x[1].replace(/\b\d{1,2}[/.-]\d{1,2}[/.-](?:20)?\d{2}\b/g, ' ').split(/[\s,;]+/).filter(w => /[1-9]/.test(w)); const suoi = gruppi(numero);
  const numeri = scritti.filter(w => !/^20\d\d$/.test(w)); if (!suoi.length || !scritti.length) return null;
  const torna = (numeri.length ? numeri : scritti).some(w => stessoNumero(gruppi(w), suoi)); return torna || (numeri.some(w => !/\d{18}/.test(w)) ? false : null);
}

/** Data della fattura scritta nella causale ("Saldo fattura n. 2 del 31/12/2025"), o ''. */
export function dataInCausale(causale) {
  const x = /(?:\bFATT\w*|\bFT\b).*?\bDEL\s*(\d{1,2})[/.-](\d{1,2})[/.-]((?:20)?\d{2})(?!\d)/i.exec(String(causale || '')); if (!x) return '';
  const d = `${x[3].length === 2 ? '20' + x[3] : x[3]}-${x[2].padStart(2, '0')}-${x[1].padStart(2, '0')}`; return okD(d) ? d : '';
}

/** Pagamenti già segnati sulle fatture, uno per movimento: un movimento che paga più fatture ha la somma delle sue parti. */
function movimentiSegnati() {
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
const voceProposta = (f, residuo) => ({ id: f.id, testo: `${f.controparte} n. ${f.numero} del ${String(f.data || '').split('-').reverse().join('/')} · ${residuo.toLocaleString('it-IT', { minimumFractionDigits: 2 })} €` });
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
    const trovati = tutti.filter(x => !usati.has(x) && x.tipo === tipo && x.mov !== m.id && Math.abs(x.importo - imp) < 0.01 && distanza(x.data, m.data) <= 5 && (!file || x.fonte !== file) && !dueContabili(x.mov, m.id)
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
  const tot = Math.abs(N(f.totale)); const pag = r2((f.pagamentiBanca || []).reduce((t, p) => t + N(p.importo), 0));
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
function somma(v, t) {
  const n = v.length; if (!n || t <= 0) return null;
  let best = null;
  const rec = (i, s, sel) => { if (best) return; if (s === t) { best = [...sel]; return; } if (i < 0 || s > t) return; sel.push(i); rec(i - 1, s + v[i], sel); sel.pop(); rec(i - 1, s, sel); };
  rec(n - 1, 0, []); return best ? best.sort((a, b) => a - b) : null;
}

/** Registra il pagamento (o l'incasso) sulle fatture scelte, ripartendo l'importo in ordine di data. */
export async function registraSuFatture(m, ids, fonte, imp) {
  let resto = Math.abs(m.importo); const rows = [];
  const fs = ids.map(id => S.fatture.find(f => f.id === id)).filter(Boolean).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
  fs.forEach((f, i) => {
    const st = statoPagamento(f); const v = i === fs.length - 1 ? resto : Math.min(resto, Math.max(0, st.residuo)); resto = r2(resto - v);
    const { id, ...data } = f; const pb = (data.pagamentiBanca || []).filter(p => p.mov !== m.id);
    pb.push({ mov: m.id, data: m.data, importo: r2(v), descrizione: String(m.descrizione || '').slice(0, 160), fonte, ...(imp ? { imp } : {}) });
    rows.push({ col: 'fatture', id, data: Object.assign(data, { pagamentiBanca: pb }) });
  });
  if (rows.length) await store.bulkPut(rows);
}
export async function togliPagamentoFattura(fid, mov) {
  const f = S.fatture.find(x => x.id === fid); if (!f) return;
  const { id, ...data } = f; data.pagamentiBanca = (data.pagamentiBanca || []).filter(p => p.mov !== mov);
  await store.put('fatture', id, data);
}
export const idMovimento = m => { const k = [m.data, r2(m.importo), String(m.descrizione || '').replace(/\s/g, '').slice(0, 60)].join('|'); let h = 0x811c9dc5; for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return 'm' + h.toString(36); };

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
