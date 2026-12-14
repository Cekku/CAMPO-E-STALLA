// Taglio del confine di un campo con una o più linee (1.92.0, "Dividi il campo"). Solo geometria: i dati sono in dividi.js,
// il disegno in views/dividi.js. Coordinate GeoJSON [lon, lat]; i conti si fanno in metri attorno al campo.
// Il confine e le linee diventano un'unica rete di punti e lati, spezzata agli incroci: ogni maglia chiusa dentro il campo è
// un pezzo. Così vanno da soli i campi con buchi, quelli in più parti, le forme a L e più linee che si incrociano, e due
// pezzi vicini hanno esattamente gli stessi punti sul taglio (nessuna fessura, la somma delle aree resta quella del campo).
import { areaHa, pointInGeom, bbox } from './geo.js';

const TOL = 0.02;        // m: punti più vicini di così sono lo stesso punto
const PROLUNGA = 30;     // m: una linea che si ferma poco prima del confine si allunga fin lì

const poligoni = g => (!g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
function piano(geom) {
  const b = bbox([geom]), lon0 = (b[0] + b[2]) / 2, lat0 = (b[1] + b[3]) / 2, ky = 111320, kx = ky * Math.cos(lat0 * Math.PI / 180);
  return { m: p => [(p[0] - lon0) * kx, (p[1] - lat0) * ky], g: p => [p[0] / kx + lon0, p[1] / ky + lat0], diag: Math.hypot((b[2] - b[0]) * kx, (b[3] - b[1]) * ky) };
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// posizione (0-1) del punto più vicino a p sul lato a-b, e distanza
function suLato(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return { t, d: Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) };
}
function incrocio(a, b, c, d) {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u, p: [a[0] + t * rx, a[1] + t * ry] } : null;
}
const areaM = (r, P) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = P[r[i]], q = P[r[(i + 1) % r.length]]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

/* ---------- anelli di una rete di lati orientati ---------- */
// lati: [[u, v]] orientati; a ogni punto si prende il lato subito in senso orario rispetto a quello di arrivo: ogni giro è la
// maglia più piccola a sinistra dei suoi lati. Giri antiorari (area > 0) = maglie; orari = bordo esterno di un gruppo di lati.
function giri(lati, P) {
  const via = new Map(); lati.forEach(([u, v]) => { if (!via.has(u)) via.set(u, []); via.get(u).push(v); });
  const ang = (u, v) => Math.atan2(P[v][1] - P[u][1], P[v][0] - P[u][0]);
  via.forEach((l, u) => l.sort((a, b) => ang(u, a) - ang(u, b)));
  const fatti = new Set(), out = [];
  for (const [u0, v0] of lati) {
    if (fatti.has(u0 + '>' + v0)) continue;
    const r = []; let u = u0, v = v0, guard = 0;
    while (!fatti.has(u + '>' + v) && guard++ < 1e6) {
      fatti.add(u + '>' + v); r.push(u);
      const l = via.get(v) || []; if (!l.length) break;
      const ind = ang(v, u); let w = null;
      for (const x of l) if (ang(v, x) < ind - 1e-12) w = x;        // il più grande sotto l'angolo di ritorno…
      if (w === null) w = l[l.length - 1];                             // …altrimenti si riparte dall'ultimo
      u = v; v = w;
    }
    out.push(r);
  }
  return out;
}
const dentroGiro = (p, r, P) => pointInGeom(p, { type: 'Polygon', coordinates: [r.map(i => P[i])] });
// punto appena a sinistra del lato più lungo: sempre dentro la maglia
function puntoInterno(r, P) {
  let k = 0, m = -1; for (let i = 0; i < r.length; i++) { const d = dist(P[r[i]], P[r[(i + 1) % r.length]]); if (d > m) { m = d; k = i; } }
  const a = P[r[k]], b = P[r[(k + 1) % r.length]], e = Math.min(0.005, m / 100);
  return [(a[0] + b[0]) / 2 - (b[1] - a[1]) / m * e, (a[1] + b[1]) / 2 + (b[0] - a[0]) / m * e];
}
// giri orari dentro quelli antiorari: diventano buchi della maglia più piccola che li contiene
function conBuchi(tutti, P) {
  const A = tutti.map(r => ({ r, a: areaM(r, P) })), pos = A.filter(x => x.a > 1e-6).map(x => Object.assign(x, { buchi: [] }));
  A.filter(x => x.a < -1e-6).forEach(n => {
    const miei = new Set(n.r);
    const f = pos.filter(x => x.a > -n.a + 1e-6 && !x.r.every(i => miei.has(i)) && dentroGiro(puntoInterno([...n.r].reverse(), P), x.r, P)).sort((a, b) => a.a - b.a)[0];
    if (f) f.buchi.push(n.r);
  });
  return pos;
}

