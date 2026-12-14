// Mappa aziendale: satellite, catasto dell'Agenzia delle Entrate, disegno e modifica dei confini dei campi
import { S, UI, get, azienda } from './state.js';
import { $, esc, nf, N, fd, lsGet, lsSet, debounce } from './util.js';
import { ic } from './icons.js';
import { areaHa, centroid, bbox, perimeterM, parseGeoFile } from './geo.js';
import { cropColor, cropColorName, cropOf, cropOra, VUOTO, campoInfo, campoHa, storicoColture } from './domain.js';
import { getMeteo, wmo, farmPosition } from './meteo.js';
import { openSheet, closeSheet } from './ui.js';
import { diff, today } from './util.js';
import * as store from './store.js';
import { toast } from './ui.js';
import { openEdit } from './forms.js';
import { isPCG, pcgImport } from './pcg.js';
import { NdviLayer, scene as s2scene, ndviLabel, ndviColor, campoNdviCached } from './ndvi.js';
import { collegamento } from './catasto.js';
import { contiVisibili } from './views/conti.js';
import { CatastoVettoriale, ZOOM_PARTICELLE, seguiStato } from './catastomappa.js';
import { conParticelle, particelleDa } from './particelle.js';
import { CONFINE_FVG } from './confine-fvg.js';
import { propAggancia, aggiornaProp, pannelloProp } from './proprietamappa.js';
import { pacAggancia, aggiornaPac, pannelloPac, pacAnnullaScelta } from './pacmappa.js';
import { soloLettura } from './store.js';
import * as DIV from './views/dividi.js';

const CAT_URL = 'https://wms.cartografia.agenziaentrate.gov.it/inspire/wms/ows01.php';
let map = null, fieldsGroup = null, base = {}, overlays = {}, mode = 'view', selected = null, editLayer = null, editId = null, drawFor = null, gpsMarker = null, gpsCircle = null, clickMarker = null;
const prefs = Object.assign({ base: 'fvg', particelle: false, fogli: false, nomi: true, etichette: false, note: true, colorBy: 'coltura', intensita: 30 }, lsGet('ces.map', {}));
if (!prefs.v2) { prefs.v2 = 1; prefs.base = 'sat2'; prefs.lum = 100; prefs.con = 100; prefs.sat = 100; prefs.cal = 0; delete prefs.satFx; try { localStorage.setItem('ces.map', JSON.stringify(prefs)); } catch (e) { } }
// campi meno coprenti (si vede la foto sotto): il vecchio valore predefinito 70 passa a 40
if (!prefs.v3) { prefs.v3 = 1; if (!prefs.intensita || prefs.intensita === 70) prefs.intensita = 40; try { localStorage.setItem('ces.map', JSON.stringify(prefs)); } catch (e) { } }
// 1.13: sfondi solo Ortofoto FVG, Stradale e Rilievo (tolti Satellite, Satellite 2 e Google) e niente più regolazione dei colori a mano
if (!prefs.v4) { prefs.v4 = 1; if (!['fvg', 'osm', 'topo'].includes(prefs.base)) prefs.base = 'fvg'; ['lum', 'con', 'sat', 'cal'].forEach(k => delete prefs[k]); try { localStorage.setItem('ces.map', JSON.stringify(prefs)); } catch (e) { } }
// 1.23: riempimento leggero come su xFarm; chi aveva il vecchio valore predefinito 40 passa a 15, una scelta diversa resta
if (!prefs.v5) { prefs.v5 = 1; if (!prefs.intensita || prefs.intensita === 40) prefs.intensita = 15; try { localStorage.setItem('ces.map', JSON.stringify(prefs)); } catch (e) { } }
// 1.23.1: niente nomi sui campi, come su xFarm (si rimettono da Livelli mappa → Nomi dei campi)
if (!prefs.v6) { prefs.v6 = 1; prefs.etichette = false; try { localStorage.setItem('ces.map', JSON.stringify(prefs)); } catch (e) { } }
// 1.23.2: riempimento 0,30 come il valore vero di xFarm; chi aveva 15 o il vecchio 40 passa a 30, una scelta diversa resta
if (!prefs.v7) { prefs.v7 = 1; if (!prefs.intensita || prefs.intensita === 15 || prefs.intensita === 40) prefs.intensita = 30; try { localStorage.setItem('ces.map', JSON.stringify(prefs)); } catch (e) { } }
// Colori dell'ortofoto della Regione portati verso quelli di Google Maps (confronto sugli stessi campi di Povoletto, 27/10/2026):
// medie sugli stessi pixel: luminosità 0,522 contro 0,450 di Google, saturazione 0,224 contro 0,265 (contrasto quasi uguale).
// Con il filtro: 0,456 e 0,286. Il filtro si applica una volta sola a ogni tessera, quando la si disegna.
const FILTRO_FVG = 'brightness(0.88) contrast(1.08) saturate(1.18)';
let notesGroup = null, ndviLayer = null, ndviScenes = null;
const FVG_BOUNDS = window.L ? L.latLngBounds([[45.57, 12.30], [46.66, 13.94]]) : null;
const inFVG = (lat, lon) => lat > 45.57 && lat < 46.66 && lon > 12.30 && lon < 13.94;
let sotto = null, esriFuori = null;
// Ortofoto FVG: Esri sotto solo se la vista non sta tutta dentro il riquadro della Regione
// (1.70.1) Il server della Regione fuori dal Friuli manda nero e fuori dal suo riquadro bianco, coprendo il satellite:
// l'ortofoto si disegna solo dentro il confine vero (CONFINE_FVG), e il satellite Esri resta sotto se la vista esce dal confine.
const dentroAnello = (lon, lat, r) => { let d = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) d = !d; } return d; };
const dentroFVG = (lat, lon) => inFVG(lat, lon) && CONFINE_FVG.some(p => dentroAnello(lon, lat, p[0]) && !p.slice(1).some(b => dentroAnello(lon, lat, b)));
// vista tutta dentro il confine: controllo su una griglia 5×5 di punti (il confine è irregolare, gli angoli soli non bastano)
const vistaDentroFVG = b => { for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) if (!dentroFVG(b.getSouth() + (b.getNorth() - b.getSouth()) * i / 4, b.getWest() + (b.getEast() - b.getWest()) * j / 4)) return false; return true; };
const esriSeServe = () => { if (map && esriFuori) { if (vistaDentroFVG(map.getBounds())) base.fvg.removeLayer(esriFuori); else base.fvg.addLayer(esriFuori); } };
const savePrefs = () => lsSet('ces.map', prefs);

// Il WMS catastale accetta solo coordinate geografiche (EPSG:6706, WMS 1.1.1, ordine lon,lat)
// Strato satellitare che non lascia mai buchi: se a quello zoom la foto manca (errore o riquadro grigio
// "dati non disponibili"), ingrandisce la foto del livello superiore, fino a 5 livelli.
const SatLayer = window.L ? L.TileLayer.extend({
  options: { updateWhenZooming: false, keepBuffer: 4 }, // durante lo zoom non scarica i livelli intermedi
  createTile(coords, done) {
    const c = document.createElement('canvas'); const sz = this.getTileSize(); c.width = sz.x; c.height = sz.y;
    this._try(c, coords, 0, true, done); return c;
  },
  _urlFor(x, y, z) { return L.Util.template(this._url, L.extend({ s: this._getSubdomain({ x, y }), x, y, z }, this.options)); },
  _try(c, coords, k, cors, done) {
    // c.complete = true: Leaflet allo zoom butta via le tessere "non complete" (pensate per <img>, un canvas non ha complete)
    // e senza questo scartava anche quelle già disegnate: per un attimo la mappa restava nera
    if (k > 5) { if (cors) this._try(c, coords, 0, false, done); else { c.complete = true; done(null, c); } return; }
    const f = 2 ** k, x = Math.floor(coords.x / f), y = Math.floor(coords.y / f), z = coords.z - k;
    const img = new Image(); if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => {
      const ctx = c.getContext('2d'); const sub = img.naturalWidth / f; ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(img, (coords.x % f) * sub, (coords.y % f) * sub, sub, sub, 0, 0, c.width, c.height);
      if (cors && k < 5 && this._isBlank(ctx, c)) { this._try(c, coords, k + 1, true, done); return; }
      c.complete = true; done(null, c);
    };
    img.onerror = () => { if (cors && k >= 5) this._try(c, coords, 0, false, done); else this._try(c, coords, k + 1, cors, done); };
    img.src = this._urlFor(x, y, z);
  },
  _isBlank(ctx, c) {
    try {
      const d = ctx.getImageData(0, 0, c.width, c.height).data; let n = 0, sum = 0, sum2 = 0;
      for (let yy = 8; yy < c.height; yy += 24) for (let xx = 8; xx < c.width; xx += 24) { const i = (yy * c.width + xx) * 4; const v = (d[i] + d[i + 1] + d[i + 2]) / 3; sum += v; sum2 += v * v; n++; }
      const m = sum / n, sd = Math.sqrt(Math.max(0, sum2 / n - m * m));
      return (m > 185 && sd < 14) || (m < 4 && sd < 3);
    } catch (e) { return false; }
  },
}) : null;
// Ortofoto FVG disegnata su canvas con FILTRO_FVG: un costo per tessera invece di un filtro dal vivo su tutto lo strato,
// che rallentava zoom e spostamenti. Il server non ha CORS: l'immagine si può disegnare (canvas "sporcato") ma non leggere, e non serve.
const filtroCanvas = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;
const FvgLayer = window.L ? L.TileLayer.WMS.extend({
  createTile(coords, done) {
    const c = document.createElement('canvas'), sz = this.getTileSize(); c.width = sz.x; c.height = sz.y;
    // confine del Friuli in pixel della tessera; tessera tutta fuori dal confine: niente richiesta, resta vuota (si vede il satellite)
    const o = coords.scaleBy(sz), anelli = [];
    let dentro = false;
    for (const p of CONFINE_FVG) for (const r of p) {
      const pts = r.map(([lon, lat]) => this._map.project([lat, lon], coords.z).subtract(o));
      anelli.push(pts);
      if (!dentro && r === p[0]) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of pts) { if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; } dentro = x1 > 0 && y1 > 0 && x0 < sz.x && y0 < sz.y; }
    }
    const centro = this._map.unproject(o.add(sz.divideBy(2)), coords.z);
    const tutta = [[0, 0], [sz.x, 0], [0, sz.y], [sz.x, sz.y]].every(([x, y]) => { const ll = this._map.unproject(o.add([x, y]), coords.z); return dentroFVG(ll.lat, ll.lng); }) && dentroFVG(centro.lat, centro.lng);
    if (!dentro) { c.complete = true; setTimeout(() => done(null, c)); return c; }
    const img = new Image();
    img.onload = () => {
      const ctx = c.getContext('2d');
      // tessera tutta dentro (quasi sempre da vicino): niente ritaglio; sul bordo si disegna solo dentro il confine
      if (!tutta) { ctx.beginPath(); for (const pts of anelli) { pts.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); } ctx.clip('evenodd'); }
      if (filtroCanvas) ctx.filter = FILTRO_FVG; ctx.drawImage(img, 0, 0, c.width, c.height); c.complete = true; done(null, c);
    };
    img.onerror = e => { c.complete = true; done(e, c); };
    img.src = this.getTileUrl(coords);
    return c;
  },
}) : null;
const CatastoLayer = window.L ? L.TileLayer.extend({
  initialize(layer, opts) { L.TileLayer.prototype.initialize.call(this, '', opts); this._wmsLayer = layer; },
  getTileUrl(c) {
    const ts = this.getTileSize();
    const nw = this._map.unproject(c.scaleBy(ts), c.z), se = this._map.unproject(c.add([1, 1]).scaleBy(ts), c.z);
    const bb = [nw.lng, se.lat, se.lng, nw.lat].map(v => v.toFixed(7)).join(',');
    return `${CAT_URL}?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=${this._wmsLayer}&STYLES=&SRS=EPSG:6706&BBOX=${bb}&WIDTH=${ts.x}&HEIGHT=${ts.y}&FORMAT=image/png&TRANSPARENT=TRUE`;
  },
}) : null;

