// Prove di "Dividi il campo" (js/taglio.js = confine, js/dividi.js = dati), tutto INVENTATO. Orologio fermo al 25/11/2026.
// La prova più importante: registro, azoto, costi, magazzino, tracciabilità e superfici per annata uguali prima e dopo.
import './avvio.mjs';
import { t, sezione, fine, uguale } from './aiuto.mjs';
const ROOT = new URL('../js', import.meta.url).href;
const { S, D: DER } = await import(ROOT + '/state.js');
const G = await import(ROOT + '/geo.js');
const T = await import(ROOT + '/taglio.js');
const V = await import(ROOT + '/dividi.js');
const D = await import(ROOT + '/domain.js');
const R = await import(ROOT + '/registro.js');
const NIT = await import(ROOT + '/nitrati.js');
const TR = await import(ROOT + '/tracciabilita.js');
const GAS = await import(ROOT + '/gasolio.js');
const RAC = await import(ROOT + '/conti/dati.js');
const store = await import(ROOT + '/store.js');
const { stabile } = await import(ROOT + '/unione.js');
const copia = x => JSON.parse(JSON.stringify(x));
const som = a => a.reduce((x, y) => x + y, 0);
const u4 = n => Math.round(n * 1e4) / 1e4;

// coordinate in metri attorno a un punto inventato
const LAT = 46, LON = 13, kx = 111320 * Math.cos(LAT * Math.PI / 180), ky = 111320;
const P = (x, y) => [LON + x / kx, LAT + y / ky];
const anello = pp => { const r = pp.map(([x, y]) => P(x, y)); return [...r, r[0]]; };
const quadro = { type: 'Polygon', coordinates: [anello([[0, 0], [200, 0], [200, 100], [0, 100]])] };
const buco = { type: 'Polygon', coordinates: [anello([[0, 0], [200, 0], [200, 100], [0, 100]]), anello([[80, 40], [120, 40], [120, 60], [80, 60]])] };
const ferro = { type: 'Polygon', coordinates: [anello([[0, 0], [200, 0], [200, 100], [150, 100], [150, 40], [50, 40], [50, 100], [0, 100]])] };   // a U
const doppio = { type: 'MultiPolygon', coordinates: [quadro.coordinates, [anello([[300, 0], [400, 0], [400, 100], [300, 100]])]] };
const L = (...pp) => pp.map(([x, y]) => P(x, y));
const ha = x => x.pezzi.map(p => p.ha).sort((a, b) => a - b);
const torna = (x, g) => Math.abs(som(ha(x)) - G.areaHa(g)) < 2e-6;

