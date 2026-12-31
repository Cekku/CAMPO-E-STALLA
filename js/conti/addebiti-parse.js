// Fatture e note di addebito stampate dal programma di chi le emette, senza la visualizzazione dell'Agenzia (dalla 1.113.0).
// Si leggono dal testo riga per riga, così lo stesso lettore vale per i PDF con il testo e per le scansioni lette dall'OCR:
//  - azienda sanitaria (sezionale "Fuori Campo"): "nota di addebito 46 / 123 gg/mm/aaaa", righe con quantità e importo a tre decimali,
//    maggiorazione dello 0,50% e bollo a parte;
//  - associazione allevatori: "[ND-09] NOTA DI ADDEBITO" (escluse IVA) e "[FT-F ] FATTURA VENDITA". Il numero può essere scritto
//    "123 / 2025" o "123 / ND-09" per la stessa nota: qui è sempre "123/ND-09", con la serie fra parentesi quadre.
// Le note escluse dalla fattura elettronica hanno `fuoriPortale`: negli elenchi del portale non ci saranno mai.
// Ritorna oggetti come quelli di fatture-parse.js: completa() fa il controllo righe = imponibile = totale. Se un totale non si legge
// la fattura esce lo stesso ma con il controllo che non torna (niente salvataggio da sola).
import { leggiNumero, r2 } from '../numeri.js';
import { dataSl, completa } from './fatture-parse.js';

const IMP = '-?\\d{1,3}(?:\\.\\d{3})*,\\d{2,3}|-?\\d+,\\d{2,3}';
const N = s => leggiNumero(s);
const pulita = s => String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
// titoli in finto grassetto: ogni lettera è stampata due volte ("nnoottaa ddii aaddddeebbiittoo")
const senzaDoppie = r => /nnoottaa\s+ddii/i.test(r) ? r.split(' ').map(p => /^(?:(.)\1)+$/.test(p) ? p.replace(/(.)\1/g, '$1') : p).join(' ') : r;
const righeDi = t => String(t || '').split(/\n/).map(pulita).filter(Boolean).map(senzaDoppie);

const RE_SAN = /nota di addebito:?\s*(\d{1,3})\s*\/\s*(\d+)\s+(\d{2}\/\d{2}\/\d{4})(?:\s+(\d{11}))?(?:\s+(\d{11}))?/i;
const RE_ALL = /\[\s*(ND|FT)\s*-\s*(\w+)\s*\]\s*(?:NOTA DI|FATTURA)\b[\s\S]{0,400}?\s(\d+)\s*\/\s*([\w-]+)\]?\s+(\d{2}\/\d{2}\/\d{4})/i;
const RE_CAPO_SAN = /nota di addebito:?\s*\d+\s*\/\s*\d+/i, RE_CAPO_ALL = /\[\s*(ND|FT)\s*-\s*\w+\s*\]/i;
const eSan = t => /Fuori Campo/i.test(t) && /descrizione prestazione/i.test(t);
// l'impaginazione è di un gestionale comune: ci vuole anche il nome o il sito dell'associazione
const eAll = t => /ALLEVATORI|AAFVG/i.test(t) && /DESCRIZIONE DEI BENI/i.test(t) && /TOTALE IMPONIBILE TOTALE IMPOSTA/i.test(t);
/** Il testo è uno di questi documenti? */
export const pareAddebito = t => { const r = righeDi(t).join('\n'); return (eSan(r) && RE_SAN.test(r)) || (eAll(r) && RE_ALL.test(r)); };

const vuota = () => ({ righe: [], riepiloghi: [], pagamenti: [], avvisi: [], tipoDoc: 'TD01', totale: null });
const riga = (descrizione, importo, x = {}) => Object.assign({ codice: '', descrizione: pulita(descrizione), quantita: null, um: '', prezzo: null, sconto: '', aliquota: 0, importo: r2(importo), ddt: '' }, x);