// Zoom con la rotella continuo, come Google Maps (23/11/2026, Marco: prima "a ogni giro, anche lungo, fa solo uno zoom",
// poi "avanti e indietro veloce i poligoni restano in sovraimpressione o si sfocano").
// La rotella di Leaflet fa un'animazione per scatto e scarta gli scatti che arrivano mentre anima; accodando le animazioni
// i poligoni restavano a metà quando si cambiava verso. Qui, come fa Leaflet con il pizzico sul telefono, la mappa si
// sposta un poco a ogni fotogramma (_move) verso il livello obiettivo, con il punto sotto il mouse fermo; gli eventi
// zoomstart/zoomend partono una volta sola, all'inizio e alla fine del movimento. Uno scatto del mouse ≈ mezzo livello.
const PX_PER_LIVELLO = 100, MORBIDEZZA_MS = 80;
function rotellaFluida(m) {
  let grezzo = 0, dest = 0, z = 0, punto = null, ancora = null, frame = null, tPrima = 0, ultimo = 0, zFermo = null;
  const fine = () => { cancelAnimationFrame(frame); frame = null; };
  const passo = t => {
    // uno zoom fatto da altro nel frattempo (aperto un campo, pizzico...): si lascia a lui
    if (Math.abs(m.getZoom() - z) > 1e-6 || m._animatingZoom) { fine(); m._moveEnd(true); return; }
    const dt = Math.max(0, Math.min(64, t - tPrima)); tPrima = t;
    let nz = z + (dest - z) * (1 - Math.exp(-dt / MORBIDEZZA_MS));
    if (Math.abs(dest - nz) < 0.004) nz = dest;
    // centro calcolato dal punto della mappa fissato sotto il mouse (ancora): così gli arrotondamenti di ogni fotogramma non si sommano
    const centro = m.unproject(m.project(ancora, nz).subtract(punto.subtract(m.getSize().divideBy(2))), nz);
    // durante il movimento le tessere si ingrandiscono soltanto (pinch: come col pizzico, niente scaricamenti a ogni
    // fotogramma); all'ultimo passo, senza pinch, gli strati scelgono il livello giusto e scaricano le tessere nitide
    z = nz;
    if (nz === dest) { fine(); zFermo = nz; m._move(centro, nz); m._moveEnd(true); }
    else { m._move(centro, nz, { pinch: true }); frame = requestAnimationFrame(passo); }
  };
  // trascinare la mappa ferma la rotella dove si trova (altrimenti i fotogrammi annullavano lo spostamento della mano)
  m.on('dragstart', () => { if (frame != null) { fine(); m._moveEnd(true); } });
  L.DomEvent.on(m.getContainer(), 'wheel', e => {
    L.DomEvent.preventDefault(e);
    const ora = performance.now();
    // grezzo somma anche gli scatti piccoli del touchpad (finché non fanno un quarto di livello la mappa non si muove);
    // si riparte dallo zoom vero se la mappa è cambiata o se la rotella è ferma da mezzo secondo
    if (frame == null && (ora - ultimo > 500 || m.getZoom() !== zFermo)) grezzo = m.getZoom();
    ultimo = ora;
    grezzo = Math.max(m.getMinZoom(), Math.min(m.getMaxZoom(), grezzo + L.DomEvent.getWheelDelta(e) / PX_PER_LIVELLO));
    dest = m._limitZoom(grezzo); // arrotondato a zoomSnap e fra i limiti
    // l'ancora si rifà solo se il mouse si è spostato: ricalcolata a metà movimento porterebbe con sé mezzo pixel di arrotondamento, poi ingrandito
    const p = m.mouseEventToContainerPoint(e);
    if (frame == null || !punto || p.distanceTo(punto) > 2) { punto = p; ancora = m.containerPointToLatLng(p); }
    zFermo = m.getZoom();
    if (frame == null && dest !== m.getZoom() && !m._animatingZoom) {
      m._stop(); z = m.getZoom(); m._moveStart(true, false);
      tPrima = ora; frame = requestAnimationFrame(passo);
    }
  });
}

function buildMap() {
  // rotella: la gestisce rotellaFluida (zoom continuo; quella di Leaflet perdeva scatti e accavallava le animazioni)
  map = L.map('map', { zoomControl: false, attributionControl: true, maxZoom: 21, minZoom: 5, tap: true, preferCanvas: false, zoomSnap: 0.25, scrollWheelZoom: false });
  rotellaFluida(map);
  map.attributionControl.setPrefix('');
  // dal basso: sfondo (200), catasto (350), nomi (360), particella evidenziata (390), campi (400): i campi restano sempre sopra
  map.createPane('catasto').style.zIndex = 350;
  // immagini WMS del catasto (senza collegamento, o di riserva quando il WFS è lento) sotto al catasto disegnato, fuse con la foto
  map.createPane('catastoImg').style.zIndex = 349; map.getPane('catastoImg').style.pointerEvents = 'none';
  map.createPane('labels').style.zIndex = 360; map.getPane('labels').style.pointerEvents = 'none';
  map.createPane('catSel').style.zIndex = 390; map.getPane('catSel').style.pointerEvents = 'none';
  // campi: tinta (395) e alone scuro dei bordi (398) sotto ai bordi (overlayPane, 400)
  map.createPane('campiTinta').style.zIndex = 395; map.getPane('campiTinta').style.pointerEvents = 'none';
  map.createPane('campiAlone').style.zIndex = 398; map.getPane('campiAlone').style.pointerEvents = 'none';
  base.osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxNativeZoom: 19, maxZoom: 21, updateWhenZooming: false, keepBuffer: 4, attribution: '© OpenStreetMap' });
  base.topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { subdomains: 'abc', maxNativeZoom: 17, maxZoom: 21, updateWhenZooming: false, keepBuffer: 4, attribution: '© OpenStreetMap, SRTM · OpenTopoMap' });
  // Ortofoto della Regione FVG (true ortofoto 2017-2020, alta risoluzione), sopra al satellite Esri fuori regione
  const CRS900913 = Object.assign({}, L.CRS.EPSG3857, { code: 'EPSG:900913' });
  // tiled=true: le tessere (256 px, allineate alla griglia EPSG:900913) passano dalla cache GeoWebCache della Regione. La prima volta
  // una zona costa 1,3-1,9 s per tessera (il server disegna un blocco 4×4 e lo tiene per tutti), poi 0,2 s. Senza, ogni tessera era
  // ridisegnata sempre (0,3-0,6 s, 1,6 s con 6 richieste insieme). Misurato il 27/10/2026 a 1280×800: 2,5 s per lo schermo, 0,2 s alla seconda visita.
  // Il server risponde no-store e senza CORS: né il browser né il service worker ne possono tenere copia.
  const fvg = new FvgLayer('https://irdat-ortofoto.regione.fvg.it/geoserver/ortofoto/wms', { layers: 'trueorto_FVG_1720', tiled: true, format: 'image/jpeg', transparent: false, version: '1.1.1', crs: CRS900913, maxZoom: 21, maxNativeZoom: 20, bounds: FVG_BOUNDS, updateWhenZooming: false, keepBuffer: 4, zIndex: 2, className: 'sat-tiles' + (filtroCanvas ? '' : ' fvg-css'), attribution: 'Ortofoto © Regione Autonoma Friuli Venezia Giulia' });
  // sotto la foto, una sua copia a bassa risoluzione (tessere da 2048 px di tre livelli di zoom più in basso: 1-4 immagini leggere):
  // allargando o spostando la mappa si vede subito un'immagine sfocata che poi si definisce, mai lo sfondo scuro (come Google Maps)
  sotto = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { tileSize: 2048, zoomOffset: -3, minNativeZoom: 3, maxNativeZoom: 21, maxZoom: 21, zIndex: 0, updateWhenZooming: false, keepBuffer: 2, className: 'sat-tiles' });
  // il satellite Esri serve solo dove la vista esce dal riquadro della Regione: dentro scaricava 20-22 tessere coperte dall'ortofoto
  esriFuori = new SatLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 19, maxZoom: 21, zIndex: 1, className: 'sat-tiles', attribution: 'Esri' });
  base.fvg = L.layerGroup([fvg]);
  overlays.nomi = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { pane: 'labels', maxNativeZoom: 19, maxZoom: 21 });
  overlays.particelle = new CatastoLayer('CP.CadastralParcel', { pane: 'catastoImg', minZoom: 15, maxZoom: 21, maxNativeZoom: 20, attribution: 'Catasto © Agenzia delle Entrate (CC BY 4.0)', className: 'catasto-tiles' });
  overlays.fogli = new CatastoLayer('CP.CadastralZoning', { pane: 'catastoImg', minZoom: 12, maxZoom: 21, maxNativeZoom: 20, className: 'catasto-tiles fogli' });
  // con il collegamento al catasto la mappa catastale la disegna l'app (leggibile e fluida); le immagini WMS restano solo senza collegamento
  overlays.catasto = new CatastoVettoriale({ onErrore: avvisoCatasto });
  seguiStato(statoCatasto);
  fieldsGroup = L.featureGroup().addTo(map);
  notesGroup = L.layerGroup().addTo(map);
  applyLayers();
  const v = lsGet('ces.mapview', null);
  if (v) map.setView([v.lat, v.lng], v.z); else fitAll(true);
  esriSeServe(); map.on('moveend', esriSeServe);
  map.on('moveend', debounce(() => { const c = map.getCenter(); lsSet('ces.mapview', { lat: c.lat, lng: c.lng, z: map.getZoom() }); }, 400));
  let eraLontano = null;
  map.on('zoomend', () => { $('#map').classList.toggle('show-labels', map.getZoom() >= 14 && prefs.etichette); updateCatHint(); if (lontano() !== eraLontano) { eraLontano = lontano(); restyle(); } });
  map.on('click', e => { if (prendiPunto(e)) return; if (mode !== 'view' || map.pacOccupata) return;   // con «Dividi il campo» i tocchi li prende views/dividi.js; pacOccupata: si indica una particella PAC (pacmappa.js)
  if (selected) select(null); if (prefs.particelle && map.getZoom() >= 15) queryParcel(e.latlng); });
  map.on('locationfound', e => {
    if (!gpsMarker) { gpsMarker = L.circleMarker(e.latlng, { radius: 7, color: '#fff', weight: 3, fillColor: '#2D7FF9', fillOpacity: 1, pane: 'markerPane' }).addTo(map); gpsCircle = L.circle(e.latlng, { radius: e.accuracy, color: '#2D7FF9', weight: 1, fillOpacity: .08, interactive: false }).addTo(map); }
    else { gpsMarker.setLatLng(e.latlng); gpsCircle.setLatLng(e.latlng).setRadius(e.accuracy); }
  });
  map.on('locationerror', () => toast('Posizione non disponibile: consenti l\'accesso alla posizione al browser.', 'err'));
  setupGeoman();
  pacAggancia(map, prefs, savePrefs); propAggancia(map, prefs, savePrefs);
  drawFields();
  $('#map').classList.toggle('show-labels', map.getZoom() >= 14 && prefs.etichette);
  updateCatHint();
}

