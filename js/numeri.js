// L'unica lettura dei numeri scritti all'italiana e l'unica copia degli arrotondamenti (1.98.3).
// Prima ogni lettore aveva la sua, con risultati diversi sullo stesso testo. Senza import: va bene anche in Node.
// Non è qui `N` di util.js, che legge i valori già salvati dall'app (lì "1.500" è 1,5).

/**
 * Numero scritto all'italiana → numero, null se vuoto o non valido.
 * "1.234,56", "1234,56", "1.234" (migliaia), "12.50" (decimali), ",70", "€ 1.234,56", "1.234,56-", "(12,00)", "1,234.56".
 * Un punto solo separa le migliaia se dopo ha tre cifre e il numero non comincia per 0 ("0.500" = 0,5).
 * - decimali: un punto solo è sempre la virgola ("1.250" = 1,25): ettari e prezzi per unità;
 * - resto: accetta altro testo dopo il numero ("12 ha", "5%"), per quello che si scrive a mano.
 */
export function leggiNumero(v, { decimali = false, resto = false } = {}) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let s = String(v ?? '').replace(/[\s\u0000-\u001f€]|EUR/gi, ''), neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  const m = /^([-+]*)([\d.,]*\d)[.,]*(-*)(.*)$/.exec(s);
  if (!m || (m[4] && !resto)) return null;
  if (m[1].includes('-') || (m[3] && !m[4])) neg = !neg;
  let n = m[2]; const virgola = n.lastIndexOf(','), punto = n.lastIndexOf('.');
  const una = n.indexOf(',') === virgola, uno = n.indexOf('.') === punto;
  if (virgola > punto && una) n = n.replace(/\./g, '').replace(',', '.');
  else if (virgola >= 0) n = n.replace(/,/g, '');                                    // all'inglese: "1,234.56"
  else if (!uno) n = /\.\d{3}$/.test(n) ? n.replace(/\./g, '') : n.slice(0, punto).replace(/\./g, '') + n.slice(punto);   // "1.234.50" = 1234,50
  else if (punto >= 0 && !decimali && /^[1-9]\d{0,2}\.\d{3}$/.test(n)) n = n.replace('.', '');
  const x = parseFloat(n); return isFinite(x) ? (neg ? -x : x) : null;
}

/** Arrotondamenti a 1, 2, 3 e 4 decimali. */
export const r1 = v => Math.round(v * 10) / 10;
export const r2 = v => Math.round(v * 100) / 100;
export const r3 = v => Math.round(v * 1000) / 1000;
export const r4 = v => Math.round(v * 1e4) / 1e4;

/** Mediana di un elenco non vuoto. */
export const mediana = a => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
