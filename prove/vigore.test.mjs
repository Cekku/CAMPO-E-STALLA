// Prove del calo del vigore (js/calo.js, js/auto-vigore.js) e delle zone sempre deboli (js/zone.js): campi e immagini INVENTATI, satellite finto.
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
const U = p => new URL('../js/' + p, import.meta.url).href;
// l'orologio delle prove è fermo a novembre (riposo): qui si sposta al 20 giugno 2026 e poi avanti a mano
const Base = Date; let adesso = Base.parse('2026-06-20T10:00:00Z');
globalThis.Date = class extends Base { constructor(...a) { if (a.length) super(...a); else super(adesso); } static now() { return adesso; } };
const oggiE = d => { adesso = Base.parse(d + 'T10:00:00Z'); };
const { S, COLS } = await import(U('state.js'));
const store = await import(U('store.js')), N = await import(U('ndvi.js')), Z = await import(U('zone.js')), C = await import(U('calo.js')), A = await import(U('automazioni.js'));
await import(U('auto-vigore.js'));
const azzera = () => { for (const c of COLS) S[c] = []; };
const q = (x0, y0, x1, y1) => ({ type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] });
const campo = (id, i, coltura = 'Mais trinciato', altro = {}) => ({ id, nome: 'Campo ' + id, geom: q(13.3 + i * .01, 46.1, 13.303 + i * .01, 46.102), colture: coltura ? [{ anno: 2026, coltura }] : [], ...altro });

sezione('1. Calo nella serie');
const serie = (...v) => v.map(([d, m, b = m - .1]) => ({ d: '2026-' + d, m, b }));
const netto = serie(['06-01', .84], ['06-06', .85], ['06-11', .6], ['06-16', .58]);
const k1 = C.caloDi(netto);
t('calo brusco confermato da due date', k1 && k1.dal === '2026-06-06' && k1.primo === '2026-06-11' && k1.al === '2026-06-16' && k1.v0 === .85 && !k1.zona, k1);
t('una data bassa sola non basta', C.caloDi(netto.slice(0, 3)) === null);
t('due date basse a un giorno di distanza: può essere una velatura', C.caloDi(serie(['06-01', .84], ['06-06', .85], ['06-11', .6], ['06-12', .58])) === null);
t('calo lento: la coltura che matura', C.caloDi(serie(['05-20', .85], ['05-30', .78], ['06-06', .71], ['06-13', .64], ['06-20', .57])) === null);
t('sta già ricrescendo', C.caloDi(serie(['06-01', .85], ['06-06', .5], ['06-11', .6])) === null);
t('partiva da terreno quasi nudo', C.caloDi(serie(['06-01', .4], ['06-06', .2], ['06-11', .2])) === null);
t('date troppo lontane (un mese senza immagini)', C.caloDi(serie(['05-01', .85], ['06-06', .6], ['06-11', .58])) === null);
t('medica: cinque giorni dopo il calo si aspetta, dopo quindici si dice', C.caloDi(netto, true) === null && !!C.caloDi(serie(['06-01', .85], ['06-06', .5], ['06-14', .5], ['06-22', .5]), true));
const kz = C.caloDi(serie(['06-06', .85, .8], ['06-11', .8, .5], ['06-16', .79, .48]));
t('solo il quinto più debole è sceso: una zona', kz && kz.zona && kz.v0 === .8 && kz.v1 === .48, kz);
t('ordine delle date indifferente', JSON.stringify(C.caloDi([...netto].reverse())) === JSON.stringify(k1));

sezione('2. Stagione');
const m = (coltura, d, secondo) => C.matura({ coltura, secondo }, d);
t('inverno, campo senza coltura', C.inRiposo('2026-12-19') && C.inRiposo('2026-02-28') && !C.inRiposo('2026-03-01') && m('Erba medica', '2026-01-10') && C.matura(null, '2026-06-10'));
t('frumento da metà maggio, mais da agosto', !m('Frumento tenero', '2026-05-10') && m('Frumento tenero', '2026-05-15') && !m('Mais da granella', '2026-08-09') && m('Mais da granella', '2026-08-10'));
t('granturco è mais, medica mai', !m('Granturco', '2026-07-01') && !m('Erba medica', '2026-09-10'));
t('secondo raccolto: 25 giorni dopo', !m('Soia', '2026-09-10', true) && m('Soia', '2026-09-10'));

