// Analisi del suolo dei campi (1.91.0): voci del rapporto del laboratorio e lettura di tessitura, pH e rapporto C/N.
// Raccolta `suolo`: { campoId, data, nome, profondita, punto, sabbia, limo, argilla, ph, so, n, p, k, … }. Solo calcoli.
import { S } from './state.js';

const A = 'Altri elementi';
/** Voci con le unità più usate dai laboratori italiani: [chiave, nome, unità, sezione] */
export const VOCI_SUOLO = [
  ['sabbia', 'Sabbia', '%', 'Tessitura'], ['limo', 'Limo', '%', 'Tessitura'], ['argilla', 'Argilla', '%', 'Tessitura'],
  ['ph', 'pH in acqua', '', 'Fertilità'], ['so', 'Sostanza organica', '%', 'Fertilità'], ['n', 'Azoto totale', 'g/kg', 'Fertilità'],
  ['p', 'Fosforo assimilabile', 'mg/kg P', 'Fertilità'], ['k', 'Potassio scambiabile', 'mg/kg K', 'Fertilità'], ['csc', 'Capacità di scambio', 'meq/100g', 'Fertilità'],
  ['ca', 'Calcio', 'mg/kg', A], ['mg', 'Magnesio', 'mg/kg', A], ['s', 'Zolfo', 'mg/kg', A],
  ['fe', 'Ferro', 'mg/kg', A], ['mn', 'Manganese', 'mg/kg', A], ['zn', 'Zinco', 'mg/kg', A],
  ['cu', 'Rame', 'mg/kg', A], ['b', 'Boro', 'mg/kg', A],
  ['calctot', 'Calcare totale', '%', A], ['calcatt', 'Calcare attivo', '%', A], ['cond', 'Conducibilità', 'dS/m', A],
];
const num = v => (v === null || v === undefined || v === '' || !isFinite(+v) ? null : +v);

/** Classe di tessitura USDA; null se manca una delle tre o se la somma non fa circa 100 */
export function tessitura(a) {
  const s = num(a.sabbia), l = num(a.limo), c = num(a.argilla);
  if (s === null || l === null || c === null || Math.abs(s + l + c - 100) > 2) return null;
  if (l + 1.5 * c < 15) return 'Sabbiosa';
  if (l + 2 * c < 30) return 'Sabbioso-franca';
  if (c >= 35 && s > 45) return 'Argilloso-sabbiosa';
  if (c >= 40) return l >= 40 ? 'Argilloso-limosa' : 'Argillosa';
  if (c >= 27) return s <= 20 ? 'Franco-limoso-argillosa' : s <= 45 ? 'Franco-argillosa' : 'Franco-sabbioso-argillosa';
  if (c >= 20 && l < 28 && s > 45) return 'Franco-sabbioso-argillosa';
  if (l >= 80 && c < 12) return 'Limosa';
  if (l >= 50) return 'Franco-limosa';
  if (c >= 7 && s <= 52) return 'Franca';
  return 'Franco-sabbiosa';
}
/** Reazione del terreno dal pH in acqua */
export function reazione(ph) {
  const v = num(ph); if (v === null) return null;
  return v < 5.5 ? 'fortemente acido' : v < 6 ? 'acido' : v < 6.8 ? 'debolmente acido' : v <= 7.3 ? 'neutro' : v <= 8.1 ? 'debolmente alcalino' : v <= 8.6 ? 'alcalino' : 'fortemente alcalino';
}
/** Rapporto fra carbonio e azoto: carbonio = sostanza organica / 1,724 */
export function rapportoCN(a) { const so = num(a.so), n = num(a.n); return so && n ? Math.round(so * 10 / 1.724 / n * 10) / 10 : null; }

export function erroreSuolo(v) {
  const t = ['sabbia', 'limo', 'argilla'].map(k => num(v[k])), n = t.filter(x => x !== null).length;
  if (!VOCI_SUOLO.some(([k]) => num(v[k]) !== null)) return 'Scrivi almeno un valore del rapporto del laboratorio.';
  if (VOCI_SUOLO.some(([k]) => num(v[k]) !== null && num(v[k]) < 0)) return 'I valori non possono essere negativi.';
  if (n && n < 3) return 'Scrivi sabbia, limo e argilla tutte e tre, o nessuna.';
  if (n === 3 && Math.abs(t[0] + t[1] + t[2] - 100) > 2) return 'Sabbia, limo e argilla insieme devono fare 100%.';
  const ph = num(v.ph); if (ph !== null && (ph < 3 || ph > 11)) return 'Controlla il pH: di solito è fra 4 e 9.';
  if (['so', 'calctot', 'calcatt'].some(k => num(v[k]) > 100)) return 'Una percentuale non può superare 100.';
  return null;
}
/** Analisi di un campo, dalla più recente */
export const analisiDi = id => S.suolo.filter(a => a.campoId === id).sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')));
