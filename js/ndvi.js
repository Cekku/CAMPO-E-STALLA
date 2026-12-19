// Dati dei campi dal satellite Sentinel-2 (10-20 m, un passaggio ogni 2-5 giorni), dal catalogo pubblico Planetary Computer di Microsoft:
// senza registrazione, immagini dal 2017, valori corretti dall'atmosfera (L2A) e maschera delle nuvole. Fino alla 1.95.0 si usava il servizio
// Esri: i suoi valori hanno uno scostamento di 1000 che nell'NDVI non si toglieva e l'NDVI usciva troppo basso (0,27 invece di 0,63).
// Per ogni campo e data si chiedono una volta sola le bande del suo riquadro; gli indici e i disegni li fa l'app.
import { lsGet, lsSet, isoOf } from './util.js';
import { bbox, centroid } from './geo.js';

const PC = 'https://planetarycomputer.microsoft.com/api/';
const BANDE = ['B02', 'B03', 'B04', 'B05', 'B08', 'B8A', 'B11', 'SCL'];   // blu, verde, rosso, bordo del rosso, infrarosso (10 m e 20 m), infrarosso corto, classi
const ERRORE = 'Il servizio satellitare ha risposto con un errore: riprova fra poco.';
const chiedi = async (url, opz) => {   // dà tutta la risposta (ArrayBuffer): se la rete cade a metà lettura il messaggio resta questo
  let r, b; try { r = await fetch(url, Object.assign({ signal: AbortSignal.timeout(30e3) }, opz)); b = r.ok ? await r.arrayBuffer() : null; } catch (e) { throw new Error('Servizio satellitare non raggiungibile: controlla la connessione.'); }
  if (!b) throw new Error(ERRORE); return b;
};