function applyLayers() {
  Object.values(base).forEach(l => map.removeLayer(l));
  if (prefs.base === 'fvg') { if (!map.hasLayer(sotto)) sotto.addTo(map); } else map.removeLayer(sotto);
  (base[prefs.base] || base.fvg).addTo(map);
  if (prefs.ndvi) { if (!ndviLayer) ndviLayer = new NdviLayer(); ndviLayer._scene = prefs.ndviScene || null; if (!map.hasLayer(ndviLayer)) ndviLayer.addTo(map); else ndviLayer.redraw(); ndviBar(); }
  else { if (ndviLayer && map.hasLayer(ndviLayer)) map.removeLayer(ndviLayer); const nb = $('#ndviBar'); if (nb) nb.hidden = true; }
  const vett = !!collegamento();
  ['nomi', 'particelle', 'fogli'].forEach(k => { const on = prefs[k] && (k !== 'nomi' || prefs.base === 'fvg') && (k === 'nomi' || !vett || riservaCat); if (on) overlays[k].addTo(map); else map.removeLayer(overlays[k]); });
  const cv = overlays.catasto;
  if (vett && (prefs.particelle || prefs.fogli)) {
    const cambia = cv.options.particelle !== !!prefs.particelle || cv.options.fogli !== !!prefs.fogli;
    cv.options.particelle = !!prefs.particelle; cv.options.fogli = !!prefs.fogli;
    if (!map.hasLayer(cv)) cv.addTo(map); else if (cambia) cv.redraw();
  } else map.removeLayer(cv);
  $('#map') && $('#map').classList.toggle('show-labels', map.getZoom && map.getZoom() >= 14 && prefs.etichette);
  updateCatHint();
}
function updateCatHint() { const h = $('#catHint'); if (!h || !map) return; h.hidden = !(prefs.particelle && map.getZoom() < (map.hasLayer(overlays.catasto) && !riservaCat ? ZOOM_PARTICELLE : 15)); }
let ultimoAvviso = 0;
function avvisoCatasto(e) { if (riservaCat || Date.now() - ultimoAvviso < 60000) return; ultimoAvviso = Date.now(); toast('Catasto: ' + (e && e.message ? e.message : 'il servizio non risponde') + ' Riprovo quando sposti la mappa.', 'err'); }
// Riserva del catasto: quando il servizio dei confini (WFS) è lento o fermo, sotto al catasto disegnato compaiono le immagini (WMS,
// un altro server dell'Agenzia); le zone già scaricate restano disegnate sopra. Si torna al solo disegno quando una zona nuova
// arriva in meno di 5 s. Le immagini si chiedono solo in riserva: il WMS blocca per qualche minuto chi ne chiede troppe.
let riservaCat = false;
function statoCatasto(t, ms) {
  if (!map) return;
  if ((t === 'lento' || t === 'errore') && !riservaCat) {
    riservaCat = true; applyLayers();
    if (prefs.particelle || prefs.fogli) toast('Il catasto dell\'Agenzia oggi è lento: intanto mostro le immagini del catasto.');
  } else if (t === 'ok' && riservaCat && ms < 5000) { riservaCat = false; applyLayers(); }
}