sezione('3. Lavori registrati');
azzera(); const c1 = campo('a', 0), sp = () => C.spiegato(c1, '2026-06-06', '2026-06-16'), op = o => { S.operazioni = [{ id: 'o', campoId: 'a', data: '2026-06-09', stato: 'Completata', ...o }]; return sp(); };
t('niente registrato: niente spiegazione', !sp());
t('raccolta, sfalcio, lavorazione, semina e diserbo', ['Raccolta', 'Sfalcio', 'Lavorazione terreno', 'Semina', 'Diserbo'].every(tipo => op({ tipo })));
t('di un altro campo, dopo, o molto prima: no', !op({ tipo: 'Raccolta', campoId: 'b' }) && !op({ tipo: 'Raccolta', data: '2026-06-17' }) && !op({ tipo: 'Raccolta', data: '2026-05-20' }));
t('diserbo di tre settimane prima sì, lavorazione no', op({ tipo: 'Diserbo', data: '2026-05-16' }) && !op({ tipo: 'Lavorazione terreno', data: '2026-05-16' }));
t('lavoro su più giorni finito dentro', op({ tipo: 'Lavorazione terreno', data: '2026-05-20', dataFine: '2026-06-07' }));
t('irrigazione no, liquame sì, trinciatura scritta in Altro sì', !op({ tipo: 'Irrigazione' }) && op({ tipo: 'Concimazione', sottotipo: 'Liquame' }) && op({ tipo: 'Altro', sottotipo: 'Trinciatura stocchi' }));
S.operazioni = []; S.carichi = [{ id: 'k', campoId: 'a', data: '2026-06-08' }]; t('una pesata del raccolto', sp()); S.carichi = [];
t('cambio di coltura fra le due date', C.spiegato({ ...c1, colture: [{ anno: 2026, coltura: 'Orzo', secondo: { coltura: 'Soia', semina: '2026-06-25' } }] }, '2026-06-20', '2026-06-30'));

sezione('4. Confronto con i campi della stessa coltura');
const tre = [campo('a', 0), campo('b', 1), campo('c', 2)], M = (...x) => new Map(tre.map((c, i) => [c.id, x[i]]));
const fermo = serie(['06-06', .84], ['06-11', .85], ['06-16', .86]);
t('scende solo uno', C.cali(tre, M(netto, fermo, fermo)).map(x => x.campo.id).join() === 'a');
t('scendono tutti: è la stagione', C.cali(tre, M(netto, netto, netto)).length === 0);
S.operazioni = ['b', 'c'].map(id => ({ id, campoId: id, tipo: 'Raccolta', data: '2026-06-09' }));
t('gli altri sono stati raccolti: non fanno testo', C.cali(tre, M(netto, netto, netto)).map(x => x.campo.id).join() === 'a'); S.operazioni = [];
const prim = serie(['03-25', .7], ['04-04', .72], ['04-12', .3], ['04-18', .22]), cp = (altro, s = prim, col = 'Mais trinciato') => C.cali([{ ...campo('a', 0), colture: [{ anno: 2026, coltura: col, ...altro }] }], M(s)).length;
t('in aprile, prima del mais, il verde è di un\'altra coltura', cp({}) === 0 && cp({ semina: '2026-05-10' }) === 0 && cp({ semina: '2026-03-10' }) === 1);
t('frumento in aprile si guarda', cp({}, prim, 'Frumento tenero') === 1);
t('coltura che non è in elenco: niente avvisi; pascolo come i prati', ['Favino', 'Riposo', 'Vite', 'Patata'].every(x => cp({}, netto, x) === 0) && cp({}, netto, 'Pascolo') === 0);
t('senza coltura scritta niente avvisi', C.cali([campo('a', 0, '')], M(netto)).length === 0);

