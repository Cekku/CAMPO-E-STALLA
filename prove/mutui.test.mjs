// Prove dei mutui (js/conti/mutui-doc.js, mutui.js): numeri, date e importi INVENTATI, sui formati veri dei documenti. Uso: npm test
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
const js = new URL('../js/', import.meta.url), da = f => import(new URL(f, js).href);
const X = await da('conti/mutui-doc.js'), PD = await da('conti/personale-doc.js');
const e = v => { const [a, b] = Math.abs(v).toFixed(2).split('.'); return a.replace(/\B(?=(\d{3})+$)/g, '.') + ',' + b; };
const it = d => d.split('-').reverse().join('/'), r2 = v => Math.round(v * 100) / 100;

/* un piano mensile alla francese da 100.000 € in 121 rate (la prima è a zero), come quelli di CrediFriuli */
const N = 121, IMP = 100000, FINE = '2031-07-31';
function pianoVero() {
  let res = IMP; const q = 0.03 / 12, rata = r2(IMP * q / (1 - (1 + q) ** -(N - 1))), out = [];
  for (let i = 0; i < N; i++) {
    const data = PD.piuMesi(FINE, -(N - 1 - i), null, true), int = i ? r2(res * q) : 0, cap = i === 0 ? 0 : i === N - 1 ? res : r2(rata - int);
    res = r2(res - cap); out.push({ n: i + 1, data, int, cap, sp: i ? 3 : 0, tot: i ? r2(cap + int + 3) : 0, res });
  }
  return out;
}
const V = pianoVero();
const riga = r => `${String(r.n).padStart(3, '0')} ${e(r.tot)} ${e(r.int)} ${e(r.cap)} ${e(r.sp)} ${e(r.res)} ${e(IMP - r.res)} ${it(r.data)}`;
const TESTA = `BCC CREDIFRIULI GRUPPO BCC ICCREA\n\nPIANO DI AMMORTAMENTO\n\nMUTUO N.: 026/099901\n\nNAG CLIENTE: 00000001\n\nINTESTAZIONE: AZIENDA DI PROVA\n\nImporto richiesto euro ${e(IMP)} al tasso attuale del 3,00000% (TAEG 3,50000% - TEG 3,40000%)\n\nDa rimborsare in ${N} rate con periodicita' MENSILE con ultima scadenza al ${it(FINE)}\n\nRata Totale rata Interessi Quota capitale (*) Costi aggiuntivi Debito residuo Debito estinto Scadenza\n\n`;
const piano = (cambia = {}) => TESTA + V.map((r, i) => (cambia[i] !== undefined ? cambia[i] : riga(r))).join('\n\n') + '\n\nPER IL CLIENTE PAG. 1/1';
const uguali = (p, tol = 0.011) => p.rate.every((r, i) => r.data === V[i].data && Math.abs(r.residuo - V[i].res) <= tol && Math.abs(r.totale - V[i].tot) <= tol && Math.abs(r.interessi - V[i].int) <= tol);