// Campi senza coltura dell'annata: xFarm usa il nero puro, qui un grigio scuro più leggero (richiesta di Marco)
const SENZA_COLTURA = '#454A50';
const COND = { 'Proprietà': '#22C55E', 'Affitto': '#FB923C', 'Comodato': '#3B82F6' };
// Colori per gruppo e comune: tavolozza fissa, assegnata in ordine di superficie (il più grande prende il primo colore)
const TAV = ['#3B82F6', '#F59E0B', '#22C55E', '#EF4444', '#A855F7', '#14B8A6', '#EC4899', '#84CC16', '#F97316', '#06B6D4', '#EAB308', '#8B5CF6'];
const chiaveDi = (c, by) => by === 'gruppo' ? (c.gruppo || '').trim() : by === 'comune' ? (c.comune || '').trim() : '';
function coloriPer(by) {
  const ha = new Map(); S.campi.forEach(c => { const k = chiaveDi(c, by); if (k) ha.set(k, (ha.get(k) || 0) + campoHa(c)); });
  return new Map([...ha.entries()].sort((a, b) => b[1] - a[1]).map(([k], i) => [k, TAV[i % TAV.length]]));
}
function lastAge(c) { let last = null; S.operazioni.forEach(o => { if (o.campoId === c.id && o.stato !== 'Pianificata' && (!last || o.data > last)) last = o.data; }); return last ? diff(last, today()) : null; }
function colorFor(c) {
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
function legendItems() {
  const items = new Map();
  S.campi.filter(c => c.geom).forEach(c => { const [k, col] = voceDi(c); const v = items.get(k) || { col, ha: 0, ids: [] }; v.ha += campoHa(c); v.ids.push(c.id); items.set(k, v); });
  return [...items.entries()].sort((a, b) => b[1].ha - a[1].ha);
}
// Aspetto dei campi (novembre 2026). Tre strati per campo:
//  - tinta (riquadro "campiTinta"): solo il riempimento. Da vicino sull'ortofoto si fonde con la foto (mix-blend-mode: color):
//    cambia la tonalità e lascia luce e trama del terreno, così si vedono ancora righe di semina, tracce e fossi;
//    da lontano (e sugli sfondi chiari) è un riempimento normale, altrimenti i campi piccoli sparivano.
//  - alone (riquadro "campiAlone"): tratto scuro sottile sotto il bordo, per leggerlo su qualsiasi sfondo
//  - linea (overlayPane): bordo sottile del colore della coltura, angoli arrotondati; riceve tocchi e clic
// La forza della tinta si regola con "Intensità dei colori" (CSS --tinta e --tinta-lontano sul contenitore della mappa).
const VICINO = 14;
const lontano = () => map.getZoom() < VICINO;
let vis = new Map(), multi = null, sopra = null;
function statoDi(id) {
  if (multi) return multi.has(id) ? 'sel' : multi.size ? 'dim' : '';
  return selected ? (selected === id ? 'sel' : 'dim') : '';
}
function stili(c, st) {
  const col = colorFor(c), far = lontano(), hov = sopra === c.id && st !== 'sel';
  // senza colore (o senza coltura) il bordo è chiaro: un grigio scuro sulla foto non si vedeva
  const bianco = prefs.colorBy === 'nessuno' || col === SENZA_COLTURA;
  const w = st === 'sel' ? (far ? 2.5 : 3) : (far ? 1.25 : 2) + (hov ? 1 : 0);
  return {
    tinta: { stroke: false, fill: true, fillColor: col, fillOpacity: st === 'sel' ? 1 : st === 'dim' ? .45 : .85 },
    alone: { stroke: true, fill: false, color: '#0B1210', weight: w + (st === 'sel' ? 3 : 2.5), opacity: st === 'dim' ? .25 : st === 'sel' ? .55 : .4, lineJoin: 'round', lineCap: 'round' },
    linea: { stroke: true, color: st === 'sel' ? '#FFFFFF' : bianco ? '#E6E2D6' : col, weight: w, opacity: st === 'dim' ? .6 : 1, fill: true, fillColor: col, fillOpacity: 0, lineJoin: 'round', lineCap: 'round', dashArray: null },
  };
}
function restyle() {
  if (!map) return;
  vis.forEach((v, id) => {
    const c = get('campi', id); if (!c) return; const st = statoDi(id); const s = stili(c, st);
    v.tinta.setStyle(s.tinta); v.alone.setStyle(s.alone); v.linea.setStyle(s.linea);
    if (st === 'sel') { v.alone.bringToFront(); v.linea.bringToFront(); }
  });
  aspettoMappa();
}
// classi e variabili del contenitore: tinta fusa con la foto solo da vicino sull'ortofoto
function aspettoMappa() {
  const el = $('#map'); if (!el || !map) return;
  const i = Math.max(.1, Math.min(.9, (prefs.intensita || 30) / 100));
  const foto = prefs.base === 'fvg';
  el.classList.toggle('campi-lontani', lontano());
  el.classList.toggle('tinta-foto', foto && !lontano());
  el.classList.toggle('senza-tinta', !!prefs.ndvi || prefs.colorBy === 'nessuno');
  el.style.setProperty('--tinta', String(foto ? Math.min(1, i * 1.6) : Math.min(.8, i + .1)));
  el.style.setProperty('--tinta-lontano', String(Math.min(.95, .45 + i)));
}
function drawFields() {
  if (!map) return;
  fieldsGroup.clearLayers(); vis = new Map();
  if (multi) multi.forEach(id => { if (!get('campi', id)) multi.delete(id); });
  S.campi.filter(c => c.geom).forEach(c => {
    if (editId === c.id) return;
    const st = statoDi(c.id), s = stili(c, st);
    const tinta = L.geoJSON(c.geom, { style: () => s.tinta, pane: 'campiTinta', interactive: false, pmIgnore: true });
    const alone = L.geoJSON(c.geom, { style: () => s.alone, pane: 'campiAlone', interactive: false, pmIgnore: true });
    const linea = L.geoJSON(c.geom, { style: () => s.linea, pmIgnore: true });
    linea.on('click', e => {
      if (map.pacOccupata || mode === 'dividi') return;   // linea di taglio del campo, oppure si indica una particella PAC: il tocco resta alla mappa (vertici del disegno)
      L.DomEvent.stopPropagation(e); if (prendiPunto(e)) return;
      const oe = e.originalEvent || {};
      if (mode === 'multi') toggleMulti(c.id);
      else if (mode === 'view' && (oe.ctrlKey || oe.metaKey || oe.shiftKey)) startMulti(selected && selected !== c.id ? [selected, c.id] : [c.id]);
      else if (mode === 'view') select(c.id);
    });
    linea.on('mouseover', () => { if (mode !== 'view' && mode !== 'multi') return; sopra = c.id; const v = vis.get(c.id); if (v) { const s2 = stili(c, statoDi(c.id)); v.linea.setStyle(s2.linea); v.alone.setStyle(s2.alone); } });
    linea.on('mouseout', () => { if (sopra !== c.id) return; sopra = null; const v = vis.get(c.id); if (v) { const s2 = stili(c, statoDi(c.id)); v.linea.setStyle(s2.linea); v.alone.setStyle(s2.alone); } });
    const ct = centroid(c.geom);
    if (ct) L.marker([ct[1], ct[0]], { icon: L.divIcon({ className: 'field-label', html: `<b>${esc(c.nome)}</b><span>${nf(campoHa(c), 2)} ha</span>`, iconSize: null }), interactive: false, pmIgnore: true }).addTo(linea);
    tinta.addTo(fieldsGroup); alone.addTo(fieldsGroup); linea.addTo(fieldsGroup);
    vis.set(c.id, { tinta, alone, linea });
  });
  // il selezionato sopra agli altri (il bordo bianco non resta coperto dai vicini)
  vis.forEach((v, id) => { if (statoDi(id) === 'sel') { v.alone.bringToFront(); v.linea.bringToFront(); } });
  aspettoMappa();
  drawNotes(); renderLegend(); renderWeather();
  if (mode === 'multi') barraMulti();
}
const ICONA_NOTA = { 'Danni da insetti': 'bug', 'Ristagno idrico': 'droplets', 'Presenza di erbe infestanti': 'leaf', 'Campionamento': 'flask-conical', 'Analisi colturale': 'flask-conical', 'Danni da patogeni': 'triangle-alert', 'Danno generico': 'triangle-alert' };
function drawNotes() {
  if (!notesGroup) return; notesGroup.clearLayers(); if (!prefs.note) return;
  S.note.forEach(n => {
    let ll = null; if (n.lat && n.lon) ll = [+n.lat, +n.lon]; else { const c = get('campi', n.campoId); const ct = c && c.geom && centroid(c.geom); if (ct) ll = [ct[1], ct[0]]; }
    if (!ll) return;
    const m = L.marker(ll, { icon: L.divIcon({ className: 'note-pin', html: ic(ICONA_NOTA[n.tipoNota] || 'pencil'), iconSize: [30, 30], iconAnchor: [-6, 46] }), pmIgnore: true, title: (n.titolo || 'Nota') + (n.tipoNota && n.tipoNota !== 'Nota generica' ? ' · ' + n.tipoNota : '') });
    m.on('click', e => { L.DomEvent.stopPropagation(e); if (prendiPunto(e)) return; openEdit('note', n.id); });
    m.addTo(notesGroup);
  });
}
function renderWeather() {
  const el = $('#mapWeather'); if (!el) return; const { data } = getMeteo();
  if (!data) { el.hidden = true; return; }
  const c = data.current, d = data.daily; el.hidden = false;
  el.innerHTML = `<button data-act="nav" data-tab="meteo">${ic(wmo(c.weather_code)[0])}<b>${Math.round(c.temperature_2m)}°</b></button><span>${ic('thermometer')}${Math.round(d.temperature_2m_min[0])}°</span><span>${ic('thermometer')}${Math.round(d.temperature_2m_max[0])}°</span>`;
}
const d2 = v => Number(v).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function mapUpdate() { if (map) { drawFields(); aggiornaPac(); aggiornaProp(); if (selected) renderCard(); } }
/** Livello dei proprietari (proprietamappa.js): acceso dalla pagina Campagna → Proprietari, anche prima che la mappa esista. */
export function accendiProprietari() { prefs.prop = true; prefs.pac = false; savePrefs(); }
document.addEventListener('ces:livelli', () => { if (map) { aggiornaPac(); aggiornaProp(); } });

let legendOpen = false;
function renderLegend() {
  const el = $('#mapLegend'); if (!el) return;
  const it = legendItems(); const t = { coltura: 'Colture ' + UI.anno, conduzione: 'Conduzione', gruppo: 'Gruppi', comune: 'Comuni', attivita: 'Ultima attività', nessuno: 'Campi' }[prefs.colorBy];
  el.innerHTML = `<b>${t}</b>` + it.map(([k, v]) => `<span><i style="background:${v.col}"></i>${esc(k)} <em>${nf(v.ha, 1)} ha</em></span>`).join('');
  el.hidden = !legendOpen || !it.length;
  const btn = document.querySelector('.legend-btn'); if (btn) btn.classList.toggle('open', legendOpen);
}
export function toggleLegend() { legendOpen = !legendOpen; renderLegend(); }

export function select(id) {
  selected = id;
  if (id) { const box = $('#catCard'); if (box && box.querySelector('.vt-scelta')) box.hidden = true; }   // l'invito "Scegli il terreno da valutare" non serve più

  restyle();
  renderCard();
}

/* ---------- selezione di più campi ---------- */
// Si entra dal pulsante della mappa, dalla scheda del campo ("Seleziona più campi") o con Ctrl/Maiusc + clic sul computer.
// Ogni tocco aggiunge o toglie un campo; la legenda permette di prendere tutti i campi di una coltura (o gruppo, comune…).
export function startMulti(ids) {
  if (!map) return; closeSheet();
  if (mode !== 'view' && mode !== 'multi') endMode();
  closeCat();
  const pre = ids || (selected ? [selected] : []);
  selected = null; $('#mapCard').hidden = true; $('#mapView').classList.remove('has-card');
  mode = 'multi'; multi = new Set(pre.filter(id => get('campi', id)));
  $('#mapView').classList.add('multi');
  restyle(); barraMulti();
}
function aggiornaMulti() { restyle(); barraMulti(); }
export function toggleMulti(id) {
  if (!multi) return;
  if (multi.has(id)) multi.delete(id); else multi.add(id);
  aggiornaMulti();
}
export function multiVoce(k) {
  if (!multi) return;
  const v = legendItems().find(([x]) => x === k); if (!v) return;
  const ids = v[1].ids; const tutti = ids.every(id => multi.has(id));
  ids.forEach(id => tutti ? multi.delete(id) : multi.add(id));
  aggiornaMulti();
}
export function multiVisibili() {
  if (!multi) return;
  const b = map.getBounds();
  vis.forEach((v, id) => { const c = get('campi', id); const ct = c && centroid(c.geom); if (ct && b.contains([ct[1], ct[0]])) multi.add(id); });
  aggiornaMulti();
}
export function multiSvuota() { if (!multi) return; multi.clear(); aggiornaMulti(); }
export const multiScelti = () => multi ? [...multi].filter(id => get('campi', id)) : [];
function barraMulti() {
  if (mode !== 'multi' || !multi) return;
  const ids = multiScelti(); const ha = ids.reduce((t, id) => t + campoHa(get('campi', id)), 0); const n = ids.length;
  const no = n ? '' : ' disabled';
  const vv = $('#mapBar .mb-voci'); const sx = vv ? vv.scrollLeft : 0;
  modeBar(`<div class="mb-text"><b>${n ? `${n} ${n === 1 ? 'campo scelto' : 'campi scelti'} · ${nf(ha, 2)} ha` : 'Scegli i campi'}</b><span>Tocca i campi sulla mappa per aggiungerli o toglierli.</span></div>
    <div class="mb-actions"><button class="btn sm ghost" data-act="mapMultiVisibili" title="Aggiungi tutti i campi che si vedono ora sulla mappa">${ic('scan-search')}Visibili</button>${n ? `<button class="btn sm ghost" data-act="mapMultiSvuota">Svuota</button>` : ''}<button class="btn sm" data-act="mapCancel">Fine</button></div>
    ${(it => it.length > 1 ? `<div class="mb-voci" aria-label="Prendi tutti i campi di una voce"><span>Prendi tutti:</span>${it.map(([k, v]) => `<button type="button" data-act="mapMultiVoce" data-k="${esc(k)}" class="${v.ids.every(id => multi.has(id)) ? 'on' : ''}"><i style="background:${v.col}"></i>${esc(k)}<em>${nf(v.ha, 1)} ha</em></button>`).join('')}</div>` : '')(legendItems())}
    <div class="mb-go"><button class="btn action sm" data-act="mapMultiAtt"${no}>${ic('notebook-pen')}Registra attività</button><button class="btn sm primary" data-act="mapMultiColtura"${no}>${ic('sprout')}Coltura</button><button class="btn sm" data-act="mapMultiDati"${no}>${ic('pencil')}Gruppo e conduzione</button></div>`);
  $('#mapBar').classList.add('multi-bar');
  const nv = $('#mapBar .mb-voci'); if (nv) nv.scrollLeft = sx;
}
function renderCard() {
  const card = $('#mapCard');
  if (mode !== 'view') return;
  const c = selected && get('campi', selected);
  $('#mapView').classList.toggle('has-card', !!c);
  if (!c) { card.hidden = true; card.innerHTML = ''; return; }
  const i = campoInfo(c); const ct = centroid(c.geom); const h = campoHa(c); const st = storicoColture(c).slice(0, 4);
  card.hidden = false;
  card.innerHTML = `<div class="grab" aria-hidden="true"></div><div class="mc-head">${ic('map-pin')}<div class="mc-title"><b>${esc(c.nome)}</b><span>${nf(h, 2)} ha${c.comune ? ' · ' + esc(c.comune) : ''}${c.conduzione ? ' · ' + esc(c.conduzione) : ''}${c.gruppo ? ' · ' + esc(c.gruppo) : ''}${c.catasto ? ' · ' + esc(c.catasto) : ''}</span></div><button class="iconbtn ghost" data-act="mapDeselect" aria-label="Chiudi">${ic('x')}</button></div>
  <div class="mc-hist">${st.length ? st.map(e => `<button data-act="coltura" data-id="${c.id}" data-anno="${e.anno}">${ic('sprout')}<span><b>${e.anno}</b> ${esc(e.coltura)}</span><em class="chip ok num">${nf(h, 2)} ha</em></button>`).join('') : `<button data-act="coltura" data-id="${c.id}" data-anno="${UI.anno}">${ic('plus')}<span>Aggiungi la coltura ${UI.anno}</span></button>`}</div>
  ${(v => v ? `<div class="mc-last">${ic('satellite')}<span>NDVI <b style="color:${ndviColor(v.mean)}">${d2(v.mean)}</b> · ${ndviLabel(v.mean)} · ${fd(v.data)}</span></div>` : '')(campoNdviCached(c).pop())}
  <div class="mc-last">${ic('notebook-pen')}<span>${i.last ? esc(i.last.tipo || 'Attività') + ' il ' + fd(i.last.data) : 'Nessuna attività registrata'}${i.plan.length ? ' · ' + i.plan.length + ' da fare' : ''}${i.carenza ? ' · carenza fino al ' + fd(i.carenza.fine) : ''}</span></div>
  <div class="mc-actions two"><button class="btn sm" data-act="open" data-type="campo" data-id="${c.id}">${ic('list')}Dettagli</button>${ct ? `<a class="btn sm" href="https://www.google.com/maps/dir/?api=1&destination=${ct[1].toFixed(6)},${ct[0].toFixed(6)}" target="_blank" rel="noopener">${ic('navigation')}Indicazioni</a>` : '<span></span>'}</div>
  ${contiVisibili() ? `<div class="mc-actions"><button class="btn sm" data-act="campoValuta" data-id="${c.id}" title="Valuta se conviene comprarlo o scrivi il prezzo d'acquisto">${ic('landmark')}Valuta o prezzo d'acquisto</button></div>` : ''}
  <button class="btn action wide" data-act="new" data-form="operazioni" data-campo="${c.id}">${ic('plus')}Registra attività</button>
  <div class="mc-actions two"><button class="btn ok sm" data-act="mapNote" data-id="${c.id}">${ic('pencil')}Nuova nota</button><button class="btn sm ghost" data-act="mapEdit" data-id="${c.id}">${ic('pentagon')}Modifica confine</button></div>
  ${soloLettura() ? '' : `<button class="btn sm ghost wide" data-act="campoDividi" data-id="${c.id}">${ic('scissors')}Dividi il campo</button>`}
  <button class="btn sm ghost wide" data-act="mapMulti" data-id="${c.id}">${ic('square-check')}Seleziona più campi insieme a questo</button>`;
}

/* ---------- disegno ---------- */
function setupGeoman() {
  map.pm.setLang('it');
  map.pm.setGlobalOptions({ snappable: true, snapDistance: 18, allowSelfIntersection: false, templineStyle: { color: '#F5D547', weight: 3 }, hintlineStyle: { color: '#F5D547', dashArray: [6, 6], weight: 2 }, pathOptions: { color: '#F5D547', weight: 3, fillOpacity: .25 }, markerStyle: { draggable: true } });
  map.on('pm:drawstart', ({ workingLayer }) => { workingLayer.on('pm:vertexadded', () => liveArea(workingLayer)); });
  map.on('pm:create', async e => {
    if (map.pacDisegno) return;   // contorno di una particella PAC (pacmappa.js): lo gestisce lei
    const geom = e.layer.toGeoJSON().geometry; map.removeLayer(e.layer);
    const ha = Math.round(areaHa(geom) * 10000) / 10000;
    const target = drawFor; endMode();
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
function modeBar(html) { const b = $('#mapBar'); b.innerHTML = html; b.hidden = !html; b.classList.remove('multi-bar'); $('#mapCard').hidden = !!html || !selected; $('#map').classList.toggle('drawing', !!html && mode !== 'multi'); $('#mapView').classList.toggle('has-bar', !!html); }
export function startDraw(forId = null) {
  if (!map) return; closeSheet(); pacAnnullaScelta();
  endMode(); select(null); mode = 'draw'; drawFor = forId;
  map.pm.enableDraw('Polygon', { finishOn: null, continueDrawing: false });
  const c = forId && get('campi', forId);
  modeBar(`<div class="mb-text"><b>${c ? 'Ridisegna ' + esc(c.nome) : 'Disegna il nuovo campo'}</b><span>Tocca gli angoli del campo uno dopo l'altro, poi tocca il primo punto per chiudere. <em id="drawArea"></em></span></div><div class="mb-actions"><button class="btn sm ghost" data-act="mapUndo">${ic('undo-2')}Punto</button><button class="btn sm" data-act="mapCancel">Annulla</button></div>`);
}
export function startEdit(id) {
  pacAnnullaScelta();
  const c = get('campi', id); if (!c || !c.geom) { startDraw(id); return; }
  endMode(); mode = 'edit'; editId = id; drawFields();
  editLayer = L.geoJSON(c.geom, { style: { color: '#FFFFFF', weight: 2.5, fillColor: colorFor(c), fillOpacity: .3, lineJoin: 'round' } }).getLayers()[0];
  editLayer.addTo(map); editLayer.pm.enable({ allowSelfIntersection: false, snappable: true });
  const upd = () => { const g = editLayer.toGeoJSON().geometry; const el = $('#drawArea'); if (el) el.textContent = nf(areaHa(g), 2) + ' ha'; };
  editLayer.on('pm:edit pm:markerdrag pm:vertexadded pm:vertexremoved', upd);
  map.fitBounds(editLayer.getBounds(), { padding: [40, 40], maxZoom: 18 });
  modeBar(`<div class="mb-text"><b>Modifica il confine di ${esc(c.nome)}</b><span>Trascina i vertici; tocca il punto a metà lato per aggiungerne uno, tieni premuto per toglierlo. <em id="drawArea"></em></span></div><div class="mb-actions"><button class="btn sm" data-act="mapCancel">Annulla</button><button class="btn sm primary" data-act="mapSaveEdit">${ic('check')}Salva</button></div>`);
  upd();
}
export async function saveEdit() {
  if (!editLayer || !editId) return;
  const c = get('campi', editId); const geom = editLayer.toGeoJSON().geometry; const ha = Math.round(areaHa(geom) * 10000) / 10000;
  const id = editId; endMode();
  if (c) { await store.put('campi', id, Object.assign({}, c, { geom, superficie: ha })); toast('Confine aggiornato: ' + nf(ha, 2) + ' ha'); select(id); }
}
export function undoPoint() { try { const d = map.pm.Draw.Polygon; if (d && d._layer && d._layer.getLatLngs().length) d._removeLastVertex(); } catch (e) { } }
/** "Dividi il campo" (1.92.0): linee di taglio e anteprima in views/dividi.js */
let taglio = null;
export function startDividi(id) {
  const c = get('campi', id); if (!map || !c || !c.geom) return;
  closeSheet(); pacAnnullaScelta(); endMode(); closeCat(); annullaPunto(); select(null);
  mode = 'dividi'; editId = id; drawFields();
  const b = L.geoJSON(c.geom).getBounds(); map.fitBounds(b, { paddingTopLeft: [40, 60], paddingBottomRight: [60, Math.min(200, map.getSize().y * .38)], maxZoom: 19 });
  taglio = DIV.avvia({ map, barra: modeBar, fine: nuovo => { endMode(); if (nuovo || get('campi', id)) select(nuovo || id); } }, c);
}
export function endMode() {
  if (!map) return;
  if (taglio) { const t = taglio; taglio = null; t.chiudi(); }
  map.pm.disableDraw();
  if (editLayer) { editLayer.pm.disable(); map.removeLayer(editLayer); editLayer = null; }
  const had = editId, eraMulti = !!multi; editId = null; drawFor = null; mode = 'view'; multi = null; modeBar('');
  $('#mapView').classList.remove('multi');
  if (had) drawFields(); else if (eraMulti) restyle();
}

/* ---------- catasto: particella toccata o cercata per foglio e mappale ---------- */
let catLayer = null, catPart = null;
const CAT = () => import('./catasto.js');
function mostraParticella(p, adatta) {
  if (catLayer) map.removeLayer(catLayer);
  catLayer = L.geoJSON(p.geom, { style: { color: '#F5D547', weight: 3, fillColor: '#F5D547', fillOpacity: .18, dashArray: '6 4' }, pane: 'catSel', pmIgnore: true, interactive: false }).addTo(map);
  if (adatta) map.fitBounds(catLayer.getBounds(), { padding: [70, 70], maxZoom: 18 });
}
function cardParticella(p) {
  catPart = p; const box = $('#catCard'); box.hidden = false;
  const ha = Math.round(areaHa(p.geom) * 10000) / 10000; const txt = `Fg. ${p.foglioTxt} mapp. ${p.particella}`;
  const gia = S.campi.filter(c => String(c.catasto || '').replace(/\s/g, '').toLowerCase().includes(txt.replace(/\s/g, '').toLowerCase()) && (!c.comune || !p.comune || c.comune.toLowerCase() === p.comune.toLowerCase()));
  const campi = [...S.campi].sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'it'));
  box.innerHTML = `<div class="cc-row">${ic('grid-2x2')}<div><b>${esc(p.comune)} · Foglio ${esc(p.foglioTxt)} · Particella ${esc(p.particella)}</b><span>${nf(ha, 4)} ha (${nf(ha * 10000, 0)} m²)${(() => { const ar = (p.multi || [p]).reduce((t, x) => t + (x.areaCatasto || 0), 0); return ar ? ' · in catasto ' + nf(ar, 0) + ' m²' : ''; })()} · ${esc((p.multi || [p]).map(x => x.ref).join(', '))}${gia.length ? ' · già nel campo ' + gia.map(c => esc(c.nome)).join(', ') : ''}</span></div><button class="iconbtn ghost" data-act="catClose" aria-label="Chiudi">${ic('x')}</button></div>
  <div class="cc-actions"><button class="btn sm primary" data-act="catNuovo">${ic('plus')}Crea un campo</button>${campi.length ? `<select class="inp sm" id="catCampo" aria-label="Campo"><option value="">Aggiungi al campo…</option>${campi.map(c => `<option value="${c.id}"${c.id === selected ? ' selected' : ''}>${esc(c.nome)}</option>`).join('')}</select><button class="btn sm" data-act="catAggiungi">Aggiungi</button>` : ''}<button class="btn sm" data-act="catVisura" title="Apre l'area riservata dell'Agenzia delle Entrate e copia i dati della particella">${ic('file-text')}Visura</button>${contiVisibili() ? `<button class="btn sm" data-act="catValuta" title="Valuta se conviene comprare o prendere in affitto questa particella">${ic('landmark')}Valuta</button>` : ''}<button class="btn sm ghost" data-act="catSearch">${ic('search')}Altra particella</button><button class="btn sm ghost" data-act="copy" data-txt="${esc(p.comune + ' ' + txt)}">${ic('copy')}Copia</button></div>`;
}
async function queryParcel(latlng) {
  if (clickMarker) map.removeLayer(clickMarker);
  clickMarker = L.circleMarker(latlng, { radius: 6, color: '#F5D547', weight: 3, fillOpacity: 0 }).addTo(map);
  const box = $('#catCard'); box.hidden = false;
  box.innerHTML = `<div class="cc-row">${ic('scan-search')}<span>Cerco la particella…</span></div>`;
  const coords = latlng.lat.toFixed(6) + ', ' + latlng.lng.toFixed(6);
  try {
    const C = await CAT(); const p = await C.particellaNelPunto(latlng.lng, latlng.lat);
    if (p) { mostraParticella(p, false); cardParticella(p); return; }
    box.innerHTML = `<div class="cc-row">${ic('info')}<div><b>Nessuna particella in questo punto</b><span>${coords}</span></div><button class="iconbtn ghost" data-act="catClose" aria-label="Chiudi">${ic('x')}</button></div>`;
  } catch (e) {
    box.innerHTML = `<div class="cc-row">${ic('info')}<div><b>${e.code === 'NO_PROXY' ? 'Serve il collegamento al catasto' : 'Il catasto non risponde'}</b><span>${esc(e.message)} · ${coords}</span></div><button class="iconbtn ghost" data-act="catClose" aria-label="Chiudi">${ic('x')}</button></div>${e.code === 'NO_PROXY' || e.code === 'PROXY' ? `<div class="cc-actions"><button class="btn sm" data-act="catImposta">${ic('settings')}Imposta il collegamento</button></div>` : ''}`;
  }
}
/** Pannello di ricerca: comune, foglio, particella (mappale). */
export async function cercaPanel() {
  const C = await CAT(); const ult = lsGet('ces.cat.ultimo', {}) || {};
  const comuni = await C.comuni();
  const az = azienda(); const def = ult.comune || '';
  openSheet('Cerca particella catastale', `<div class="fgrid" id="catForm">
    <label class="fld"><span class="flabel">Comune</span><div class="inwrap"><input id="cat_com" list="dlComuni" value="${esc(def)}" placeholder="Es. Povoletto" autocomplete="off"></div><datalist id="dlComuni">${comuni.map(c => `<option value="${esc(c.nome)} (${c.sigla})">`).join('')}</datalist></label>
    <label class="fld half"><span class="flabel">Foglio</span><div class="inwrap"><input id="cat_fg" inputmode="numeric" value="${esc(ult.foglio || '')}" placeholder="Es. 12"></div></label>
    <label class="fld half"><span class="flabel">Particella (mappale)</span><div class="inwrap"><input id="cat_pa" value="" placeholder="Es. 428"></div><small>Anche più numeri separati da virgola: 428, 430, 431</small></label>
    <label class="fld half"><span class="flabel">Sezione</span><div class="inwrap"><input id="cat_sz" value="${esc(ult.sezione || '')}" placeholder="Solo se c'è"></div></label>
    <p class="fld muted small" id="cat_msg">La prima ricerca in un comune scarica i fogli di mappa e può richiedere qualche secondo; poi è veloce.</p></div>
    <div class="factions"><button class="btn" data-act="close">Chiudi</button><span class="sp"></span><button class="btn primary" data-act="catFind">${ic('search')}Cerca</button></div>`);
  setTimeout(() => { const el = $(def ? '#cat_fg' : '#cat_com'); if (el) el.focus(); }, 100);
  void az;
}
const TROVATE = [];
export async function cercaEsegui(btn) {
  const C = await CAT(); const com = $('#cat_com').value.trim(), fg = $('#cat_fg').value.trim(), sz = $('#cat_sz').value.trim();
  const parti = $('#cat_pa').value.split(/[,;\s]+/).map(x => x.trim()).filter(Boolean);
  const msg = $('#cat_msg'); const avanz = t => { if (msg) msg.textContent = t; };
  if (!parti.length) { avanz('Scrivi il numero della particella.'); return; }
  btn.disabled = true; TROVATE.length = 0; const err = [];
  try {
    for (const pa of parti) { try { TROVATE.push(await C.cercaParticella(com, fg, pa, { sezione: sz, avanz })); } catch (e) { if (e.code === 'NO_PROXY' || e.code === 'PROXY' || e.code === 'COMUNE' || e.code === 'FOGLIO' || e.code === 'TIMEOUT') throw e; err.push(e.message); } }
    lsSet('ces.cat.ultimo', { comune: com, foglio: fg, sezione: sz });
    if (!TROVATE.length) throw new Error(err.join(' '));
    closeSheet(); if (UI.tab !== 'mappa' || !map) { const b = document.createElement('button'); b.dataset.act = 'nav'; b.dataset.tab = 'mappa'; b.hidden = true; document.body.appendChild(b); b.click(); b.remove(); for (let i = 0; i < 20 && !map; i++) await new Promise(r => setTimeout(r, 100)); await new Promise(r => setTimeout(r, 300)); }
    const p = TROVATE.length === 1 ? TROVATE[0] : Object.assign({}, TROVATE[0], { particella: TROVATE.map(x => x.particella).join(', '), geom: TROVATE.slice(1).reduce((g, x) => C.unisci(g, x.geom), TROVATE[0].geom), multi: TROVATE.slice() });
    mostraParticella(p, true); cardParticella(p);
    if (err.length) toast(err.join(' '), 'err');
  } catch (e) {
    avanz(e.message); if (e.code === 'NO_PROXY' || e.code === 'PROXY') { const f = $('#catForm'); if (f && !f.querySelector('[data-act=catImposta]')) f.insertAdjacentHTML('beforeend', `<div class="fld"><button class="btn" data-act="catImposta">${ic('settings')}Imposta il collegamento al catasto</button></div>`); }
  } finally { btn.disabled = false; }
}
/** Visura: apre l'area riservata dell'Agenzia delle Entrate (visure per immobile gratuite anche su immobili di altri dal 2025,
 *  accesso con SPID/CIE/CNS) e copia i dati da inserire. Il servizio non accetta i dati nell'indirizzo: vanno incollati. */
