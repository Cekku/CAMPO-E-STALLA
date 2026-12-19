// Prove del vigore (NDVI) dentro il confine del campo (js/ndvi.js), dati INVENTATI. Uso: npm test
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
const N = await import(new URL('../js/ndvi.js', import.meta.url).href);
const q = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
const campo = { type: 'Polygon', coordinates: [q(13.3, 46.1, 13.302, 46.101)] };

sezione('1. Riquadro');
const g = N.grigliaCampo(campo), [a, b] = N.merc([13.3, 46.101]), [c, d] = N.merc([13.302, 46.1]);
t('il campo sta tutto nel riquadro', g.x0 < a && g.y1 > b && g.x0 + g.w * g.p > c && g.y1 - g.h * g.p < d, g);
t('un punto ogni 5 m veri circa', Math.abs(g.p * Math.cos(46.1 * Math.PI / 180) - 5) < .05, g.p);
const grande = N.grigliaCampo({ type: 'Polygon', coordinates: [q(13.3, 46.1, 13.4, 46.15)] });
t('un campo enorme non supera i 400 punti per lato', grande.w <= 401 && grande.h <= 401, grande);

sezione('2. Lettura dei valori');
const buf = new ArrayBuffer(4 * 4 + 1), dv = new DataView(buf); [.5, .25, 0, 9].forEach((v, i) => dv.setFloat32(i * 4, v, true)); dv.setUint8(16, 0b11010000);
const v = N.leggiBsq(buf, 2, 2);
t('valori letti', v[0] === .5 && v[1] === .25, [...v]);
t('punto senza dato e valore impossibile diventano vuoti', isNaN(v[2]) && isNaN(v[3]), [...v]);
let err = ''; try { N.leggiBsq(new ArrayBuffer(8), 2, 2); } catch (e) { err = e.message; }
t('risposta troppo corta: errore', !!err);

sezione('3. Media solo dentro il confine');
const buco = { type: 'Polygon', coordinates: [campo.coordinates[0], q(13.3008, 46.1003, 13.3012, 46.1007)] };
const riempi = (geom, dentro, fuori) => { const [[x0, y0], , [x1, y1]] = geom.map(N.merc); return Float32Array.from({ length: g.w * g.h }, (_, i) => { const x = g.x0 + (i % g.w + .5) * g.p, y = g.y1 - (Math.floor(i / g.w) + .5) * g.p; return x > x0 && x < x1 && y > y0 && y < y1 ? dentro : fuori; }); };
let r = N.riassunto(riempi(campo.coordinates[0], .6, -.5), g, campo);
t('i punti fuori dal campo non contano', Math.abs(r.media - .6) < 1e-6 && Math.abs(r.basso - .6) < 1e-6, r);
r = N.riassunto(riempi(buco.coordinates[1], -.5, .6), g, buco);
t('il buco nel campo non conta', Math.abs(r.media - .6) < 1e-6, r);
t('immagine che non copre il campo: nessun dato', N.riassunto(new Float32Array(g.w * g.h).fill(NaN), g, campo) === null);

sezione('4. Colori');
t('estremi della scala', N.coloreNdvi(-1).join() === '156,91,51' && N.coloreNdvi(1).join() === '11,93,42');
t('a metà fra due colori', N.coloreNdvi(.375).join() === '226,216,82', N.coloreNdvi(.375));
fine('vigore NDVI');
