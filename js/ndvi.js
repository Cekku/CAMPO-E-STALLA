// Indice di vegetazione NDVI da Sentinel-2 (servizio pubblico Esri "Sentinel-2 Views", 10 m, nuova immagine ogni 2-5 giorni)
import { lsGet, lsSet, fd, isoOf } from './util.js';
import { bbox } from './geo.js';

export const S2 = 'https://sentinel.arcgis.com/arcgis/rest/services/Sentinel2/ImageServer';
const qs = o => Object.entries(o).map(([k, v]) => k + '=' + encodeURIComponent(typeof v === 'string' ? v : JSON.stringify(v))).join('&');
async function getJSON(url) {
  let r; try { r = await fetch(url, { signal: AbortSignal.timeout(25e3) }); } catch (e) { throw new Error('Servizio satellitare non raggiungibile: controlla la connessione.'); }
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.error) throw new Error('Il servizio satellitare ha risposto con un errore' + (j && j.error && j.error.message ? ': ' + j.error.message : ''));
  return j;
}

// Immagini disponibili sull'area, dalla più recente, con copertura nuvolosa
export async function scene(geoms, { days = 150, maxCloud = 0.35 } = {}) {
  const b = bbox(geoms); if (!b) return [];
  const key = 'ces.s2b:' + b.map(x => x.toFixed(3)).join(',');
  const c = lsGet(key, null); if (c && Date.now() - c.at < 6 * 3600e3) return c.list;
  const base = { geometry: { xmin: b[0], ymin: b[1], xmax: b[2], ymax: b[3], spatialReference: { wkid: 4326 } }, geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'objectid,acquisitiondate,cloudcover', returnGeometry: 'false', f: 'json' };
  let j;
  try { j = await getJSON(S2 + '/query?' + qs(Object.assign({ where: 'cloudcover <= ' + maxCloud, orderByFields: 'acquisitiondate DESC', resultRecordCount: 80 }, base))); }
  catch (e) { j = await getJSON(S2 + '/query?' + qs(Object.assign({ where: '1=1' }, base))); }
  const since = Date.now() - days * 864e5; const byDay = new Map();
  (j.features || []).map(f => f.attributes).filter(a => a && a.acquisitiondate >= since && (a.cloudcover === null || a.cloudcover <= maxCloud))
    .forEach(a => { const d = isoOf(new Date(a.acquisitiondate)); const cur = byDay.get(d), ids = cur ? cur.ids : [];   // ids = tutti i riquadri di quel giorno, prima il meno nuvoloso: campi lontani possono stare in riquadri diversi
      if (!cur || (a.cloudcover ?? 1) < (cur.nuvole ?? 1)) byDay.set(d, { id: a.objectid, ids: [a.objectid, ...ids], data: d, nuvole: a.cloudcover }); else ids.push(a.objectid); });
  const list = [...byDay.values()].sort((x, y) => y.data.localeCompare(x.data)).slice(0, 40);
  try {   // restano solo gli elenchi ancora buoni, al massimo gli ultimi 10: ogni zona scelta ne fa uno
    const vecchi = Object.keys(localStorage).filter(k => k.startsWith('ces.s2')).map(k => [k, k.startsWith('ces.s2b:') ? (lsGet(k, null) || {}).at || 0 : 0]).sort((a, b) => b[1] - a[1]);
    vecchi.forEach(([k, at], i) => { if (i >= 9 || Date.now() - at > 6 * 3600e3) localStorage.removeItem(k); });
  } catch (e) { /* senza spazio locale si va avanti */ }
  lsSet(key, { at: Date.now(), list }); return list;
}

const ringsOf = g => g.type === 'Polygon' ? g.coordinates : g.coordinates.flat();
// NDVI medio, minimo e massimo sul confine del campo per una data immagine
export async function statsCampo(campo, sc) {
  const key = 'ces.ndvi:' + campo.id; const cache = lsGet(key, {});
  const sig = JSON.stringify(campo.geom).length; const k = sc.id + ':' + sig;
  if (cache[k]) return cache[k];
  const j = await getJSON(S2 + '/computeStatisticsHistograms?' + qs({
    geometry: { rings: ringsOf(campo.geom), spatialReference: { wkid: 4326 } }, geometryType: 'esriGeometryPolygon',
    mosaicRule: { mosaicMethod: 'esriMosaicLockRaster', lockRasterIds: [sc.id], ascending: true }, renderingRule: { rasterFunction: 'NDVI Raw' },
    pixelSize: { x: 10, y: 10, spatialReference: { wkid: 3857 } }, f: 'json',
  }));
  const st = j.statistics && j.statistics[0]; if (!st) throw new Error('Nessun dato per questo campo nell\'immagine del ' + fd(sc.data));
  const out = { data: sc.data, mean: st.mean, min: st.min, max: st.max, sd: st.standardDeviation, nuvole: sc.nuvole };
  cache[k] = out; const ks = Object.keys(cache); if (ks.length > 60) delete cache[ks[0]]; lsSet(key, cache); return out;
}
// Serie storica (le ultime n immagini serene)
export async function serieCampo(campo, n = 8) {
  const list = await scene([campo.geom], { maxCloud: 0.2 });
  const out = [];
  for (const sc of list.slice(0, n)) { try { const s = await statsCampo(campo, sc); if (isFinite(s.mean)) out.push(s); } catch (e) { if (!out.length && sc === list[0]) throw e; } }
  return out.sort((a, b) => a.data.localeCompare(b.data));
}
export const ndviLabel = v => v === null || v === undefined || !isFinite(v) ? '—' : v < 0.15 ? 'suolo nudo o acqua' : v < 0.3 ? 'vegetazione scarsa' : v < 0.5 ? 'vegetazione media' : v < 0.7 ? 'buon vigore' : 'vigore elevato';
export const ndviColor = v => v < 0.15 ? '#A8754B' : v < 0.3 ? '#D9B64A' : v < 0.5 ? '#B5CF4A' : v < 0.7 ? '#5DB045' : '#1E7B34';

