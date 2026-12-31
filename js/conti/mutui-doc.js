// Lettori dei documenti dei mutui (1.110.0): solo funzioni pure sul testo già estratto (catalogo dell'archivio del PC, anche
// da scansioni, oppure PDF caricato a mano). Formati, provati su documenti finti costruiti su quelli veri:
//  - piano di ammortamento CrediFriuli ("MUTUO N.: 026/…", una riga per rata: totale, interessi, capitale, spese, residuo, estinto, data);
//  - piano di ammortamento Banca 360 dell'home banking ("Piano ammortamento stipulato il…", rate saldate Si/No);
//  - certificazione degli interessi pagati nell'anno (debito residuo al 31/12);
//  - rate addebitate scritte in un prospetto del conto ("ADDEBITO RATA MUTUO *026/…/061 SCAD.:… CAP.:… INT.:…").
// Le scansioni hanno cifre sbagliate: una riga vale solo se residuo + estinto fa l'importo del mutuo. Le altre si ricostruiscono
// dalle righe vicine e restano segnate `stimata`.
import { r2 } from '../numeri.js';
import { dataIt, euro, piuMesi } from './personale-doc.js';

const DATA = '(\\d{1,2}[/.]\\d{1,2}[/.]\\d{4})', EUR = '(\\d{1,3}(?:\\.\\d{3})*,\\d{2}|\\d+,\\d{2})';
const MESI_PER = { mensile: 1, bimestrale: 2, trimestrale: 3, quadrimestrale: 4, semestrale: 6, annuale: 12 };
const piatto = t => String(t || '').replace(/\s+/g, ' ');
const vicino = (a, b, d = 0.011) => Math.abs(a - b) <= d;
const giorni = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** Numero del mutuo senza filiale, zeri davanti e segni: "026/012345" e "00000012345" diventano "12345". */
export function chiaveMutuo(s) {
  const p = String(s || '').split('/').map(x => x.replace(/\D/g, '')).sort((a, b) => b.length - a.length)[0] || '';
  return p.replace(/^0+/, '');
}
const banca = t => (/CREDIFRIULI|CREDITO COOPERATIVO FRIULI/i.test(t) ? 'CrediFriuli' : /BANCA\s*360/i.test(t) ? 'Banca 360' : '');

/** Date delle rate, dall'ultima all'indietro. */
function calendario(scadenza, n, mesi) {
  const fine = piuMesi(scadenza, 0, null, true) === scadenza, g = +scadenza.slice(8);
  return Array.from({ length: n }, (_, i) => piuMesi(scadenza, -(n - 1 - i) * mesi, g, fine));
}