sezione('1. Taglio del confine');
let x = T.taglia(quadro, [L([50, -20], [50, 120])]);
t('una linea dritta: due pezzi da 0,5 e 1,5 ha', x.pezzi.length === 2 && uguale(ha(x)[0], .5, .003) && uguale(ha(x)[1], 1.5, .008), ha(x));
t('la somma resta quella del campo', torna(x, quadro), [som(ha(x)), G.areaHa(quadro)]);
t('anelli chiusi', x.pezzi.every(p => stabile(p.geom.coordinates[0][0]) === stabile(p.geom.coordinates[0].at(-1))));
x = T.taglia(quadro, [L([50, 0], [50, 100])]);
t('linea che finisce giusto sul confine', x.pezzi.length === 2 && torna(x, quadro), ha(x));
x = T.taglia(quadro, [L([0, 0], [200, 100])]);
t('diagonale da angolo ad angolo', x.pezzi.length === 2 && uguale(ha(x)[0], ha(x)[1], 1e-4) && torna(x, quadro), ha(x));
x = T.taglia(quadro, [L([50, 10], [50, 90])]);
t('linea corta di 10 m: si allunga fino al confine', x.pezzi.length === 2 && x.usate[0], ha(x));
x = T.taglia(quadro, [L([50, -10], [50, 50])]);
t('linea che si ferma a metà: non divide', x.pezzi.length === 1 && !x.usate[0] && torna(x, quadro), ha(x));
t('linea tutta fuori: non divide', T.taglia(quadro, [L([-50, -10], [-50, 50])]).pezzi.length === 1);
t('linea lungo un lato: non divide', T.taglia(quadro, [L([0, -10], [0, 120])]).pezzi.length === 1);
x = T.taglia(quadro, [L([50, -20], [50, 120]), L([-10, 50], [210, 50])]);
t('due linee in croce: quattro pezzi', x.pezzi.length === 4 && torna(x, quadro), ha(x));
x = T.taglia(quadro, [L([50, -20], [50, 120]), L([50, 50], [210, 50])]);
t('seconda linea che parte dalla prima: tre pezzi', x.pezzi.length === 3 && torna(x, quadro), ha(x));
x = T.taglia(quadro, [L([-10, 30], [100, 70], [210, 30])]);
t('linea spezzata', x.pezzi.length === 2 && torna(x, quadro), ha(x));
x = T.taglia(buco, [L([100, -20], [100, 120])]);
t('campo con un buco tagliato in mezzo: due pezzi senza buco', x.pezzi.length === 2 && x.pezzi.every(p => p.geom.coordinates.length === 1) && torna(x, buco), ha(x));
x = T.taglia(buco, [L([30, -20], [30, 120])]);
t('buco non toccato: resta nel pezzo giusto', x.pezzi.length === 2 && x.pezzi.filter(p => p.geom.coordinates.length === 2).length === 1 && torna(x, buco), ha(x));
t('linea dal confine al buco: non divide', T.taglia(buco, [L([100, -20], [100, 50])]).pezzi.length === 1);
x = T.taglia(ferro, [L([-10, 70], [210, 70])]);
t('campo a U: tre pezzi', x.pezzi.length === 3 && torna(x, ferro), ha(x));
let g = T.gruppiProposti(ferro, [L([-10, 70], [210, 70])], x);
t('campo a U, una linea: due campi proposti (sopra e sotto)', new Set(g).size === 2, g);
let sopra = x.pezzi.filter((p, i) => g.filter(k => k === g[i]).length === 2), unita = T.riunisci(sopra, x.rete);
t('i due bracci insieme = campo in due parti', unita.type === 'MultiPolygon' && uguale(G.areaHa(unita), som(sopra.map(p => p.ha)), 1e-6));
unita = T.riunisci(x.pezzi, x.rete);
t('tutti i pezzi riuniti = il campo di prima', unita.type === 'Polygon' && uguale(G.areaHa(unita), G.areaHa(ferro), 1e-6), G.areaHa(unita));
x = T.taglia(buco, [L([100, -20], [100, 120])]); unita = T.riunisci(x.pezzi, x.rete);
t('riuniti con il buco', unita.type === 'Polygon' && unita.coordinates.length === 2 && uguale(G.areaHa(unita), G.areaHa(buco), 1e-6));
x = T.taglia(doppio, []);
t('campo in due parti: si divide anche senza linee', x.pezzi.length === 2 && torna(x, doppio), ha(x));
x = T.taglia(doppio, [L([50, -20], [50, 120])]);
t('campo in due parti con una linea: tre pezzi', x.pezzi.length === 3 && torna(x, doppio), ha(x));
x = T.taglia(quadro, [L([0.5, -20], [0.5, 120]), L([100, -20], [100, 120])]); g = T.gruppiProposti(quadro, [L([0.5, -20], [0.5, 120]), L([100, -20], [100, 120])], x);
t('briciola: va con il pezzo accanto', x.pezzi.length === 3 && new Set(g).size === 2, [ha(x), g]);

sezione('2. Taglio per superficie');
for (const [nome, geom, lin] of [['rettangolo', quadro, L([50, -20], [50, 120])], ['campo a U', ferro, L([20, -10], [30, 120])], ['linea spezzata', quadro, L([90, -5], [110, 50], [90, 105])], ['campo con buco', buco, L([-5, 48], [205, 52])]]) for (const sx of [true, false]) {
  const r = T.tagliaPerHa(geom, lin, 0.6, sx); const s = r && som(r.taglio.pezzi.filter((_, i) => r.gruppi[i] === 0).map(p => p.ha));
  t(`${nome}: 0,6 ha ${sx ? 'a sinistra' : 'a destra'}`, r && uguale(s, .6, 1e-5) && torna(r.taglio, geom), s);
}
t('più grande del campo: no', T.tagliaPerHa(quadro, L([50, 0], [50, 100]), 5) === null && T.tagliaPerHa(quadro, L([50, 0], [50, 100]), 0) === null);