const AREA_RISERVATA_ADE = 'https://portale.agenziaentrate.gov.it/PortaleWeb/home';
export const particellaScelta = () => catPart;
export function catVisura() {
  const p = catPart; if (!p) return;
  window.open(AREA_RISERVATA_ADE, '_blank', 'noopener'); // subito, prima di ogni attesa: altrimenti il browser blocca la finestra
  const txt = (p.multi || [p]).map(x => `Catasto Terreni · ${x.comune}${x.sigla ? ' (' + x.sigla + ')' : ''} · codice ${x.codice}${x.sezione ? ' · Sezione ' + x.sezione : ''} · Foglio ${x.foglioTxt} · Particella ${x.particella}`).join('\n');
  const guida = 'In Area riservata: Servizi → Consultazioni visure, planimetrie e ispezioni ipotecarie → visura per immobile.';
  navigator.clipboard.writeText(txt).then(() => toast('Dati della particella copiati. ' + guida), () => toast(txt + ' — ' + guida));
}
/** Crea un campo nuovo con la particella (o le particelle) trovate. */
export function catNuovo() {
  const p = catPart; if (!p) return;
  const ha = Math.round(areaHa(p.geom) * 10000) / 10000;
  const txt = (p.multi || [p]).map(x => `Fg. ${x.foglioTxt} mapp. ${x.particella}`).join('; ');
  closeCat(); openEdit('campi', null, { geom: p.geom, superficie: ha, catasto: txt, comune: p.comune, nome: `${p.comune} Fg. ${p.foglioTxt} mapp. ${p.particella}` });
}
/** Aggiunge la particella a un campo esistente: confine, superficie e dati catastali. */
export async function catAggiungi() {
  const p = catPart; const id = ($('#catCampo') || {}).value; if (!p || !id) return toast('Scegli il campo', 'err');
  const c = get('campi', id); if (!c) return; const C = await CAT();
  const geom = c.geom ? C.unisci(c.geom, p.geom) : p.geom; const ha = Math.round(areaHa(geom) * 10000) / 10000;
  const add = (p.multi || [p]).map(x => `Fg. ${x.foglioTxt} mapp. ${x.particella}`);
  const cur = (c.catasto || '').trim(); const next = [cur, ...add.filter(a => !cur.includes(a))].filter(Boolean).join('; ');
  const pr = conParticelle(c, (p.multi || [p]).map(x => ({ comune: p.comune, foglio: x.foglioTxt, particella: x.particella, areaUsata: x.geom ? Math.round(areaHa(x.geom) * 10000) / 10000 : null })));
  await store.put('campi', c.id, Object.assign({}, c, { geom, superficie: ha, catasto: next, comune: c.comune || p.comune }, pr || {}));
  toast(`${add.length === 1 ? 'Particella aggiunta' : add.length + ' particelle aggiunte'} a ${c.nome}: ora ${nf(ha, 2)} ha`); closeCat(); select(c.id);
}
export function closeCat() { $('#catCard').hidden = true; if (clickMarker) { map.removeLayer(clickMarker); clickMarker = null; } if (catLayer) { map.removeLayer(catLayer); catLayer = null; } catPart = null; }
export async function assignCatasto(txt, comune) {
  const c = selected && get('campi', selected); if (!c) return;
  const cur = (c.catasto || '').trim(); const add = txt.replace(/^Fg\. /, 'Fg. ');
  const next = cur ? (cur.includes(add) ? cur : cur + '; ' + add) : add;
  const pr = conParticelle(c, particelleDa(add, comune || c.comune));
  await store.put('campi', c.id, Object.assign({}, c, { catasto: next, comune: c.comune || comune }, pr || {}));
  toast('Dati catastali aggiunti a ' + c.nome); closeCat();
}

