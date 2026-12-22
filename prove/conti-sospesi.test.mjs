// Prove della pagina "In sospeso" (js/conti/sospesi.js) con dati INVENTATI: che cosa viene segnalato, quanto e con che gravità.
// L'orologio delle prove è fermo al 25/11/2026. Uso: npm test   oppure   node prove/conti-sospesi.test.mjs
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
const ROOT = new URL('../js', import.meta.url).href;
const { S } = await import(ROOT + '/state.js');
await import(ROOT + '/conti/dati.js');
const Q = await import(ROOT + '/conti/sospesi.js');

const ditte = { ALFA: '01111111111', BETA: '02222222222', GAMMA: '03333333333' };
const fatt = (id, ditta, data, totale, o = {}) => ({ id, tipo: 'Acquisto', data, numero: id, controparte: ditta, piva: ditte[ditta], totale, imponibile: totale, controllo: 'OK', imp: 'impronta-' + id, righe: [{ descrizione: 'voce di prova', categoria: 'Sementi', importo: totale }], ...o });
const banca = (...mesi) => mesi.map((m, i) => ({ id: 'bk-' + i, tipo: 'banca', data: m + '-15', importo: 1, voce: 'commissioni' }));
const metti = o => { for (const c of ['fatture', 'econfig', 'bilanci', 'paghe', 'pagamenti', 'capi', 'eventi', 'latte', 'campi', 'config']) S[c] = o[c] || []; };
const gruppo = (G, id) => (G.find(g => g.id === id) || { voci: [] }).voci;

/* ---------------------------------------------------------------- */
sezione('1. Fatture non trovate nei movimenti della banca');
metti({
  econfig: banca('2025-03', '2025-04', '2025-06'),
  fatture: [
    fatt('a', 'ALFA', '2025-03-10', 122),                                                   // ditta che negli estratti compare → da guardare
    fatt('b', 'ALFA', '2025-02-01', 500, { scadenza: '2025-04-10' }),                        // conta il mese della scadenza
    fatt('c', 'ALFA', '2025-03-05', 500, { pagamentiBanca: [{ mov: 'm1', data: '2025-03-20', importo: 200 }] }), // restano 300
    fatt('d', 'ALFA', '2025-03-06', 80, { pagamentiBanca: [{ mov: 'm2', data: '2025-03-21', importo: 80 }] }),   // pagata: fuori
    fatt('e', 'BETA', '2025-03-07', 90),                                                    // ditta mai vista negli estratti → altro conto
    fatt('f', 'BETA', '2025-04-07', 70, { pagamento: 'MP12' }),                              // RiBa
    fatt('g', 'ALFA', '2025-03-08', 60, { pagamento: 'MP01 contanti' }),                     // contanti: fuori
    fatt('h', 'ALFA', '2025-05-08', 60),                                                    // maggio non è caricato: fuori
    fatt('i', 'ALFA', '2025-06-08', 60),                                                    // ultimo mese caricato: può ancora arrivare
    fatt('l', 'ALFA', '2025-03-08', -60),                                                   // nota di credito: fuori
  ],
});
t('mesi coperti dagli estratti conto', [...Q.mesiBanca()].sort().join() === '2025-03,2025-04,2025-06', [...Q.mesiBanca()]);
const NA = Q.nonAbbinate();
t('trovate solo quelle giuste, in ordine di data', NA.righe.map(x => x.f.id).join() === 'b,c,e,a,f', NA.righe.map(x => x.f.id));
const na = id => NA.righe.find(x => x.f.id === id);
t('pagata in parte: resta 300', na('c').residuo === 300 && na('c').stato === 'in parte', na('c'));
t('vale il mese della scadenza', na('b').atteso === '2025-04');
t('ditta mai vista e RiBa separate dalle altre', na('a').altrove === '' && na('e').altrove === 'conto' && na('f').altrove === 'riba');
let G = Q.sospesi(), B = gruppo(G, 'banca');
t('banca: un avviso per 3 fatture (122 + 500 + 300 = 922 €), poi RiBa e altro conto solo informativi', B.length === 3 && B[0].n === 3 && B[0].liv === 'warn' && /922 €/.test(B[0].s) && B[1].liv === 'info' && B[1].n === 1 && B[2].liv === 'info' && B[2].n === 1, B);
metti({ fatture: [fatt('a', 'ALFA', '2025-03-10', 122)] });
t('senza estratti conto: nessuna accusa, solo l\'invito a caricarli', Q.nonAbbinate().righe.length === 0 && /Nessun estratto/.test(gruppo(Q.sospesi(), 'banca')[0].t));