/* ---------- taglio ---------- */
const anello = (r, N) => { const c = r.map(i => N.ll[i].slice()); c.push(c[0].slice()); return c; };
const geomDi = (x, N) => ({ type: 'Polygon', coordinates: [anello(x.r, N), ...x.buchi.map(b => anello(b, N))] });

/** Pezzi in cui le linee dividono il confine. linee: [[[lon, lat], …]].
 *  → { pezzi: [{ geom, ha, giri }], usate: [true/false per linea], rete } — una linea non usata non attraversa il campo. */
export function taglia(geom, linee = []) {
  const T = piano(geom), N = { m: [], ll: [], cella: new Map() };
  const nodo = (p, ll) => {
    const x = Math.round(p[0] / TOL), y = Math.round(p[1] / TOL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of N.cella.get((x + i) + ',' + (y + j)) || []) if (dist(N.m[k], p) <= TOL) return k;
    const k = N.m.length; N.m.push(p); N.ll.push(ll || T.g(p)); const c = x + ',' + y; if (!N.cella.has(c)) N.cella.set(c, []); N.cella.get(c).push(k); return k;
  };
  const inM = { type: 'MultiPolygon', coordinates: poligoni(geom).map(p => p.map(r => r.map(T.m))) };
  const lati = [];   // { a, b (metri), l: indice della linea o -1, punti: [{ t, k }] }
  const lato = (a, b, la, lb, l) => { if (dist(a, b) <= TOL) return; const ka = nodo(a, la), kb = nodo(b, lb); if (ka !== kb) lati.push({ a, b, l, punti: [{ t: 0, k: ka }, { t: 1, k: kb }] }); };
  // punti attaccati al precedente (confini ricalcati a mano, 1-2 cm) tolti prima: altrimenti l'anello resterebbe aperto
  const pulito = r => { const o = []; r.forEach(p => { if (!o.length || dist(T.m(p), T.m(o[o.length - 1])) > 2 * TOL) o.push(p); }); while (o.length > 1 && dist(T.m(o[0]), T.m(o[o.length - 1])) <= 2 * TOL) o.pop(); return o.length > 2 ? [...o, o[0]] : []; };
  poligoni(geom).forEach(p => p.map(pulito).forEach(r => { for (let i = 0; i < r.length - 1; i++) lato(T.m(r[i]), T.m(r[i + 1]), r[i].slice(0, 2), r[i + 1].slice(0, 2), -1); }));
  const bordo = lati.slice();
  const vicino = p => bordo.some(s => suLato(p, s.a, s.b).d <= TOL);
  const LM = linee.map(l => l.map(T.m).filter((p, i, a) => !i || dist(p, a[i - 1]) > TOL));
  // un capo della linea che resta dentro si allunga fino al confine o a un'altra linea, se è vicino
  LM.forEach((l, n) => {
    if (l.length < 2) return;
    [[0, 1], [l.length - 1, l.length - 2]].forEach(([i, j]) => {
      const p = l[i], q = l[j]; if (!pointInGeom(p, inM) || vicino(p)) return;
      const d = dist(p, q), e = [p[0] + (p[0] - q[0]) / d * PROLUNGA, p[1] + (p[1] - q[1]) / d * PROLUNGA]; let best = null;
      const prova = (a, b) => { const x = incrocio(p, e, a, b); if (x && (!best || x.t < best.t)) best = x; };
      bordo.forEach(s => prova(s.a, s.b));
      LM.forEach((m, k) => { if (k !== n) for (let z = 0; z < m.length - 1; z++) { if (suLato(p, m[z], m[z + 1]).d <= TOL) best = { t: 0, p }; else prova(m[z], m[z + 1]); } });
      if (best) l[i] = best.p;
    });
  });
  LM.forEach((l, n) => { for (let i = 0; i < l.length - 1; i++) lato(l[i], l[i + 1], null, null, n); });
  // punti di incrocio su ogni lato (il confine si incrocia solo con le linee)
  for (let i = 0; i < lati.length; i++) for (let j = Math.max(i + 1, bordo.length); j < lati.length; j++) {
    const s = lati[i], q = lati[j];
    if (Math.max(s.a[0], s.b[0]) + TOL < Math.min(q.a[0], q.b[0]) || Math.max(q.a[0], q.b[0]) + TOL < Math.min(s.a[0], s.b[0]) || Math.max(s.a[1], s.b[1]) + TOL < Math.min(q.a[1], q.b[1]) || Math.max(q.a[1], q.b[1]) + TOL < Math.min(s.a[1], s.b[1])) continue;
    let tocca = false;
    [[q, s], [s, q]].forEach(([x, y]) => [0, 1].forEach(e => { const p = e ? x.b : x.a, r = suLato(p, y.a, y.b); if (r.d <= TOL) { y.punti.push({ t: r.t, k: x.punti[e].k }); tocca = true; } }));
    const x = incrocio(s.a, s.b, q.a, q.b);
    if (x && !(tocca && [s.a, s.b, q.a, q.b].some(p => dist(p, x.p) <= 2 * TOL))) { const k = nodo(x.p); s.punti.push({ t: x.t, k }); q.punti.push({ t: x.u, k }); }
  }
  const archi = new Map();   // "u,v" con u < v → { u, v, l }
  lati.forEach(s => {
    const pp = s.punti.sort((a, b) => a.t - b.t);
    for (let i = 0; i < pp.length - 1; i++) {
      const u = Math.min(pp[i].k, pp[i + 1].k), v = Math.max(pp[i].k, pp[i + 1].k); if (u === v || archi.has(u + ',' + v)) continue;
      if (s.l >= 0) { const c = [(N.m[u][0] + N.m[v][0]) / 2, (N.m[u][1] + N.m[v][1]) / 2]; if (vicino(c) || !pointInGeom(c, inM)) continue; }
      archi.set(u + ',' + v, { u, v, l: s.l });
    }
  });
  // un tratto di linea con la stessa maglia da tutte e due le parti non divide niente (linea che si ferma dentro, linea da un buco al bordo)
  let tutti;
  for (;;) {
    tutti = giri([...archi.values()].flatMap(a => [[a.u, a.v], [a.v, a.u]]), N.m);
    const di = new Map(); tutti.forEach((r, i) => r.forEach((u, k) => di.set(u + '>' + r[(k + 1) % r.length], i)));
    const via = [...archi.entries()].filter(([, a]) => a.l >= 0 && di.get(a.u + '>' + a.v) === di.get(a.v + '>' + a.u));
    if (!via.length) break; via.forEach(([k]) => archi.delete(k));
  }
  const usate = linee.map((_, n) => [...archi.values()].some(a => a.l === n));
  const pezzi = conBuchi(tutti, N.m).filter(x => pointInGeom(puntoInterno(x.r, N.m), inM)).map(x => { const g = geomDi(x, N); return { geom: g, ha: areaHa(g), giri: [x.r, ...x.buchi] }; });
  // confine rotto (si incrocia da solo): se i pezzi non fanno il campo la divisione non si propone
  const tot = areaHa(geom), intero = Math.abs(pezzi.reduce((t, p) => t + p.ha, 0) - tot) <= Math.max(.0005, tot * .002);
  return { pezzi, usate: intero ? usate : usate.map(() => false), rete: N, intero };
}