sezione('1. Piano CrediFriuli');
let p = X.leggiPiano(piano());
t('intestazione', p.chiave === '99901' && p.numero === '026/099901' && p.importo === IMP && p.tasso === 3 && p.mesi === 1 && p.scadenza === FINE && p.banca === 'CrediFriuli', { ...p, rate: 0 });
t('tutte le rate uguali al piano, nessuna stimata', p.rate.length === N && uguali(p) && p.stimate === 0, p.stimate);
// i difetti veri delle scansioni
p = X.leggiPiano(piano({
  5: riga(V[5]).replace(it(V[5].data), ''),                                             // data sparita
  9: riga(V[9]).replace(e(V[9].res), e(V[9].res + 10000)),                              // una cifra sbagliata nel residuo
  20: riga(V[20]).replace(/\/(\d\d)\/2/, ' osi2'),                                      // data illeggibile
  33: riga(V[33]).replace(' ' + it(V[33].data), '\n\n' + it(V[33].data)),               // data a capo
  40: riga(V[40]).replace(`${e(V[40].tot)} ${e(V[40].int)} `, `${e(V[40].tot)} `),      // interessi mancanti
  50: riga(V[50]).replace(`040 `, '|__ 0 ').replace(`${e(V[50].tot)} ${e(V[50].int)}`, e(V[50].int)),   // totale mancante
  52: riga(V[52]).replace(e(IMP - V[52].res), '7' + String(Math.round(IMP - V[52].res))),       // estinto senza punti
  55: riga(V[55]).replace(`${e(V[55].int)} `, `${e(V[55].int)} È\n\n`).replace(it(V[55].data), ''),   // riga spezzata senza data
  120: riga(V[120]).replace(e(V[120].int), '1177'),                                      // ultima rata
  60: '|| i ' + riga(V[60]) + ' TT] SIA]', 61: 'ia Et I mann] sa\n' + riga(V[61]),      // sporco intorno
}));
t('cifre sbagliate, date perse e righe sporche: numeri giusti', p && uguali(p) && p.stimate === 0, p && p.rate.filter((r, i) => Math.abs(r.totale - V[i].tot) > 0.011 || Math.abs(r.residuo - V[i].res) > 0.011));
p = X.leggiPiano(piano({ 70: 'IE JJ' }));
t('riga persa: ricostruita e segnata, le altre restano giuste', p.rate[70].stimata && Math.abs(p.rate[70].residuo - V[70].res) < 5 && p.stimate === 2 && p.rate[72].residuo === V[72].res, p.stimate);
t('il totale delle quote capitale fa l\'importo del mutuo', Math.abs(p.rate.reduce((s, r) => s + r.capitale, 0) - IMP) < 0.02);
t('se si legge meno di metà delle righe non si indovina', X.leggiPiano(piano(Object.fromEntries(V.slice(0, 80).map((_, i) => [i, '~~'])))) === null);
const sem = `BCC CREDIFRIULI\nPIANODI AMMORTAMENTO\nMUTUO N.: 026/099902\nImporto richiesto euro 9.000,00 al tasso attuale del 0,00000% (TAEG 0,5%)\nDa rimborsare in 03 rate con periodicita' SEMESTRALE con ultima scadenza al 30/06/2027\n001 3.003,00 0,00 3.000,00 3,00 6.000,00 3.000,00 30/06/2026\n002 3.003,00 0,00 3.000,00 3,00 3.000,00 6.000,00 31/12/2026\n600 3.003,00 0,00 3.000,00 3,00 0,00 9.000,00 30/06/2027\n9.009,00 0,00 9.000,00 9,00 0,00 9.000,00`;
p = X.leggiPiano(sem);
t('semestrale a tasso zero', p.mesi === 6 && p.rate.map(r => r.data).join() === '2026-06-30,2026-12-31,2027-06-30' && p.rate.every(r => r.totale === 3003 && r.interessi === 0) && p.rate[2].residuo === 0, p);

sezione('2. Piano Banca 360');
const b360 = `Denominazione: AZIENDA DI PROVA\n\nBANCA 360 CREDITO COOPERATIVO FVG - SOCIETA' COOPERATIVA\n\nCONTO : PROS. SCAD: PROS. RATA:\n\n00000099903 31/12/2026 0,00 €\n\nPiano ammortamento stipulato il 27/07/2025 con scadenza 31/12/2028\n\nSituazione al: 27/10/2026\n\nImporto accordato: 12.000,00 €\n\nDebito residuo: 7.500,00 €\n\nPeriodicità: Semestrale\n\nPAG. IMPORTO QUOTA CAPITALE RESIDUO INTERESSI ENTE N.\n\n1 LIQ 27/07/2025 Si No 10.000,00 € 10.000,00 € 0,00 € 10.000,00 € 0,00 €\n\n2 001 31/12/2025 Si No 0,00 € 0,00 € 0,00 € 10.000,00 € 0,00 €\n\n3 001 30/06/2026 Si No 2.500,00 € 2.500,00 € 0,00 € 7.500,00 € 0,00 €\n\n27/10/2026 - 18:14:35 - Denominazione: AZIENDA DI PROVA Pagina 1 di 2\n\n4 002 31/12/2026 No No 2.500,00 € 2.500,00 € 0,00 € 5.000,00 € 0,00 €\n\n5 003 30/06/2027 No No 2.500,00 € 2.500,00 € 0,00 € 2.500,00 € 0,00 €\n\n6 004 31/12/2027 No No 2.500,00 € 2.500,00 € 0,00 € 0,00 € 0,00 €`;
p = X.leggiPiano(b360);
t('accordato ed erogato, preammortamento, rate pagate', p.chiave === '99903' && p.importo === 12000 && p.erogato === 10000 && p.rate.length === 5 && p.rate.filter(r => r.pagata).length === 2 && p.torna && p.situazione === '2026-10-27' && p.tasso === 0, p);

