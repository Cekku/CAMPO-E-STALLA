// Lettura delle distinte di ricevute bancarie in PDF (RiBa, "Pagamento effetti" dell'home banking, 1.111): una riga per effetto
// con riferimento, ditta e importo. In testa la banca scrive quanti effetti sono e quanto fanno in tutto: se la lettura non
// torna con quei due numeri il documento non vale. La data è quella della distinta: l'addebito arriva alla scadenza (effetti.js).
import { leggiPdf, righeParole, testo } from './pdftext.js';
import { leggiNumero, r2 } from '../numeri.js';

const RIF = /^20\d{2}A\d{7}$/, IMP = /^[\d.]+,\d{2}$/;

/** Il testo è una distinta di effetti (pagati o rifiutati). */
export const pareEffetti = t => /ELENCO DISTINTE/i.test(t) && /\b(?:Pagamento|Rifiuto) effetti\b/i.test(t);

/** Il nome della ditta senza l'indirizzo, che la banca attacca subito dopo ("S.R.L.VIA …", "STR. STATALE …"). */
export const senzaIndirizzo = s => String(s || '').replace(/(?:(?<![A-Z])|(?<=S\.R\.L))(?:VIA|VIALE|V\.LE|PIAZZA|P\.ZZA|CORSO|STR\.|STRADA|LOC\.|FRAZ\.|Z\.I\.)(?=\s|,|$).*$/i, '').replace(/[\s,-]+$/, '').replace(/(?:\s+\.)+$/, '').trim();

/** Effetti di una distinta (nome = nome del file, per la data se nel PDF manca): [{ id, beneficiario, importo, data, rifiutato, effetto: true }]. */
export async function leggiEffetti(bytes, pagine, nome = '') {
  const righe = (pagine || await leggiPdf(bytes)).map(p => righeParole(p, 3, 3)); const tutto = righe.flat().map(testo).join('\n');
  const out = [];
  for (const rr of righe) {
    const eff = rr.map(r => ({ r, rif: r.find(w => RIF.test(w.text)), imp: r.find(w => IMP.test(w.text)), tipo: (/\b(Pagamento|Rifiuto) effetti\b/i.exec(testo(r)) || [])[1], nome: [] })).filter(x => x.rif && x.imp && x.tipo);
    if (!eff.length) continue;
    // la ditta sta fra il riferimento e l'importo: sulla stessa riga, o divisa fra quella appena sopra e quella appena sotto
    const sx = Math.min(...eff.map(x => x.rif.x1)), dx = Math.min(...eff.map(x => x.imp.x0));
    for (const r of rr) {
      const ws = r.filter(w => w.x0 > sx && w.x0 < dx && !IMP.test(w.text)); if (!ws.length) continue;
      const lontano = x => Math.abs(x.r[0].top - r[0].top); const x = eff.reduce((a, b) => (lontano(b) < lontano(a) ? b : a));
      if (lontano(x) <= 10) x.nome.push(testo(ws));
    }
    for (const x of eff) out.push({ id: x.rif.text, beneficiario: senzaIndirizzo(x.nome.join(' ')), importo: leggiNumero(x.imp.text), rifiutato: /rifiuto/i.test(x.tipo), effetto: true });
  }
  // riepilogo in testa: "1 Pagamento effetti 2 1.700,50 €"
  const teste = [...tutto.matchAll(/^\d+ (?:Pagamento|Rifiuto) effetti (\d+) ([\d.]+,\d{2})/gim)];
  const n = teste.reduce((t, m) => t + +m[1], 0), tot = r2(teste.reduce((t, m) => t + leggiNumero(m[2]), 0)), letto = r2(out.reduce((t, x) => t + x.importo, 0));
  if (!out.length || n !== out.length || Math.abs(tot - letto) > 0.005) throw new Error(`Distinta di effetti: ho letto ${out.length} effetti per ${letto.toFixed(2).replace('.', ',')} €, ma la banca ne scrive ${n} per ${tot.toFixed(2).replace('.', ',')} €.`);
  const d = /(\d{2})\/(\d{2})\/(\d{4})(?: - \d{2}:\d{2}:\d{2})? - Denominazione:/.exec(tutto);
  // le stampe del 2020 non hanno la data in fondo: vale quella nel nome del file ("… - 2020-07-30.pdf", "GestionaleDistinte30_07_2020_…")
  const n1 = /(20\d{2})-(\d{2})-(\d{2})(?!\d)/.exec(nome), n2 = /(?<!\d)(\d{2})_(\d{2})_(20\d{2})(?!\d)/.exec(nome);
  const data = d ? `${d[3]}-${d[2]}-${d[1]}` : n1 ? n1[0] : n2 ? `${n2[3]}-${n2[2]}-${n2[1]}` : '';
  if (!data) throw new Error('Distinta di effetti: non ho trovato la data, né in fondo alla pagina né nel nome del file.');
  return out.map(x => Object.assign(x, { data }));
}
