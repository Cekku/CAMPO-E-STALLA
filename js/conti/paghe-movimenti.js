// Personale: movimenti bancari (CSV, Excel, contabili dei bonifici) riconosciuti come pagamenti, e tabella dei nomi
import { S } from '../state.js';
import * as store from '../store.js';
import { N, today } from '../util.js';
import { dueContabili, contabile, statoPagamento, cercaGiaSegnati, fatturaPer, nomeInComune } from './pagamenti-fatture.js';
import { leggiNumero, r2 } from '../numeri.js';
import { nomeChiave, aliasDi, CON_DIP, giorni, origine, pagamentiDistinti, slug } from './paghe-base.js';
import { dipendenti, pagamenti } from './paghe-calcolo.js';

/** Segna come "già registrato" le righe da importare che corrispondono a un pagamento già salvato o a un'altra riga dello stesso caricamento. */
export function segnaDoppi(righe) {
  const dips = dipendenti(); const salvati = pagamenti();
  const stesso = (r, p) => Math.abs(N(r.importo) - N(p.importo)) < 0.01 && r.data && p.data && giorni(r.data, p.data) <= 5 && (
    (r.dip && p.dip && r.dip === p.dip) || (r.iban && p.iban && r.iban === p.iban) || (r.beneficiario && p.beneficiario && nomeChiave(r.beneficiario) === nomeChiave(p.beneficiario)));
  const visti = [];
  for (const r of righe) {
    if (r.entrata || r.tipo === 'fattura' || r.tipo === 'ignora') { visti.push(r); continue; }
    // due righe dello stesso documento sono due pagamenti veri (1.63): non si segnano come doppie
    const stessoDoc = (a, b) => !!origine(a) && origine(a) === origine(b);
    const giaP = !r.gia && salvati.find(p => p.id !== r.id && CON_DIP.has(p.tipo) && stesso(r, p) && !stessoDoc(r, p) && !pagamentiDistinti(r, p));
    const giaR = visti.find(x => !x.entrata && stesso(r, x) && !stessoDoc(r, x));
    if (giaP || giaR) { r.gia = true; r.sel = false; r.stessoGiorno = (giaP || giaR).data === r.data; r.doppio = giaP ? `già registrato il ${String(giaP.data).split('-').reverse().join('/')} da ${giaP.fonte || 'inserimento a mano'}` : 'uguale a un altro movimento di questo caricamento'; }
    visti.push(r);
  }
  // fatture: ogni pagamento già salvato vale per una riga sola (due rate uguali della stessa fattura sono due pagamenti)
  const FR = righe.filter(r => r.tipo === 'fattura'); const usati = new Set(); const uguale = (a, b) => Math.abs(Math.abs(N(a.importo)) - N(b.importo)) < 0.01 && giorni(a.data, b.data) <= 5;
  const suo = r => { for (const f of S.fatture) if ((r.fatt || []).includes(f.id)) for (const x of f.pagamentiBanca || []) if (!usati.has(f.id + x.mov) && x.mov !== r.id && !dueContabili(x.mov, r.id) && uguale(x, r)) { usati.add(f.id + x.mov); return f; } return null; };
  for (const r of FR) if (r.gia) { if (r.doppio) suo(r); else for (const id of r.fatt || []) usati.add(id + r.id); }
  FR.forEach((r, i) => {
    if (r.gia) return;
    const f = suo(r); if (f) { r.gia = true; r.sel = false; r.doppio = `fattura ${f.numero} già segnata come pagata con un movimento uguale`; return; }
    const prima = FR.slice(0, i).filter(x => !x.gia && origine(x) !== origine(r) && (x.fatt || []).some(id => (r.fatt || []).includes(id)));
    // la contabile e l'estratto conto caricati insieme: lo stesso pagamento da due documenti
    const copia = prima.find(x => !usati.has(x) && contabile(x.id) !== contabile(r.id) && uguale(x, r));
    if (copia) { usati.add(copia); r.gia = true; r.sel = false; r.doppio = 'uguale a un altro movimento di questo caricamento'; return; }
    // due documenti che propongono la stessa fattura per più di quanto resta da pagare: la seconda la scegli tu
    if (r.sel && (r.fatt || []).length === 1) {
      const residuo = statoPagamento(S.fatture.find(y => y.id === r.fatt[0])).residuo; const altri = prima.filter(x => x.sel).reduce((t, x) => t + N(x.importo), 0);
      if (altri && altri + N(r.importo) > residuo + 0.01) { r.sel = false; r.motivo = "nome, ma è già proposta per un altro movimento: scegli quella giusta"; }
    }
  });
  return righe;
}