/** Più pezzi dello stesso taglio riuniti in un confine solo: i lati in comune spariscono. */
export function riunisci(pezzi, rete) {
  if (pezzi.length === 1) return pezzi[0].geom;
  const lati = new Map();
  pezzi.forEach(p => p.giri.forEach(r => r.forEach((u, i) => { const v = r[(i + 1) % r.length]; if (lati.has(v + '>' + u)) lati.delete(v + '>' + u); else lati.set(u + '>' + v, [u, v]); })));
  const pp = conBuchi(giri([...lati.values()], rete.m), rete.m).map(x => geomDi(x, rete).coordinates);
  return pp.length === 1 ? { type: 'Polygon', coordinates: pp[0] } : { type: 'MultiPolygon', coordinates: pp };
}
// metri di confine in comune fra due pezzi
function comune(a, b, rete) {
  const s = new Set(); a.giri.forEach(r => r.forEach((u, i) => s.add(u + '>' + r[(i + 1) % r.length])));
  let t = 0; b.giri.forEach(r => r.forEach((u, i) => { const v = r[(i + 1) % r.length]; if (s.has(v + '>' + u)) t += dist(rete.m[u], rete.m[v]); })); return t;
}

/** Da che parte della linea (allungata) sta ogni pezzo: true = sinistra */
function lati2(geom, linea, pezzi) {
  const T = piano(geom), l = linea.map(T.m), D = T.diag * 4 + 100, n = l.length - 1;
  const a = allunga(l[0], l[1], D), b = allunga(l[n], l[n - 1], D), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, q = [-dy / L * D * 2, dx / L * D * 2];
  const sx = { type: 'Polygon', coordinates: [[a, ...l, b, [b[0] + q[0], b[1] + q[1]], [a[0] + q[0], a[1] + q[1]], a]] };
  return (rete) => pezzi.map(p => pointInGeom(puntoInterno(p.giri[0], rete.m), sx));
}
const allunga = (p, q, D) => { const d = dist(p, q) || 1; return [p[0] + (p[0] - q[0]) / d * D, p[1] + (p[1] - q[1]) / d * D]; };