/* satellite finto: ogni data ha un disegno ndvi(id immagine, colonna 0-1, riga 0-1) e le nuvole */
const IMM = new Map(); let chieste = 0, rete = true, errori = 0; const guaste = new Set();
const npy = (w, h, f) => {
  const t0 = `{'descr': '<u2', 'fortran_order': False, 'shape': (9, ${h}, ${w}), }`.padEnd(117) + '\n', buf = new ArrayBuffer(10 + t0.length + 18 * w * h), dv = new DataView(buf);
  [0x93, 0x4E, 0x55, 0x4D, 0x50, 0x59, 1, 0].forEach((x, i) => dv.setUint8(i, x)); dv.setUint16(8, t0.length, true); [...t0].forEach((x, i) => dv.setUint8(10 + i, x.charCodeAt(0)));
  for (let k = 0; k < 9; k++) for (let i = 0; i < w * h; i++) { const n = f((i % w) / w, (i / w | 0) / h); dv.setUint16(10 + t0.length + (k * w * h + i) * 2, k === 2 ? Math.round(1000 + 2000 * (1 - n)) : k === 4 ? Math.round(1000 + 2000 * (1 + n)) : k === 7 ? (n < -.5 ? 9 : 4) : k === 8 ? 255 : 2000, true); }
  return buf;
};
globalThis.fetch = async (url, o) => {
  if (!rete) throw new Error('senza rete');
  if (String(url).endsWith('/search')) {
    const b = JSON.parse(o.body), [da, a] = b.datetime.split('/').map(x => x.slice(0, 10));
    const features = [...IMM.keys()].filter(d => d >= da && d <= a).map(d => ({ id: d, bbox: [12, 45, 14, 47], properties: { datetime: d + 'T10:00:00Z', 'eo:cloud_cover': 5, 's2:processing_baseline': '05.00' } }));
    return { ok: true, arrayBuffer: async () => new TextEncoder().encode(JSON.stringify({ features })).buffer };
  }
  if (guaste.has(decodeURIComponent(/item=([^&]+)/.exec(url)[1]))) { errori++; return { ok: false }; }
  chieste++; const [, w, h] = /\/(\d+)x(\d+)\.npy/.exec(url), id = decodeURIComponent(/item=([^&]+)/.exec(url)[1]), x0 = +/bbox\/([\d.]+)/.exec(url)[1];
  const i = Math.round((x0 / 6378137 * 180 / Math.PI - 13.3) / .01);   // quale dei campi
  return { ok: true, arrayBuffer: async () => npy(+w, +h, (c, r) => IMM.get(id)(i, c, r)) };
};

sezione('5. Giro del Centro automatico');
azzera(); S.campi = [campo('a', 0), campo('b', 1), campo('c', 2)]; localStorage.clear();
for (const [d, v] of [['2026-06-01', .84], ['2026-06-06', .85]]) IMM.set(d, () => v);
for (const d of ['2026-06-11', '2026-06-16']) IMM.set(d, (i, c) => i === 0 && c > .5 ? .5 : .85);   // metà est del primo campo
const giro = motivo => A.avvia('vigore-calo', motivo); await giro('ogni30');
let D = A.dubbi();
t('un avviso solo, sul campo giusto', D.length === 1 && D[0].id === 'calo:a:2026-06-06', D.map(x => x.testo));
t('il testo dice campo, coltura, zona, date e valori', /Campo a \(Mais trinciato\).*parte del campo.*verso est.*06\/06\/26.*16\/06\/26/.test(D[0].testo), D[0].testo);
t('niente righe nel diario', !S.config.some(x => x.tipo === 'diario'));
const primo = chieste; await giro('ogni30'); t('lo stesso giorno non scarica più niente', chieste === primo && S.satellite.some(x => x.id === 'giro' && x.giorno === '2026-06-20'));
oggiE('2026-06-21'); await giro('ogni30'); t('il giorno dopo senza immagini nuove non scarica niente e non ripete l\'avviso', chieste === primo && A.dubbi().length === 1);
oggiE('2026-06-22'); IMM.set('2026-06-21', (i, c) => i === 0 && c > .5 ? .5 : .85); localStorage.clear(); await giro('ogni30');
t('immagine nuova: una lettura per campo, stesso avviso', chieste === primo + 3 && A.dubbi().length === 1 && A.dubbi()[0].id === 'calo:a:2026-06-06', chieste - primo);
S.operazioni = [{ id: 's', campoId: 'a', tipo: 'Raccolta', data: '2026-06-10' }]; t('registrata la raccolta, l\'avviso sparisce', A.dubbi().length === 0); S.operazioni = [];
await A.scarta('calo:a:2026-06-06'); oggiE('2026-06-27'); IMM.set('2026-06-26', (i, c) => i === 0 && c > .5 ? .48 : .85); localStorage.clear(); await giro('ogni30'); t('scartato: non torna', A.dubbi().length === 0);
S.config = []; t('dopo 30 giorni si toglie da solo', A.dubbi().length === 1 && (oggiE('2026-07-17'), S.campi = [...S.campi], A.dubbi().length === 0));