/* ---------------- movimenti bancari (CSV o Excel della banca) ---------------- */
const parseImp = s => leggiNumero(s, { resto: true });
const parseData = v => {
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5).toISOString().slice(0, 10);
  const s = String(v ?? '').trim(); let m;
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(s))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
};
function splitCsv(txt) {
  const prima = txt.split(/\r?\n/).slice(0, 20).join('\n');
  const sep = [';', '\t', ',', '|'].map(c => [c, (prima.match(new RegExp(c === '|' ? '\\|' : c, 'g')) || []).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let r = [], f = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; continue; }
    if (ch === '"') q = true; else if (ch === sep) { r.push(f); f = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; r.push(f); rows.push(r); r = []; f = ''; } else f += ch;
  }
  if (f || r.length) { r.push(f); rows.push(r); }
  return rows.filter(r => r.some(x => String(x).trim()));
}
/** Estrae i movimenti in uscita da una tabella di righe (intestazione riconosciuta da sola).
 *  Con { tutti: true } anche le entrate, con l'importo col segno (uscite negative): estratto conto da Carica documenti (1.45.1). */
export function movimentiDaRighe(rows, { tutti = false } = {}) {
  const low = r => r.map(x => String(x ?? '').toLowerCase().trim());
  const hi = rows.slice(0, 40).findIndex(r => { const l = low(r); return l.some(x => /^data|data (contabile|operazione|valuta)/.test(x)) && l.some(x => /importo|uscit|dare|addebit|avere|entrat|accredit|ammontare/.test(x)); });
  if (hi < 0) throw new Error('Non trovo le colonne: servono almeno "Data" e "Importo" (oppure "Uscite"/"Dare").');
  const h = low(rows[hi]);
  const iData = h.findIndex(x => /data (contabile|operazione)/.test(x)) >= 0 ? h.findIndex(x => /data (contabile|operazione)/.test(x)) : h.findIndex(x => /^data/.test(x));
  const iUsc = h.findIndex(x => /uscit|^dare|addebit/.test(x)), iEnt = h.findIndex(x => /entrat|^avere|accredit/.test(x)), iImp = h.findIndex(x => /importo|ammontare/.test(x));
  // la colonna del codice ABI della causale ("26") non serve nella descrizione
  const iDesc = h.map((x, i) => (/descri|causal|benefic|dettagl|operazion|note|ordinante|controparte|motivo/.test(x) && !/\babi\b|_abi/.test(x) && i !== iData && !/^data/.test(x) ? i : -1)).filter(i => i >= 0);
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    const data = parseData(r[iData]); if (!data) continue;
    const descrizione = iDesc.map(i => String(r[i] ?? '').trim()).filter(Boolean).join(' · ').replace(/\s+/g, ' ');
    // righe del saldo iniziale e finale (es. "Saldo iniziale" nella colonna Avere): non sono movimenti
    // (solo i saldi veri: "Saldo fattura 45" o "Saldo stipendio" sono movimenti)
    if (/^saldo\s+(iniziale|finale|contabile|disponibile|liquido|precedente|al\b)/i.test(descrizione)) continue;
    let v = null;
    if (tutti) {
      const u = iUsc >= 0 ? parseImp(r[iUsc]) : null, e = iEnt >= 0 ? parseImp(r[iEnt]) : null;
      if (u) v = -Math.abs(u); else if (e) v = Math.abs(e); else if (iImp >= 0) v = parseImp(r[iImp]);
      if (!v) continue;
      out.push({ data, importo: r2(v), descrizione }); continue;
    }
    if (iUsc >= 0) { const u = parseImp(r[iUsc]); if (u) v = Math.abs(u); else continue; }
    else if (iImp >= 0) { const x = parseImp(r[iImp]); if (x == null || x >= 0) continue; v = -x; }
    if (!v) continue;
    out.push({ data, importo: r2(v), descrizione });
  }
  return out;
}
/** Movimenti con il segno (entrate e uscite) da un CSV di estratto conto; errore se non ha le colonne di un estratto. */
export function movimentiCsv(bytes) {
  let txt = new TextDecoder('utf-8').decode(bytes); if (txt.includes('�')) txt = new TextDecoder('windows-1252').decode(bytes);
  return movimentiDaRighe(splitCsv(txt.replace(/^﻿/, '')), { tutti: true });
}
export async function leggiMovimenti(nome, bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b[0] === 0x50 && b[1] === 0x4b) {
    const { leggiXlsx } = await import('./xlsx.js');
    const W = await leggiXlsx(b); let err;
    for (const sh of Object.values(W)) {
      const rows = []; for (const [ref, v] of Object.entries(sh)) { const m = /^([A-Z]+)(\d+)$/.exec(ref); if (!m) continue; const ci = [...m[1]].reduce((t, c) => t * 26 + c.charCodeAt(0) - 64, 0) - 1; const ri = +m[2] - 1; (rows[ri] = rows[ri] || [])[ci] = v; }
      try { const mv = movimentiDaRighe(rows.filter(Boolean).map(r => Array.from(r, x => x ?? ''))); if (mv.length) return mv; } catch (e) { err = e; }
    }
    throw err || new Error('Nessun movimento in uscita trovato nel file Excel.');
  }
  let txt = new TextDecoder('utf-8').decode(b); if (txt.includes('�')) txt = new TextDecoder('windows-1252').decode(b);
  return movimentiDaRighe(splitCsv(txt.replace(/^﻿/, '')));
}

