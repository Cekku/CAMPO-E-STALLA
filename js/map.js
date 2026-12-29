// Mappa aziendale: montaggio della mappa, pannelli (livelli, ricerca, aggiungi) e porta unica per chi la usa. Le parti sono in js/mappa/
import { lsGet, debounce, lsSet, $, N, esc } from './util.js';
import { ic } from './icons.js';
import { toast, openSheet, closeSheet } from './ui.js';
import { soloLettura } from './store.js';
import { openEdit } from './forms.js';
import { avviaNdvi } from './ndvimappa.js';
import { CatastoVettoriale, seguiStato } from './catastomappa.js';
import { propAggancia, aggiornaProp, pannelloProp } from './proprietamappa.js';
import { pacAggancia, aggiornaPac, pannelloPac } from './pacmappa.js';
import { MP, prefs, savePrefs } from './mappa/stato.js';
import { AgeaLayer, FvgLayer, FVG_BOUNDS, filtroCanvas, SatLayer, CatastoLayer, avvisoCatasto, statoCatasto, applyLayers, esriSeServe, updateCatHint } from './mappa/strati.js';
import { rotellaFluida } from './mappa/rotella.js';
import { lontano, restyle, select, drawFields, renderCard, renderWeather } from './mappa/campi.js';
import { prendiPunto } from './mappa/punto.js';
import { setupGeoman } from './mappa/disegno.js';
import { queryParcel } from './mappa/particella.js';
import { campiNdvi, inquadraNdvi } from './mappa/vigore.js';
import { fitAll } from './mappa/importa.js';
// chi usa questi nomi li prende ancora da qui
export { mapUpdate, toggleLegend, select, startMulti, toggleMulti, multiVoce, multiVisibili, multiSvuota, multiScelti, endMode, closeCat } from './mappa/campi.js';
export { mappaPronta, sceltaPunto, annullaPunto } from './mappa/punto.js';
export { startDraw, startEdit, saveEdit, undoPoint, startDividi, focusCampo } from './mappa/disegno.js';
export { cercaPanel, cercaEsegui, particellaScelta, catVisura, catNuovo, catAggiungi, assignCatasto, sceltaParticella } from './mappa/particella.js';
export { ndviCampo, showNdvi } from './mappa/vigore.js';
export { fitAll, importFile } from './mappa/importa.js';