sezione('3. Ripartizione');
t('la somma è sempre il totale', [[10, [1, 1, 1]], [0.05, [2, 1]], [1234.56, [3.1, .7, 1.2]], [7, [1, 2]], [0.1 + 0.2, [1, 1]]].every(([v, p]) => Math.abs(som(V.ripartisci(v, p)) - v) < 1e-9));
t('numeri tondi', stabile(V.ripartisci(100, [3, 2])) === '[60,40]');
t('superficie scritta a mano diversa dal confine', stabile(V.superfici({ superficie: 5 }, [1, 3])) === '[1.25,3.75]');

sezione('4. Dividere: i totali non cambiano');
const azzera = () => Object.keys(S).forEach(k => { S[k] = []; });
const base = () => {
  azzera();
  S.campi = [
    { id: 'c1', nome: 'Campo Prova', superficie: 2.1, geom: quadro, coltura: 'Mais trinciato', varieta: 'M1', xfarmId: 'x1', conduzione: 'Affitto', gruppo: 'G', note: 'nota del campo', catasto: 'Fg. 1 mapp. 10, 11',
      particelle: [{ comune: 'Paese', foglio: '1', particella: '10', sub: '', areaCat: 1.5, areaUsata: 1.4 }, { comune: 'Paese', foglio: '1', particella: '11', sub: '', areaCat: .8, areaUsata: .7 }],
      colture: [{ anno: 2026, coltura: 'Mais trinciato', varieta: 'M1', semina: '2026-04-10', destinazione: 'Alimentazione della stalla' }, { anno: 2025, coltura: 'Orzo', secondo: { coltura: 'Soia', semina: '2025-07-01', uso: 'Secondo raccolto' } }, { anno: 2024, coltura: 'Soia' }] },
    { id: 'c2', nome: 'Altro', superficie: 1, colture: [{ anno: 2026, coltura: 'Soia' }] }];
  S.prodotti = [{ id: 'p1', nome: 'Diserbo X', categoria: 'Diserbante', unita: 'l', prezzo: 20, carenza: 30, giacenzaIniziale: 50 }, { id: 'p2', nome: 'Urea', categoria: 'Concime', unita: 'kg', titN: 46, prezzo: .5, giacenzaIniziale: 5000 }, { id: 'p3', nome: 'Liquame', categoria: 'Effluente', unita: 'm³', kgN: 3 }, { id: 'p4', nome: 'Gasolio', categoria: 'Gasolio', unita: 'l', giacenzaIniziale: 1000 }, { id: 'p5', nome: 'Insilato', categoria: 'Foraggio', unita: 'q', giacenzaIniziale: 0 }];
  S.mezzi = [{ id: 'm1', nome: 'Trattore', tipo: 'Attrezzo', costoOra: 40, oreIniziali: 100 }];
  S.silos = [{ id: 's1', nome: 'Trincea', prodottoId: 'p5' }];
  S.operazioni = [
    { id: 'o1', campoId: 'c1', tipo: 'Diserbo', data: '2026-05-10', prodottoId: 'p1', dose: 2, quantita: 4.2, ore: 1.5, mezzoId: 'm1', avversita: 'Infestanti', altriProdotti: [{ prodottoId: 'p2', dose: 10, quantita: 21 }] },
    { id: 'o2', campoId: 'c1', tipo: 'Trattamento fitosanitario', data: '2026-06-01', prodottoId: 'p1', dose: 1, quantita: 1, haTrattati: 1, gruppo: 'gg' },
    { id: 'o2b', campoId: 'c2', tipo: 'Trattamento fitosanitario', data: '2026-06-01', prodottoId: 'p1', dose: 1, quantita: 1, gruppo: 'gg' },
    { id: 'o3', campoId: 'c1', tipo: 'Concimazione', data: '2026-04-01', prodottoId: 'p3', dose: 40 },
    { id: 'o4', campoId: 'c1', tipo: 'Raccolta', data: '2026-09-10', raccolto: 100.5, prezzoVendita: 30, costoExtra: 333.33, prodottoRaccolto: 'Insilato', ore: 7 , mezzoId: 'm1' },
    { id: 'o5', campoId: 'c1', tipo: 'Raccolta', data: '2025-06-20', raccolto: 11, costoExtra: 100 },
    { id: 'o6', campoId: 'c1', tipo: 'Irrigazione', data: '2026-07-01', portata: 50, durataIrr: 6, volumeIrr: 300 },
    { id: 'o7', campoId: 'c1', tipo: 'Semina', data: '2027-04-01', stato: 'Pianificata' }];
  S.movimenti = [
    { id: 'v1', data: '2026-05-10', prodottoId: 'p1', tipo: 'Scarico', quantita: 4.2, note: 'Diserbo · Campo Prova', opId: 'o1' },
    { id: 'v1b', data: '2026-05-10', prodottoId: 'p2', tipo: 'Scarico', quantita: 21, note: 'Diserbo · Campo Prova', opId: 'o1', riga: 1 },
    { id: 'v2', data: '2026-06-01', prodottoId: 'p1', tipo: 'Scarico', quantita: 1, note: 'Trattamento fitosanitario · Campo Prova', opId: 'o2' },
    { id: GAS.PRE + 'o4', data: '2026-09-10', prodottoId: 'p4', tipo: 'Scarico', quantita: 70, stima: 70, gasOp: 'o4', gasMezzo: 'm1', lh: 10, ore: 7, note: 'Gasolio stimato · Trattore · 7 h × 10 l/h · Raccolta Campo Prova' },
    { id: 'v3', data: '2026-09-10', prodottoId: 'p5', tipo: 'Carico', quantita: 900, note: 'Raccolto · Campo Prova', caricoId: 'k1', autoprodotto: true }];
  S.carichi = [{ id: 'k1', campoId: 'c1', data: '2026-09-10', prodottoRaccolto: 'Insilato', lordo: 105000, tara: 15000, netto: 90000, siloId: 's1', documento: 'DDT 1' }];
  S.suolo = [{ id: 'a1', campoId: 'c1', data: '2025-02-01', ph: 7, allegati: [{ id: 'f1' }] }];
  S.note = [{ id: 'n1', campoId: 'c1', data: '2026-05-01', titolo: 'A ovest', lat: P(20, 50)[1], lon: P(20, 50)[0] }, { id: 'n2', campoId: 'c1', data: '2026-05-02', titolo: 'Senza posto' }];
  S.config = [{ id: 'gasolio-auto', dal: '2026-09-01', prodottoId: 'p4', fatti: { o4: 'fatto' } }, { id: 'ad-scarti', tipo: 'scarti', ids: { 'qd-q:o1': 'x' } }];
  S.econfig = [{ id: 'ar-x', impronta: 'x', link: [] }];
  D.derive();
};
const aSomma = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
const ogg = m => Object.fromEntries([...m.entries()].sort().map(([k, v]) => [k, Math.round(v * 1e6) / 1e6]));
// fotografia di tutti i totali che non devono cambiare
const totali = () => {
  D.derive(); const o = {};
  for (const y of [2024, 2025, 2026]) {
    const m = new Map(); S.campi.forEach(c => aSomma(m, D.cropOf(c, y) || '-', D.campoHa(c))); o['colture' + y] = ogg(m);
    const tr = new Map(); R.righeTrattamenti(y).forEach(r => { const k = [r.o.data, r.p.nome, r.coltura, r.o.dose, r.raccoltaDal].join('|'); aSomma(tr, k + ' ha', r.ha); aSomma(tr, k + ' q', D.prodottiOp(r.o)[0].quantita || 0); }); o['registro' + y] = ogg(tr);
    const n = new Map(); NIT.bilancioCampi(y, NIT.nitConfig()).forEach(r => { aSomma(n, r.coltura + ' ha', r._ha); aSomma(n, r.coltura + ' nZoo', r._nZoo); aSomma(n, r.coltura + ' n', Math.round(r.nEffHa * r._ha)); }); o['azoto' + y] = ogg(n);
    const c = new Map(); S.campi.forEach(x => { const i = D.campoInfo(x, y); ['prod', 'mez', 'extra', 'tot', 'ricavo'].forEach(k => aSomma(c, k, i[k])); }); o['costi' + y] = ogg(c);
    o['autoprodotti' + y] = TR.daCampagna(y).map(r => [r.prodotto, r.qta, r.data, r.zona]);
    o['sau' + y] = RAC.datiTecnici ? u4(som(S.campi.map(D.campoHa))) : 0;
  }
  o.magazzino = Object.fromEntries([...DER.giac.entries()].map(([k, v]) => [k, Math.round(v * 1e6) / 1e6]));
  o.ore = D.mezzoOre(S.mezzi[0]); o.acqua = som(S.operazioni.map(x => x.volumeIrr || 0)); o.pesate = som(S.carichi.map(x => x.netto));
  o.particelle = u4(som(S.campi.flatMap(c => (c.particelle || []).map(p => p.areaUsata || 0))));
  return o;
};
let nid = 0; const opz = { anno: 2027, oggi: '2026-11-25', uid: () => 'u' + (++nid) };
const tag = T.taglia(quadro, [L([60, -20], [60, 120])]), aree = tag.pezzi.map(p => p.ha);
const pezziDi = (col = []) => { const s = V.superfici(S.campi[0], aree); return tag.pezzi.map((p, i) => ({ nome: 'Campo Prova ' + (i + 1), superficie: s[i], geom: p.geom, coltura: col[i] })); };
base(); const prima = totali(), copiaS = copia(S), zero = copia(S);
let r = V.dividi(S, 'c1', pezziDi(['Soia', 'Mais trinciato']), opz);
t('dividere non tocca i dati finché non si salva', stabile(S) === stabile(zero));
await store.scriviInsieme(r.righe); let dopo = totali();
for (const k of Object.keys(prima)) t('totale uguale: ' + k, stabile(prima[k]) === stabile(dopo[k]), [prima[k], dopo[k]]);
const pz = r.ids.map(id => S.campi.find(c => c.id === id)), grande = pz.find(c => c.id === 'c1'), piccolo = pz.find(c => c.id !== 'c1');
t('il pezzo più grande tiene id e codice xFarm', grande && grande.superficie > piccolo.superficie && grande.xfarmId === 'x1' && piccolo.xfarmId === undefined);
t('ettari: la somma è quella di prima, al metro quadro', u4(grande.superficie + piccolo.superficie) === 2.1);
t('le altre caselle del campo passano a tutti', pz.every(c => c.conduzione === 'Affitto' && c.gruppo === 'G' && c.note === 'nota del campo' && c.comune === undefined));
t('annate passate uguali sui pezzi, seconda coltura compresa', pz.every(c => D.cropOf(c, 2025) === 'Orzo' && D.secondoOf(c, 2025).coltura === 'Soia' && D.colturaOf(c, 2026).semina === '2026-04-10' && c.coltura === 'Mais trinciato'));
t("dall'annata scelta ogni pezzo ha la sua coltura", D.cropOf(pz[0], 2027) === 'Soia' && D.cropOf(pz[1], 2027) === 'Mais trinciato');
t('attività divise: stesso blocco', new Set(S.operazioni.filter(o => o.data === '2026-05-10').map(o => o.gruppo)).size === 1 && S.operazioni.find(o => o.id === 'o1').gruppo);
t('attività già in un blocco: resta quello', S.operazioni.filter(o => o.gruppo === 'gg').length === 3);
t('ogni attività su ogni pezzo', pz.every(c => S.operazioni.filter(o => o.campoId === c.id).length === 7));
t('tempo di carenza su tutti i pezzi', R.righeTrattamenti(2026).filter(x => x.c.id !== 'c2').every(x => x.raccoltaDal));
t("scarichi collegati all'attività del loro pezzo", S.movimenti.filter(m => m.opId).every(m => { const o = S.operazioni.find(q => q.id === m.opId); const q = o && D.prodottiOp(o).find(z => z.riga === (m.riga || 0)); return q && q.quantita === m.quantita; }));
t('nota dello scarico con il nome del pezzo', S.movimenti.filter(m => m.opId === 'o1').every(m => m.note.endsWith(grande.nome)));
t('controllo del registro: nessun errore nuovo', R.controlloAnno(2026).filter(q => ['superficie', 'doppione', 'quantita'].includes(q.tipo)).length === 0, R.controlloAnno(2026));
const gas = GAS.piano(S, S.config.find(q => q.id === 'gasolio-auto'));
const partiGas = S.movimenti.filter(m => m.gasOp);
t('gasolio: ogni scarico stimato ha l\'id della sua attività', partiGas.length > 1 && partiGas.every(m => m.id === GAS.PRE + m.gasOp), partiGas.map(m => m.id));
t('gasolio: le parti sono segnate come già fatte', partiGas.every(m => (S.config.find(q => q.id === 'gasolio-auto').fatti || {})[m.gasOp] === 'fatto'));
t('gasolio automatico: niente da rifare e niente da togliere', !gas.auto.length && !gas.proposte.length && !gas.togli.length, gas);
t('pesate: lordo meno tara fa il netto', S.carichi.length === 2 && S.carichi.every(k => k.lordo - k.tara === k.netto), S.carichi);
t('analisi del suolo su tutti i pezzi, allegato solo nella prima', S.suolo.length === 2 && S.suolo.filter(a => a.allegati).length === 1);
t('nota nel pezzo dove è stata scritta', S.note.find(n => n.id === 'n1').campoId === pz.find(c => G.pointInGeom(P(20, 50), c.geom)).id && S.note.find(n => n.id === 'n2').campoId === 'c1');
t('dubbi scartati: non tornano per le parti', S.operazioni.filter(o => o.data === '2026-05-10').every(o => S.config.find(q => q.id === 'ad-scarti').ids['qd-q:' + o.id]));
t('nessun id doppio', Object.keys(S).every(k => new Set(S[k].map(q => q.id)).size === S[k].length));