// ---------- NDVI disegnato dentro il confine di un campo (dalla 1.95.0) ----------
// Si chiedono i valori veri (NDVI Raw, numeri a 32 bit) solo del riquadro del campo e l'immagine la disegna l'app: ritagliata sul
// confine, sfumata fra un quadretto di 10 m e l'altro, con i colori della legenda.
const R = 6378137, RAD = Math.PI / 180;
export const merc = ([lon, lat]) => [R * lon * RAD, R * Math.log(Math.tan(Math.PI / 4 + lat * RAD / 2))];
const PASSO = 5, LATO_MAX = 400, TELA = 700;   // metri veri per punto chiesto, punti chiesti al massimo, lato dell'immagine disegnata

// Riquadro da chiedere: il campo più 15 m di margine (in metri della proiezione, che a 46° valgono circa 0,7 metri veri)
export function grigliaCampo(geom) {
  const b = bbox([geom]), [x0, y0] = merc([b[0], b[1]]), [x1, y1] = merc([b[2], b[3]]);
  const k = 1 / Math.cos((b[1] + b[3]) / 2 * RAD), m = 15 * k;
  const L = x1 - x0 + 2 * m, H = y1 - y0 + 2 * m, p = Math.max(PASSO * k, L / LATO_MAX, H / LATO_MAX);
  const w = Math.ceil(L / p), h = Math.ceil(H / p);
  return { x0: x0 - m, y1: y1 + m, p, w, h };
}
// Risposta "bsq": w*h numeri a 32 bit, poi un bit per punto (1 = c'è il dato). Dove manca il dato: NaN
export function leggiBsq(buf, w, h) {
  const n = w * h; if (buf.byteLength < n * 4) throw new Error('Il servizio satellitare ha risposto con un errore');
  const dv = new DataView(buf), out = new Float32Array(n), masc = buf.byteLength >= n * 4 + Math.ceil(n / 8);
  for (let i = 0; i < n; i++) {
    const v = dv.getFloat32(i * 4, true), c = !masc || (dv.getUint8(n * 4 + (i >> 3)) >> (7 - (i & 7))) & 1;
    out[i] = c && isFinite(v) && v >= -1 && v <= 1 ? v : NaN;
  }
  return out;
}
const anelliMerc = geom => ringsOf(geom).map(r => r.map(merc));
const dentroAnelli = (x, y, rr) => { let d = false; for (const r of rr) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) d = !d; return d; };
// Media ed estremi (5 e 95 su cento: un albero o un angolo di strada non contano) dei punti dentro il confine; null senza dati
export function riassunto(val, g, geom) {
  const rr = anelliMerc(geom), v = [];
  for (let r = 0; r < g.h; r++) for (let c = 0; c < g.w; c++) { const x = val[r * g.w + c]; if (!isNaN(x) && dentroAnelli(g.x0 + (c + .5) * g.p, g.y1 - (r + .5) * g.p, rr)) v.push(x); }
  if (!v.length) return null;
  v.sort((a, b) => a - b); const q = t => v[Math.min(v.length - 1, Math.floor(t * v.length))];
  return { media: v.reduce((a, b) => a + b, 0) / v.length, basso: q(.05), alto: q(.95) };
}
const memCampo = new Map();   // ultime letture: cambiare data avanti e indietro, o togliere e rimettere un campo, non riscarica
let attive = 0; const coda = [];
async function inCoda(fn) { if (attive >= 4) await new Promise(r => coda.push(r)); else attive++; try { return await fn(); } finally { const n = coda.shift(); if (n) n(); else attive--; } }
/** Valori NDVI del campo in quella data: { g, val, media, basso, alto }; media null se l'immagine non copre il campo. `serve()` falso = non serve più, non si scarica. */
export async function valoriCampo(campo, sc, serve = () => true) {
  const k = campo.id + '|' + sc.data + '|' + JSON.stringify(campo.geom);
  if (memCampo.has(k)) return memCampo.get(k);
  return inCoda(async () => {
    if (memCampo.has(k)) return memCampo.get(k);
    if (!serve()) return null;
    const g = grigliaCampo(campo.geom);
    const url = S2 + '/exportImage?' + qs({ bbox: [g.x0, g.y1 - g.h * g.p, g.x0 + g.w * g.p, g.y1].map(v => v.toFixed(2)).join(','), bboxSR: '3857', imageSR: '3857', size: g.w + ',' + g.h, format: 'bsq', pixelType: 'F32', interpolation: 'RSP_BilinearInterpolation',
      renderingRule: { rasterFunction: 'NDVI Raw' }, mosaicRule: { mosaicMethod: 'esriMosaicLockRaster', lockRasterIds: sc.ids || [sc.id] }, f: 'image' });
    let r; try { r = await fetch(url, { signal: AbortSignal.timeout(25e3) }); } catch (e) { throw new Error('Servizio satellitare non raggiungibile: controlla la connessione.'); }
    if (!r.ok || /json|html/.test(r.headers.get('content-type') || '')) throw new Error('Il servizio satellitare ha risposto con un errore: riprova fra poco.');
    const val = leggiBsq(await r.arrayBuffer(), g.w, g.h);
    const out = Object.assign({ g, val }, riassunto(val, g, campo.geom) || { media: null });
    memCampo.set(k, out); if (memCampo.size > 150) memCampo.delete(memCampo.keys().next().value);
    return out;
  });
}