function buildMap() {
  // rotella: la gestisce rotellaFluida (zoom continuo; quella di Leaflet perdeva scatti e accavallava le animazioni)
  MP.map = L.map('map', { zoomControl: false, attributionControl: true, maxZoom: 21, minZoom: 5, tap: true, preferCanvas: false, zoomSnap: 0.25, scrollWheelZoom: false });
  rotellaFluida(MP.map);
  MP.map.attributionControl.setPrefix('');
  // dal basso: sfondo (200), catasto (350), nomi (360), particella evidenziata (390), campi (400): i campi restano sempre sopra
  MP.map.createPane('catasto').style.zIndex = 350;
  // immagini WMS del catasto (senza collegamento, o di riserva quando il WFS è lento) sotto al catasto disegnato, fuse con la foto
  MP.map.createPane('catastoImg').style.zIndex = 349; MP.map.getPane('catastoImg').style.pointerEvents = 'none';
  MP.map.createPane('labels').style.zIndex = 360; MP.map.getPane('labels').style.pointerEvents = 'none';
  MP.map.createPane('catSel').style.zIndex = 390; MP.map.getPane('catSel').style.pointerEvents = 'none';
  // campi: tinta (395) e alone scuro dei bordi (398) sotto ai bordi (overlayPane, 400)
  MP.map.createPane('campiTinta').style.zIndex = 395; MP.map.getPane('campiTinta').style.pointerEvents = 'none';
  // vigore (NDVI) dei campi scelti: fra la tinta e i bordi
  MP.map.createPane('ndvi').style.zIndex = 396; MP.map.getPane('ndvi').style.pointerEvents = 'none';
  MP.map.createPane('campiAlone').style.zIndex = 398; MP.map.getPane('campiAlone').style.pointerEvents = 'none';
  MP.base.osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxNativeZoom: 19, maxZoom: 21, updateWhenZooming: false, keepBuffer: 4, attribution: '© OpenStreetMap' });
  MP.base.topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { subdomains: 'abc', maxNativeZoom: 17, maxZoom: 21, updateWhenZooming: false, keepBuffer: 4, attribution: '© OpenStreetMap, SRTM · OpenTopoMap' });
  // Ortofoto della Regione FVG (true ortofoto 2017-2020, alta risoluzione), sopra al satellite Esri fuori regione
  const CRS900913 = Object.assign({}, L.CRS.EPSG3857, { code: 'EPSG:900913' });
  // tiled=true: le tessere (256 px, allineate alla griglia EPSG:900913) passano dalla cache GeoWebCache della Regione. La prima volta
  // una zona costa 1,3-1,9 s per tessera (il server disegna un blocco 4×4 e lo tiene per tutti), poi 0,2 s. Senza, ogni tessera era
  // ridisegnata sempre (0,3-0,6 s, 1,6 s con 6 richieste insieme). Misurato il 27/10/2026 a 1280×800: 2,5 s per lo schermo, 0,2 s alla seconda visita.
  // Il server risponde no-store e senza CORS: né il browser né il service worker ne possono tenere copia.
  const fvg = new FvgLayer('https://irdat-ortofoto.regione.fvg.it/geoserver/ortofoto/wms', { layers: 'trueorto_FVG_1720', tiled: true, format: 'image/jpeg', transparent: false, version: '1.1.1', crs: CRS900913, maxZoom: 21, maxNativeZoom: 20, bounds: FVG_BOUNDS, updateWhenZooming: false, keepBuffer: 4, zIndex: 2, className: 'sat-tiles' + (filtroCanvas ? '' : ' fvg-css'), attribution: 'Ortofoto © Regione Autonoma Friuli Venezia Giulia' });
  // sotto la foto, una sua copia a bassa risoluzione (tessere da 2048 px di tre livelli di zoom più in basso: 1-4 immagini leggere):
  // allargando o spostando la mappa si vede subito un'immagine sfocata che poi si definisce, mai lo sfondo scuro (come Google Maps)
  MP.sotto = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { tileSize: 2048, zoomOffset: -3, minNativeZoom: 3, maxNativeZoom: 21, maxZoom: 21, zIndex: 0, updateWhenZooming: false, keepBuffer: 2, className: 'sat-tiles' });
  // il satellite Esri serve solo dove la vista esce dal riquadro della Regione: dentro scaricava 20-22 tessere coperte dall'ortofoto
  MP.esriFuori = new SatLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 19, maxZoom: 21, zIndex: 1, className: 'sat-tiles', attribution: 'Esri' });
  MP.base.fvg = L.layerGroup([fvg]);
  MP.base.agea = L.layerGroup([new AgeaLayer('https://geoportale.agea.gov.it/image/rest/services/AgEA/Ortofoto_AgEA_2023/ImageServer/tile/{z}/{y}/{x}', { maxZoom: 21, maxNativeZoom: 18, bounds: FVG_BOUNDS, updateWhenZooming: false, keepBuffer: 4, zIndex: 2, className: 'sat-tiles' + (filtroCanvas ? '' : ' fvg-css'), attribution: 'Foto 2023 © AGEA (CC BY 4.0)' })]);
  MP.overlays.nomi = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { pane: 'labels', maxNativeZoom: 19, maxZoom: 21 });
  MP.overlays.particelle = new CatastoLayer('CP.CadastralParcel', { pane: 'catastoImg', minZoom: 15, maxZoom: 21, maxNativeZoom: 20, attribution: 'Catasto © Agenzia delle Entrate (CC BY 4.0)', className: 'catasto-tiles' });
  MP.overlays.fogli = new CatastoLayer('CP.CadastralZoning', { pane: 'catastoImg', minZoom: 12, maxZoom: 21, maxNativeZoom: 20, className: 'catasto-tiles fogli' });
  // con il collegamento al catasto la mappa catastale la disegna l'app (leggibile e fluida); le immagini WMS restano solo senza collegamento
  MP.overlays.catasto = new CatastoVettoriale({ onErrore: avvisoCatasto });
  seguiStato(statoCatasto);
  MP.fieldsGroup = L.featureGroup().addTo(MP.map);
  MP.notesGroup = L.layerGroup().addTo(MP.map);
  avviaNdvi({ map: MP.map, prefs, savePrefs, scelti: campiNdvi, inquadra: () => inquadraNdvi(campiNdvi()) });
  applyLayers();
  const v = lsGet('ces.mapview', null);
  if (v) MP.map.setView([v.lat, v.lng], v.z); else fitAll(true);
  esriSeServe(); MP.map.on('moveend', esriSeServe);
  MP.map.on('moveend', debounce(() => { const c = MP.map.getCenter(); lsSet('ces.mapview', { lat: c.lat, lng: c.lng, z: MP.map.getZoom() }); }, 400));
  let eraLontano = null;
  MP.map.on('zoomend', () => { $('#map').classList.toggle('show-labels', MP.map.getZoom() >= 14 && prefs.etichette); updateCatHint(); if (lontano() !== eraLontano) { eraLontano = lontano(); restyle(); } });
  MP.map.on('click', e => { if (prendiPunto(e)) return; if (MP.mode !== 'view' || MP.map.pacOccupata) return;   // con «Dividi il campo» i tocchi li prende views/dividi.js; pacOccupata: si indica una particella PAC (pacmappa.js)
  if (MP.selected) select(null); if (prefs.particelle && MP.map.getZoom() >= 15) queryParcel(e.latlng); });
  MP.map.on('locationfound', e => {
    if (!MP.gpsMarker) { MP.gpsMarker = L.circleMarker(e.latlng, { radius: 7, color: '#fff', weight: 3, fillColor: '#2D7FF9', fillOpacity: 1, pane: 'markerPane' }).addTo(MP.map); MP.gpsCircle = L.circle(e.latlng, { radius: e.accuracy, color: '#2D7FF9', weight: 1, fillOpacity: .08, interactive: false }).addTo(MP.map); }
    else { MP.gpsMarker.setLatLng(e.latlng); MP.gpsCircle.setLatLng(e.latlng).setRadius(e.accuracy); }
  });
  MP.map.on('locationerror', () => toast('Posizione non disponibile: consenti l\'accesso alla posizione al browser.', 'err'));
  setupGeoman();
  pacAggancia(MP.map, prefs, savePrefs); propAggancia(MP.map, prefs, savePrefs);
  drawFields();
  $('#map').classList.toggle('show-labels', MP.map.getZoom() >= 14 && prefs.etichette);
  updateCatHint();
}

