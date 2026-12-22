// Prove del reddito lordo standard (js/conti/rls.js) con fatture INVENTATE. I conti attesi sono fatti a mano nei commenti.
// Uso: npm test   oppure   node prove/conti-rls.test.mjs  (PROVE_TUTTE=1 per vedere anche quelle che passano)
import './avvio.mjs';
import { t, sezione, fine, uguale } from './aiuto.mjs';
const ROOT = new URL('../js', import.meta.url).href;
const { S } = await import(ROOT + '/state.js');
const D = await import(ROOT + '/conti/dati.js');
const { rls, voce, giudizio } = await import(ROOT + '/conti/rls.js');

let n = 0;
/** Fattura con righe [categoria, importo]; imponibile = somma delle righe, se non scritto. */
const fatt = (tipo, data, righe, o = {}) => ({ id: 'f' + (++n), tipo, data, numero: String(n), controparte: 'DITTA PROVA', imponibile: righe.reduce((s, r) => s + r[1], 0), righe: righe.map(([categoria, importo]) => ({ descrizione: 'voce di prova', categoria, importo })), ...o });
const metti = o => { S.fatture = o.fatture || []; S.econfig = o.cfg ? [{ id: 'cfg', ...o.cfg }] : []; S.bilanci = o.bilanci || []; S.paghe = []; S.pagamenti = []; };

/* ---------------------------------------------------------------- */
sezione('1. A quale voce va ogni categoria');
metti({});
const voci = [
  ['Vendita', 'Latte', 'plv'], ['Vendita', 'Vitelli', 'plv'], ['Vendita', 'Contributi PAC', 'no'], ['Vendita', 'Rimborsi', 'no'], ['Vendita', 'Indennizzi', 'no'], ['Vendita', 'Vendita di mezzi', 'no'],
  ['Acquisto', 'Mangimi e materie prime', 'sv'], ['Acquisto', D.DA_CLASSIFICARE, 'sv'], ['Acquisto', 'Affitti di terreni', 'aff'],
  ['Acquisto', 'Acquisto bestiame', 'inv'], ['Acquisto', 'Materiali edili e calcestruzzo', 'inv'], ['Acquisto', 'Investimenti: fabbricati e impianti', 'inv'],
];
for (const [tp, c, v] of voci) t(`${tp} "${c}" → ${v}`, voce(tp, c) === v, voce(tp, c));
metti({ cfg: { rlsCat: { 'Acquisto|Mangimi e materie prime': 'no' } } });
t('la scelta del titolare vince', voce('Acquisto', 'Mangimi e materie prime') === 'no' && voce('Vendita', 'Mangimi e materie prime') === 'plv');

