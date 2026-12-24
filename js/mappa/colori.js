// Mappa: colore di ogni campo e voci della legenda
import { S } from '../state.js';
import { diff, today } from '../util.js';
import { campoHa, cropOra, VUOTO, cropColorName } from '../domain.js';
import { prefs } from './stato.js';

// Campi senza coltura dell'annata: xFarm usa il nero puro, qui un grigio scuro più leggero (richiesta di Marco)
export const SENZA_COLTURA = '#454A50';
const COND = { 'Proprietà': '#22C55E', 'Affitto': '#FB923C', 'Comodato': '#3B82F6' };
// Colori per gruppo e comune: tavolozza fissa, assegnata in ordine di superficie (il più grande prende il primo colore)
const TAV = ['#3B82F6', '#F59E0B', '#22C55E', '#EF4444', '#A855F7', '#14B8A6', '#EC4899', '#84CC16', '#F97316', '#06B6D4', '#EAB308', '#8B5CF6'];
const chiaveDi = (c, by) => by === 'gruppo' ? (c.gruppo || '').trim() : by === 'comune' ? (c.comune || '').trim() : '';
function coloriPer(by) {
  const ha = new Map(); S.campi.forEach(c => { const k = chiaveDi(c, by); if (k) ha.set(k, (ha.get(k) || 0) + campoHa(c)); });
  return new Map([...ha.entries()].sort((a, b) => b[1] - a[1]).map(([k], i) => [k, TAV[i % TAV.length]]));
}
function lastAge(c) { let last = null; S.operazioni.forEach(o => { if (o.campoId === c.id && o.stato !== 'Pianificata' && (!last || o.data > last)) last = o.data; }); return last ? diff(last, today()) : null; }
export function colorFor(c) {
  if (prefs.colorBy === 'conduzione') return COND[c.conduzione] || '#A9B4AE';
  if (prefs.colorBy === 'attivita') { const a = lastAge(c); return a === null ? '#A9B4AE' : a <= 7 ? '#22C55E' : a <= 30 ? '#FACC15' : '#EF4444'; }
  if (prefs.colorBy === 'nessuno') return '#FFFFFF';
  if (prefs.colorBy === 'gruppo' || prefs.colorBy === 'comune') return coloriPer(prefs.colorBy).get(chiaveDi(c, prefs.colorBy)) || '#A9B4AE';
  const k = cropOra(c); return k && k !== VUOTO ? cropColorName(k) : SENZA_COLTURA;
}
// voce della legenda di un campo (la stessa chiave serve a selezionare tutti i campi di una voce)
function voceDi(c) {
  if (prefs.colorBy === 'conduzione') return [c.conduzione || 'Non indicata', COND[c.conduzione] || '#8A958F'];
  if (prefs.colorBy === 'attivita') { const a = lastAge(c); return [a === null ? 'Nessuna attività' : a <= 7 ? 'Ultima settimana' : a <= 30 ? 'Ultimo mese' : 'Oltre un mese', colorFor(c)]; }
  if (prefs.colorBy === 'gruppo' || prefs.colorBy === 'comune') return [chiaveDi(c, prefs.colorBy) || (prefs.colorBy === 'gruppo' ? 'Senza gruppo' : 'Comune non indicato'), colorFor(c)];
  return [cropOra(c) || 'Senza coltura', colorFor(c)];
}
export function legendItems() {
  const items = new Map();
  S.campi.filter(c => c.geom).forEach(c => { const [k, col] = voceDi(c); const v = items.get(k) || { col, ha: 0, ids: [] }; v.ha += campoHa(c); v.ids.push(c.id); items.set(k, v); });
  return [...items.entries()].sort((a, b) => b[1].ha - a[1].ha);
}