/** Livello dei proprietari (proprietamappa.js): acceso dalla pagina Campagna → Proprietari, anche prima che la mappa esista. */
export function accendiProprietari() { prefs.prop = true; prefs.pac = false; savePrefs(); }
document.addEventListener('ces:livelli', () => { if (MP.map) { aggiornaPac(); aggiornaProp(); } });

/* ---------- ricerca luogo ---------- */
export async function searchPlace(q) {
  const res = $('#mapResults'); if (!q.trim()) { res.hidden = true; return; }
  const m = q.match(/^\s*(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)\s*$/);
  if (m) { const lat = N(m[1]), lon = N(m[2]); MP.map.setView([lat, lon], 17); res.hidden = true; return; }
  res.hidden = false; res.innerHTML = '<div class="mr-empty">Ricerca…</div>';
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=it&accept-language=it&q=${encodeURIComponent(q)}`);
    const j = await r.json();
    res.innerHTML = j.length ? j.map(x => `<button data-act="mapGo" data-lat="${x.lat}" data-lon="${x.lon}" data-bb="${(x.boundingbox || []).join(',')}">${ic('map-pin')}<span>${esc(x.display_name)}</span></button>`).join('') : '<div class="mr-empty">Nessun risultato</div>';
  } catch (e) { res.innerHTML = '<div class="mr-empty">Ricerca non disponibile offline</div>'; }
}
export function goPlace(b) {
  const bb = (b.dataset.bb || '').split(',').map(Number);
  if (bb.length === 4 && bb.every(isFinite)) MP.map.fitBounds([[bb[0], bb[2]], [bb[1], bb[3]]], { maxZoom: 17 }); else MP.map.setView([+b.dataset.lat, +b.dataset.lon], 16);
  $('#mapResults').hidden = true; $('#mapSearch').blur();
}

/* ---------- strati ---------- */
export function layersPanel() {
  const bases = [['agea', 'Foto 2023'], ['fvg', 'Foto Regione'], ['osm', 'Stradale'], ['topo', 'Rilievo']];
  const radio = (k, l) => `<label class="lp-row"><span>${l}</span><input type="radio" name="colorBy" value="${k}"${prefs.colorBy === k ? ' checked' : ''}></label>`;
  const sw = (k, l, s) => `<label class="lp-row"><span>${l}${s ? `<small>${s}</small>` : ''}</span><input type="checkbox" class="switch" name="${k}"${prefs[k] ? ' checked' : ''}></label>`;
  openSheet('Livelli mappa', `<form id="lpForm" class="lp">
    <h3>Sfondo</h3><div class="lm-bases">${bases.map(([k, l]) => `<label><input type="radio" name="base" value="${k}"${prefs.base === k ? ' checked' : ''}><span class="lm-prev ${k}"></span>${l}</label>`).join('')}</div>
    <h3>Colora campi per</h3>${radio('coltura', 'Colture')}${radio('conduzione', 'Conduzione')}${radio('gruppo', 'Gruppi')}${radio('comune', 'Comuni')}${radio('attivita', 'Ultime attività')}${radio('nessuno', 'Nessun colore')}
    <h3>Colori dei campi</h3>
    <label class="lp-row slider"><span>Intensità dei colori<small>Più alta = campi più pieni, meno foto visibile</small></span><input type="range" name="intensita" min="10" max="90" step="5" value="${prefs.intensita || 30}"></label>
    <h3>Visualizza</h3>${sw('etichette', 'Nomi dei campi')}${sw('note', 'Note')}${sw('nomi', 'Strade e luoghi', 'Solo sulle foto dall\'alto')}
    <h3>Mostra livelli su mappa</h3>${sw('ndvi', 'Dati dal satellite', 'Vigore (NDVI), acqua, foto: solo sul campo toccato o sui campi scelti')}${sw('particelle', 'Catasto: particelle', 'Agenzia delle Entrate, visibili da vicino')}${sw('fogli', 'Catasto: fogli di mappa')}
    ${pannelloProp(sw)}
    ${pannelloPac(sw, soloLettura())}
    <button type="button" class="btn ok wide" data-act="mapApply">Applica</button></form>`);
}

export function applyPanel() {
  const f = $('#lpForm'); if (!f) return;
  prefs.base = (f.querySelector('input[name=base]:checked') || {}).value || 'agea';
  prefs.colorBy = (f.querySelector('input[name=colorBy]:checked') || {}).value || 'coltura';
  prefs.intensita = +(f.querySelector('input[name=intensita]') || {}).value || 30;
  ['etichette', 'note', 'nomi', 'particelle', 'fogli', 'ndvi'].forEach(k => { prefs[k] = !!f.querySelector(`input[name=${k}]`).checked; });
  // superfici PAC: la spunta c'è solo con almeno un brogliaccio caricato
  const pacPrima = !!prefs.pac, prop = f.querySelector('input[name=prop]');
  const pac = f.querySelector('input[name=pac]'); if (pac) prefs.pac = !!pac.checked;
  if (prop) prefs.prop = !!prop.checked;
  if (prefs.prop && prefs.pac) { if (pacPrima) prefs.pac = false; else prefs.prop = false; }   // uno alla volta, i colori si coprirebbero: vale quello appena acceso
  const sra = f.querySelector('input[name=pacSra]'); if (sra) prefs.pacSra = !!sra.checked;   // cover crop SRA06 (1.90.0)
  const pa = f.querySelector('select[name=pacAnno]'); if (pa) prefs.pacAnno = +pa.value;
  savePrefs(); closeSheet(); applyLayers(); drawFields(); aggiornaPac(); aggiornaProp(); renderCard();
}
export function plusMenu() {
  openSheet('Aggiungi sulla mappa', `<div class="quick"><button data-act="mapDraw"><span class="q-ic">${ic('pentagon')}</span><b>Nuovo campo</b><span>Disegna il confine</span></button><button data-act="mapNoteHere"><span class="q-ic">${ic('pencil')}</span><b>Nota qui</b><span>Al centro della mappa</span></button><button data-act="new" data-form="operazioni"><span class="q-ic">${ic('notebook-pen')}</span><b>Attività</b><span>Su uno o più campi</span></button><label><span class="q-ic">${ic('file-up')}</span><b>Importa confini</b><span>KML, GeoJSON o shapefile</span><input type="file" accept=".kml,.geojson,.json,.zip,.shp" data-act="mapImport" hidden></label></div>`);
}

export function noteHere() { closeSheet(); const c = MP.map.getCenter(); setTimeout(() => openEdit('note', null, { lat: +c.lat.toFixed(6), lon: +c.lng.toFixed(6) }), 230); }
export function noteForField(id) { openEdit('note', null, { campoId: id }); }

document.addEventListener('ces:fit', () => { if (MP.map) setTimeout(() => fitAll(), 150); });
export function locate() { MP.map.locate({ setView: true, maxZoom: 17, enableHighAccuracy: true }); }

/* ---------- montaggio ---------- */
export function showMap() {
  if (!window.L) { $('#map').innerHTML = '<div class="empty">La mappa non è disponibile.</div>'; return; }
  if (!MP.map) buildMap();
  setTimeout(() => MP.map.invalidateSize(), 60); renderWeather();
}