/* ---------- date delle immagini ---------- */
// Elenco STAC → una voce per giorno, dalla più recente: { data, nuvole (0-1, su tutta l'immagine), pezzi: [{ id, off, b }] }, prima il pezzo meno nuvoloso.
// off: dalla elaborazione 04.00 (gennaio 2022) i valori hanno 1000 in più, da togliere.
export function perGiorno(features) {
  const m = new Map();
  (features || []).forEach(f => {
    const p = f.properties || {}; if (!p.datetime || !f.bbox) return;
    const data = p.datetime.slice(0, 10), nuvole = (p['eo:cloud_cover'] ?? 100) / 100;
    const pezzo = { id: f.id, off: parseFloat(p['s2:processing_baseline']) >= 4 ? 1000 : 0, b: f.bbox.map(v => +v.toFixed(2)), n: nuvole };
    if (!m.has(data)) m.set(data, []); m.get(data).push(pezzo);
  });
  return [...m].map(([data, pezzi]) => { pezzi.sort((a, b) => a.n - b.n); return { data, nuvole: pezzi[0].n, pezzi }; }).sort((a, b) => b.data.localeCompare(a.data));
}
const giorniFa = n => isoOf(new Date(Date.now() - n * 864e5));
/** Immagini con poche nuvole sopra i campi fra due date (di base gli ultimi 150 giorni), dalla più recente. */
export async function scene(geoms, { dal = giorniFa(150), al = isoOf(new Date()), maxCloud = 40, tieni: salva = true } = {}) {
  const b = bbox(geoms); if (!b) return [];
  const key = 'ces.s2c:' + b.map(x => x.toFixed(2)).join(',') + ':' + dal + ':' + al + ':' + maxCloud;
  const c = lsGet(key, null); if (c && Date.now() - c.at < 6 * 3600e3) return c.list;
  const r = await chiedi(PC + 'stac/v1/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
    collections: ['sentinel-2-l2a'], bbox: b, datetime: dal + 'T00:00:00Z/' + al + 'T23:59:59Z', query: { 'eo:cloud_cover': { lt: maxCloud } }, limit: 900, sortby: [{ field: 'datetime', direction: 'desc' }],
    fields: { include: ['id', 'bbox', 'properties.datetime', 'properties.eo:cloud_cover', 'properties.s2:processing_baseline'], exclude: ['assets', 'links', 'geometry'] } }) });
  let j = null; try { j = JSON.parse(new TextDecoder().decode(r)); } catch (e) { /* sotto */ }
  if (!j || !Array.isArray(j.features)) throw new Error(ERRORE);
  const list = perGiorno(j.features); if (!salva) return list;   // chi chiede tanti anni di fila non riempie le copie
  try {   // restano solo gli elenchi ancora buoni, al massimo gli ultimi 6: ogni zona scelta ne fa uno
    Object.keys(localStorage).filter(k => k.startsWith('ces.s2c:')).map(k => [k, (lsGet(k, null) || {}).at || 0]).sort((x, y) => y[1] - x[1])
      .forEach(([k, at], i) => { if (i >= 5 || Date.now() - at > 6 * 3600e3) localStorage.removeItem(k); });
  } catch (e) { /* senza spazio locale si va avanti */ }
  lsSet(key, { at: Date.now(), list }); return list;
}
/** Copie del servizio di prima (valori troppo bassi): si buttano. */
export function togliVecchi() { try { Object.keys(localStorage).filter(k => /^ces\.(ndvi:|s2:|s2b:)/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) { /* niente */ } }

/* ---------- valori di un campo ---------- */
const ringsOf = g => g.type === 'Polygon' ? g.coordinates : g.coordinates.flat();
const R = 6378137, RAD = Math.PI / 180;
export const merc = ([lon, lat]) => [R * lon * RAD, R * Math.log(Math.tan(Math.PI / 4 + lat * RAD / 2))];
const PASSO = 5, LATO_MAX = 400;   // metri veri per punto chiesto, punti chiesti al massimo
let tela = 700, tieni = 150;   // lato dell'immagine disegnata e letture tenute in memoria
/** Con molti campi scelti insieme: immagini più piccole (si vedono da lontano) e più letture in memoria. */
export function perQuanti(n) { tela = n > 30 ? 250 : n > 8 ? 400 : 700; tieni = Math.max(150, n * 3); }

// Riquadro da chiedere: il campo più 15 m di margine (in metri della proiezione, che a 46° valgono circa 0,7 metri veri)
export function grigliaCampo(geom) {
  const b = bbox([geom]), [x0, y0] = merc([b[0], b[1]]), [x1, y1] = merc([b[2], b[3]]);
  const k = 1 / Math.cos((b[1] + b[3]) / 2 * RAD), m = 15 * k;
  const L = x1 - x0 + 2 * m, H = y1 - y0 + 2 * m, p = Math.max(PASSO * k, L / LATO_MAX, H / LATO_MAX);
  return { x0: x0 - m, y1: y1 + m, p, w: Math.ceil(L / p), h: Math.ceil(H / p) };
}
// File .npy: intestazione, poi (bande + maschera) x h x w numeri a 16 bit. Dà { B02: Uint16Array, …, MASC }
export function leggiNpy(buf, w, h) {
  const u8 = new Uint8Array(buf); if (u8.length < 12 || u8[0] !== 0x93 || u8[1] !== 0x4E) throw new Error(ERRORE);
  const dv = new DataView(buf), v1 = u8[6] === 1, ini = v1 ? 10 : 12, lun = v1 ? dv.getUint16(8, true) : dv.getUint32(8, true);
  const testa = String.fromCharCode(...u8.subarray(ini, ini + lun)), n = w * h, f = /'shape': \((\d+), (\d+), (\d+)\)/.exec(testa);
  if (!f || !testa.includes("'<u2'") || testa.includes("'fortran_order': True") || +f[1] !== BANDE.length + 1 || +f[2] !== h || +f[3] !== w || buf.byteLength < ini + lun + n * 2 * (BANDE.length + 1)) throw new Error(ERRORE);
  const out = {};
  [...BANDE, 'MASC'].forEach((b, i) => { const a = new Uint16Array(n), o = ini + lun + i * n * 2; for (let j = 0; j < n; j++) a[j] = dv.getUint16(o + j * 2, true); out[b] = a; });
  return out;
}
const anelliMerc = geom => ringsOf(geom).map(r => r.map(merc));
const dentroAnelli = (x, y, rr) => { let d = false; for (const r of rr) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) d = !d; return d; };
/** Posizioni (indici della griglia) dei punti dentro il confine. */
export function puntiDentro(g, geom) {
  const rr = anelliMerc(geom), v = [];
  for (let r = 0; r < g.h; r++) for (let c = 0; c < g.w; c++) if (dentroAnelli(g.x0 + (c + .5) * g.p, g.y1 - (r + .5) * g.p, rr)) v.push(r * g.w + c);
  return v;
}
// classi della maschera: 0 niente dato, 1 difettoso, 3 ombra di nuvola, 8-9 nuvole, 10 velature
const NUVOLA = new Set([3, 8, 9, 10]);
/** Dalle bande ai dati del campo: dentro = punti nel confine, copre = quota con il dato, nuvole = quota sotto le nuvole (0-1). */
export function prepara(g, bande, off, geom) {
  const dentro = puntiDentro(g, geom), conDato = dentro.filter(i => bande.MASC[i] > 0 && bande.SCL[i] > 1), nuv = conDato.filter(i => NUVOLA.has(bande.SCL[i])).length;
  return { g, bande, off, dentro, copre: dentro.length ? conDato.length / dentro.length : 0, nuvole: conDato.length ? nuv / conDato.length : 0, indici: {} };
}
const memCampo = new Map();   // ultime letture: cambiare data o indice, o togliere e rimettere un campo, non riscarica
let attive = 0; const coda = [];
async function inCoda(fn) { if (attive >= 4) await new Promise(r => coda.push(r)); else attive++; try { return await fn(); } finally { const n = coda.shift(); if (n) n(); else attive--; } }
/** Dati del campo in quella data (vedi `prepara`); copre 0 se l'immagine non prende il campo. `serve()` falso = non serve più, non si scarica (dà null). */
export async function valoriCampo(campo, sc, serve = () => true) {
  const k = campo.id + '|' + sc.data + '|' + JSON.stringify(campo.geom);
  if (memCampo.has(k)) return memCampo.get(k);
  return inCoda(async () => {
    if (memCampo.has(k)) return memCampo.get(k);
    if (!serve()) return null;
    const g = grigliaCampo(campo.geom), c = centroid(campo.geom); let out = { g, copre: 0, nuvole: 0, indici: {}, dentro: [] };
    const pezzi = sc.pezzi.filter(p => c && c[0] >= p.b[0] && c[0] <= p.b[2] && c[1] >= p.b[1] && c[1] <= p.b[3]);
    let errore = null;
    for (const p of pezzi) try {   // di solito uno; dove si toccano due immagini si tiene quella che copre di più il campo
      const r = await chiedi(PC + 'data/v1/item/bbox/' + [g.x0, g.y1 - g.h * g.p, g.x0 + g.w * g.p, g.y1].map(v => v.toFixed(1)).join(',') + '/' + g.w + 'x' + g.h + '.npy?collection=sentinel-2-l2a&item=' + encodeURIComponent(p.id)
        + '&' + BANDE.map(b => 'assets=' + b).join('&') + '&asset_as_band=true&resampling=nearest&reproject=nearest&coord_crs=epsg:3857&dst_crs=epsg:3857');
      const d = prepara(g, leggiNpy(r, g.w, g.h), p.off, campo.geom);
      if (d.copre > out.copre) out = d; if (out.copre > .98) break;
    } catch (e) { errore = e; }
    if (errore && !out.copre) throw errore;
    memCampo.set(k, out); if (memCampo.size > tieni) memCampo.delete(memCampo.keys().next().value);
    return out;
  });
}