// Colori: scala sfumata dal marrone (suolo nudo) al verde scuro. Con { da, a } la scala si stringe fra quei due valori
const SCALA = [[0, 0x9C, 0x5B, 0x33], [.15, 0xC9, 0x8A, 0x4B], [.3, 0xF0, 0xCF, 0x4F], [.45, 0xD3, 0xE0, 0x55], [.6, 0x7F, 0xC8, 0x4A], [.75, 0x2E, 0x9E, 0x44], [.9, 0x0B, 0x5D, 0x2A]];
export function coloreNdvi(v) {
  let i = 1; while (i < SCALA.length - 1 && v > SCALA[i][0]) i++;
  const a = SCALA[i - 1], b = SCALA[i], t = Math.max(0, Math.min(1, (v - a[0]) / (b[0] - a[0])));
  return [1, 2, 3].map(n => Math.round(a[n] + (b[n] - a[n]) * t));
}
/** Immagine del campo (canvas ritagliato sul confine) e i suoi angoli [[sud, ovest], [nord, est]] per la mappa. */
export function disegnaCampo(campo, d, scala = null) {
  const { g, val } = d, s = Math.max(1, TELA / Math.max(g.w, g.h)), W = Math.round(g.w * s), H = Math.round(g.h * s);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d');
  const im = cx.createImageData(W, H), tav = Array.from({ length: 256 }, (_, i) => coloreNdvi(i / 255 * .9));
  const da = scala ? scala.da : 0, amp = scala ? Math.max(.01, scala.a - scala.da) : .9;
  for (let y = 0; y < H; y++) {
    const fy = Math.max(0, Math.min(g.h - 1, (y + .5) * g.h / H - .5)), r0 = Math.floor(fy), r1 = Math.min(g.h - 1, r0 + 1), ty = fy - r0;
    for (let x = 0; x < W; x++) {
      const fx = Math.max(0, Math.min(g.w - 1, (x + .5) * g.w / W - .5)), c0 = Math.floor(fx), c1 = Math.min(g.w - 1, c0 + 1), tx = fx - c0;
      let somma = 0, peso = 0;
      const un = (v, p) => { if (p && !isNaN(v)) { somma += v * p; peso += p; } };
      un(val[r0 * g.w + c0], (1 - tx) * (1 - ty)); un(val[r0 * g.w + c1], tx * (1 - ty)); un(val[r1 * g.w + c0], (1 - tx) * ty); un(val[r1 * g.w + c1], tx * ty);
      if (!peso) continue;
      const q = tav[Math.max(0, Math.min(255, Math.round((somma / peso - da) / amp * 255)))], o = (y * W + x) * 4;
      im.data[o] = q[0]; im.data[o + 1] = q[1]; im.data[o + 2] = q[2]; im.data[o + 3] = 255;
    }
  }
  cx.putImageData(im, 0, 0);
  cx.globalCompositeOperation = 'destination-in'; cx.beginPath();
  anelliMerc(campo.geom).forEach(r => { r.forEach(([x, y], i) => cx[i ? 'lineTo' : 'moveTo']((x - g.x0) / (g.w * g.p) * W, (g.y1 - y) / (g.h * g.p) * H)); cx.closePath(); });
  cx.fill('evenodd');
  const ll = (x, y) => [(2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) / RAD, x / R / RAD];
  return { tela: cv, angoli: [ll(g.x0, g.y1 - g.h * g.p), ll(g.x0 + g.w * g.p, g.y1)] };
}

export function campoNdviCached(c) { const cache = lsGet('ces.ndvi:' + c.id, {}); const v = Object.values(cache).sort((a, b) => a.data.localeCompare(b.data)); return v; }
