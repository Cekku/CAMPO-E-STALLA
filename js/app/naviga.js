// Navigazione: cassetto, cambio di pagina, schede di dettaglio e ritorno indietro
import { UI } from '../state.js';
import { lsSet } from '../util.js';
import { closeSheet, sheetOpen } from '../ui.js';
import * as MAP from '../map.js';
import { TAB_OF } from './pagine.js';
import { render } from './disegno.js';

export const saveUI = () => lsSet('ces.ui', { sub: UI.sub, area: UI.area, view: UI.view });
export const drawer = open => { document.body.classList.toggle('drawer-open', open); };
export function setTab(t, sub) {
  if (UI.tab === 'mappa' && t !== 'mappa') MAP.endMode();
  if (t !== 'mappa') MAP.annullaPunto();   // la scelta del punto di una nota finisce quando si lascia la mappa
  UI.tab = t; if (sub) UI.sub[t] = sub; UI.detail = null; UI.hist = []; saveUI();
  try { history.replaceState(null, '', '#' + t); } catch (e) { }
  drawer(false); render(); window.scrollTo(0, 0);
}
export function openDetail(type, id) {
  UI.hist.push({ tab: UI.tab, detail: UI.detail });
  // da Conti o Archivio (collegamenti, agenda) la scheda si apre nella sua area
  if (UI.area === 'conti' || UI.area === 'archivio' || UI.area === 'notizie') UI.area = type === 'capo' || type === 'struttura' ? 'stalla' : 'campagna';
  UI.tab = TAB_OF[type]; UI.detail = { type, id };
  try { history.pushState({ d: 1 }, '', '#' + UI.tab); } catch (e) { }
  render(); window.scrollTo(0, 0);
}
export function goBack() { const h = UI.hist.pop(); if (h) { UI.tab = h.tab; UI.detail = h.detail; } else UI.detail = null; render(); window.scrollTo(0, 0); }
document.addEventListener('ces:vai', e => { UI.area = 'campagna'; saveUI(); setTab(e.detail.tab); });   // dalla pagina Proprietari alla mappa e ritorno
window.addEventListener('popstate', () => { if (sheetOpen()) { closeSheet(); return; } if (document.body.classList.contains('drawer-open')) { drawer(false); return; } if (UI.detail) goBack(); });
document.addEventListener('ces:deleted', e => { if (UI.detail && UI.detail.id === e.detail.id) goBack(); });
