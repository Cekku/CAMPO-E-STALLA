// Mappa: sfondi (ortofoto FVG, satellite fuori regione) e immagini del catasto
import { $ } from '../util.js';
import { toast } from '../ui.js';
import { collegamento } from '../catasto.js';
import { ZOOM_PARTICELLE } from '../catastomappa.js';
import { CONFINE_FVG } from '../confine-fvg.js';
import { MP, prefs } from './stato.js';

const CAT_URL = 'https://wms.cartografia.agenziaentrate.gov.it/inspire/wms/ows01.php';

// Colori dell'ortofoto della Regione portati verso quelli di Google Maps (confronto sugli stessi campi di Povoletto, 27/10/2026):
// medie sugli stessi pixel: luminosità 0,522 contro 0,450 di Google, saturazione 0,224 contro 0,265 (contrasto quasi uguale).
// Con il filtro: 0,456 e 0,286. Il filtro si applica una volta sola a ogni tessera, quando la si disegna.
const FILTRO_FVG = 'brightness(0.88) contrast(1.08) saturate(1.18)';

export const FVG_BOUNDS = window.L ? L.latLngBounds([[45.57, 12.30], [46.66, 13.94]]) : null;
const inFVG = (lat, lon) => lat > 45.57 && lat < 46.66 && lon > 12.30 && lon < 13.94;

// Ortofoto FVG: Esri sotto solo se la vista non sta tutta dentro il riquadro della Regione
// (1.70.1) Il server della Regione fuori dal Friuli manda nero e fuori dal suo riquadro bianco, coprendo il satellite:
// l'ortofoto si disegna solo dentro il confine vero (CONFINE_FVG), e il satellite Esri resta sotto se la vista esce dal confine.
const dentroAnello = (lon, lat, r) => { let d = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) d = !d; } return d; };
const dentroFVG = (lat, lon) => inFVG(lat, lon) && CONFINE_FVG.some(p => dentroAnello(lon, lat, p[0]) && !p.slice(1).some(b => dentroAnello(lon, lat, b)));
// vista tutta dentro il confine: controllo su una griglia 5×5 di punti (il confine è irregolare, gli angoli soli non bastano)
const vistaDentroFVG = b => { for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) if (!dentroFVG(b.getSouth() + (b.getNorth() - b.getSouth()) * i / 4, b.getWest() + (b.getEast() - b.getWest()) * j / 4)) return false; return true; };
export const esriSeServe = () => { if (MP.map && MP.esriFuori) { if (vistaDentroFVG(MP.map.getBounds())) MP.base.fvg.removeLayer(MP.esriFuori); else MP.base.fvg.addLayer(MP.esriFuori); } };

// Il WMS catastale accetta solo coordinate geografiche (EPSG:6706, WMS 1.1.1, ordine lon,lat)
// Strato satellitare che non lascia mai buchi: se a quello zoom la foto manca (errore o riquadro grigio
// "dati non disponibili"), ingrandisce la foto del livello superiore, fino a 5 livelli.
export const SatLayer = window.L ? L.TileLayer.extend({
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
export const filtroCanvas = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;
export const FvgLayer = window.L ? L.TileLayer.WMS.extend({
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
export const CatastoLayer = window.L ? L.TileLayer.extend({
  initialize(layer, opts) { L.TileLayer.prototype.initialize.call(this, '', opts); this._wmsLayer = layer; },
  getTileUrl(c) {
    const ts = this.getTileSize();
    const nw = this._map.unproject(c.scaleBy(ts), c.z), se = this._map.unproject(c.add([1, 1]).scaleBy(ts), c.z);
    const bb = [nw.lng, se.lat, se.lng, nw.lat].map(v => v.toFixed(7)).join(',');
    return `${CAT_URL}?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=${this._wmsLayer}&STYLES=&SRS=EPSG:6706&BBOX=${bb}&WIDTH=${ts.x}&HEIGHT=${ts.y}&FORMAT=image/png&TRANSPARENT=TRUE`;
  },
}) : null;

export function applyLayers() {
  Object.values(MP.base).forEach(l => MP.map.removeLayer(l));
  if (prefs.base === 'fvg') { if (!MP.map.hasLayer(MP.sotto)) MP.sotto.addTo(MP.map); } else MP.map.removeLayer(MP.sotto);
  (MP.base[prefs.base] || MP.base.fvg).addTo(MP.map);
  const vett = !!collegamento();
  ['nomi', 'particelle', 'fogli'].forEach(k => { const on = prefs[k] && (k !== 'nomi' || prefs.base === 'fvg') && (k === 'nomi' || !vett || MP.riservaCat); if (on) MP.overlays[k].addTo(MP.map); else MP.map.removeLayer(MP.overlays[k]); });
  const cv = MP.overlays.catasto;
  if (vett && (prefs.particelle || prefs.fogli)) {
    const cambia = cv.options.particelle !== !!prefs.particelle || cv.options.fogli !== !!prefs.fogli;
    cv.options.particelle = !!prefs.particelle; cv.options.fogli = !!prefs.fogli;
    if (!MP.map.hasLayer(cv)) cv.addTo(MP.map); else if (cambia) cv.redraw();
  } else MP.map.removeLayer(cv);
  $('#map') && $('#map').classList.toggle('show-labels', MP.map.getZoom && MP.map.getZoom() >= 14 && prefs.etichette);
  updateCatHint();
}
export function updateCatHint() { const h = $('#catHint'); if (!h || !MP.map) return; h.hidden = !(prefs.particelle && MP.map.getZoom() < (MP.map.hasLayer(MP.overlays.catasto) && !MP.riservaCat ? ZOOM_PARTICELLE : 15)); }
let ultimoAvviso = 0;
export function avvisoCatasto(e) { if (MP.riservaCat || Date.now() - ultimoAvviso < 60000) return; ultimoAvviso = Date.now(); toast('Catasto: ' + (e && e.message ? e.message : 'il servizio non risponde') + ' Riprovo quando sposti la mappa.', 'err'); }
// Riserva del catasto: quando il servizio dei confini (WFS) è lento o fermo, sotto al catasto disegnato compaiono le immagini (WMS,
// un altro server dell'Agenzia); le zone già scaricate restano disegnate sopra. Si torna al solo disegno quando una zona nuova
// arriva in meno di 5 s. Le immagini si chiedono solo in riserva: il WMS blocca per qualche minuto chi ne chiede troppe.

export function statoCatasto(t, ms) {
  if (!MP.map) return;
  if ((t === 'lento' || t === 'errore') && !MP.riservaCat) {
    MP.riservaCat = true; applyLayers();
    if (prefs.particelle || prefs.fogli) toast('Il catasto dell\'Agenzia oggi è lento: intanto mostro le immagini del catasto.');
  } else if (t === 'ok' && MP.riservaCat && ms < 5000) { MP.riservaCat = false; applyLayers(); }
}