/* ---------- indici ---------- */
const etich = (soglie, testi) => v => v === null || v === undefined || !isFinite(v) ? '—' : testi[soglie.filter(s => v >= s).length];
export const ndviLabel = etich([.2, .35, .5, .7], ['suolo nudo o acqua', 'vegetazione scarsa', 'vegetazione media', 'buon vigore', 'vigore elevato']);
export const ndviColor = v => v < 0.2 ? '#A8754B' : v < 0.35 ? '#D9B64A' : v < 0.5 ? '#B5CF4A' : v < 0.7 ? '#5DB045' : '#1E7B34';
const hex = s => s.match(/../g).map(x => parseInt(x, 16));
const scala = (...c) => c.map((x, i) => [i / (c.length - 1), ...hex(x)]);
const VERDI = scala('9C5B33', 'C98A4B', 'F0CF4F', 'D3E055', '7FC84A', '2E9E44', '0B5D2A');
export const DIFF = scala('9E1B32', 'E0604C', 'F7B89C', 'F4F1EA', 'A9D8A0', '4CAB59', '0B6B35');
// da/a = estremi dei colori; bande = [x, y] dell'indice (x - y) / (x + y)
export const INDICI = [
  { id: 'ndvi', nome: 'Vigore (NDVI)', breve: 'NDVI', bande: ['B08', 'B04'], da: 0, a: .9, colori: VERDI, basso: 'suolo nudo', alto: 'vigore alto', dice: ndviLabel },
  { id: 'ndre', nome: 'Vigore su coltura fitta (NDRE)', breve: 'NDRE', bande: ['B8A', 'B05'], da: 0, a: .65, colori: VERDI, basso: 'debole', alto: 'molto verde', dice: etich([.2, .32, .45], ['vegetazione scarsa', 'verde medio', 'ben verde', 'molto verde']) },
  { id: 'ndmi', nome: 'Acqua nelle piante (NDMI)', breve: 'NDMI', bande: ['B8A', 'B11'], da: -.2, a: .5, colori: scala('8C4A1F', 'D08B3E', 'F2DDA0', 'A9D6D0', '4C9FC4', '1B4F9C'), basso: 'asciutto', alto: 'molta acqua', dice: etich([0, .15, .3], ['asciutto o suolo nudo', 'poca acqua', 'acqua media', 'ben fornito di acqua']) },
  { id: 'acqua', nome: 'Ristagni d\'acqua', breve: 'Acqua in superficie', bande: ['B03', 'B08'], da: -.5, a: .3, colori: scala('D9C9A3', 'C9CFB0', '9CC7CF', '3F8FD0', '123E9B'), basso: 'asciutto', alto: 'acqua' },
  { id: 'verde', nome: 'Terreno coperto o nudo', breve: 'Coperto', bande: ['B08', 'B04'], da: 0, a: 1, colori: null, basso: 'nudo', alto: 'coperto' },
  { id: 'foto', nome: 'Foto del giorno', breve: 'Foto', bande: null },
];
export const indiceDi = id => INDICI.find(x => x.id === id) || INDICI[0];
const COPERTO = ['A8754B', 'E8CF5A', '3E9B4A'].map(hex);   // nudo, coperto in parte, coperto
/** Media, estremi (5 e 95 su cento: un albero o un angolo di strada non contano), minimo, massimo e scarto dei punti dentro il confine; null senza dati. */
export function riassunto(val, dentro) {
  const v = []; dentro.forEach(i => { if (!isNaN(val[i])) v.push(val[i]); }); if (!v.length) return null;
  v.sort((a, b) => a - b); const q = t => v[Math.min(v.length - 1, Math.floor(t * v.length))], media = v.reduce((a, b) => a + b, 0) / v.length;
  return { media, basso: q(.05), alto: q(.95), min: v[0], max: v[v.length - 1], sd: Math.sqrt(v.reduce((a, b) => a + (b - media) ** 2, 0) / v.length), quota: f => v.filter(f).length / v.length };
}
/** Valori di un indice sul campo: { val, media, basso, alto, … }; i punti sotto le nuvole sono vuoti. null se non c'è niente da vedere. */
export function indice(d, id) {
  if (!d || !d.bande) return null; if (id in d.indici) return d.indici[id];
  const [x, y] = indiceDi(id).bande.map(b => d.bande[b]), val = new Float32Array(x.length);
  for (let i = 0; i < val.length; i++) {
    const s = d.bande.SCL[i], a = Math.max(1, x[i] - d.off), b = Math.max(1, y[i] - d.off);
    val[i] = !d.bande.MASC[i] || s < 2 || NUVOLA.has(s) ? NaN : (a - b) / (a + b);
  }
  const r = riassunto(val, d.dentro); d.indici[id] = r && Object.assign(r, { val }); return d.indici[id];
}
/** Differenza fra due date (prima la più nuova) sui punti buoni in tutte e due. */
export function differenza(d, d0, id) {
  const a = indice(d, id), b = indice(d0, id); if (!a || !b || a.val.length !== b.val.length) return null;
  const val = a.val.map((v, i) => v - b.val[i]), r = riassunto(val, d.dentro); return r && Object.assign(r, { val });
}