/* ---------------- piano CrediFriuli ---------------- */
const coppia = (am, importo) => { for (let a = am.length - 2; a >= (am.length > 3 ? 1 : 0); a--) if (vicino(am[a] + am[a + 1], importo)) return [am[a]]; return null; };
function righePiano(testo, importo) {
  const out = []; let cur = null;
  for (const l of String(testo).split(/\r?\n/)) {
    const am = [...l.matchAll(/(?<![\d.,])\d{1,3}(?:\.\d{3})*,\d{2}(?!\d)|(?<![\d.,])\d+,\d{2}(?!\d)/g)].map(m => euro(m[0]));
    const d = dataIt((l.match(new RegExp(DATA)) || [])[1]);
    if (!am.length && !d) continue;
    // la fine della riga può essere andata a capo (importi o sola data)
    if (cur && !cur.data && ((am.length < 4 && d) || (cur.am.length + am.length <= 6 && !coppia(cur.am, importo)))) { cur.am.push(...am); cur.data = d; continue; }
    cur = { am, data: d }; out.push(cur);
  }
  return out.filter(r => r.am.length >= 3 || coppia(r.am, importo));
}
function pianoCrediFriuli(testo) {
  const da = testo.search(/MUTUO\s+N\.?\s*:/i); if (da < 0) return null;
  const T = testo.slice(da), P = piatto(T.slice(0, 1500));
  const num = P.match(/MUTUO\s+N\.?\s*:\s*([\d/ ]{5,})/i);
  const imp = P.match(new RegExp('Importo\\s+richiesto\\s+euro\\s+' + EUR, 'i'));
  const rt = P.match(new RegExp('rimborsare\\s+in\\s+(\\d+)\\s+rate\\s+con\\s+periodicit\\S*\\s+([A-Z]+)\\s+con\\s+ultima\\s+scadenza\\s+al\\s+' + DATA, 'i'));
  if (!num || !imp || !rt) return null;
  const importo = euro(imp[1]), n = +rt[1], mesi = MESI_PER[rt[2].toLowerCase()], scadenza = dataIt(rt[3]);
  if (!importo || !mesi || !scadenza || n < 1 || n > 600) return null;
  const ts = P.match(/tasso\s+attuale\s+del\s+([\d.,]+)\s*%/i), tasso = ts ? euro(ts[1]) : null;
  const date = calendario(scadenza, n, mesi), posto = new Map(date.map((d, i) => [d, i]));
  /** @type {any[]} */
  const righe = righePiano(T, importo);
  // 1. righe sicure: residuo + estinto = importo del mutuo
  for (const r of righe) {
    r.i = r.data && posto.has(r.data) ? posto.get(r.data) : null;
    const c = coppia(r.am, importo); if (c) r.res = c[0];
  }
  // 2. righe con la data illeggibile: il posto lo dicono quelle prima e dopo
  let p = -1;
  for (let k = 0; k <= righe.length; k++) {
    if (k < righe.length && (righe[k].i == null || righe[k].res == null)) continue;
    const i0 = p < 0 ? -1 : righe[p].i, i1 = k < righe.length ? righe[k].i : n;
    if (i1 - i0 === k - p) for (let j = p + 1; j < k; j++) righe[j].i = i0 + (j - p);
    p = k;
  }
  const per = new Array(n).fill(null), R = new Array(n).fill(null);
  for (const r of righe) if (r.i != null && (!per[r.i] || per[r.i].res == null)) per[r.i] = r;
  for (let i = 0; i < n; i++) if (per[i] && per[i].res != null) R[i] = per[i].res;
  R[n - 1] = 0;
  // un residuo sicuro non può salire: se succede la riga era al posto sbagliato
  for (let i = 0, ult = importo; i < n; i++) if (R[i] != null) { if (R[i] > ult + 0.01) R[i] = null; else ult = R[i]; }
  if (R.filter(x => x != null).length < Math.max(2, n * 0.5)) return null;   // troppo poco per fidarsi
  // 3. una cifra sbagliata: vale il residuo che torna con la quota capitale scritta nella riga
  for (let i = 0; i < n; i++) {
    if (R[i] != null || !per[i]) continue;
    const prima = i ? R[i - 1] : importo; if (prima == null) continue;
    const dopo = R.slice(i + 1).find(x => x != null);
    const c = per[i].am.flatMap(a => [a, r2(importo - a)]).find(x => x >= dopo && x < prima && per[i].am.some(q => q > 0 && vicino(r2(prima - x), q)));
    if (c != null) R[i] = c;
  }
  // 4. quello che resta si divide in parti uguali fra le rate vicine
  const stimate = new Set();
  for (let i = 0; i < n; i++) {
    if (R[i] != null) continue;
    let j = i; while (R[j] == null) j++;
    const a = i ? R[i - 1] : importo, passo = (a - R[j]) / (j - i + 1);
    for (let k = i; k < j; k++) { R[k] = r2(a - passo * (k - i + 1)); stimate.add(k); }
    if (R[j] != null) stimate.add(j);   // anche la sua quota capitale dipende dalla stima
  }
  /** @type {any[]} */
  const rate = date.map((data, i) => {
    const prima = i ? R[i - 1] : importo, capitale = r2(prima - R[i]), am = per[i] ? per[i].am : [];
    const mx = prima * 0.15 * giorni(i ? date[i - 1] : piuMesi(data, -mesi), data) / 365 + 1;   // interessi oltre il 15% l'anno: numero letto male
    let interessi = null, spese = null;
    const doppia = am.filter(x => vicino(x, capitale)).length > 1;   // rata uguale alla quota capitale solo se è scritta due volte
    for (const t of am) if (doppia || !vicino(t, capitale)) for (const q of am) { const s = r2(t - q - capitale); if (interessi == null && s >= 0 && s <= 15 && q <= mx && am.some(x => vicino(x, s))) { interessi = q; spese = s; } }
    return { n: i + 1, data, capitale, interessi, spese, residuo: R[i], ...(stimate.has(i) ? { stimata: true } : {}) };
  });
  const sp = rate.filter(x => x.spese != null).map(x => x.spese).sort((a, b) => a - b), solite = sp.length ? sp[Math.floor(sp.length / 2)] : 0;
  rate.forEach((x, i) => {
    if (x.interessi == null) {
      const am = per[i] ? per[i].am : [], prima = i ? R[i - 1] : importo;
      // interessi attesi: stesso tasso delle rate lette subito prima e subito dopo
      const quota = y => (y ? y.interessi / ((y.n > 1 ? R[y.n - 2] : importo) || 1) : null), lette = rate.filter(y => y.interessi && y !== x);
      const qs = [quota(lette.filter(y => y.n < x.n).pop()), quota(lette.find(y => y.n > x.n))].filter(q => q != null);
      const atteso = qs.length ? prima * qs.reduce((t, q) => t + q, 0) / qs.length : prima * (tasso || 0) / 100 * mesi / 12;
      // basta una delle due cifre (rata o interessi), se è vicina a quella delle rate accanto
      const cand = [...am.map(t => r2(t - x.capitale - solite)), ...am].filter(q => q >= 0 && Math.abs(q - atteso) <= Math.max(5, atteso * 0.35)).sort((a, b) => Math.abs(a - atteso) - Math.abs(b - atteso));
      if (x.capitale === 0 && !am.some(a => a > 0 && a < importo * 0.5 && a > 15)) x.interessi = 0;
      else if (cand.length && !x.stimata) x.interessi = cand[0];
      else { x.interessi = r2(atteso); x.stimata = true; }
      x.spese = x.capitale === 0 && x.interessi === 0 ? 0 : solite;
    }
    x.totale = r2(x.capitale + x.interessi + x.spese);
  });
  return { banca: banca(testo) || 'CrediFriuli', numero: num[1].replace(/ /g, ''), chiave: chiaveMutuo(num[1]), importo, erogato: importo, tasso, stipula: null, scadenza, mesi, situazione: null, rate, stimate: rate.filter(x => x.stimata).length };
}