/* ---------- ricerca luogo ---------- */
export async function searchPlace(q) {
  const res = $('#mapResults'); if (!q.trim()) { res.hidden = true; return; }
  const m = q.match(/^\s*(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)\s*$/);
  if (m) { const lat = N(m[1]), lon = N(m[2]); map.setView([lat, lon], 17); res.hidden = true; return; }
  res.hidden = false; res.innerHTML = '<div class="mr-empty">Ricerca…</div>';
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=it&accept-language=it&q=${encodeURIComponent(q)}`);
    const j = await r.json();
    res.innerHTML = j.length ? j.map(x => `<button data-act="mapGo" data-lat="${x.lat}" data-lon="${x.lon}" data-bb="${(x.boundingbox || []).join(',')}">${ic('map-pin')}<span>${esc(x.display_name)}</span></button>`).join('') : '<div class="mr-empty">Nessun risultato</div>';
  } catch (e) { res.innerHTML = '<div class="mr-empty">Ricerca non disponibile offline</div>'; }
}
export function goPlace(b) {
  const bb = (b.dataset.bb || '').split(',').map(Number);
  if (bb.length === 4 && bb.every(isFinite)) map.fitBounds([[bb[0], bb[2]], [bb[1], bb[3]]], { maxZoom: 17 }); else map.setView([+b.dataset.lat, +b.dataset.lon], 16);
  $('#mapResults').hidden = true; $('#mapSearch').blur();
}

/* ---------- strati ---------- */
export function layersPanel() {
  const bases = [['fvg', 'Ortofoto FVG'], ['osm', 'Stradale'], ['topo', 'Rilievo']];
  const radio = (k, l) => `<label class="lp-row"><span>${l}</span><input type="radio" name="colorBy" value="${k}"${prefs.colorBy === k ? ' checked' : ''}></label>`;
  const sw = (k, l, s) => `<label class="lp-row"><span>${l}${s ? `<small>${s}</small>` : ''}</span><input type="checkbox" class="switch" name="${k}"${prefs[k] ? ' checked' : ''}></label>`;
  openSheet('Livelli mappa', `<form id="lpForm" class="lp">
    <h3>Sfondo</h3><div class="lm-bases">${bases.map(([k, l]) => `<label><input type="radio" name="base" value="${k}"${prefs.base === k ? ' checked' : ''}><span class="lm-prev ${k}"></span>${l}</label>`).join('')}</div>
    <h3>Colora campi per</h3>${radio('coltura', 'Colture')}${radio('conduzione', 'Conduzione')}${radio('gruppo', 'Gruppi')}${radio('comune', 'Comuni')}${radio('attivita', 'Ultime attività')}${radio('nessuno', 'Nessun colore')}
    <h3>Colori dei campi</h3>
    <label class="lp-row slider"><span>Intensità dei colori<small>Più alta = campi più pieni, meno foto visibile</small></span><input type="range" name="intensita" min="10" max="90" step="5" value="${prefs.intensita || 30}"></label>
    <h3>Visualizza</h3>${sw('etichette', 'Nomi dei campi')}${sw('note', 'Note')}${sw('nomi', 'Strade e luoghi', 'Solo sull\'ortofoto')}
    <h3>Mostra livelli su mappa</h3>${sw('ndvi', 'Vigore vegetativo (NDVI)', 'Satellite Sentinel-2, scegli la data in basso')}${sw('particelle', 'Catasto: particelle', 'Agenzia delle Entrate, visibili da vicino')}${sw('fogli', 'Catasto: fogli di mappa')}
    ${pannelloProp(sw)}
    ${pannelloPac(sw, soloLettura())}
    <button type="button" class="btn ok wide" data-act="mapApply">Applica</button></form>`);
}
// Barra delle date delle immagini satellitari, con legenda dei colori
async function ndviBar() {
  const el = $('#ndviBar'); if (!el) return; el.hidden = false;
  const leg = `<span class="nd-leg"><i></i><em>basso</em><em>alto</em></span>`;
  const gs = S.campi.filter(c => c.geom).map(c => c.geom);
  if (!gs.length) { const c = map.getBounds(); gs.push({ type: 'Polygon', coordinates: [[[c.getWest(), c.getSouth()], [c.getEast(), c.getSouth()], [c.getEast(), c.getNorth()], [c.getWest(), c.getNorth()], [c.getWest(), c.getSouth()]]] }); }
  if (!ndviScenes) { el.innerHTML = `<b>${ic('satellite')}NDVI</b><span class="muted small">Cerco le immagini…</span>${leg}`; try { ndviScenes = await s2scene(gs); } catch (e) { el.innerHTML = `<b>${ic('satellite')}NDVI</b><span class="small t-bad">${esc(e.message)}</span>`; ndviScenes = null; return; } }
  el.innerHTML = `<b>${ic('satellite')}NDVI</b><div class="nd-dates"><button data-scene="" class="${!prefs.ndviScene ? 'on' : ''}">Più recente</button>${ndviScenes.map(x => `<button data-scene="${x.id}" class="${prefs.ndviScene === x.id ? 'on' : ''}">${fd(x.data)}${x.nuvole !== null && x.nuvole !== undefined ? `<small>${Math.round(x.nuvole * 100)}% nuvole</small>` : ''}</button>`).join('') || '<span class="muted small">Nessuna immagine serena negli ultimi mesi</span>'}</div>${leg}`;
  el.onclick = e => { const b = e.target.closest('[data-scene]'); if (!b) return; prefs.ndviScene = b.dataset.scene ? +b.dataset.scene : null; savePrefs(); ndviLayer.setScene(prefs.ndviScene); el.querySelectorAll('[data-scene]').forEach(x => x.classList.toggle('on', x === b)); };
}
/** Da Conti → Valuta un terreno: accende le particelle (il tocco sulla mappa le cerca solo se sono accese) e dice cosa fare. */
export function sceltaParticella() {
  if (!map) return;
  if (prefs.prop) { prefs.prop = false; savePrefs(); aggiornaProp(); }   // con i proprietari accesi il tocco aprirebbe il loro fumetto
  if (!prefs.particelle) { prefs.particelle = true; savePrefs(); applyLayers(); }
  const box = $('#catCard'); box.hidden = false;
  box.innerHTML = `<div class="cc-row vt-scelta">${ic('landmark')}<div><b>Scegli il terreno da valutare</b><span>Avvicinati e tocca la particella${map.getZoom() < 15 ? ' (le particelle si vedono da vicino)' : ''}, oppure cercala con foglio e mappale. Poi premi «Valuta».</span></div><button class="iconbtn ghost" data-act="catClose" aria-label="Chiudi">${ic('x')}</button></div><div class="cc-actions"><button class="btn sm primary" data-act="catSearch">${ic('search')}Cerca con foglio e mappale</button></div>`;
}
export function showNdvi(id) { prefs.ndvi = true; savePrefs(); if (map) { applyLayers(); drawFields(); } if (id) setTimeout(() => focusCampo(id), 200); }
export function applyPanel() {
  const f = $('#lpForm'); if (!f) return;
  prefs.base = (f.querySelector('input[name=base]:checked') || {}).value || 'fvg';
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
  savePrefs(); closeSheet(); applyLayers(); drawFields(); aggiornaPac(); aggiornaProp();
}
export function plusMenu() {
  openSheet('Aggiungi sulla mappa', `<div class="quick"><button data-act="mapDraw"><span class="q-ic">${ic('pentagon')}</span><b>Nuovo campo</b><span>Disegna il confine</span></button><button data-act="mapNoteHere"><span class="q-ic">${ic('pencil')}</span><b>Nota qui</b><span>Al centro della mappa</span></button><button data-act="new" data-form="operazioni"><span class="q-ic">${ic('notebook-pen')}</span><b>Attività</b><span>Su uno o più campi</span></button><label><span class="q-ic">${ic('file-up')}</span><b>Importa confini</b><span>KML, GeoJSON o shapefile</span><input type="file" accept=".kml,.geojson,.json,.zip,.shp" data-act="mapImport" hidden></label></div>`);
}
// Punto di una nota scelto toccando la mappa (1.67.0): il prossimo tocco, anche dentro un campo, chiama cb(lat, lon)
let pick = null;
function prendiPunto(e) { if (!pick || !e.latlng) return false; const f = pick; pick = null; document.body.classList.remove('map-pick'); f(+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)); return true; }
export const mappaPronta = () => !!map;
export function sceltaPunto(cb) { pick = cb; document.body.classList.add('map-pick'); setTimeout(() => { if (pick === cb) annullaPunto(); }, 180e3); toast('Tocca la mappa nel punto della nota'); }
export function annullaPunto() { pick = null; document.body.classList.remove('map-pick'); }
export function noteHere() { closeSheet(); const c = map.getCenter(); setTimeout(() => openEdit('note', null, { lat: +c.lat.toFixed(6), lon: +c.lng.toFixed(6) }), 230); }
export function noteForField(id) { openEdit('note', null, { campoId: id }); }

document.addEventListener('ces:fit', () => { if (map) setTimeout(() => fitAll(), 150); });
export function locate() { map.locate({ setView: true, maxZoom: 17, enableHighAccuracy: true }); }
export function fitAll(silent) {
  const gs = S.campi.filter(c => c.geom).map(c => c.geom); const b = bbox(gs);
  if (b) map.fitBounds([[b[1], b[0]], [b[3], b[2]]], { padding: [50, 50], maxZoom: 17 });
  else { const a = azienda(); if (a.lat && a.lon) map.setView([+a.lat, +a.lon], 15); else if (!silent) toast('Nessun campo disegnato: cerca il comune o usa la tua posizione.'); else map.setView([42.5, 12.5], 6); }
}
export function focusCampo(id) {
  const c = get('campi', id); if (!c) return;
  if (!c.geom) { toast('Il campo non ha ancora un confine: disegnalo sulla mappa.'); startDraw(id); return; }
  const l = L.geoJSON(c.geom); map.fitBounds(l.getBounds(), { padding: [60, 60], maxZoom: 18 }); select(id);
}

/* ---------- importazione file ---------- */
// Due confini sono lo stesso campo se hanno la stessa superficie (±1%) e il centro a meno di 3 m
function stessoConfine(g1, g2) {
  const a1 = areaHa(g1), a2 = areaHa(g2); if (!a1 || !a2 || Math.abs(a1 - a2) > Math.max(a1, a2) * 0.01) return false;
  const c1 = centroid(g1), c2 = centroid(g2); if (!c1 || !c2) return false;
  const dy = (c1[1] - c2[1]) * 111320, dx = (c1[0] - c2[0]) * 111320 * Math.cos(c1[1] * Math.PI / 180);
  return Math.hypot(dx, dy) < 3;
}
function loadScript(src) { return new Promise((res, rej) => { const el = document.createElement('script'); el.src = src; el.onload = res; el.onerror = () => rej(new Error('Lettore shapefile non disponibile offline')); document.head.appendChild(el); }); }
// Coltura letta da un file di confini: si aggiunge solo se per quell'annata il campo non ne ha già una
function colturaDaFile(c, p) {
  const coltura = String(p.coltura || p.COLTURA || p.crop || '').trim(); if (!coltura) return {};
  const y = new Date().getFullYear(); const anno = +p.anno || +p.ANNO || y; const st = Array.isArray(c.colture) ? c.colture : [];
  if (st.some(e => +e.anno === anno) || (anno === y && c.coltura)) return {};
  const varieta = String(p.varieta || p.VARIETA || '').trim();
  return Object.assign({ colture: [...st, { anno, coltura, varieta }].sort((a, b) => b.anno - a.anno) }, anno === y ? { coltura, varieta } : {});
}
export async function importFile(file) {
  try {
    let items;
    if (/\.(zip|shp)$/i.test(file.name)) {
      if (!window.shp) await loadScript('vendor/shpjs/shp.min.js');
      const buf = await file.arrayBuffer();
      let gj = /\.shp$/i.test(file.name) ? { type: 'FeatureCollection', features: window.shp.parseShp(buf).map(g => ({ type: 'Feature', geometry: g, properties: {} })) } : await window.shp(buf);
      if (Array.isArray(gj)) gj = { type: 'FeatureCollection', features: gj.flatMap(x => x.features || []) };
      items = parseGeoFile(JSON.stringify(gj), file.name);
    } else items = parseGeoFile(await file.text(), file.name);
    if (!items.length) { toast('Nel file non ci sono poligoni.', 'err'); return; }
    const first = items[0].geom.type === 'Polygon' ? items[0].geom.coordinates[0][0] : items[0].geom.coordinates[0][0][0];
    if (Math.abs(first[0]) > 180 || Math.abs(first[1]) > 90) { toast('Il file usa coordinate in metri senza indicare il sistema: nello zip dello shapefile includi anche il file .prj.', 'err'); return; }
    if (items.some(it => isPCG(it.props))) { pcgImport(items); return; }
    let n = 0, nuovi = 0, conf = 0, gia = 0, colt = 0;
    for (const it of items) {
      n++; const nome = it.nome || ('Campo importato ' + n);
      const p = it.props || {}; const extId = String(p.xfarm_id || p.xfarmId || '').trim();
      const comune = String(p.comune || p.COMUNE || '').trim(), gruppo = String(p.gruppo || p.GRUPPO || '').trim(), catasto = p.catasto || p.particella || p.PARTICELLA || '';
      // Già presente: stesso codice xFarm o stesso confine (anche con un altro nome). Non si duplica: si completano solo i dati mancanti.
      const doppio = S.campi.find(c => (extId && c.xfarmId === extId) || (c.geom && stessoConfine(c.geom, it.geom)))
        // campo diviso nell'app: il file ha ancora il confine intero, che resta al pezzo più grande (niente campo doppio sopra i pezzi)
        || (dv => dv && S.campi.find(c => dv.pezzi.includes(c.id)))(S.divisioni.find(d => !d.annullata && d.campo && d.campo.geom && stessoConfine(d.campo.geom, it.geom)));
      if (doppio) {
        const agg = {}; if (!doppio.comune && comune) agg.comune = comune; if (!doppio.catasto && catasto) agg.catasto = catasto; if (!doppio.gruppo && gruppo) agg.gruppo = gruppo; if (!doppio.xfarmId && extId) agg.xfarmId = extId;
        const nuovaColt = colturaDaFile(doppio, p); if (nuovaColt.colture) { Object.assign(agg, nuovaColt); colt++; }
        if (Object.keys(agg).length) await store.put('campi', doppio.id, Object.assign({}, doppio, agg));
        gia++; continue;
      }
      const senza = S.campi.find(c => !c.geom && (c.nome || '').toLowerCase() === nome.toLowerCase());
      if (senza) { await store.put('campi', senza.id, Object.assign({}, senza, { geom: it.geom, superficie: N(senza.superficie) || Math.round(areaHa(it.geom) * 10000) / 10000, comune: senza.comune || comune, gruppo: senza.gruppo || gruppo, catasto: senza.catasto || catasto }, colturaDaFile(senza, p), extId ? { xfarmId: extId } : {})); conf++; continue; }
      await store.put('campi', null, Object.assign({ nome, geom: it.geom, superficie: Math.round(areaHa(it.geom) * 10000) / 10000, coltura: '', irriguo: 'No', conduzione: /affitt/i.test(p.conduzione || p.CONDUZIONE || '') ? 'Affitto' : /comodat/i.test(p.conduzione || p.CONDUZIONE || '') ? 'Comodato' : 'Proprietà', comune, gruppo, catasto }, colturaDaFile({}, p), extId ? { xfarmId: extId } : {}));
      nuovi++;
    }
    toast([`Importati ${nuovi} campi`, conf && `${conf} confini aggiunti a campi esistenti`, gia && `${gia} già presenti, non duplicati`, colt && `${colt} colture aggiunte`].filter(Boolean).join(', '));
    closeSheet(); setTimeout(() => { if (map) fitAll(); }, 150);
  } catch (e) { console.warn(e); toast(e.message || 'File non leggibile', 'err'); }
}

/* ---------- montaggio ---------- */
export function showMap() {
  if (!window.L) { $('#map').innerHTML = '<div class="empty">La mappa non è disponibile.</div>'; return; }
  if (!map) buildMap();
  setTimeout(() => map.invalidateSize(), 60); renderWeather();
}
export const mapInfo = () => ({ mode, selected });
export function perimeterOf(c) { return c.geom ? perimeterM(c.geom) : 0; }

