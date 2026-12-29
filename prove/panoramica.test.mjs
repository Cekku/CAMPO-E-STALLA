// Prove dei calcoli della Panoramica dei Conti (js/conti/panoramica.js) e del periodo del conto economico (dati-anno.js, dati.js), con
// dati INVENTATI e l'orologio fermo al 25/11/2026. I risultati attesi sono fatti a mano.
import './avvio.mjs';
import { t, sezione, fine, uguale } from './aiuto.mjs';
const ROOT = new URL('../js', import.meta.url).href;
const { S } = await import(ROOT + '/state.js');
const DT = await import(ROOT + '/conti/dati.js');
const PN = await import(ROOT + '/conti/panoramica.js');
let n = 0;
const f = (tipo, data, importo, categoria, altro = {}) => Object.assign({ id: 'f' + ++n, numero: String(n), tipo, data, controparte: 'DITTA FINTA', imponibile: importo, totale: importo, righe: [{ categoria, importo, ...(altro.riga || {}) }] }, altro);
const reset = (fatture, altro = {}) => { for (const k of ['capi', 'eventi', 'latte', 'campi', 'bilanci', 'econfig', 'pagamenti', 'paghe', 'config']) S[k] = altro[k] || []; S.fatture = fatture; };

sezione('1. Spese correnti e investimenti, mesi chiusi');
reset([f('Vendita', '2026-01-10', 1000, 'Latte'), f('Vendita', '2026-11-10', 50, 'Latte'), f('Acquisto', '2026-02-10', 300, 'Mangimi e materie prime'), f('Acquisto', '2026-02-11', 9000, 'Investimenti: fabbricati e impianti'), f('Acquisto', '2026-03-01', 200, 'Acquisto bestiame')]);
const M = PN.mesi(2026);
t('gli investimenti stanno a parte, il bestiame resta fra le spese correnti', PN.somma(M.vendite) === 1050 && PN.somma(M.correnti) === 500 && PN.somma(M.investimenti) === 9000, M);
t('anno in corso: si confrontano solo i mesi chiusi', PN.mesiChiusi(2026) === 10 && PN.mesiChiusi(2025) === 12 && PN.somma(M.vendite, 10) === 1000);

sezione('2. Conto economico di metà anno');
const latte = ['2026-03-31', '2026-09-30', '2026-10-31'].map(d => f('Vendita', d, 500, 'Latte', { riga: { quantita: 1000, um: 'L', categoria: DT.CAT_LATTE } }));
const bil = file => [{ id: '2026', anno: 2026, ce: { 8: 1000, 30: 800 }, bilancino: { file } }];
reset(latte, { bilanci: bil('BILANCINO 2026 AL 30.09.PDF') });
t('il giorno si legge dal nome del file', DT.ceAl(2026) === '2026-09-30');
t('costi e litri dello stesso periodo: 800 / 2.000 litri', uguale(DT.parametri(2026).costo_l, 0.4) && uguale(DT.parametri(2026).prezzo_ce, 0.5), DT.parametri(2026).costo_l);
t('il prezzo dalle fatture resta di tutto l\'anno', uguale(DT.parametri(2026).prezzo_ft, 0.5));
t('costo pieno e lavoro dei soci dello stesso periodo', uguale(DT.parametri(2026).costo_pieno, 0.4), DT.parametri(2026).costo_pieno);
reset(latte, { bilanci: bil('BILANCINO_2026_AL_30.09.PDF').map(b => ({ ...b, dim: { lav_fam: 365 } })) });
t('nome con i trattini bassi; lavoro dei soci in quota: (800 + 273) / 2.000', DT.ceAl(2026) === '2026-09-30' && uguale(DT.parametri(2026).costo_pieno, 0.5365), DT.parametri(2026).costo_pieno);
reset(latte, { bilanci: bil('BILANCINO 2026.pdf') });
t('senza giorno vale tutto l\'anno: 800 / 3.000', DT.ceAl(2026) === '' && Math.abs(DT.parametri(2026).costo_l - 0.266667) < 1e-5, DT.parametri(2026).costo_l);
reset(latte, { bilanci: bil('BILANCINO AL 31.12.PDF') }); t('al 31/12 è l\'anno intero', DT.ceAl(2026) === '');