/* ---------------- piano Banca 360 ---------------- */
function pianoBanca360(testo) {
  const P = piatto(testo);
  const st = P.match(new RegExp('Piano\\s+ammortamento\\s+stipulato\\s+il\\s+' + DATA + '\\s+con\\s+scadenza\\s+' + DATA, 'i')); if (!st) return null;
  const num = P.match(new RegExp('(\\d{8,})\\s+' + DATA + '\\s+' + EUR)), acc = P.match(new RegExp('Importo\\s+accordato:?\\s*' + EUR, 'i'));
  const per = P.match(/Periodicit\S*\s*:?\s*([A-Za-z]+)/i), sit = P.match(new RegExp('Situazione\\s+al:?\\s*' + DATA, 'i')), deb = P.match(new RegExp('Debito\\s+residuo:?\\s*' + EUR, 'i'));
  if (!num || !acc) return null;
  const E = EUR + '\\s*€\\s*', re = new RegExp(`(?:^|\\s)\\d+\\s+(LIQ|\\d{3})\\s+${DATA}\\s+(Si|No)\\s+(?:Si|No)\\s+${E}${E}${E}${E}`, 'gi');
  const rate = []; let erogato = 0;
  for (const m of P.matchAll(re)) {
    const [importo, capitale, interessi, residuo] = m.slice(4, 8).map(euro), data = dataIt(m[2]);
    if (/LIQ/i.test(m[1])) { erogato = r2(erogato + importo); continue; }
    rate.push({ n: rate.length + 1, data, capitale, interessi, spese: 0, residuo, totale: importo, ...(/si/i.test(m[3]) ? { pagata: true } : {}) });
  }
  if (!rate.length) return null;
  const importo = euro(acc[1]), out = { banca: banca(testo) || 'Banca 360', numero: num[1], chiave: chiaveMutuo(num[1]), importo, erogato: erogato || importo, tasso: null, stipula: dataIt(st[1]), scadenza: dataIt(st[2]), mesi: MESI_PER[(per ? per[1] : '').toLowerCase()] || null, situazione: sit ? dataIt(sit[1]) : null, rate, stimate: 0 };
  const pag = rate.filter(r => r.pagata), res = pag.length ? pag[pag.length - 1].residuo : out.erogato;
  // la somma delle quote capitale deve tornare con quanto erogato, e il residuo con quello scritto in testa
  out.torna = vicino(rate.reduce((s, r) => s + r.capitale, 0), out.erogato, 0.05) && rate[rate.length - 1].residuo === 0 && (!deb || vicino(res, euro(deb[1])));
  if (rate.every(r => r.interessi === 0)) out.tasso = 0;
  return out;
}

