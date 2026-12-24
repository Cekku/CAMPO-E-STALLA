// Mappa: punto di una nota scelto toccando la mappa
import { toast } from '../ui.js';
import { MP } from './stato.js';

// Punto di una nota scelto toccando la mappa (1.67.0): il prossimo tocco, anche dentro un campo, chiama cb(lat, lon)
let pick = null;
export function prendiPunto(e) { if (!pick || !e.latlng) return false; const f = pick; pick = null; document.body.classList.remove('map-pick'); f(+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)); return true; }
export const mappaPronta = () => !!MP.map;
export function sceltaPunto(cb) { pick = cb; document.body.classList.add('map-pick'); setTimeout(() => { if (pick === cb) annullaPunto(); }, 180e3); toast('Tocca la mappa nel punto della nota'); }
export function annullaPunto() { pick = null; document.body.classList.remove('map-pick'); }