// NDVI delle ultime n date serene sul campo (scheda del campo)
export async function serieCampo(campo, n = 8) {
  const list = await scene([campo.geom]); let errore = null, lette = 0; const out = [];
  for (let i = 0; i < list.length && out.length < n; i += 4) {
    const giro = await Promise.all(list.slice(i, i + 4).map(async sc => {
      try { const d = await valoriCampo(campo, sc); lette++; const r = d.copre > .9 && d.nuvole < .2 ? indice(d, 'ndvi') : null; return r && { data: sc.data, mean: r.media, min: r.basso, max: r.alto, sd: r.sd, nuvole: d.nuvole }; }
      catch (e) { errore = e; return null; }
    }));
    out.push(...giro.filter(Boolean)); if (errore && !lette) throw errore;
  }
  const serie = out.slice(0, n).sort((a, b) => a.data.localeCompare(b.data)); if (serie.length) lsSet('ces.ndvi2:' + campo.id, serie); return serie;
}
export const campoNdviCached = c => lsGet('ces.ndvi2:' + c.id, []);

/* ---------- disegno ---------- */
export function colore(stop, t) {
  t = Math.max(0, Math.min(1, t)); let i = 1; while (i < stop.length - 1 && t > stop[i][0]) i++;
  const a = stop[i - 1], b = stop[i], u = (t - a[0]) / (b[0] - a[0]); return [1, 2, 3].map(n => Math.round(a[n] + (b[n] - a[n]) * u));
}
export const gradiente = stop => 'linear-gradient(90deg,' + stop.map(([t, r, g, b]) => `rgb(${r},${g},${b}) ${Math.round(t * 100)}%`).join(',') + ')';
// media con i punti vicini: si chiede un punto ogni 5 m da quadretti di 10-20 m, senza resterebbero gli scalini. Un punto vuoto resta vuoto
function sfuma(v, w, h) {
  const o = new Float32Array(v.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, n = 0; if (isNaN(v[y * w + x])) { o[y * w + x] = NaN; continue; }
    for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) { const q = v[j * w + i]; if (!isNaN(q)) { s += q; n++; } }
    o[y * w + x] = s / n;
  }
  return o;
}
/** Canvas ritagliato sul confine e i suoi angoli [[sud, ovest], [nord, est]]. canali = una griglia (o tre per la foto), tinta(valori) → [r, g, b]. */
function dipingi(campo, g, canali, tinta) {
  const s = Math.max(1, tela / Math.max(g.w, g.h)), W = Math.round(g.w * s), H = Math.round(g.h * s), nc = canali.length, v = new Array(nc);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d'), im = cx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const fy = Math.max(0, Math.min(g.h - 1, (y + .5) * g.h / H - .5)), r0 = Math.floor(fy), r1 = Math.min(g.h - 1, r0 + 1), ty = fy - r0;
    for (let x = 0; x < W; x++) {
      const fx = Math.max(0, Math.min(g.w - 1, (x + .5) * g.w / W - .5)), c0 = Math.floor(fx), c1 = Math.min(g.w - 1, c0 + 1), tx = fx - c0;
      const ii = [r0 * g.w + c0, r0 * g.w + c1, r1 * g.w + c0, r1 * g.w + c1], pp = [(1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty];
      let buono = true;
      for (let k = 0; k < nc; k++) { let a = 0, p = 0; for (let q = 0; q < 4; q++) { const z = canali[k][ii[q]]; if (!isNaN(z)) { a += z * pp[q]; p += pp[q]; } } if (p < .5) { buono = false; break; } v[k] = a / p; }
      if (!buono) continue;
      const q = tinta(v), o = (y * W + x) * 4; im.data[o] = q[0]; im.data[o + 1] = q[1]; im.data[o + 2] = q[2]; im.data[o + 3] = 255;
    }
  }
  cx.putImageData(im, 0, 0);
  cx.globalCompositeOperation = 'destination-in'; cx.beginPath();
  anelliMerc(campo.geom).forEach(r => { r.forEach(([x, y], i) => cx[i ? 'lineTo' : 'moveTo']((x - g.x0) / (g.w * g.p) * W, (g.y1 - y) / (g.h * g.p) * H)); cx.closePath(); });
  cx.fill('evenodd');
  const ll = (x, y) => [(2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) / RAD, x / R / RAD];
  return { tela: cv, angoli: [ll(g.x0, g.y1 - g.h * g.p), ll(g.x0 + g.w * g.p, g.y1)] };
}
/** Disegna una griglia di valori con una scala di colori fra `da` e `a` (serve anche a chi calcola altre mappe del campo). */
export function disegnaValori(campo, g, val, { da, a, colori }) {
  const tav = Array.from({ length: 256 }, (_, i) => colore(colori, i / 255));
  return dipingi(campo, g, [sfuma(val, g.w, g.h)], ([v]) => tav[Math.max(0, Math.min(255, Math.round((v - da) / (a - da) * 255)))]);
}
export const disegnaCoperto = (campo, g, val) => dipingi(campo, g, [sfuma(val, g.w, g.h)], ([v]) => COPERTO[v < .25 ? 0 : v < .45 ? 1 : 2]);
/** Zone del campo: cl = una lettera per punto (vedi zone.js; '.' = niente), colori = { lettera: [r, g, b] }. Ogni punto prende la zona che pesa di più. */
export function disegnaZone(campo, g, cl, colori) {
  const k = Object.keys(colori);
  return dipingi(campo, g, k.map(c => Float32Array.from(cl, x => x === '.' ? NaN : x === c ? 1 : 0)), v => { let m = 0; for (let i = 1; i < v.length; i++) if (v[i] > v[m]) m = i; return colori[k[m]]; });
}
export function disegnaFoto(campo, d) {
  const luce = b => { const o = new Float32Array(d.bande[b].length); for (let i = 0; i < o.length; i++) o[i] = d.bande.MASC[i] ? 255 * Math.pow(Math.max(0, Math.min(1, (d.bande[b][i] - d.off) / 2600)), .7) : NaN; return o; };
  return dipingi(campo, d.g, ['B04', 'B03', 'B02'].map(luce), v => v);
}
