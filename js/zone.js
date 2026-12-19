// Zone sempre deboli di un campo (1.97.0, chiesto da Marco il 19/12/2026): dalle immagini serene di aprile-settembre dal 2017 si guarda dove il
// campo rende meno degli altri suoi punti, anno dopo anno. Ogni data si confronta solo con se stessa (la coltura e la stagione non contano),
// poi si fa la media fra gli anni e si guarda se il segno è sempre quello. Nessun DOM: il disegno è in ndvimappa.js, le bande in ndvi.js.
import { scene, valoriCampo, indice, riassunto } from './ndvi.js';
import { isoOf } from './util.js';

export const BORDO = 15;          // metri lasciati fuori lungo il confine: quadretti di 10 m a cavallo del confine, alberi, fossi, testate
export const HA_MIN = .5;         // ettari che devono restare tolto il bordo
export const ANNI_MIN = 4;
const PRIMO = 2017, DATE = 3, LETTURE = 8;   // date buone per anno, letture al massimo per anno
const VERDE = .5, DISUGUALE = .17;   // NDVI minimo della data; oltre questo scarto il campo quel giorno era mezzo nudo e mezzo verde (due colture, taglio a metà)
const HA_MACCHIA = .05;           // macchie più piccole: rumore
export const CLASSI = { d: 'sempre debole', m: 'nella media', f: 'sempre forte', v: 'variabile' };

/** Impronta del confine: cambiato il confine, i risultati salvati non valgono più. */
export function improntaGeom(geom) { const s = JSON.stringify(geom && geom.coordinates || null); let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
const R = 6378137;
/** Lato di un punto della griglia in metri veri. */
export const metriPunto = g => g.p / Math.cosh((g.y1 - g.h * g.p / 2) / R);

/** Distanza di ogni punto dal bordo del campo, in metri veri (0 fuori). Sulla griglia, non sui lati: fra due particelle unite non c'è bordo. */
export function distanze(g, dentro) {
  const { w, h } = g, m = metriPunto(g), D = new Float32Array(w * h); dentro.forEach(i => { D[i] = 1e6; });
  const giu = (i, j, q) => { if (D[j] + q < D[i]) D[i] = D[j] + q; }, s = m * Math.SQRT2;
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const i = r * w + c; if (!D[i]) continue; if (!r || !c || r === h - 1 || c === w - 1) { D[i] = m; continue; } giu(i, i - 1, m); giu(i, i - w, m); giu(i, i - w - 1, s); giu(i, i - w + 1, s); }
  for (let r = h - 2; r > 0; r--) for (let c = w - 2; c > 0; c--) { const i = r * w + c; if (!D[i]) continue; giu(i, i + 1, m); giu(i, i + w, m); giu(i, i + w + 1, s); giu(i, i + w - 1, s); }
  return D;
}
/** Punti del campo il cui centro è lontano dal bordo più di `metri` (la distanza conta il punto intero, il centro è mezzo punto prima). */
export const interni = (g, dentro, metri = BORDO) => { const D = distanze(g, dentro), q = metri + metriPunto(g) / 2; return dentro.filter(i => D[i] > q); };
export const haPunti = (g, n) => n * metriPunto(g) ** 2 / 1e4;

/** Macchie di punti vicini (anche in diagonale) fra quelli dove `si(i)`: [[i, …], …], prima la più grande. */
export function macchie(g, punti, si) {
  const resta = new Set(punti.filter(si)), out = [];
  for (const p of punti) {
    if (!resta.delete(p)) continue; const q = [p];
    for (let k = 0; k < q.length; k++) { const r = q[k] / g.w | 0, c = q[k] % g.w; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const j = (r + a) * g.w + c + b; if (c + b >= 0 && c + b < g.w && resta.delete(j)) q.push(j); } }
    out.push(q);
  }
  return out.sort((a, b) => b.length - a.length);
}