sezione('5. Annullare');
const senzaDiv = o => { const c = copia(o); c.divisioni = []; Object.keys(c).forEach(k => { c[k].sort((a, b) => String(a.id).localeCompare(String(b.id))); }); c.config.forEach(q => { if (q.fatti) q.fatti = { o4: q.fatti.o4 }; if (q.ids) q.ids = { 'qd-q:o1': q.ids['qd-q:o1'] }; }); return c; };
let a = V.annulla(S, r.divId); await store.scriviInsieme(a.righe); D.derive();
t('annullato subito: tutto come prima, record per record', stabile(senzaDiv(S)) === stabile(senzaDiv(copiaS)), a.avvisi);
base(); r = V.dividi(S, 'c1', pezziDi(['Soia', 'Mais trinciato']), opz); await store.scriviInsieme(r.righe);
const altro = r.ids.find(i => i !== 'c1'), haAltro = D.campoHa(S.campi.find(c => c.id === altro));
await store.put('operazioni', 'nuova', { campoId: altro, tipo: 'Diserbo', data: '2026-11-20', prodottoId: 'p1', dose: 3 });
const cambiata = S.operazioni.find(o => o.campoId === altro && o.data === '2026-05-10'); await store.put('operazioni', cambiata.id, Object.assign({}, cambiata, { note: 'corretta' }));
await store.put('econfig', 'ar-x', { impronta: 'x', link: [{ col: 'campi', id: altro }] });
a = V.annulla(S, r.divId); await store.scriviInsieme(a.righe); D.derive();
t('campo riunito, un solo campo con il confine di prima', S.campi.length === 2 && S.campi.find(c => c.id === 'c1').superficie === 2.1 && !S.campi.find(c => c.id === 'c1').origine && S.divisioni.every(d => d.annullata && !d.famiglie));
t('attività aggiunta dopo: resta, con gli ettari del pezzo', (o => o.campoId === 'c1' && o.haTrattati === haAltro && uguale(o.quantita, 3 * haAltro))(S.operazioni.find(o => o.id === 'nuova')));
t('attività cambiata dopo: restano le sue parti, stessi ettari e quantità', (l => l.length === 2 && l.every(o => o.campoId === 'c1') && u4(som(l.map(o => o.haTrattati))) === 2.1 && uguale(som(l.map(o => o.quantita)), 4.2, 1e-9) && l.some(o => o.note === 'corretta'))(S.operazioni.filter(o => o.data === '2026-05-10')));
t('magazzino uguale', (() => { const g2 = totali().magazzino; return stabile(g2) === stabile(prima.magazzino); })());
t('documento collegato al pezzo: passa al campo', S.econfig[0].link[0].id === 'c1');
t('avvisi: registrazioni e colture diverse', a.avvisi.length === 2 && /Soia/.test(a.avvisi.join()), a.avvisi);