// codice fiscale di una persona scritto in una causale o in una descrizione
const CF_RE = /\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b/g;
/**
 * Riconosce dalla descrizione a chi o a cosa va un movimento (1.63: mai un dipendente a caso).
 * Il codice fiscale scritto nel movimento vince su tutto. Più dipendenti possibili → `ambigui` (da scegliere);
 * nome trovato solo in parte nella descrizione, o codice fiscale di un'altra persona → `incerto` (da controllare).
 */
export function riconosci(m, dips = dipendenti()) {
  const amb = ds => ({ tipo: 'stipendio', dip: '', ambigui: [...new Set(ds.map(d => d.key || d))] });
  const nc = d => nomeChiave(d.nomeCed || d.nome);
  // una delega F24 è sempre un F24, anche con il codice fiscale di un dipendente (tributi pagati per suo conto)
  if (/\bDELEGA\b.*\bF24\b/i.test(m.descrizione || '')) return { tipo: 'f24' };
  // 0) codice fiscale del dipendente nella causale o nella descrizione
  const cfs = [...new Set(String([m.beneficiario, m.descrizione, m.causale].filter(Boolean).join(' ')).toUpperCase().match(CF_RE) || [])];
  if (cfs.length) { const ds = dips.filter(d => d.cf && cfs.includes(d.cf)); if (ds.length === 1) return { tipo: 'stipendio', dip: ds[0].key, daCf: true }; if (ds.length > 1) return amb(ds); }
  // c'è un codice fiscale che non è di nessun dipendente: il nome da solo non basta per esserne sicuri
  const ok = r => (r && r.dip && cfs.length ? Object.assign(r, { incerto: true }) : r);
  // 1) nome scritto esattamente come uno dei nomi associati nella tabella (vince sempre)
  if (m.beneficiario) {
    const k = nomeChiave(m.beneficiario);
    const a = dips.filter(d => aliasDi(d).some(x => nomeChiave(x) === k)); if (a.length === 1) return ok({ tipo: 'stipendio', dip: a[0].key }); if (a.length > 1) return amb(a);
  }
  // 2) IBAN già usato per un solo dipendente, e il nome non è di un altro dipendente
  if (m.iban) {
    const ks = [...new Set(S.pagamenti.filter(x => x.iban === m.iban && x.dip && x.tipo === 'stipendio').map(p => (dips.find(d => d.key === p.dip) || dips.find(d => !d.omonimo && nc(d) === nomeChiave(p.beneficiario)) || {}).key).filter(Boolean))];
    const altro = m.beneficiario && dips.some(d => !ks.includes(d.key) && nc(d) === nomeChiave(m.beneficiario));
    if (ks.length === 1 && !altro) return ok({ tipo: 'stipendio', dip: ks[0] });
    if (ks.length > 1) { const n = m.beneficiario ? ks.filter(k => { const d = dips.find(d => d.key === k); return d && !d.omonimo && nc(d) === nomeChiave(m.beneficiario); }) : []; return n.length === 1 ? ok({ tipo: 'stipendio', dip: n[0] }) : amb(ks); }
  }
  // 3) nome uguale a quello del cedolino
  if (m.beneficiario) { const k = nomeChiave(m.beneficiario); const n = dips.filter(d => nc(d) === k); if (n.length === 1) return ok({ tipo: 'stipendio', dip: n[0].key }); if (n.length > 1) return amb(n); }
  // 3b) nome già usato in un pagamento registrato (anche di chi non ha ancora cedolini): solo se sempre per la stessa persona
  if (m.beneficiario) {
    const k = nomeChiave(m.beneficiario); const ks = [...new Set(S.pagamenti.filter(x => x.dip && CON_DIP.has(x.tipo) && x.beneficiario && nomeChiave(x.beneficiario) === k).map(x => x.dip))];
    if (ks.length === 1 && !(dips.find(d => d.key === ks[0]) || {}).omonimo) return ok({ tipo: 'stipendio', dip: ks[0] });
    if (ks.length > 1) return amb(ks);
  }
  // 4) nome dentro la descrizione: i nomi della tabella contano anche le iniziali (es. "ROSSI MARIO G")
  const d = ' ' + String([m.beneficiario, m.descrizione].filter(Boolean).join(' ')).toUpperCase().replace(/[^A-Z0-9]+/g, ' ') + ' ';
  const parole = (n, min) => String(n || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(w => w.length >= min);
  const punti = new Map();
  for (const p of dips) {
    let sc = 0;
    for (const ws of aliasDi(p).map(a => parole(a, 1))) if (ws.length && ws.every(w => d.includes(' ' + w + ' '))) sc = Math.max(sc, 30 + ws.length);
    const ws = parole(p.nomeCed || p.nome, 2); const hit = ws.filter(w => d.includes(' ' + w + ' ')).length;
    sc = Math.max(sc, hit === ws.length && ws.length ? 10 + hit : hit >= 2 ? hit : 0);
    if (sc) punti.set(p, sc);
  }
  const max = Math.max(0, ...punti.values()); const migliori = [...punti].filter(([, v]) => v === max).map(([p]) => p);
  // nome intero (o della tabella) = sicuro; solo alcune parole del nome = da controllare
  if (migliori.length === 1) return ok(Object.assign({ tipo: 'stipendio', dip: migliori[0].key }, max < 10 ? { incerto: true } : {}));
  if (migliori.length > 1) return amb(migliori);
  if (/\bF24\b|DELEGA|AGENZIA ENTRATE|\bTRIBUT/.test(d)) return { tipo: 'f24' };
  if (/\bINPS\b|\bCONTRIBUTI\b|PAGOPA.*INPS/.test(d)) return { tipo: 'contributi' };
  if (/FONDO PENS|PREVID|ALLEATA|\bTFR\b/.test(d)) return { tipo: 'fondo' };
  if (/STIPEND|SALARI|EMOLUM|RETRIBUZ|BUSTA PAGA/.test(d)) return { tipo: 'stipendio' };
  return null;
}
export const idPagamento = p => { const k = [p.data, r2(N(p.importo)), String(p.descrizione || '').slice(0, 80)].join('|'); let h = 0x811c9dc5; for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return 'p' + h.toString(36); };

/** Pagamenti da registrare a partire dalle contabili di bonifico lette. */
export function righeBonifici(bon, file) { return segnaDoppi(righeBonifici0(bon, file)); }
const movimento = b => ({ data: b.data, importo: r2(b.importo), descrizione: [b.beneficiario, b.causale].filter(Boolean).join(' · '), beneficiario: b.beneficiario, iban: b.iban });
function righeBonifici0(bon, file) {
  const presenti = new Set([...S.pagamenti.map(p => p.id), ...S.fatture.flatMap(f => (f.pagamentiBanca || []).map(p => p.mov))]); const dips = dipendenti(); const gia = new Map(); const visti = new Set();
  // due bonifici uguali nella stessa distinta (senza identificativo) sono due righe: il secondo ha una x in fondo
  const ids = bon.map(b => { let id = b.id ? 'b' + idPagamento({ data: b.id, importo: 0, descrizione: '' }).slice(1) : idPagamento(movimento(b)); while (visti.has(id)) id += 'x'; visti.add(id); return id; });
  const cerca = cercaGiaSegnati(ids);
  return bon.map((b, i) => {
    const m = movimento(b);
    let r = riconosci(m, dips);
    if ((!r || (r.tipo === 'stipendio' && !r.dip && !r.ambigui)) && b.stipendio) r = { tipo: 'stipendio', dip: 'N-' + slug(b.beneficiario) };
    const id = ids[i];
    let fatt = [], proposte = [], motivo = '', doppio = '';
    if (!r) {
      const mov = { id, data: b.data || today(), importo: -b.importo, descrizione: [b.beneficiario, b.causale].join(' ') };
      const c = fatturaPer(mov, file, gia, cerca); proposte = c.proposte;
      if (c.scelte.length) {
        r = { tipo: 'fattura' }; fatt = c.scelte; motivo = c.motivo; doppio = c.doppio || '';
        if (motivo === 'numero e importo' && b.beneficiario && !fatt.some(x => nomeInComune(S.fatture.find(f => f.id === x).controparte, b.beneficiario))) motivo = 'numero e importo, ma il nome è diverso';
        if (!doppio && !c.salvato) c.scelte.forEach(f => gia.set(f, (gia.get(f) || 0) + b.importo));
      }
    }
    if (!r) r = { tipo: 'ignora' };
    return Object.assign(m, r, { id, comp: b.comp || '', modalita: 'bonifico', idBanca: b.id || '', fonte: file, gia: presenti.has(id) || !!doppio, ...(doppio ? { doppio } : {}), sel: !presenti.has(id) && !doppio && r.tipo !== 'ignora' && !(r.ambigui && !r.dip) && !r.incerto, causale: b.causale, fatt, proposte, motivo, nuovo: r.dip && r.dip.startsWith('N-') && !dips.some(d => d.key === r.dip) });
  });
}
/** Campi del pagamento da salvare. */
export const datiPagamento = r => ({ data: r.data, importo: r.importo, tipo: r.tipo, dip: CON_DIP.has(r.tipo) ? r.dip : '', comp: r.comp || '', modalita: r.modalita || 'bonifico', descrizione: r.descrizione, fonte: r.fonte, ...(r.causale ? { causale: r.causale } : {}), ...(r.beneficiario ? { beneficiario: r.beneficiario } : {}), ...(r.iban ? { iban: r.iban } : {}), ...(r.idBanca ? { idBanca: r.idBanca } : {}), ...(r.imp ? { imp: r.imp } : {}) });

/** Tabella dei nomi: salva per ogni dipendente i nomi con cui compare nei pagamenti e il nome da mostrare. */
export async function salvaNomi(righe, etichette = null) {
  const per = new Map(); for (const [nome, k] of righe) { if (!nome || !k) continue; per.set(k, [...(per.get(k) || []), nome]); }
  const keys = new Set([...dipendenti().map(d => d.key), ...per.keys(), ...S.paghe.filter(x => x.tipo === 'dipendente').map(x => x.dip)]);
  const rows = [];
  for (const k of keys) {
    const { id: _o, ...e } = S.paghe.find(x => x.id === 'd-' + k) || {};
    const alias = [...new Set(per.get(k) || [])].join(', ');
    const et = etichette && k in etichette ? etichette[k] : e.etichetta || '';
    if ((e.alias || '') === alias && (e.etichetta || '') === et) continue;
    rows.push({ col: 'paghe', id: 'd-' + k, data: Object.assign(e, { tipo: 'dipendente', dip: k, alias, etichetta: et }) });
  }
  if (rows.length) await store.bulkPut(rows);
  return rows.length;
}
/** Dopo aver scelto a mano il dipendente di un pagamento: il nome del beneficiario si ricorda per la prossima volta. */
export async function imparaNomi(righe) {
  const dips = dipendenti(); const nuove = [];
  for (const r of righe) {
    if (!r.beneficiario || !r.dip || !CON_DIP.has(r.tipo)) continue;
    const d = dips.find(x => x.key === r.dip); if (!d) continue;
    const k = nomeChiave(r.beneficiario);
    if (nomeChiave(d.nomeCed) === k && !d.omonimo) continue;
    if (dips.some(x => x.key !== d.key && !x.omonimo && nomeChiave(x.nomeCed) === k)) continue;
    if (dips.some(x => x.key !== d.key && aliasDi(x).some(a => nomeChiave(a) === k))) continue;
    if (d.omonimo && nomeChiave(d.nomeCed) === k) continue; // il nome del cedolino è di due persone: non si può ricordare
    if (!aliasDi(d).some(a => nomeChiave(a) === k)) nuove.push([r.beneficiario, d.key]);
  }
  if (!nuove.length) return 0;
  const tutte = dips.flatMap(d => aliasDi(d).map(a => [a, d.key])).concat(nuove);
  await salvaNomi(tutte); return nuove.length;
}