/** Neve sul campo (classe 11 della maschera): quota 0-1. */
export const neve = d => d && d.bande && d.dentro.length ? d.dentro.filter(i => d.bande.SCL[i] === 11).length / d.dentro.length : 0;

/** Una data pronta per le zone: scarti normalizzati sul campo stesso, o il motivo per cui non si usa. punti = quelli interni. */
export function normalizza(val, punti) {
  const r = riassunto(val, punti); if (!r) return { perche: 'nuvole' };
  if (r.media < VERDE) return { perche: 'nudo' }; if (r.sd > DISUGUALE) return { perche: 'diviso' };
  const s = Math.max(.03, r.sd), z = new Float32Array(punti.length), rel = new Float32Array(punti.length);   // sotto 0,03 sono differenze che il satellite non distingue
  punti.forEach((p, i) => { const v = val[p]; z[i] = isNaN(v) ? NaN : Math.max(-2.5, Math.min(2.5, (v - r.media) / s)); rel[i] = v / r.media - 1; });
  return { z, rel };
}
/** anni: [{ a, date: [{ z, rel }] }] (solo anni con date buone) → classe di ogni punto interno, ettari e punti per le analisi. */
export function classifica(g, punti, anni) {
  const n = punti.length, M = new Float32Array(n), cl = new Array(g.w * g.h).fill('.'), rel = new Float32Array(n);
  const A = anni.map(y => { const o = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0, k = 0; for (const d of y.date) if (!isNaN(d.z[i])) { s += d.z[i]; k++; } o[i] = k ? s / k : NaN; } return o; });
  for (let i = 0; i < n; i++) {
    let s = 0, k = 0, giu = 0, su = 0, molto = 0, moltoSu = 0;
    for (const o of A) { const z = o[i]; if (isNaN(z)) continue; s += z; k++; if (z < -.2) giu++; if (z > .2) su++; if (z < -.5) molto++; if (z > .5) moltoSu++; }
    M[i] = k ? s / k : 0;
    let t = 0, u = 0; for (const y of anni) for (const d of y.date) if (!isNaN(d.rel[i])) { t += d.rel[i]; u++; } rel[i] = u ? t / u : 0;
    cl[punti[i]] = !k ? 'm' : M[i] <= -.5 && giu >= .7 * k ? 'd' : M[i] >= .5 && su >= .7 * k ? 'f' : molto >= .3 * k && moltoSu >= .3 * k ? 'v' : 'm';
  }
  const ha = {}, scarto = {}, dove = {}, D = distanze(g, punti);
  for (const k of ['d', 'f', 'v']) {
    const mm = macchie(g, punti, i => cl[i] === k), buone = mm.filter(x => haPunti(g, x.length) >= HA_MACCHIA); mm.filter(x => !buone.includes(x)).forEach(x => x.forEach(i => { cl[i] = 'm'; }));
    if (!buone.length || k === 'v') continue;
    // punto dove prelevare il terreno: il più interno della macchia più grande
    const qui = new Set(buone[0]), dm = distanze(g, buone[0]); let p = buone[0][0]; for (const i of qui) if (dm[i] > dm[p] || (dm[i] === dm[p] && D[i] > D[p])) p = i; dove[k] = lonLat(g, p);
  }
  for (const k of 'dmfv') { let q = 0, s = 0; punti.forEach((p, i) => { if (cl[p] === k) { q++; s += rel[i]; } }); ha[k] = +haPunti(g, q).toFixed(2); scarto[k] = q ? Math.round(s / q * 100) : 0; }
  return { cl: cl.join(''), ha, scarto, dove };
}
const lonLat = (g, i) => { const x = g.x0 + (i % g.w + .5) * g.p, y = g.y1 - ((i / g.w | 0) + .5) * g.p; return [+(x / R * 180 / Math.PI).toFixed(6), +((2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180 / Math.PI).toFixed(6)]; };

/** Griglia di classi in poco spazio: 'mmmdd' → '3m2d'. */
export const stringi = s => s.replace(/(.)\1*/g, x => x.length + x[0]);
export const allarga = s => s.replace(/(\d+)(\D)/g, (_, n, c) => c.repeat(+n));

/** Date da provare in un anno: una per mese, prima i mesi con più piante, poi una seconda per mese. list = elenco di `scene`. */
export function scegliDate(list) {
  const mesi = ['06', '05', '07', '04', '08', '09'].map(m => list.filter(x => x.data.slice(5, 7) === m).sort((a, b) => a.nuvole - b.nuvole || b.data.localeCompare(a.data)));
  return [0, 1, 2].flatMap(i => mesi.map(m => m[i]).filter(Boolean)).slice(0, LETTURE);
}
export const troppoPiccolo = ha => `Campo troppo piccolo o stretto: tolti ${BORDO} metri lungo i bordi restano ${ha.toLocaleString('it-IT', { maximumFractionDigits: 2 })} ettari, e il satellite vede quadretti di 10 metri. Ne servono almeno mezzo.`;

/**
 * Scarica le immagini e calcola le zone. avanza(fatti, tutti) a ogni anno finito; serve() falso = interrompi (dà null).
 * Dà { f, quando, w, h, cl, ha, scarto, dove, anni: [[anno, quante date]], divise, ultimo } oppure { f, quando, no: 'motivo' }.
 */
export async function calcolaZone(campo, { avanza = () => {}, serve = () => true, oggi = isoOf(new Date()) } = {}) {
  const fine = +oggi.slice(0, 4), anni = [], tutti = fine - PRIMO + 1, base = { f: improntaGeom(campo.geom), quando: oggi }; let fatti = 0, g = null, punti = null, divise = 0, errore = null, persi = 0, piccolo = null;
  const unAnno = async a => {
    const list = await scene([campo.geom], { dal: a + '-04-01', al: a + '-09-20', maxCloud: 25, tieni: false }), prove = scegliDate(list), date = [];
    for (let i = 0; i < prove.length && date.length < DATE && serve() && piccolo === null; i += 2) {
      const dd = await Promise.all(prove.slice(i, i + 2).map(s => valoriCampo(campo, s, serve)));
      for (const d of dd) {
        if (!d || d.copre < .95) continue;
        if (!punti) { g = d.g; punti = interni(g, d.dentro); if (haPunti(g, punti.length) < HA_MIN) { piccolo = haPunti(g, punti.length); return; } }
        if (d.nuvole > .03 || neve(d) > .02) continue;
        const r = indice(d, 'ndvi'), x = r && normalizza(r.val, punti); if (!x) continue;
        if (x.perche === 'diviso') divise++; if (x.z) date.push(x);
      }
    }
    if (date.length) anni.push({ a, date: date.slice(0, DATE) });
  };
  const coda = Array.from({ length: tutti }, (_, i) => fine - i);
  await Promise.all([0, 1, 2].map(async () => {   // tre anni alla volta
    while (coda.length && serve() && piccolo === null) { const a = coda.shift(); try { await unAnno(a); } catch (e) { errore = e; persi++; } avanza(++fatti, tutti); }
  }));
  if (!serve()) return null;
  if (piccolo !== null) return { ...base, no: troppoPiccolo(piccolo) };
  if (persi > 2 || (errore && anni.length < ANNI_MIN)) throw errore;   // con la rete che va e viene non si salva un risultato a metà
  if (anni.length < ANNI_MIN) return { ...base, no: `Ci sono solo ${anni.length} anni con immagini buone (campo verde, senza nuvole): ne servono almeno ${ANNI_MIN}.` };
  anni.sort((x, y) => x.a - y.a);
  const r = classifica(g, punti, anni);
  return { ...base, w: g.w, h: g.h, cl: stringi(r.cl), ha: r.ha, scarto: r.scarto, dove: r.dove, anni: anni.map(y => [y.a, y.date.length]), divise };
}