sezione('3. Certificazione e rate nel conto');
const cert = 'BCC CREDIFRIULI\nOggetto : Certificazione di passivita\' su mutui.\nDati relativi al mutuo\n- mutuo n. :0009/026/099901\n- data accensione 08/07/2021\n- importo originario 100.000,00\n- debito residuo al 31/12/2024: ' + e(V[41].res) + '\nInteressi passivi pagati nell\'anno\n- interessi rata 2.100,60';
let c = X.leggiMutuo(cert);
t('certificazione', c.genere === 'certificazione' && c.doc.mutui[0].chiave === '99901' && c.doc.mutui[0].al === '2024-12-31' && c.doc.mutui[0].residuo === V[41].res && c.doc.mutui[0].interessi === 2100.6, c);
const conto = 'PROMEMORIA DEL CONTO 0002/026/000001 - EUR\nBCC CREDIFRIULI\n31/07/26 31/07/26 001510 ADDEBITO RATA MUTUO *026/099901/061\nSCAD.:31/07/2026 CAP.: 850,10 INT.: 120,20 SPESE: 3,00\nALTRO: 0,00 D 973,30\n30/06/26 30/06/26 001510 ADDEBITO RATA MUTUO *026/099902/001 3.003,00\nSCAD.:30/06/2026 CAP.: 3.000,00 INT.: 0,00 SPESE: 3,00';
c = X.leggiMutuo(conto);
t('rate addebitate nel prospetto', c.genere === 'rate' && c.doc.rate.length === 2 && c.doc.rate[0].n === 61 && c.doc.rate[0].totale === 973.3 && c.doc.rate[1].chiave === '99902' && c.doc.rate[1].data === '2026-06-30', c);
t('un contratto o un testo qualunque non è un mutuo letto', X.leggiMutuo('Contratto di mutuo. Il piano di ammortamento si allega.') === null && X.leggiMutuo('') === null);
t('stesso numero scritto in tre modi', ['026/099901', '0009/026/099901', '00000099901', '026/099901/53'].every(x => X.chiaveMutuo(x) === '99901'));

sezione('4. Mutui: residuo, prossima rata, prove dei pagamenti');
const { S } = await da('state.js'), M = await da('conti/mutui.js'), PA = await da('conti/personale-auto.js');
const doc = (id, genere, doc, dataDoc = '', x = {}) => ({ id: 'mt-' + id, tipo: 'mutuoDoc', impronta: id, nomeFile: id + '.pdf', esito: 'ok', letto: '2026-11-01', lettore: 1, genere, doc, dataDoc, ...x });
const PIANO = X.leggiPiano(piano()), SEM = X.leggiPiano(sem), B3 = X.leggiPiano(b360);
S.econfig = [doc('a', 'piano', PIANO, '2026-01-10'), doc('b', 'piano', SEM), doc('c', 'piano', B3)];
// orologio delle prove: 25/11/2026
const k = V.findIndex(r => r.data === '2026-10-31');
let m = M.mutuo('99901');
t('debito residuo dopo l\'ultima rata passata', m.residuo === V[k].res && m.prossima.data === '2026-11-30' && m.mancano === N - k - 1, [m.residuo, V[k].res]);
t('senza addebiti letti lo dice', m.senzaProva === k && m.provataFino === null, m.senzaProva);
t('Banca 360: residuo da quanto erogato, resto da ricevere', M.mutuo('99903').residuo === 7500 && M.mutuo('99903').daErogare === 2000 && M.mutuo('99903').senzaProva === 0, M.mutuo('99903'));
t('mutui aperti in ordine di debito', M.mutui().map(x => x.chiave).join() === '99901,99903,99902');
t('rate da pagare fra due date', M.rateFra('2026-11-25', '2026-12-31').map(x => x.m.chiave + x.r.data.slice(5)).join() === '9990111-30,9990112-31,9990312-31,9990212-31', M.rateFra('2026-11-25', '2026-12-31').map(x => x.m.chiave + x.r.data));
const Y = M.perAnno();
t('anno per anno: il capitale dell\'anno è quanto scende il debito', Y[0].anno === 2026 && Y.length === 6 && Y.slice(1).every((y, i) => Math.abs(Y[i].residuo - y.residuo - y.capitale) < 0.02) && Math.abs(Y[5].residuo) < 0.01, Y);
const banca = (id, descrizione, data, importo) => ({ id: 'bk-' + id, tipo: 'banca', voce: 'rata', descrizione, data, importo });
S.econfig = [...S.econfig, banca(1, 'ADDEBITO RATA MUTUO *026/099901/065 SCAD.:30/11/2026 CAP.: 850,10 INT.: 120,20 SPESE: 3,00', '2026-11-25', 973.3), banca(2, 'PAGAMENTO RATA MUTUO Mutuo n. 00000077777 EUR Rata n.002/Scadenza 30.06.2026 E 100,00 Quota capitale E 50,00', '2026-06-30', 56)];
m = M.mutuo('99901');
t('addebito in banca: rata pagata con l\'importo vero', m.rate[k + 1].prova === 'banca' && m.rate[k + 1].totale === 973.3 && m.prossima.data === '2026-12-31' && m.residuo === V[k + 1].res && m.provataFino === '2026-11-30' && m.senzaProva === 0, m.rate[k + 1]);
t('rate in banca di un mutuo senza piano', M.senzaPiano().join() === '77777');
S.econfig = [...S.econfig, doc('d', 'certificazione', X.leggiCertificazione(cert))];
t('certificazione: torna con il piano e dà la data di firma', M.mutuo('99901').certificati[0].torna === (V.find(r => r.data === '2024-12-31').res === V[41].res) && M.mutuo('99901').stipula === '2021-07-08', M.mutuo('99901').certificati);
S.econfig = [...S.econfig, doc('e', 'piano', { ...PIANO, tasso: 4 }, '2026-10-01')];
t('due piani dello stesso mutuo: vale il più recente', M.mutuo('99901').tasso === 4 && M.mutui().length === 3);
await M.salvaNote('99901', { nome: 'Terreni', estinto: '2026-11-01' });
m = M.mutuo('99901');
t('nome scelto ed estinzione anticipata', m.nome === 'Terreni' && !m.aperto && m.residuo === 0 && !M.rateFra('2026-01-01', '2099-01-01').some(x => x.m.chiave === '99901'), m.nome);
await M.salvaNote('99901', { estinto: '' });
t('tolta la data torna aperto', M.mutuo('99901').aperto && M.mutuo('99901').nome === 'Terreni');

