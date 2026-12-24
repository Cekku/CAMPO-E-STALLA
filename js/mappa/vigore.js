// Mappa: vigore (NDVI) dei campi scelti; disegno e barra delle date in js/ndvimappa.js
import { get } from '../state.js';
import { $ } from '../util.js';
import { confrontaCampo } from '../ndvimappa.js';
import { MP, prefs, savePrefs } from './stato.js';
import { multiScelti, restyle, barraMulti, renderCard, endMode, select } from './campi.js';

// Vigore (NDVI): solo sui campi scelti (il campo toccato, o tutti quelli della selezione di più campi); disegno e barra in ndvimappa.js
export function campiNdvi() { const ids = MP.mode === 'multi' ? multiScelti() : MP.mode === 'view' && MP.selected ? [MP.selected] : []; return ids.map(id => get('campi', id)).filter(c => c && c.geom); }
export function ndviCampo() {
  prefs.ndvi = !prefs.ndvi; savePrefs(); restyle();
  if (MP.mode === 'multi') barraMulti(); else renderCard();
  if (prefs.ndvi) inquadraNdvi(campiNdvi());
}
// I campi fra la barra delle date (in alto) e la scheda (in basso), che altrimenti li coprono
export function inquadraNdvi(campi) {
  if (!campi.length) return;
  const h = $('#map').clientHeight, b = $('#ndviBar'), sotto = b && !b.hidden ? b.offsetTop + b.offsetHeight + 12 : 0, su = Math.min(h * .55, Math.max(sotto, innerWidth < 700 ? 290 : 245)), giu = Math.min(h * .5, ($('#mapCard').offsetHeight || $('#mapBar').offsetHeight || 0) + 40);
  MP.map.fitBounds(L.featureGroup(campi.map(c => L.geoJSON(c.geom))).getBounds(), { paddingTopLeft: [40, su], paddingBottomRight: [40, giu], maxZoom: 18 });
}

/** Apre la mappa sul campo con il satellite acceso. date = { data, cfr }: mostra quanto è cambiato fra quelle due date (avviso di calo). */
export function showNdvi(id, date) {
  prefs.ndvi = true; savePrefs(); if (!MP.map) return;
  if (MP.mode !== 'view') endMode();
  if (id) setTimeout(() => { MP.map.invalidateSize(); if (date) confrontaCampo(id, date); select(id); inquadraNdvi(campiNdvi()); }, 200); else restyle();
}