/* ---------------------------------------------------------------- */
sezione('2. Conto completo di un anno');
const FATT = () => [
  fatt('Vendita', '2025-01-31', [['Latte', 200000], ['Premi e trattenute latte', -5000]]),
  fatt('Vendita', '2025-06-10', [['Vitelli', 15000], ['Rimborsi', 1000]]),
  fatt('Acquisto', '2025-02-10', [['Mangimi e materie prime', 60000.10], ['Carburanti e lubrificanti', 9999.90]]),
  fatt('Acquisto', '2025-03-10', [['Affitti di terreni', 12000]]),
  fatt('Acquisto', '2025-04-10', [['Acquisto bestiame', 18000]]),
  fatt('Acquisto', '2025-05-10', [[D.DA_CLASSIFICARE, 500]]),
  // imponibile 1.030 e righe per 1.000: i 30 € che mancano sono una riga di rettifica, spesa varia
  fatt('Acquisto', '2025-05-20', [['Sementi', 1000]], { imponibile: 1030 }),
  // nota di credito: importo già negativo
  fatt('Acquisto', '2025-05-25', [['Sementi', -230]], { tipoDoc: 'TD04' }),
  // altri anni: fuori
  fatt('Vendita', '2024-12-31', [['Latte', 99999]]), fatt('Acquisto', '2026-01-01', [['Sementi', 77777]]),
];
metti({ fatture: FATT(), bilanci: [{ id: '2025', ce: { 57: 30000, 58: 8000, 59: 2000, 20: 25000, 21: 4000, 52: 11000 }, rls: { corrisp: 5000, affitti: 3000, capitale: 1000000 } }] });
let r = rls(2025);
// PLV = 200.000 − 5.000 + 15.000 = 210.000 di fatture + 5.000 di corrispettivi = 215.000
t('PLV: vendite dell\'anno più corrispettivi, senza rimborsi', r.plvFatture === 210000 && r.plv === 215000 && r.noVen === 1000, r);
// spese varie = 60.000,10 + 9.999,90 + 500 + 1.000 + 30 (rettifica) − 230 (nota di credito) = 71.300
t('spese varie: rettifica compresa, nota di credito in meno', uguale(r.sv, 71300, 0.001), r.sv);
t('bestiame comprato: investimento, fuori dalle spese', r.inv === 18000, r.inv);
t('affitti: 12.000 di fatture + 3.000 senza fattura', r.affFatture === 12000 && r.affitti === 15000, r);
t('salari dal conto economico: 30.000 + 8.000 + 2.000', r.salari === 40000 && r.salariFonte === 'conto economico (B.9)', r);
// RLS = 215.000 − 71.300 − 15.000 − 40.000 = 88.700; PAC = 25.000 + 4.000 = 29.000 → 117.700
t('reddito lordo standard', uguale(r.rls, 88700, 0.001), r.rls);
t('con la PAC', r.pac === 29000 && uguale(r.rlsPac, 117700, 0.001), r);
t('incidenza delle spese varie = 71.300 / 215.000', uguale(r.incSv, 0.33163, 0.00001) && uguale(r.incRls, 0.41256, 0.00001), r);
t('resa del capitale e anni per rientrare', uguale(r.roi, 0.0887, 0.000001) && uguale(r.anniRientro, 11.274, 0.001), r);
t('da classificare: quanto pesa', r.daClass === 500, r.daClass);
t('categorie: una riga ciascuna, dalla più grande', r.cats[0].categoria === 'Latte' && r.cats.filter(o => o.categoria === 'Sementi').length === 1 && r.cats.find(o => o.categoria === 'Sementi').n === 2, r.cats);

sezione('3. Valori scritti a mano e anno vuoto');
metti({ fatture: FATT(), bilanci: [{ id: '2025', ce: { 57: 30000, 20: 25000 }, rls: { salari: 0, pac: 0 } }] });
r = rls(2025);
t('zero scritto a mano vale zero, non "vuoto"', r.salari === 0 && r.salariFonte === 'inserito' && r.pac === 0 && r.pacFonte === 'inserito', r);
metti({ fatture: FATT(), bilanci: [{ id: '2025', ce: { 57: 30000 }, rls: { salari: '' } }] });
t('casella vuota: valgono i salari del conto economico', rls(2025).salari === 30000);
metti({ fatture: FATT(), cfg: { rlsCat: { 'Acquisto|Acquisto bestiame': 'sv' } } });
r = rls(2025); t('bestiame spostato fra le spese varie: 71.300 + 18.000', uguale(r.sv, 89300, 0.001) && r.inv === 0, r);
metti({});
r = rls(2025); t('anno senza niente: vuoto, senza divisioni per zero', r.vuoto && r.rls === 0 && r.incSv === null && r.roi === null && r.anniRientro === null, r);
metti({ fatture: [fatt('Acquisto', '2025-02-01', [['Sementi', 100]])], bilanci: [{ id: '2025', rls: { capitale: 1000 } }] });
r = rls(2025); t('reddito negativo: nessun anno di rientro', r.rls === -100 && r.anniRientro === null && r.roi === -0.1, r);

sezione('4. Giudizio');
t('fino al 25% in linea', giudizio(0.25).cls === 'ok'); t('fino al 40% da tenere d\'occhio', giudizio(0.2501).cls === 'wa' && giudizio(0.40).cls === 'wa');
t('oltre il 40% allarme', giudizio(0.4001).cls === 'ko'); t('senza PLV nessun giudizio', giudizio(null).cls === 'muted');
fine('conti-rls');