sezione('5. Scadenziario e movimenti');
let r = PD.rataMutuo('ADDEBITO RATA MUTUO *026/099901/061 SCAD.:31/07/2026 CAP.: 850,10 INT.: 120,20 SPESE: 3,00');
t('descrizione CrediFriuli', r.numero === '099901' && r.rata === 61 && r.scadenza === '2026-07-31' && r.capitale === 850.1 && r.interessi === 120.2, r);
const sc = PA.scadenze({ da: '2026-11-25', a: '2026-12-31' }).filter(x => x.genere === 'mutuo');
t('scadenze dal piano, una sola volta per rata', sc.length === 3 && sc.every(x => x.go.sub === 'mutui'), sc);
S.econfig = [...S.econfig, ...[[8, '08-31'], [9, '09-30'], [10, '10-31']].map(([i, d]) => banca('x' + i, `ADDEBITO RATA MUTUO *026/099901/0${i + 54} SCAD.:${d.split('-').reverse().join('/')}/2026 CAP.: 850,10 INT.: 120,20 SPESE: 3,00`, '2026-' + d, 973.3))];
t('un mutuo con il piano non chiede più conferma delle rate', PA.pianiRate().some(p => p.numero === '099901') && !PA.dubbiRate().some(d => d.testo.includes('099901')), PA.dubbiRate());

sezione('6. Pagina');
const { UI } = await da('state.js'), VC = await da('views/conti.js');
UI.sub.conti = 'mutui'; UI.f.mt_id = '';
let h = VC.render().html;
t('elenco con totali ed esportazione', h.includes('Debito residuo') && h.includes('data-ids="mtlista,mtanni"') && h.includes('Terreni') && h.includes('77777'));
UI.f.mt_id = '99901'; h = VC.render().html;
t('scheda con tutte le rate', h.includes('data-ids="mtrate"') && h.includes('Vista in banca') && h.includes('La banca certifica'));
UI.f.mt_id = ''; S.econfig = []; h = VC.render().html;
t('senza documenti niente tabelle', !h.includes('mtlista') && h.includes('class="card"'));
t('testo vuoto = non letto, contratto = altro', M.classificaMutuo('').esito === 'nonletto' && M.classificaMutuo('Contratto di mutuo').esito === 'altro' && M.classificaMutuo(sem).esito === 'ok');
fine('Mutui');