sezione('6. Pluriennali, senza confine, più divisioni');
const med = { id: 'm', nome: 'M', superficie: 3, coltura: 'Erba medica', colture: [{ anno: 2025, coltura: 'Erba medica', pluri: true, semina: '2025-03-20', estirpo: '' }] };
let q = V.conColturaDa(med, 2027, 'Mais trinciato');
t('medica rotta su un pezzo: mais nel 2027, medica fino al 2026', D.cropOf(q, 2026) === 'Erba medica' && D.cropOf(q, 2027) === 'Mais trinciato' && D.cropOf(q, 2028) === '' && q.coltura === 'Erba medica', q.colture);
t('stessa coltura: la medica continua', V.conColturaDa(med, 2027, 'erba medica') === med && D.cropOf(med, 2028) === 'Erba medica');
t('annata vuota', D.cropOf(V.conColturaDa(med, 2027, ''), 2027) === '');
q = V.conColturaDa(med, 2026, 'Soia');
t('da quest\'anno: cambia anche la coltura di adesso', q.coltura === 'Soia' && D.cropOf(q, 2025) === 'Erba medica');
azzera(); S.campi = [copia(med)];
r = V.dividi(S, 'm', [{ nome: 'M1', superficie: 1 }, { nome: 'M2', superficie: 1.2, coltura: 'Soia' }, { nome: 'M3', superficie: .8 }], opz); await store.scriviInsieme(r.righe);
t('campo senza confine in tre: ettari scritti a mano', S.campi.length === 3 && S.campi.every(c => !c.geom) && u4(som(S.campi.map(c => c.superficie))) === 3);
t('il secondo tiene l\'id', r.ids[1] === 'm');
const r2 = V.dividi(S, r.ids[0], [{ nome: 'M1a', superficie: .5 }, { nome: 'M1b', superficie: .5 }], opz); await store.scriviInsieme(r2.righe);
t('pezzo diviso di nuovo: prima si annulla quella dopo', /M1/.test(V.annulla(S, r.divId).errore || ''), V.annulla(S, r.divId));
await store.scriviInsieme(V.annulla(S, r2.divId).righe); await store.scriviInsieme(V.annulla(S, r.divId).righe);
t('annullate tutte e due: la medica è quella di prima', S.campi.length === 1 && stabile(S.campi[0]) === stabile(med), S.campi);
azzera(); S.campi = [copia(med)]; r = V.dividi(S, 'm', [{ nome: 'A', superficie: 2 }, { nome: 'B', superficie: 1 }], opz); await store.scriviInsieme(r.righe);
const rr = V.dividi(S, 'm', [{ nome: 'AA', superficie: 1.5 }, { nome: 'AB', superficie: .5 }], opz); await store.scriviInsieme(rr.righe);
t('diviso ancora il pezzo che tiene l\'id: la prima aspetta la seconda', /«A»/.test(V.annulla(S, r.divId).errore || '') && !V.annulla(S, rr.divId).errore, [V.annulla(S, r.divId).errore, V.annulla(S, rr.divId).errore]);
await store.scriviInsieme(V.annulla(S, rr.divId).righe); await store.scriviInsieme(V.annulla(S, r.divId).righe);
t('annullate in ordine: campo di prima', S.campi.length === 1 && stabile(S.campi[0]) === stabile(med), S.campi);
t('errori: somma diversa, nomi uguali, un pezzo solo', V.errorePezzi(med, [{ nome: 'a', superficie: 1 }, { nome: 'b', superficie: 1 }]) && V.errorePezzi(med, [{ nome: 'a', superficie: 1 }, { nome: 'A ', superficie: 2 }]) && V.errorePezzi(med, [{ nome: 'a', superficie: 3 }]) && !V.errorePezzi(med, [{ nome: 'a', superficie: 1 }, { nome: 'b', superficie: 2 }]));
base(); r = V.dividi(S, 'c1', pezziDi().map((p, i) => Object.assign(p, { particelle: [i] })), opz); await store.scriviInsieme(r.righe);
t('particelle scelte per pezzo', (c => c.particelle.length === 1 && c.particelle[0].areaUsata === 1.4 && c.catasto === 'Fg. 1 mapp. 10')(S.campi.find(c => c.id === r.ids[0])), S.campi.map(c => c.catasto));

