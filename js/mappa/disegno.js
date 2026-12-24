// Mappa: disegno, modifica e divisione del confine di un campo
import { get } from '../state.js';
import { nf, $, esc } from '../util.js';
import { ic } from '../icons.js';
import { areaHa } from '../geo.js';
import { toast, closeSheet } from '../ui.js';
import * as store from '../store.js';
import { openEdit } from '../forms.js';
import { pacAnnullaScelta } from '../pacmappa.js';
import * as DIV from '../views/dividi.js';
import { MP } from './stato.js';
import { colorFor } from './colori.js';
import { endMode, select, modeBar, drawFields, closeCat } from './campi.js';
import { annullaPunto } from './punto.js';

/* ---------- disegno ---------- */
export function setupGeoman() {
  MP.map.pm.setLang('it');
  MP.map.pm.setGlobalOptions({ snappable: true, snapDistance: 18, allowSelfIntersection: false, templineStyle: { color: '#F5D547', weight: 3 }, hintlineStyle: { color: '#F5D547', dashArray: [6, 6], weight: 2 }, pathOptions: { color: '#F5D547', weight: 3, fillOpacity: .25 }, markerStyle: { draggable: true } });
  MP.map.on('pm:drawstart', ({ workingLayer }) => { workingLayer.on('pm:vertexadded', () => liveArea(workingLayer)); });
  MP.map.on('pm:create', async e => {
    if (MP.map.pacDisegno) return;   // contorno di una particella PAC (pacmappa.js): lo gestisce lei
    const geom = e.layer.toGeoJSON().geometry; MP.map.removeLayer(e.layer);
    const ha = Math.round(areaHa(geom) * 10000) / 10000;
    const target = MP.drawFor; endMode();
    if (ha <= 0) { toast('Il confine non è valido: servono almeno tre punti.', 'err'); return; }
    if (target) { const c = get('campi', target); if (c) { await store.put('campi', c.id, Object.assign({}, c, { geom, superficie: ha })); toast('Confine salvato: ' + nf(ha, 2) + ' ha'); select(c.id); } }
    else openEdit('campi', null, { geom, superficie: ha });
  });
}
function liveArea(layer) {
  const ll = layer.getLatLngs(); const pts = (Array.isArray(ll[0]) ? ll[0] : ll).map(p => [p.lng, p.lat]);
  const el = $('#drawArea'); if (!el) return;
  if (pts.length < 3) { el.textContent = pts.length + ' punti'; return; }
  const g = { type: 'Polygon', coordinates: [[...pts, pts[0]]] };
  el.textContent = nf(areaHa(g), 2) + ' ha · ' + pts.length + ' punti';
}

export function startDraw(forId = null) {
  if (!MP.map) return; closeSheet(); pacAnnullaScelta();
  endMode(); select(null); MP.mode = 'draw'; MP.drawFor = forId;
  MP.map.pm.enableDraw('Polygon', { finishOn: null, continueDrawing: false });
  const c = forId && get('campi', forId);
  modeBar(`<div class="mb-text"><b>${c ? 'Ridisegna ' + esc(c.nome) : 'Disegna il nuovo campo'}</b><span>Tocca gli angoli del campo uno dopo l'altro, poi tocca il primo punto per chiudere. <em id="drawArea"></em></span></div><div class="mb-actions"><button class="btn sm ghost" data-act="mapUndo">${ic('undo-2')}Punto</button><button class="btn sm" data-act="mapCancel">Annulla</button></div>`);
}
export function startEdit(id) {
  pacAnnullaScelta();
  const c = get('campi', id); if (!c || !c.geom) { startDraw(id); return; }
  endMode(); MP.mode = 'edit'; MP.editId = id; drawFields();
  MP.editLayer = L.geoJSON(c.geom, { style: { color: '#FFFFFF', weight: 2.5, fillColor: colorFor(c), fillOpacity: .3, lineJoin: 'round' } }).getLayers()[0];
  MP.editLayer.addTo(MP.map); MP.editLayer.pm.enable({ allowSelfIntersection: false, snappable: true });
  const upd = () => { const g = MP.editLayer.toGeoJSON().geometry; const el = $('#drawArea'); if (el) el.textContent = nf(areaHa(g), 2) + ' ha'; };
  MP.editLayer.on('pm:edit pm:markerdrag pm:vertexadded pm:vertexremoved', upd);
  MP.map.fitBounds(MP.editLayer.getBounds(), { padding: [40, 40], maxZoom: 18 });
  modeBar(`<div class="mb-text"><b>Modifica il confine di ${esc(c.nome)}</b><span>Trascina i vertici; tocca il punto a metà lato per aggiungerne uno, tieni premuto per toglierlo. <em id="drawArea"></em></span></div><div class="mb-actions"><button class="btn sm" data-act="mapCancel">Annulla</button><button class="btn sm primary" data-act="mapSaveEdit">${ic('check')}Salva</button></div>`);
  upd();
}
export async function saveEdit() {
  if (!MP.editLayer || !MP.editId) return;
  const c = get('campi', MP.editId); const geom = MP.editLayer.toGeoJSON().geometry; const ha = Math.round(areaHa(geom) * 10000) / 10000;
  const id = MP.editId; endMode();
  if (c) { await store.put('campi', id, Object.assign({}, c, { geom, superficie: ha })); toast('Confine aggiornato: ' + nf(ha, 2) + ' ha'); select(id); }
}
export function undoPoint() { try { const d = MP.map.pm.Draw.Polygon; if (d && d._layer && d._layer.getLatLngs().length) d._removeLastVertex(); } catch (e) { } }
/** "Dividi il campo" (1.92.0): linee di taglio e anteprima in views/dividi.js */

export function startDividi(id) {
  const c = get('campi', id); if (!MP.map || !c || !c.geom) return;
  closeSheet(); pacAnnullaScelta(); endMode(); closeCat(); annullaPunto(); select(null);
  MP.mode = 'dividi'; MP.editId = id; drawFields();
  const b = L.geoJSON(c.geom).getBounds(); MP.map.fitBounds(b, { paddingTopLeft: [40, 60], paddingBottomRight: [60, Math.min(200, MP.map.getSize().y * .38)], maxZoom: 19 });
  MP.taglio = DIV.avvia({ map: MP.map, barra: modeBar, fine: nuovo => { endMode(); if (nuovo || get('campi', id)) select(nuovo || id); } }, c);
}

export function focusCampo(id) {
  const c = get('campi', id); if (!c) return;
  if (!c.geom) { toast('Il campo non ha ancora un confine: disegnalo sulla mappa.'); startDraw(id); return; }
  const l = L.geoJSON(c.geom); MP.map.fitBounds(l.getBounds(), { padding: [60, 60], maxZoom: 18 }); select(id);
}