/* ---------------------------------------------------------------- */
sezione('2. Fatture da sistemare e fatture mancanti');
const el = (anno, righe) => ({ id: 'el-Acquisto-' + anno, tipo: 'Acquisto', anno, righe });
metti({
  econfig: [el(2025, [
    { numero: 'a', data: '2025-03-10', piva: ditte.ALFA, totale: 122 },
    { numero: 'b', data: '2025-03-12', piva: ditte.BETA, totale: 75 },                       // caricata con 50 €
    { numero: '77', data: '2025-07-01', piva: ditte.GAMMA, totale: 300 },                    // manca
    { numero: '78', data: '2025-07-02', piva: ditte.GAMMA, totale: 40, tipologia: 'TD02' },  // acconto: non è da caricare
  ]), el(2020, [{ numero: '1', data: '2020-01-01', piva: ditte.ALFA, totale: 1 }])],
  fatture: [
    fatt('a', 'ALFA', '2025-03-10', 122),
    fatt('b', 'BETA', '2025-03-12', 50, { controllo: 'righe 50 ≠ imponibile 60', righe: [{ descrizione: 'boh', categoria: 'Da classificare', importo: 30 }, { descrizione: 'boh', categoria: 'Da classificare', importo: 20 }] }),
    fatt('c', 'GAMMA', '2025-03-14', 200, { imp: '', file: 'c.pdf', righe: [{ descrizione: 'Visura catastale', categoria: 'Animali domestici', importo: 200 }] }),
  ],
});
G = Q.sospesi();
const F = gruppo(G, 'fatture');
t('una correzione da approvare (visura catastale finita fra gli animali)', F[0].n === 1 && F[0].liv === 'err' && F[0].go.sub === 'sistema', F);
t('due righe da classificare per 50 €', F[1].n === 2 && /^50 €/.test(F[1].s) && F[1].go.anno === 2025, F[1]);
t('una fattura da verificare', F[2].n === 1 && F[2].go.v === 'verifica' && F.length === 3, F[2]);
const M = gruppo(G, 'mancanti');
t('una fattura mancante da 300 €, l\'acconto non conta', M[0].liv === 'err' && M[0].n === 1 && /300 €/.test(M[0].s), M[0]);
t('una con importo diverso', M[1].liv === 'warn' && M[1].n === 1 && M[1].go.v2 === 'diversa', M[1]);
t('una caricata che non è nell\'elenco', M[2].liv === 'info' && M[2].n === 1 && M[2].go.v2 === 'inpiu', M[2]);
t('elenco di un anno senza fatture: non si può confrontare', M[3].liv === 'info' && /2020 \(1\)/.test(M[3].s) && M.length === 4, M[3]);
t('un documento senza originale', gruppo(G, 'documenti').length === 1 && gruppo(G, 'documenti')[0].n === 1, gruppo(G, 'documenti'));

/* ---------------------------------------------------------------- */
sezione('3. Conto economico, dichiarazione IVA e dati tecnici');
t('anno passato senza conto economico', gruppo(G, 'bilancio').length === 1 && /2025: conto economico vuoto/.test(gruppo(G, 'bilancio')[0].t), gruppo(G, 'bilancio'));
const conto = (codice, descrizione, importo) => ({ blocco: 0, sezione: 'COSTI', conto: codice, descrizione, valori: { progressivo: importo }, dubbi: 0, dettagli: [] });
const conCe = (o, x = {}) => metti({
  fatture: [fatt('a', 'ALFA', '2025-03-10', 1000, { righe: [{ descrizione: 'mangime', categoria: 'Mangimi e materie prime', importo: 1000 }] }), fatt('v', 'BETA', '2025-03-10', 5000, { tipo: 'Vendita', righe: [{ descrizione: 'latte', categoria: 'Latte', importo: 5000, quantita: 10000, um: 'l' }] })],
  bilanci: [{ id: '2025', ...o }], ...x });
conCe({ ce: { 8: 5000, 30: 690, 37: 310 }, bilancino: { dati: { blocchi: [{}], conti: [conto('66/54/001', 'MANGIMI', 690), conto('66/99/001', 'ACQUISTI VARI ZOOTECNIA', 300), conto('66/99/002', 'ACQUA PER ALLEVAMENTO ZOOTECNICO', 10)] } } });
G = Q.sospesi(); let C = gruppo(G, 'bilancio');
t('senza ammortamenti, alimenti sotto il 70% (690 su 1.000), senza stato patrimoniale, senza IVA', C.map(v => v.liv).join() === 'warn,err,info,info' && /ammortamenti/.test(C[0].t) && /alimenti/.test(C[1].t) && /patrimoniale/.test(C[2].t) && /IVA/.test(C[3].t), C.map(v => v.t));
const ca = Q.contiAlimenti(2025);
t('proposto solo il conto che sembra di alimenti, non l\'acqua né quello già a posto', ca.length === 1 && ca[0].conto === '66/99/001' && ca[0].importo === 300, ca);
await Q.applicaAlimenti([]); t('senza scelte non cambia niente', !S.econfig.length);
conCe({ ce: { 8: 5000, 30: 700, 65: 100 }, sp: { 44: 1 }, iva: { voci: {} } });
t('al 70% giusto e con tutto il resto caricato: niente da segnalare', gruppo(Q.sospesi(), 'bilancio').length === 0, gruppo(Q.sospesi(), 'bilancio'));
let T = gruppo(Q.sospesi(), 'tecnici');
t('dati tecnici: mancano ULA, vacche e superficie; i litri ci sono dalle fatture', T.length === 1 && T[0].liv === 'warn' && T[0].n === 3 && !/latte/.test(T[0].t), T);
conCe({ ce: { 8: 5000, 65: 1 }, dim: { ula: 2, sau: 50 }, analisi: { vacche: 10 } });
t('dati tecnici completi', gruppo(Q.sospesi(), 'tecnici').length === 0, gruppo(Q.sospesi(), 'tecnici'));

sezione('4. Conteggio per la Panoramica');
conCe({ ce: { 8: 5000, 30: 690 } });
const tutte = Q.sospesi().flatMap(g => g.voci);
t('contano solo errori e avvisi, non le informazioni', Q.quanteAperte() === tutte.filter(v => v.liv !== 'info').length && Q.quanteAperte() === 3, tutte.map(v => v.liv + ' ' + v.t));
metti({}); t('azienda vuota: solo l\'invito a caricare l\'estratto conto', Q.quanteAperte() === 0 && Q.sospesi().length === 1, Q.sospesi());
t('mesi scritti in chiaro', Q.fmtMesi(['2025-06', '2025-03']) === '2 mesi fra mar 2025 e giu 2025' && Q.fmtMesi(['2025-03']) === 'mar 2025');
fine('conti-sospesi');
