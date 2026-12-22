// I calcoli dei Conti restano in memoria finché i dati non cambiano (1.99.2). Il rischio è un totale vecchio: qui si cambia
// una cosa alla volta nell'azienda finta e si controlla che cambi ogni prospetto collegato, e della cifra giusta.
// I numeri attesi si ricavano a mano dalla modifica fatta (es. +1.000 € di mangimi = +1.000 € di spese varie).
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
import { aziendaFinta } from './azienda-finta.mjs';
const ROOT = new URL('../js', import.meta.url).href;
const { S, D } = await import(ROOT + '/state.js');
const { derive } = await import(ROOT + '/domain.js');
const store = await import(ROOT + '/store.js');
const DT = await import(ROOT + '/conti/dati.js');
const { rls } = await import(ROOT + '/conti/rls.js');
const { centri } = await import(ROOT + '/conti/centri.js');
const { confronto } = await import(ROOT + '/conti/rica.js');
const { saluteMemo } = await import(ROOT + '/conti/salute.js');
const { sospesi } = await import(ROOT + '/conti/sospesi.js');
const { classifica, REGOLE_PREDEFINITE } = await import(ROOT + '/conti/regole.js');

for (const r of aziendaFinta()) S[r.col].push(Object.assign({}, r.data, { id: r.id }));
Object.assign(D, derive());
const Y = 2024, pari = (a, b) => Math.abs(a - b) < 0.02;
const dati = ({ id, ...x }) => x;
const foto = y => ({ L: rls(y), K: centri(y), P: DT.plvAnno(y), X: confronto(y), T: DT.parametri(y), V: saluteMemo(y), n: DT.righeAnno(y).length, G: sospesi() });
const daClass = (F, y) => (F.G.flatMap(g => g.voci).find(v => v.t.startsWith(y + ':') && v.t.includes('Da classificare')) || { n: 0 }).n;

/* ---------------------------------------------------------------- */
sezione('1. Senza modifiche non si rifà niente');
const prima = foto(Y), altro = foto(Y - 1);
t('centri di costo: stesso risultato in memoria', centri(Y) === prima.K);
t('plvAnno dà una copia: chi la modifica non tocca la memoria', (() => { const p = DT.plvAnno(Y), v = p.plv; p.plv = -1; return v > 0 && DT.plvAnno(Y).plv === v; })());
t('righeAnno: ogni riga nel suo anno, nessuna persa', DT.anniFatture().reduce((s, y) => s + DT.righeAnno(y).length, 0) === DT.righe().filter(r => r.anno).length && DT.righeAnno(Y).every(r => r.anno === Y));
t('anno senza fatture: nessuna riga', DT.righeAnno(1990).length === 0);

/* ---------------------------------------------------------------- */
sezione('2. Una fattura cambiata: +1.000 € di mangimi');
const f = S.fatture.find(x => x.tipo === 'Acquisto' && x.data.startsWith(Y + '-') && x.righe.some(r => /mangim/i.test(r.categoria) && !r.cdc) && x.imponibile > 0);
const i = f.righe.findIndex(r => /mangim/i.test(r.categoria) && !r.cdc);
const righe = f.righe.map((r, k) => (k === i ? { ...r, importo: r.importo + 1000 } : r));
await store.put('fatture', f.id, { ...dati(f), righe, imponibile: f.imponibile + 1000, totale: f.totale + 1000 });
let ora = foto(Y);
t('spese varie +1.000 e reddito lordo standard −1.000', pari(ora.L.sv, prima.L.sv + 1000) && pari(ora.L.rls, prima.L.rls - 1000), [prima.L.sv, ora.L.sv]);
t('alimenti comprati +1.000', pari(ora.P.alimAcq, prima.P.alimAcq + 1000), [prima.P.alimAcq, ora.P.alimAcq]);
const costi = K => ['stalla', 'campagna', 'generali', 'finanza'].reduce((s, c) => s + K.R[c].costi, 0) - K.trasf;
t('centri di costo +1.000 in tutto', Math.abs(costi(ora.K) - costi(prima.K) - 1000) < 0.1, [costi(prima.K), costi(ora.K)]);
t('RICA: reddito delle fatture −1.000', pari(ora.X.totFatt.rn, prima.X.totFatt.rn - 1000), [prima.X.totFatt.rn, ora.X.totFatt.rn]);
t('analisi della stalla e salute rifatte', ora.T !== prima.T && ora.V !== prima.V);
t("l'anno prima non cambia", pari(rls(Y - 1).sv, altro.L.sv) && pari(costi(centri(Y - 1)), costi(altro.K)));

