// Prove dei dati del satellite dentro il confine del campo (js/ndvi.js), dati INVENTATI. Uso: npm test
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
const N = await import(new URL('../js/ndvi.js', import.meta.url).href);
const q = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
const campo = { type: 'Polygon', coordinates: [q(13.3, 46.1, 13.302, 46.101)] };
const vicino = (a, b) => Math.abs(a - b) < 1e-4;

sezione('1. Riquadro');
const g = N.grigliaCampo(campo), [a, b] = N.merc([13.3, 46.101]), [c, d] = N.merc([13.302, 46.1]), n = g.w * g.h;
t('il campo sta tutto nel riquadro', g.x0 < a && g.y1 > b && g.x0 + g.w * g.p > c && g.y1 - g.h * g.p < d, g);
t('un punto ogni 5 m veri circa', Math.abs(g.p * Math.cos(46.1 * Math.PI / 180) - 5) < .05, g.p);
const grande = N.grigliaCampo({ type: 'Polygon', coordinates: [q(13.3, 46.1, 13.4, 46.15)] });
t('un campo enorme non supera i 400 punti per lato', grande.w <= 401 && grande.h <= 401, grande);

sezione('2. Lettura del file');
const npy = (w, h, val) => {
  const t0 = `{'descr': '<u2', 'fortran_order': False, 'shape': (9, ${h}, ${w}), }`.padEnd(117) + '\n', buf = new ArrayBuffer(10 + t0.length + 18 * w * h), dv = new DataView(buf);
  [0x93, 0x4E, 0x55, 0x4D, 0x50, 0x59, 1, 0].forEach((x, i) => dv.setUint8(i, x)); dv.setUint16(8, t0.length, true); [...t0].forEach((x, i) => dv.setUint8(10 + i, x.charCodeAt(0)));
  for (let k = 0; k < 9; k++) for (let i = 0; i < w * h; i++) dv.setUint16(10 + t0.length + (k * w * h + i) * 2, val(k, i), true);
  return buf;
};
const r = N.leggiNpy(npy(2, 3, (k, i) => k * 100 + i), 2, 3);
t('bande e maschera al loro posto', r.B02[1] === 1 && r.SCL[5] === 705 && r.MASC[0] === 800);
const errore = f => { try { f(); return false; } catch (e) { return true; } };
t('misure diverse da quelle chieste: errore', errore(() => N.leggiNpy(npy(2, 3, () => 0), 3, 2)));
t('risposta che non è un file di valori: errore', errore(() => N.leggiNpy(new TextEncoder().encode('{"error":{"code":"ServerError"}}').buffer, 2, 3)));

sezione('3. Indici');
const bande = (x = {}) => Object.fromEntries(['B02', 'B03', 'B04', 'B05', 'B08', 'B8A', 'B11', 'SCL', 'MASC'].map(k => [k, new Uint16Array(n).fill({ B04: 1500, B08: 4000, B8A: 4000, B05: 2000, B11: 2500, B03: 1800, B02: 1400, SCL: 4, MASC: 255, ...x }[k])]));
const D = N.prepara(g, bande(), 1000, campo);
t('NDVI con lo scostamento di 1000 tolto', vicino(N.indice(D, 'ndvi').media, 2500 / 3500), N.indice(D, 'ndvi').media);
t('NDRE, NDMI e acqua', vicino(N.indice(D, 'ndre').media, .5) && vicino(N.indice(D, 'ndmi').media, 1 / 3) && vicino(N.indice(D, 'acqua').media, -2200 / 3800));
t('immagini vecchie senza scostamento', vicino(N.indice(N.prepara(g, bande(), 0, campo), 'ndvi').media, 2500 / 5500));
const fuori = bande(), dentro = new Set(D.dentro); for (let i = 0; i < n; i++) if (!dentro.has(i)) fuori.B08[i] = 1100;
t('i punti fuori dal campo non contano', vicino(N.indice(N.prepara(g, fuori, 1000, campo), 'ndvi').min, 2500 / 3500));
const buco = { type: 'Polygon', coordinates: [campo.coordinates[0], q(13.3008, 46.1003, 13.3012, 46.1007)] };
t('il buco nel campo non conta', N.puntiDentro(g, buco).length < D.dentro.length);
const nuv = bande(); D.dentro.slice(0, D.dentro.length / 2 | 0).forEach(i => { nuv.SCL[i] = 9; nuv.B08[i] = 9000; });
const Nu = N.prepara(g, nuv, 1000, campo);
t('i punti sotto le nuvole non contano e si sa quanti sono', vicino(N.indice(Nu, 'ndvi').media, 2500 / 3500) && Math.abs(Nu.nuvole - .5) < .01, Nu.nuvole);
t('tutto nuvoloso: nessun valore', N.indice(N.prepara(g, bande({ SCL: 8 }), 1000, campo), 'ndvi') === null);
t('immagine che non prende il campo: copre 0', N.prepara(g, bande({ MASC: 0 }), 1000, campo).copre === 0);
t('differenza fra due date', vicino(N.differenza(D, N.prepara(g, bande({ B08: 3000 }), 1000, campo), 'ndvi').media, 2500 / 3500 - 1500 / 2500));
t('differenza con una data nuvolosa: solo i punti buoni in tutte e due', N.differenza(D, Nu, 'ndvi').media === 0);

sezione('4. Date');
const f = (id, giorno, nuvole, base) => ({ id, bbox: [12.4, 45.9, 13.8, 46.9], properties: { datetime: giorno + 'T10:00:00Z', 'eo:cloud_cover': nuvole, 's2:processing_baseline': base } });
const gg = N.perGiorno([f('x', '2021-06-01', 10, '03.00'), f('y', '2026-06-01', 30, '05.13'), f('z', '2026-06-01', 5, '04.00')]);
t('una voce per giorno, prima la più recente e il pezzo meno nuvoloso', gg.length === 2 && gg[0].data === '2026-06-01' && gg[0].pezzi[0].id === 'z' && gg[0].pezzi.length === 2 && gg[0].nuvole === .05);
t('scostamento solo dalla elaborazione 04.00', gg[0].pezzi.every(p => p.off === 1000) && gg[1].pezzi[0].off === 0);

sezione('5. Etichette e colori');
t('etichette dell\'NDVI', N.ndviLabel(.1) === 'suolo nudo o acqua' && N.ndviLabel(.6) === 'buon vigore' && N.ndviLabel(NaN) === '—');
t('estremi della scala delle differenze', N.colore(N.DIFF, -1).join() === '158,27,50' && N.colore(N.DIFF, 2).join() === '11,107,53' && N.colore(N.DIFF, .5).join() === '244,241,234');
fine('dati del satellite');