sezione('3. Da incassare e da pagare');
const ec = (conto, a) => ({ id: 'au-' + conto + a, tipo: 'automatico', tipoDoc: 'Estratto-conto', conto, a, da: '2026-01-01' });
const est = [ec('IT00111111', '2026-10-22'), ec('IT00111111', '2026-06-30'), ec('IT00222222', '2026-10-27'), ec('IT00333333', '2025-03-31')];
reset([], { econfig: est }); t('estratti: il conto più indietro, senza quelli fermi da mesi', PN.estrattiFino() === '2026-10-22', PN.estrattiFino());
reset([], { econfig: [{ ...ec('IT00999999', '2026-09-30'), nome: 'Banca - Estratto conto 111111 - terzo trimestre.pdf' }, { ...ec('IT00111111', '2026-10-22'), nome: 'Banca - Movimenti conto 111111 - dal 2026-01-01.pdf' }] }); t('stesso conto con IBAN cambiato: vale l\'estratto più recente', PN.estrattiFino() === '2026-10-22', PN.estrattiFino());
reset([], {}); t('nessun estratto', PN.estrattiFino() === '');
reset([f('Vendita', '2026-10-31', 1100, 'Latte'), f('Acquisto', '2026-11-01', 400, 'Concimi', { scadenza: '2026-11-20' }), f('Acquisto', '2026-11-02', 600, 'Concimi', { scadenza: '2026-12-31' }), f('Acquisto', '2026-11-03', -100, 'Concimi'), f('Acquisto', '2026-05-01', 999, 'Concimi'), f('Acquisto', '2026-11-04', 70, 'Concimi', { pagamentiBanca: [{ mov: 'b1', importo: 70 }] })], { econfig: est });
const d = PN.daSaldare();
t('scadenze dopo l\'ultimo estratto, note di credito in meno, pagate fuori', d.incassare === 1100 && d.pagare === 900 && d.scadPagare === 300, d);
t('quella di maggio senza pagamento si conta a parte', d.nonAbbinate === 1, d);

reset([f('Acquisto', '2026-10-12', 1000, 'Concimi', { scadenza: '2026-12-31' }), f('Acquisto', '2026-10-15', -100, 'Concimi'), f('Acquisto', '2026-10-15', -50, 'Concimi', { controparte: 'ALTRA DITTA' })], { econfig: est });
t('nota di credito vecchia tolta solo dalle fatture della stessa ditta', PN.daSaldare().pagare === 900 && PN.daSaldare().nonAbbinate === 0, PN.daSaldare());

sezione('4. Valori impossibili');
const C = ce8 => ({ has: { ce: true }, ce: { 8: ce8 } });
let v = PN.stallaDaMostrare({ l_vacca: 3000000, prezzo_ft: 0.5, costo_l: 0.4, iofc_latt_vg: 2500 }, C(1000), { latteEuro: 1000 });
t('milioni di litri per vacca: vuoti litri e margine, resta il costo', v.l_vacca === null && v.iofc === null && v.costo_l === 0.4 && v.perche.length === 1, v);
reset(latte);
v = PN.stallaDaMostrare({ l_vacca: 9800, prezzo_ft: 0.5, costo_l: 0.4, iofc_latt_vg: 9 }, C(500), { latteEuro: 1500 }, '2026-03-31');
t('bilancino al 31/03: si confronta con il latte fatturato fino a quel giorno', v.costo_l === 0.4 && v.perche.length === 0, v);
v = PN.stallaDaMostrare({ l_vacca: 9800, prezzo_ce: 0, prezzo_ft: 0.5, costo_l: -0.12, iofc_latt_vg: -3 }, C(0), { latteEuro: 1000 });
t('latte in un\'altra voce del conto economico: niente costo negativo, prezzo dalle fatture', v.costo_l === null && v.iofc === null && v.prezzo === 0.5 && v.l_vacca === 9800, v);
t('18.000 litri per vacca non sono possibili', PN.stallaDaMostrare({ l_vacca: 18000, prezzo_ft: 0.5, costo_l: 0.4, iofc_latt_vg: 9 }, C(1000), { latteEuro: 1000 }).l_vacca === null);
v = PN.stallaDaMostrare({ l_vacca: 9800, prezzo_ft: 0.5, costo_l: 0.45, iofc_latt_vg: 8 }, C(990), { latteEuro: 1000 });
t('valori normali: tutti mostrati', v.perche.length === 0 && v.l_vacca && v.costo_l && v.iofc, v);

fine('panoramica');