azzera(); S.campi = [campo('n', 0)]; localStorage.clear(); IMM.clear(); oggiE('2026-06-20'); rete = false; await giro('ogni30');
t('senza rete: nessun errore, e la giornata non è segnata come fatta', S.satellite.length === 0 && !A.STATO.esiti['vigore-calo'].errore, A.STATO.esiti['vigore-calo']); rete = true;
for (const [d, v] of [['2026-06-01', .84], ['2026-06-06', -.9], ['2026-06-11', -.9], ['2026-06-16', .84]]) IMM.set(d, () => v); localStorage.clear(); await giro('ogni30');
t('le date sotto le nuvole non entrano nella serie', S.satellite.find(x => x.id === 'vg-n').serie.map(x => x.d).join() === '2026-06-01,2026-06-16');
S.campi = [campo('z', 1)]; oggiE('2026-06-21'); await giro('ogni30'); t('campo eliminato: via i suoi conti', !S.satellite.some(x => x.id === 'vg-n') && S.satellite.some(x => x.id === 'vg-z'));
// una sola immagine guasta: gli altri dati contano lo stesso e la giornata si chiude
azzera(); S.campi = [campo('g', 0), campo('h', 1)]; localStorage.clear(); IMM.clear(); oggiE('2026-06-20');
for (const [d, v] of [['2026-06-01', .85], ['2026-06-06', .85], ['2026-06-11', .5], ['2026-06-16', .5], ['2026-06-19', .5]]) IMM.set(d, i => i === 0 ? v : .85);
guaste.add('2026-06-19'); await giro('ogni30');
t('un\'immagine guasta non ferma gli avvisi', A.dubbi().map(x => x.id).join() === 'calo:g:2026-06-06' && S.satellite.some(x => x.id === 'giro'), A.dubbi());
t('se è recente si riprova', S.satellite.find(x => x.id === 'vg-g').u === '2026-06-18');
oggiE('2026-06-23'); IMM.set('2026-06-22', i => i === 0 ? .5 : .85); localStorage.clear(); await giro('ogni30'); t('dopo due giorni si lascia perdere', S.satellite.find(x => x.id === 'vg-g').u === '2026-06-22');
oggiE('2026-06-27'); IMM.set('2026-06-26', () => .85); guaste.add('2026-06-26'); localStorage.clear(); await giro('ogni30'); await giro('ogni30'); const er2 = errori; await giro('ogni30');
t('solo immagini guaste: due tentativi, poi basta per oggi', errori === er2 && S.satellite.find(x => x.id === 'giro').giorno === '2026-06-27' && !A.STATO.esiti['vigore-calo'].errore); guaste.clear();
oggiE('2026-12-19'); const pr = chieste; await giro('pulsante'); t('in inverno è fermo', chieste === pr && /fine febbraio/.test(A.STATO.esiti['vigore-calo'].saltata));