/* ---------------------------------------------------------------- */
sezione('3. Una riga tolta dalla categoria');
await store.put('fatture', f.id, { ...dati(f), righe: f.righe.map((r, k) => (k === i ? { ...r, categoria: DT.DA_CLASSIFICARE } : r)) });
ora = foto(Y);
t('una riga in più da classificare fra le cose in sospeso', daClass(ora, Y) === daClass(prima, Y) + 1, [daClass(prima, Y), daClass(ora, Y)]);
t('alimenti comprati senza quella riga', pari(ora.P.alimAcq, prima.P.alimAcq - f.righe[i].importo), [prima.P.alimAcq, ora.P.alimAcq, f.righe[i].importo]);
await store.put('fatture', f.id, dati(f));
ora = foto(Y);
t('fattura rimessa com\'era: tutto torna uguale', pari(ora.L.rls, prima.L.rls) && pari(costi(ora.K), costi(prima.K)) && pari(ora.P.alimAcq, prima.P.alimAcq));

/* ---------------------------------------------------------------- */
sezione('4. Fattura cancellata');
await store.remove('fatture', f.id); ora = foto(Y);
t('acquisti in meno quanto la fattura', pari(['sv', 'inv', 'affFatture', 'noAcq'].reduce((s, k) => s + ora.L[k] - prima.L[k], 0), -f.imponibile), f.imponibile);
await store.put('fatture', f.id, dati(f));

/* ---------------------------------------------------------------- */
sezione('5. Impostazioni dei Conti (cfg)');
const cat = f.righe[i].categoria, nCat = prima.L.cats.find(c => c.tipo === 'Acquisto' && c.categoria === cat).importo;
const cfg0 = { ...DT.cfg() };
await DT.salvaCfg({ rlsCat: { ...(cfg0.rlsCat || {}), ['Acquisto|' + cat]: 'no' }, cdcCat: { ...(cfg0.cdcCat || {}), ['Acquisto|' + cat]: 'generali' } });
ora = foto(Y);
t('categoria messa a "Non conta": spese varie senza di lei', pari(ora.L.sv, prima.L.sv - nCat), [prima.L.sv, ora.L.sv, nCat]);
t('categoria spostata sulle spese generali', ora.K.R.generali.costi > prima.K.R.generali.costi && ora.K.R.stalla.costi < prima.K.R.stalla.costi);
await DT.salvaCfg({ regole: [['MANGIME', '', 'Categoria mia', 'Acquisto']] });
t('regole nuove usate subito', DT.regole().length === 1 && classifica('Mangime vacche', 'X', DT.regole()) === 'Categoria mia');
t('le altre scelte restano', DT.cfg().rlsCat['Acquisto|' + cat] === 'no');
await store.remove('econfig', 'cfg');
t('impostazioni cancellate: tornano le regole predefinite', DT.regole() === REGOLE_PREDEFINITE && Object.keys(DT.cfg()).length === 0);

/* ---------------------------------------------------------------- */
sezione('6. Bilancio, estratto conto e campi');
const K0 = centri(Y), b = DT.bilancio(Y) || { id: String(Y) };
await store.put('bilanci', String(Y), { ...dati(b), cdc: { ...(b.cdc || {}), trasf: (+(b.cdc || {}).trasf || 0) + 500 } });
t('foraggi passati alla stalla +500: ricavo della campagna', pari(centri(Y).R.campagna.ricavi, K0.R.campagna.ricavi + 500));
const m0 = centri(Y).movimenti.length;
await store.put('econfig', 'bk-prova', { tipo: 'banca', data: Y + '-05-10', importo: 12, voce: 'commissioni', descrizione: 'SPESE' });
t('movimento della banca nuovo visto dai centri', centri(Y).movimenti.length === m0 + 1);
const u0 = centri(Y).unita.sau; await store.remove('campi', S.campi[0].id);
t('un campo in meno: superficie dei costi per ettaro', centri(Y).unita.sau !== u0 || !!(b.dim || {}).sau || !!(b.analisi || {}).sau, [u0, centri(Y).unita.sau]);

/* ---------------------------------------------------------------- */
sezione('7. Regole: vince la prima dell\'elenco');
const REG = [['OLIO', 'ROSSI', 'A'], ['OLIO', '', 'B'], ['', 'BIANCHI', 'C'], ['GOMMA', '', 'D', 'Vendita'], ['"GAS"', '', 'E'], ['', '', 'F']];
for (const [d, c, tp, atteso] of [['Olio motore', 'Rossi snc', 'Acquisto', 'A'], ['Olio motore', 'Verdi', 'Acquisto', 'B'], ['Olio motore', 'Bianchi', 'Acquisto', 'B'], ['Vite', 'Bianchi', 'Acquisto', 'C'], ['Gomma', 'Verdi', 'Vendita', 'D'], ['Gomma', 'Verdi', 'Acquisto', DT.DA_CLASSIFICARE], ['Gas auto', 'Verdi', 'Acquisto', 'E'], ['Gasolio', 'Verdi', 'Acquisto', DT.DA_CLASSIFICARE]])
  t(`${d} · ${c} · ${tp} → ${atteso}`, classifica(d, c, REG, tp) === atteso, classifica(d, c, REG, tp));

fine('conti-memoria');