function sanitaria(rr) {
  const f = vuota(); const t = rr.join('\n'); const m = RE_SAN.exec(t);
  f.numero = `${m[1]}/${m[2]}`; f.fuoriPortale = true; f.data = dataSl(m[3]); f.pivaCliente = m[5] || m[4] || '';
  f.pivaFornitore = (/\bPI:?\s*(\d{11})/.exec(t) || [])[1] || '';
  f.fornitore = rr[0];
  const iS = rr.findIndex(r => /^Spett/i.test(r)); f.cliente = iS >= 0 ? pulita(rr[iS + 1]) : '';
  const i0 = rr.findIndex(r => /descrizione prestazione/i.test(r)); let i1 = rr.findIndex((r, i) => i > i0 && /legenda IVA/i.test(r)); if (i1 < 0) i1 = rr.length;
  const re = new RegExp(`^(.*?)\\s(${IMP})\\s+([A-Za-z]{1,4})\\s*\\*?\\s*(${IMP})\\s+\\d+$`); let prima = [];
  for (const r of rr.slice(i0 + 1, i1)) {
    const x = re.exec(r); if (!x) { prima.push(r); continue; }
    const q = N(x[2]), imp = N(x[4]); f.righe.push(riga([...prima, x[1]].join(' '), imp, { quantita: q, um: x[3], prezzo: q ? Math.round(imp / q * 1e4) / 1e4 : null })); prima = [];
  }
  const dopo = rr.slice(i1).join('\n'); const val = re2 => { const x = re2.exec(dopo); return x ? N(x[1]) : null; };
  const magg = val(new RegExp(`Maggiorazione del\\w* 0,50 ?%\\s*(${IMP})`, 'i')), bollo = val(new RegExp(`(?:^|\\n)Bollo:?\\s*(${IMP})`, 'i'));
  const fuori = val(new RegExp(`fuori campo IVA:?\\s*(${IMP})`, 'i')), impon = val(new RegExp(`Importo imponibile:?\\s*(${IMP})`, 'i')), iva = val(new RegExp(`(?:^|\\s)IVA:\\s*(${IMP})`, 'i'));
  if (magg) f.righe.push(riga('Maggiorazione dello 0,50%', magg)); if (bollo) f.righe.push(riga('Imposta di bollo', bollo));
  f.totale = val(new RegExp(`(?:^|\\n)Totale:?\\s*(${IMP})`, 'i'));
  if (fuori != null) f.riepiloghi.push({ aliquota: 0, imponibile: r2(fuori + (bollo || 0)), imposta: 0 });
  if (impon) f.riepiloghi.push({ aliquota: iva ? Math.round(iva / impon * 100) : 0, imponibile: impon, imposta: iva || 0 });
  return f;
}