sezione('6. Zone');
const gr = { geom: q(13.3, 46.1, 13.304, 46.103), id: 'zz' }, g = N.grigliaCampo(gr.geom), dentro = N.puntiDentro(g, gr.geom), mp = Z.metriPunto(g);
t('un punto è di 5 metri veri', Math.abs(mp - 5) < .1, mp);
const int = Z.interni(g, dentro), haT = Z.haPunti(g, dentro.length); t('tolti 15 metri lungo il bordo', Math.abs(Z.haPunti(g, int.length) - (308.5 - 30) * (334 - 30) / 1e4) < .5, [Z.haPunti(g, int.length), haT]);
const due = { type: 'MultiPolygon', coordinates: [q(13.3, 46.1, 13.302, 46.103).coordinates, q(13.302, 46.1, 13.304, 46.103).coordinates] };
t('fra due particelle unite non c\'è bordo', Math.abs(Z.interni(g, N.puntiDentro(g, due)).length - int.length) < int.length * .01);
t('griglia in poco spazio e ritorno', Z.stringi('mmmd..f') === '3m1d2.1f' && Z.allarga('3m1d2.1f') === 'mmmd..f');
oggiE('2026-12-19'); IMM.clear(); localStorage.clear();
// ogni anno: livello diverso, sempre più debole a ovest e più forte a est; a nord il segno cambia un anno sì e uno no
for (let a = 2017; a <= 2026; a++) for (const x of ['05-20', '06-20', '07-20']) IMM.set(a + '-' + x, (i, c, r) => .6 + (a % 5) * .04 + (c < .25 ? -.12 : c > .75 ? .1 : r < .3 ? (a % 2 ? .1 : -.1) : 0));
const R = await Z.calcolaZone(gr), cl = Z.allarga(R.cl), al = (c, r) => cl[Math.round(r * g.h) * g.w + Math.round(c * g.w)];
t('debole a ovest, forte a est, variabile a nord, media al centro', al(.15, .6) === 'd' && al(.85, .6) === 'f' && al(.5, .15) === 'v' && al(.5, .7) === 'm', [al(.15, .6), al(.85, .6), al(.5, .15), al(.5, .7)]);
t('gli ettari delle zone fanno il campo senza bordo', Math.abs(R.ha.d + R.ha.m + R.ha.f + R.ha.v - Z.haPunti(g, int.length)) < .05, R.ha);
t('dieci anni usati, niente copie in localStorage', R.anni.length === 10 && !Object.keys(localStorage._d).some(k => k.startsWith('ces.s2c')));
t('punti per le analisi dentro la zona giusta', R.dove.d[0] < 13.301 && R.dove.f[0] > 13.303 && R.dove.d[1] > 46.1 && R.dove.d[1] < 46.103, R.dove);
t('quanto è più debole', R.scarto.d < -10 && R.scarto.f > 8, R.scarto);
for (const k of IMM.keys()) IMM.set(k, (i, c, r) => .8 + Math.sin(c * 40 + r * 30 + +k.slice(3, 4)) * .004);
const un = await Z.calcolaZone({ ...gr, id: 'uniforme' }); t('campo uniforme: nessuna zona inventata', un.ha.d === 0 && un.ha.f === 0 && un.ha.v === 0, un.ha);
for (const k of IMM.keys()) IMM.set(k, (i, c) => c < .5 ? .2 : .9);
const di = await Z.calcolaZone({ ...gr, id: 'diviso' }); t('mezzo nudo e mezzo verde: quelle date si lasciano fuori', /0 anni/.test(di.no), di);
t('campo piccolo: lo dice', /troppo piccolo/.test((await Z.calcolaZone({ id: 'p', geom: q(13.3, 46.1, 13.3006, 46.101) })).no));
rete = false; let er = ''; try { await Z.calcolaZone({ ...gr, id: 'rete' }); } catch (e) { er = e.message; } t('senza rete: errore, niente risultato a metà', /non raggiungibile/.test(er)); rete = true;
t('interrotto: niente risultato', await Z.calcolaZone({ ...gr, id: 'stop' }, { serve: () => false }) === null);
fine('vigore e zone');
