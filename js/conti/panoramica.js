// Calcoli della Panoramica dei Conti: spese correnti separate dagli investimenti, confronto a pari mesi con l'anno prima,
// soldi da incassare e da pagare, valori della stalla da non mostrare perché impossibili. La pagina è in views/conti.js.
import { S } from '../state.js';
import { N, okD, addDays, diff, today } from '../util.js';
import { r2 } from '../numeri.js';
import { fatture, righe, righeAnno, CAT_LATTE } from './dati.js';
import { statoPagamento } from './pagamenti-fatture.js';

export const eInvestimento = categoria => /^investiment/i.test(categoria || '');
/** Somme mese per mese dell'anno (righe delle fatture): vendite, correnti (acquisti senza investimenti), investimenti. */
export function mesi(y) {
  const o = { vendite: Array(12).fill(0), correnti: Array(12).fill(0), investimenti: Array(12).fill(0) };
  for (const r of righe()) if (r.anno === y && r.mese) o[r.tipo === 'Vendita' ? 'vendite' : eInvestimento(r.categoria) ? 'investimenti' : 'correnti'][r.mese - 1] += N(r.importo);
  return o;
}
export const somma = (v, n = 12) => r2(v.slice(0, n).reduce((t, x) => t + x, 0));
/** Mesi da confrontare con l'anno prima: tutti per un anno finito, per l'anno in corso solo quelli già chiusi. */
export const mesiChiusi = y => { const [a, m] = today().split('-').map(Number); return y < a ? 12 : y > a ? 0 : m - 1; };

/** Fino a che giorno arrivano gli estratti conto completi, per ogni conto ancora in uso; '' se non ce ne sono. Il conto si riconosce dal
 *  numero nel nome del file, poi dall'IBAN: la banca può cambiare IBAN allo stesso conto, che sembrerebbe un altro fermo a metà anno. */
export function estrattiFino() {
  const per = new Map();
  for (const r of S.econfig) if (r.tipo === 'automatico' && r.tipoDoc === 'Estratto-conto' && okD(r.a)) { const k = ((/\bconto\D{0,3}(\d{5,})/i.exec(r.nome || '') || [])[1] || String(r.conto || '')).slice(-6); if (!per.has(k) || per.get(k) < r.a) per.set(k, r.a); }
  const date = [...per.values()].sort(); const ultima = date[date.length - 1]; if (!ultima) return '';
  return date.find(d => diff(d, ultima) <= 120); // un conto fermo da mesi è chiuso o non si carica più
}
/** Fatture ancora aperte che scadono dopo l'ultimo estratto conto: prima di quel giorno un pagamento che manca di solito è solo non
 *  abbinato (effetti, altri conti) e resta contato a parte. */
export function daSaldare(fino = estrattiFino()) {
  const o = { incassare: 0, pagare: 0, nIncassare: 0, nPagare: 0, scadPagare: 0, nonAbbinate: 0 }; const aperte = new Map(), note = []; const oggi = today(), inizio = fino || addDays(oggi, -90);
  for (const f of fatture()) {
    if (!f.data || !N(f.totale) || /MP01|contant/i.test(f.pagamento || '')) continue;
    const st = statoPagamento(f); if (st.stato === 'pagata') continue;
    const quando = okD(f.scadenza) && f.scadenza >= f.data ? f.scadenza : f.data;
    const chi = f.tipo + '|' + (f.piva || f.controparte);
    if (quando <= inizio && N(f.totale) < 0) { if (f.data >= addDays(oggi, -365)) note.push([chi, f.tipo, st.residuo]); continue; } // senza scadenza vale la data: si toglie dopo dalle fatture della stessa ditta
    if (quando <= inizio) { if (f.data >= addDays(oggi, -365)) o.nonAbbinate++; continue; }
    const v = Math.sign(N(f.totale)) * st.residuo; aperte.set(chi, (aperte.get(chi) || 0) + v);
    if (f.tipo === 'Vendita') { o.incassare += v; o.nIncassare++; } else { o.pagare += v; o.nPagare++; if (quando < oggi) o.scadPagare += v; }
  }
  for (const [chi, tipo, v] of note) { const q = Math.min(v, Math.max(0, aperte.get(chi) || 0)); if (q) { aperte.set(chi, aperte.get(chi) - q); o[tipo === 'Vendita' ? 'incassare' : 'pagare'] -= q; } }
  for (const k of ['incassare', 'pagare', 'scadPagare']) o[k] = r2(o[k]);
  return o;
}

/** Valori della stalla da mostrare; `perche` dice quello che manca quando un valore è impossibile. */
export function stallaDaMostrare(P, C, F, fino = '') {
  const vacche = !(P.l_vacca > 15000 || (P.l_vacca != null && P.l_vacca < 1500));
  // latte finito in un'altra voce del conto economico: costo al litro e margine sugli alimenti non hanno senso
  const euro = fino ? righeAnno(+fino.slice(0, 4)).filter(r => r.tipo === 'Vendita' && r.categoria === CAT_LATTE && r.data <= fino).reduce((t, r) => t + N(r.importo), 0) : N(F.latteEuro);
  const latte = !C.has.ce || !(euro > 0) || N(C.ce[8]) >= euro * 0.4;
  return {
    l_vacca: vacche ? P.l_vacca : null, prezzo: P.prezzo_ft ?? (latte ? P.prezzo_ce : null),
    costo_l: latte && P.costo_l > 0 ? P.costo_l : null, iofc: vacche && latte && P.iofc_latt_vg != null ? P.iofc_latt_vg : null,
    perche: [vacche ? '' : "il numero di vacche dell'anno non è giusto: scrivilo nell'Analisi della stalla", latte ? '' : "nel conto economico il latte è in un'altra voce"].filter(Boolean),
  };
}