// importi della riga sotto i titoli "TOT. MERCE SC. CASSA …" e "TOTALE IMPONIBILE …": sempre "EUR n" nell'ordine dei titoli
const importi = r => [...String(r || '').matchAll(new RegExp(`EUR\\s*(${IMP})`, 'g'))].map(x => N(x[1]));
const SPESE = { OMAGGI: '', 'SPESE INCAS': "Spese d'incasso", 'SPESE IMBAL': 'Spese di imballo', 'SPESE TRAS': 'Spese di trasporto', 'SPESE VARIE': 'Spese varie', BOLLI: 'Imposta di bollo', SPESE: 'Spese' };
function allevatori(rr, pivaDi) {
  const f = vuota(); const m = RE_ALL.exec(rr.join('\n'));
  f.numero = `${m[3]}/${m[1]}-${m[2]}`.toUpperCase(); if (m[1].toUpperCase() === 'ND') f.fuoriPortale = true; f.data = dataSl(m[5]); f.fornitore = 'Associazione Allevatori FVG';
  f.pivaFornitore = pivaDi(f.fornitore) || '';
  const iC = rr.findIndex(r => /PARTITA IVA$/i.test(r)); f.pivaCliente = (/\bIT\s*(\d{11})\b/.exec(rr.slice(iC, iC + 3).join(' ')) || [])[1] || '';
  const iS = rr.findIndex(r => /SPETT\.?LE/i.test(r)); f.cliente = pulita(iS < 0 ? '' : (rr.slice(iS, iS + 4).join('\n').match(/^.*\b(?:S\.?S\.?|S\.?R\.?L\.?|AZ\. ?AGR\.?).*$/im) || [''])[0].replace(/^.*\d{2}\/\d{2}\/\d{4}\s*/, ''));
  const modo = /RICEVUTA BANCARIA|RI\.?BA/i.test(rr.slice(0, 20).join('\n')) ? 'MP12 RIBA' : /BONIFICO \d/i.test(rr.slice(0, 20).join('\n')) ? 'MP05 Bonifico' : '';
  const re = new RegExp(`^(.*?)\\s*\\b([A-Za-z]{1,3}\\.?)\\s+(-?[\\d.]+,\\d{2,3})\\s+(-?[\\d.]+,\\d{2,5})\\s+((?:\\d+(?:,\\d+)?%[\\s+]*)*)(${IMP})\\s+(\\d+)(%?)$`);
  let dentro = false, ddt = '', aspetta = false, ultima = null;
  rr.forEach((r, i) => {
    if (/^(CODICE ARTICOLO )?DESCRIZIONE DEI BENI/i.test(r)) { dentro = true; ultima = null; return; }
    if (!dentro) return;
    if (/^(\*|TOT\. MERCE|ASP\. ESTERIORE|Escluso IVA|Esente da bollo|Assolve)/i.test(r)) { dentro = false; ultima = null; return; }
    const d = /DDT.*\bnr?\.?\s*(\S+)\s+del\b\s*(\d{2}\/\d{2}\/\d{4})?/i.exec(r); if (d) { ddt = d[1] + (d[2] ? ' del ' + d[2].replace(/\//g, '-') : ''); aspetta = !d[2]; ultima = null; return; }
    if (aspetta) { aspetta = false; const y = /^(\d{2}\/\d{2}\/\d{4})$/.exec(r); if (y) { ddt += ' del ' + y[1].replace(/\//g, '-'); return; } }
    const x = re.exec(r);
    if (x) {
      const conCodice = m[1].toUpperCase() === 'FT'; const c = conCodice ? /^([A-Z0-9][\w.\/-]*\d[\w.\/-]*)\s+(.+)$/.exec(x[1]) : null;
      ultima = riga(c ? c[2] : x[1], N(x[6]), { codice: c ? c[1] : '', quantita: N(x[3]), um: x[2], prezzo: N(x[4]), sconto: pulita(x[5]).replace(/(\d+(?:,\d+)?%)/g, '-$1'), aliquota: x[8] ? +x[7] : 0, ddt }); f.righe.push(ultima); return;
    }
    if (/^[A-Z]{2,4}\/\d+\/\d{2}\//.test(r) || /^(LOTTO|Quote servizi)$/i.test(r)) { ultima = null; return; } // titolo di un gruppo di analisi
    if (ultima && !/\d,\d{2}$/.test(r) && /[A-Za-z]{3}/.test(r)) ultima.descrizione += ' ' + r; else ultima = null;
  });
  // totali: valgono quelli dell'ultima pagina (nelle altre le caselle sono vuote)
  rr.forEach((r, i) => {
    const v = importi(rr[i + 1]);
    if (/^TOT\. MERCE/i.test(r) && v.length >= 5) {
      f.righe = f.righe.filter(x => !x.spesa);
      if (v[1]) f.righe.push(Object.assign(riga('Sconto cassa', -Math.abs(v[1])), { spesa: true }));
      const ord = [...r.replace(/^.*?NETTO /i, '').matchAll(/SPESE (?:INCAS|IMBAL|TRAS|VARIE)|SPESE|OMAGGI|BOLLI/gi)].map(x => SPESE[x[0].toUpperCase()]);
      v.slice(3).forEach((e, k) => { if (e && ord[k]) f.righe.push(Object.assign(riga(ord[k], e), { spesa: true })); });
    }
    if (/^TOTALE IMPONIBILE TOTALE IMPOSTA/i.test(r) && v.length >= 4) { f.riepiloghi = [{ aliquota: v[0] ? Math.round(v[1] / v[0] * 100) : 0, imponibile: v[0], imposta: v[1] }, { aliquota: 0, imponibile: v[2], imposta: 0 }].filter(x => x.imponibile); f.totale = v[3]; }
    if (/^(SCADENZE )?C\. IVA IMPONIBILE/i.test(r)) { const p = []; for (let k = i + 1; k < rr.length && !/^TOTALE IMPONIBILE/i.test(rr[k]); k++) for (const y of rr[k].matchAll(new RegExp(`(\\d{2}/\\d{2}/\\d{4})\\s+EUR\\s*(${IMP})`, 'g'))) p.push({ modalita: modo, scadenza: dataSl(y[1]), importo: N(y[2]) }); if (p.length) f.pagamenti = p; }
  });
  // le spese hanno l'aliquota della merce quando ce n'è una sola
  const al = [...new Set(f.righe.filter(x => !x.spesa).map(x => x.aliquota))]; for (const x of f.righe) if (x.spesa) { delete x.spesa; if (al.length === 1) x.aliquota = al[0]; }
  return f;
}

/** Legge le pagine (testo di ognuna) e ritorna i documenti trovati; più documenti nello stesso PDF escono separati.
 *  `pivaDi(nome)`: P.IVA della ditta dalle fatture già caricate, quando il documento non la scrive. */
export function leggiAddebiti(pagine, pivaDi = () => '') {
  const gruppi = []; let g = null;
  for (const t of pagine) {
    // la scansione letta dall'archivio è un testo solo con tutte le pagine: si divide a ogni intestazione, tenendo per ognuna la testata della prima
    const rr = righeDi(t), tutto = rr.join('\n'); const san = eSan(tutto), all = !san && eAll(tutto); if (!san && !all) continue;
    const capi = rr.map((r, i) => (san ? RE_CAPO_SAN : RE_CAPO_ALL).test(r) ? i : -1).filter(i => i >= 0); const testa = rr.slice(0, capi[0] || 0);
    capi.forEach((da, n) => {
      const pezzo = rr.slice(da, capi[n + 1] ?? rr.length); const x = (san ? RE_SAN : RE_ALL).exec(pezzo.join('\n'));
      if (!x) { if (g) g.rr.push(...pezzo); return; }
      const k = san ? `s|${x[1]}|${x[2]}|${x[3]}` : `a|${x[1]}|${x[2]}|${x[3]}|${x[5]}`;
      if (!g || g.k !== k) gruppi.push(g = { k, san, rr: [] }); g.rr.push(...testa, ...pezzo);
    });
  }
  return gruppi.map(x => {
    const f = x.san ? sanitaria(x.rr) : allevatori(x.rr, pivaDi); f.fonte = 'pdf'; f.daTesto = true;
    const letti = f.totale != null && f.riepiloghi.length > 0; completa(f);
    // completa() senza riepilogo si accontenta delle righe: qui il totale scritto sul documento ci deve essere
    if (!letti || !f.righe.length) f.controllo = 'totali del documento non letti'; else if (!f.pivaFornitore) f.controllo = 'partita IVA di chi la emette non scritta sul documento';
    return f;
  });
}