sezione('7. Dopo la revisione');
const spezzata = async () => { base(); r = V.dividi(S, 'c1', pezziDi(), opz); await store.scriviInsieme(r.righe); D.derive(); return r.ids.find(i => i !== 'c1'); };
let nuovo = await spezzata();
t('irrigazione: la durata resta intera, si divide l\'acqua', S.operazioni.filter(o => o.tipo === 'Irrigazione').every(o => o.durataIrr === 6) && uguale(som(S.operazioni.filter(o => o.tipo === 'Irrigazione').map(o => o.volumeIrr)), 300, 1e-9));
a = V.annulla(S, r.divId, '2026-11-25');
t('annullare subito: nessun avviso di registrazioni spostate (note vecchie comprese)', a.spostate === 0 && !a.avvisi.length, a.avvisi);
const irr = S.operazioni.filter(o => o.tipo === 'Irrigazione'), gasolio = { o: 60, x: 20 };
for (const o of irr) await store.put('movimenti', GAS.PRE + o.id, { data: o.data, prodottoId: 'p4', tipo: 'Scarico', quantita: o.campoId === nuovo ? 20 : 40, gasOp: o.id });
const gPrima = (D.derive(), DER.giac.get('p4')); a = V.annulla(S, r.divId, '2026-11-25'); await store.scriviInsieme(a.righe); D.derive();
t('gasolio confermato dopo la divisione: annullando non si perde', DER.giac.get('p4') === gPrima && S.movimenti.filter(m => m.gasOp).every(m => S.operazioni.some(o => o.id === m.gasOp)), [gPrima, DER.giac.get('p4')]);
// un altro dispositivo, senza rete, aveva cambiato il pezzo, una sua attività e ne aveva aggiunta una
nuovo = await spezzata(); const cPezzo = copia(S.campi.find(c => c.id === nuovo)), oPezzo = copia(S.operazioni.find(o => o.campoId === nuovo && o.data === '2026-05-10')), mPezzo = copia(S.movimenti.filter(m => m.opId === oPezzo.id));
await store.scriviInsieme(V.annulla(S, r.divId, '2026-11-25').righe); const giusto = totali();
t('campo riunito: niente da sistemare', V.ricomparsi(S).length === 0, V.ricomparsi(S));
await store.put('campi', cPezzo.id, cPezzo); await store.put('operazioni', oPezzo.id, oPezzo); for (const m of mPezzo) await store.put('movimenti', m.id, m);
await store.put('movimenti', 'scarico-tardi', { data: '2026-11-21', prodottoId: 'p1', tipo: 'Scarico', quantita: 5, opId: oPezzo.id });   // nato sull'altro dispositivo
t('senza sistemare il terreno conterebbe due volte', stabile(totali()) !== stabile(giusto));
await store.scriviInsieme(V.ricomparsi(S));
t('pezzo tornato da un altro dispositivo: tolto, totali giusti', stabile(totali()) === stabile(giusto) && S.campi.length === 2 && V.ricomparsi(S).length === 0);
await store.put('operazioni', 'tardi', { campoId: nuovo, tipo: 'Diserbo', data: '2026-11-21', prodottoId: 'p1', dose: 2, altriProdotti: [{ prodottoId: 'p2', dose: 10 }] }); await store.put('econfig', 'ar-x', { link: [{ col: 'campi', id: nuovo }] });
await store.scriviInsieme(V.ricomparsi(S)); const tardi = S.operazioni.find(o => o.id === 'tardi');
t('lavoro registrato sul pezzo senza rete: passa al campo con i suoi ettari, tutti i prodotti', tardi.campoId === 'c1' && tardi.haTrattati === cPezzo.superficie && uguale(tardi.quantita, 2 * cPezzo.superficie, .01) && uguale(tardi.altriProdotti[0].quantita, 10 * cPezzo.superficie, .01) && S.econfig.find(x => x.id === 'ar-x').link[0].id === 'c1', tardi);
nuovo = await spezzata(); const copiaA = S.suolo.find(x => x.campoId === 'c1'); await store.put('suolo', copiaA.id, Object.assign({}, copiaA, { ph: 7.2 }));
await store.scriviInsieme(V.annulla(S, r.divId, '2026-11-25').righe);
t('analisi corretta dopo: resta una sola', S.suolo.length === 1 && S.suolo[0].ph === 7.2, S.suolo);
const fitto = { type: 'Polygon', coordinates: [anello([[0, 0], [200, 0], [200.01, .01], [200.02, .02], [200.03, .03], [200, 100], [100, 100.01], [99.99, 100.01], [99.98, 100.01], [0, 100]])] };
x = T.taglia(fitto, [L([50, -20], [50, 120])]);
t('punti attaccati sul confine: niente pezzi persi', x.intero && x.pezzi.length === 2 && uguale(som(ha(x)), G.areaHa(fitto), .001), ha(x));
const farfalla = { type: 'Polygon', coordinates: [anello([[0, 0], [200, 100], [200, 0], [0, 120]])] };
x = T.taglia(farfalla, [L([50, -20], [50, 140])]);
t('confine che si incrocia da solo: la divisione non si propone se i pezzi non fanno il campo', x.intero || x.usate.every(u => !u), [ha(x), G.areaHa(farfalla)]);
fine('dividi');