/** Gruppi proposti: con una linea sola due campi (a sinistra e a destra, anche se la forma dà più pezzi), altrimenti uno per pezzo.
 *  Le briciole (sotto 100 m² o l'1% del campo) vanno con il pezzo con cui confinano di più. → [numero del gruppo per pezzo] */
export function gruppiProposti(geom, linee, taglio) {
  const { pezzi, rete, usate } = taglio, attive = linee.filter((_, i) => usate[i]);
  let g = pezzi.map((_, i) => i);
  if (attive.length === 1 && pezzi.length > 2 && poligoni(geom).length === 1) g = lati2(geom, attive[0], pezzi)(rete).map(s => (s ? 0 : 1));
  else {
    const tot = pezzi.reduce((t, p) => t + p.ha, 0), piccolo = p => p.ha < 0.01 || p.ha < tot * 0.01;
    pezzi.forEach((p, i) => {
      if (!piccolo(p)) return; let best = -1, m = 0;
      pezzi.forEach((q, j) => { if (j === i || piccolo(q)) return; const c = comune(p, q, rete); if (c > m) { m = c; best = j; } });
      if (best >= 0) g[i] = g[best];
    });
  }
  return rinumera(g);
}
export const rinumera = g => { const m = new Map(); return g.map(x => { if (!m.has(x)) m.set(x, m.size); return m.get(x); }); };

/** Sposta la linea in parallelo finché il pezzo che sta dalla parte `sinistra` misura `ha` (ettari del confine).
 *  → { linea, taglio, gruppi } con gruppo 0 = la parte chiesta; null se la superficie non si può ottenere. */
export function tagliaPerHa(geom, linea, ha, sinistra = true) {
  const T = piano(geom), l = linea.map(T.m), n = l.length - 1, D = T.diag * 2 + 50, tot = areaHa(geom);
  if (n < 1 || !(ha > 0) || ha >= tot) return null;
  const a = allunga(l[0], l[1], D), b = allunga(l[n], l[n - 1], D), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, v = [-dy / L, dx / L];
  const lunga = [a, ...l.slice(1, n), b];
  const prova = d => {
    const li = lunga.map(p => T.g([p[0] + v[0] * d, p[1] + v[1] * d])), t = taglia(geom, [li]);
    const s = lati2(geom, li, t.pezzi)(t.rete); return { li, t, s, sx: t.pezzi.reduce((x, p, i) => x + (s[i] ? p.ha : 0), 0) };
  };
  // più la linea va a sinistra, più piccola è la parte di sinistra
  const voluta = sinistra ? ha : tot - ha; let lo = -T.diag * 1.5, hi = T.diag * 1.5, r = null;
  for (let i = 0; i < 60; i++) { const d = (lo + hi) / 2; r = prova(d); if (Math.abs(r.sx - voluta) < 2e-6) break; if (r.sx > voluta) lo = d; else hi = d; }
  if (!r || r.t.pezzi.length < 2 || Math.abs(r.sx - voluta) > 5e-4) return null;
  return { linea: r.li, taglio: r.t, gruppi: r.s.map(s => (s === sinistra ? 0 : 1)) };
}
/** Il gruppo 0 sta a sinistra della linea? (per sapere da che parte spostarla quando si scrivono gli ettari) */
export const aSinistra = (geom, linea, taglio, gruppi, g) => { const s = lati2(geom, linea, taglio.pezzi)(taglio.rete); const i = taglio.pezzi.map((p, k) => [p.ha, k]).filter(([, k]) => gruppi[k] === g).sort((a, b) => b[0] - a[0])[0]; return i ? s[i[1]] : true; };