/** Piano di ammortamento (CrediFriuli o Banca 360), null se il testo non lo è o non si legge abbastanza. */
export function leggiPiano(testo) {
  if (!/PIANO\s*(DI\s*)?AMMORTAMENTO/i.test(testo || '')) return null;
  return pianoBanca360(testo) || pianoCrediFriuli(testo);
}

/** Certificazione degli interessi pagati nell'anno. */
export function leggiCertificazione(testo) {
  const P = piatto(testo); if (!/Certificazione di passivit/i.test(P)) return null;
  const out = [];
  for (const pezzo of P.split(/(?=mutuo\s+n\.?\s*:)/i).slice(1)) {
    const num = pezzo.match(/mutuo\s+n\.?\s*:\s*([\d/]+)/i), res = pezzo.match(new RegExp('debito\\s+residuo\\s+al\\s+' + DATA + '\\s*:\\s*' + EUR, 'i')); if (!num || !res) continue;
    const imp = pezzo.match(new RegExp('importo\\s+originario\\s*:?\\s*' + EUR, 'i')), acc = pezzo.match(new RegExp('data\\s+accensione\\s*:?\\s*' + DATA, 'i')), int = pezzo.match(new RegExp('interessi\\s+rata\\s*:?\\s*' + EUR, 'i'));
    out.push({ numero: num[1], chiave: chiaveMutuo(num[1]), stipula: acc ? dataIt(acc[1]) : null, importo: imp ? euro(imp[1]) : null, al: dataIt(res[1]), residuo: euro(res[2]), interessi: int ? euro(int[1]) : null });
  }
  return out.length ? { banca: banca(testo), mutui: out } : null;
}

/** Rate addebitate trovate nel testo di un prospetto del conto. */
export function leggiRateConto(testo) {
  const re = new RegExp('RATA\\s+MUTUO\\s*\\*?\\s*(\\d{2,4}/\\d{4,})/(\\d{1,4})(?!\\d)[^*]{0,60}?SCAD\\.?\\s*:?\\s*' + DATA + '\\s*CAP\\.?\\s*:?\\s*' + EUR + '\\s*INT\\.?\\s*:?\\s*' + EUR + '(?:\\s*SPESE\\s*:?\\s*' + EUR + ')?', 'gi');
  const rate = [...piatto(testo).matchAll(re)].map(m => { const [capitale, interessi, spese] = [m[4], m[5], m[6] || '0,00'].map(euro); return { chiave: chiaveMutuo(m[1]), n: +m[2], data: dataIt(m[3]), capitale, interessi, spese, totale: r2(capitale + interessi + spese) }; }).filter(x => x.data);
  return rate.length ? { banca: banca(testo), rate } : null;
}

/** Riconosce il documento: { genere: 'piano'|'certificazione'|'rate', doc } oppure null. */
export function leggiMutuo(testo) {
  const p = leggiPiano(testo); if (p) return { genere: 'piano', doc: p };
  const c = leggiCertificazione(testo); if (c) return { genere: 'certificazione', doc: c };
  const r = leggiRateConto(testo); return r ? { genere: 'rate', doc: r } : null;
}
