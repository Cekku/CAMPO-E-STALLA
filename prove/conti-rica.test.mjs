// Prove del confronto fra bilancino e fatture con lo schema RICA (js/conti/rica.js), con numeri INVENTATI.
// I conti attesi sono fatti a mano nei commenti. Uso: npm test   oppure   node prove/conti-rica.test.mjs
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
const ROOT = new URL('../js', import.meta.url).href;
const { S } = await import(ROOT + '/state.js');
const D = await import(ROOT + '/conti/dati.js');
const R = await import(ROOT + '/conti/rica.js');
const { REGOLE_PREDEFINITE } = await import(ROOT + '/conti/regole.js');
const { CE } = await import(ROOT + '/conti/schema.js');

let n = 0;
const fatt = (tipo, righe, data = '2025-05-10') => ({ id: 'f' + (++n), tipo, data, numero: String(n), controparte: 'DITTA PROVA', imponibile: righe.reduce((s, r) => s + r[1], 0), righe: righe.map(([categoria, importo]) => ({ descrizione: 'voce di prova', categoria, importo })) });
const conto = (sezione, codice, descrizione, importo) => ({ blocco: 0, sezione, conto: codice, descrizione, valori: { progressivo: importo }, dubbi: 0, dettagli: [] });
const metti = o => { S.fatture = o.fatture || []; S.econfig = [{ id: 'cfg', ...(o.cfg || {}) }]; S.bilanci = o.bilanci || []; S.paghe = []; S.pagamenti = []; };

/* ---------------------------------------------------------------- */
sezione('1. A quale voce va ogni categoria');
metti({});
for (const [tp, c, v] of [
  ['Vendita', 'Latte', 'latte'], ['Vendita', 'Premi e trattenute latte', 'latte'], ['Vendita', 'Vitelli', 'animali'], ['Vendita', 'Cereali e foraggi', 'vegetali'], ['Vendita', 'Servizi e contoterzi', 'contoterziAtt'], ['Vendita', 'Energia', 'connesse'], ['Vendita', 'Altri prodotti', 'altriProd'],
  ['Acquisto', 'Sementi', 'sementi'], ['Acquisto', 'Concimi', 'concimi'], ['Acquisto', 'Fitofarmaci', 'difesa'], ['Acquisto', 'Mangimi e materie prime', 'mangimi'], ['Acquisto', 'Integratori e additivi', 'mangimi'],
  ['Acquisto', 'Farmaci e prodotti veterinari', 'veterin'], ['Acquisto', 'Azoto e fecondazione', 'veterin'], ['Acquisto', 'Carburanti e lubrificanti', 'meccan'], ['Acquisto', 'Energia elettrica, acqua e gas', 'energia'],
  ['Acquisto', 'Contoterzisti', 'contoterzi'], ['Acquisto', 'Lavori e riparazioni', 'manutenz'], ['Acquisto', 'Consulenze e servizi professionali', 'consulenze'], ['Acquisto', 'Affitti di terreni', 'affitti'], ['Acquisto', 'Teli, film e reti', 'altriFc'], ['Acquisto', 'Smaltimento rifiuti', 'altreSpese'],
  ['Acquisto', 'Acquisto bestiame', 'bestiame'],                          // investimento per i centri, ma nel bilancino è un costo
  ['Acquisto', 'Materiali edili e calcestruzzo', null], ['Acquisto', 'Investimenti: fabbricati e impianti', null],
]) t(`${tp} "${c}" → ${v}`, R.voceCategoria(tp, c) === v, R.voceCategoria(tp, c));
metti({ cfg: { ricaCat: { 'Acquisto|Concimi': 'sementi', 'Acquisto|Sementi': 'fuori' } } });
t('la scelta del titolare vince, "fuori" esclude', R.voceCategoria('Acquisto', 'Concimi') === 'sementi' && R.voceCategoria('Acquisto', 'Sementi') === null);
metti({});
const tutte = [...new Set(REGOLE_PREDEFINITE.map(r => (r[3] || 'Acquisto') + '|' + r[2]))];
t('ogni categoria delle regole ha una voce che esiste (o è un investimento)', tutte.every(k => { const [tp, c] = k.split('|'); const v = R.voceCategoria(tp, c); return v ? !!R.VOCE[v] : /investiment|edili/i.test(c); }), tutte.length);

sezione('2. Righe del conto economico');
// ogni riga da scrivere del conto economico deve stare in una voce RICA, e in una sola: altrimenti un importo sparisce o conta due volte
const dentro = CE.filter(x => x.in).map(x => [x.row, R.VOCI.filter(v => [...(v.ce || []), ...(v.meno || []), ...(v.det || [])].includes(x.row)).length]);
const fuori = dentro.filter(x => x[1] !== 1).map(x => x[0]);
t('ogni riga del conto economico sta in una voce sola', fuori.length === 0, fuori);
t('riga del CE → voce', R.voceDiRiga(30).k === 'mangimi' && R.voceDiRiga(87).k === 'finanza' && R.voceDiRiga(999) === null);

/* ---------------------------------------------------------------- */
sezione('3. Confronto di un anno');
const dati = { blocchi: [{}], conti: [
  conto('RICAVI', '58/10/001', 'VENDITA LATTE', 200000), conto('COSTI', '66/54/001', 'MANGIMI', 40000),
  conto('COSTI', '66/99/001', 'ACQUISTI VARI ZOOTECNIA', 50000), conto('COSTI', '68/99/001', 'ALTRI SERVIZI', 30000), conto('COSTI', '70/05/010', 'FITTI PASSIVI', 5000)] };
const ce = { 8: 200000, 30: 40000, 37: 50000, 50: 30000, 52: 5000, 57: 20000, 65: 10000, 20: 15000, 87: 1000, 82: 200 };
const FATT = () => [
  fatt('Vendita', [['Latte', 199000], ['Vitelli', 8000]]), fatt('Acquisto', [['Mangimi e materie prime', 85000], ['Spese accessorie e contributi', 300]]),
  fatt('Acquisto', [['Contoterzisti', 28000]]), fatt('Acquisto', [['Affitti di terreni', 5500]]), fatt('Acquisto', [['Acquisto bestiame', 6000]]), fatt('Acquisto', [['Materiali edili e calcestruzzo', 9000]]),
  fatt('Vendita', [['Latte', 77777]], '2024-05-10')];
metti({ fatture: FATT(), bilanci: [{ id: '2025', ce, bilancino: { dati } }] });
const X = R.confronto(2025), V = Object.fromEntries(X.voci.map(v => [v.k, v]));
t('latte: 200.000 nel bilancino, 199.000 nelle fatture (l\'altro anno fuori)', V.latte.bil === 200000 && V.latte.fatt === 199000 && V.latte.diff === 1000, V.latte);
t('i costi sono negativi: mangimi −40.000 e −85.000, differenza 45.000', V.mangimi.bil === -40000 && V.mangimi.fatt === -85000 && V.mangimi.diff === 45000, V.mangimi);
t('le voci senza fatture non hanno differenza (salari, ammortamenti, PAC)', ['salari', 'ammort', 'pac'].every(k => V[k].diff === null && V[k].fatt === null), V.salari);
t('gli investimenti restano fuori', X.fuoriInv === 9000, X.fuoriInv);
// bilancino: PLV 200.000 + 15.000 PAC = 215.000; costi correnti 40.000 + 50.000 + 30.000 = 120.000; VA 95.000;
// pluriennali 10.000; distribuiti 20.000 + 5.000 = 25.000; RO 60.000; gestione 200 − 1.000 = −800; RN 59.200
const TB = X.totBil; t('totali del bilancino', TB.plv === 215000 && TB.atco === 0 && TB.rta === 215000 && TB.cc === -120000 && TB.va === 95000 && TB.cp === -10000 && TB.rd === -25000 && TB.ro === 60000 && TB.ge === -800 && TB.rn === 59200, TB);
t('il reddito netto RICA è l\'utile del conto economico', TB.rn === D.calc(2025).ce[105], D.calc(2025).ce[105]);
// fatture: PLV 207.000; costi correnti 85.000 + 300 + 28.000 + 6.000 = 119.300; VA 87.700; affitti 5.500 → RN 82.200
const TF = X.totFatt; t('totali delle fatture', TF.plv === 207000 && TF.cc === -119300 && TF.va === 87700 && TF.rd === -5500 && TF.rn === 82200, TF);
t('i conti del bilancino stanno nella loro voce', V.mangimi.conti.length === 1 && V.altriAcq.conti[0].importo === 50000 && V.altriAcq.conti[0].contenitore === true && V.affitti.conti[0].conto === '70/05/010', V.altriAcq.conti);
t('cosa c\'è', X.haBil && X.daBilancino && X.haFatt && !X.paghe);

sezione('4. Differenze e conti generici da spostare');
const diff = R.differenze(X);
t('solo le differenze da 2.000 € in su, dalla più grande', diff.map(d => d.voce).join() === 'altriAcq,mangimi,altriServ,contoterzi,animali,bestiame', diff.map(d => d.voce + ' ' + d.diff));
const p = k => diff.find(d => d.voce === k).proposta;
// merci 50.000 contro 45.000 che mancano ai mangimi (1,11); servizi 30.000 contro 28.000 dei contoterzisti (1,07)
t('conto generico degli acquisti proposto per i mangimi', p('mangimi') && p('mangimi').chiave === '66/99/001' && p('mangimi').riga === 30, p('mangimi'));
t('conto generico dei servizi proposto per i contoterzisti', p('contoterzi') && p('contoterzi').chiave === '68/99/001' && p('contoterzi').riga === 40, p('contoterzi'));
t('niente proposta dove l\'importo non c\'entra (bestiame 6.000)', p('bestiame') === null);
t('spiegazione giusta per il verso della differenza', /Nelle fatture ci sono 45\.000 € in più/.test(diff[1].testo) && /vendita hanno/.test(diff.find(d => d.voce === 'animali').testo), diff[1].testo);
// il titolare sposta il conto generico sui mangimi: il conto va nella voce giusta
metti({ fatture: FATT(), cfg: { contiUtente: { '66/99/001': 30 } }, bilanci: [{ id: '2025', ce: { ...ce, 30: 90000, 37: 0 }, bilancino: { dati } }] });
const Y = R.confronto(2025), VY = Object.fromEntries(Y.voci.map(v => [v.k, v]));
t('dopo lo spostamento: mangimi con due conti, −90.000 contro −85.000', VY.mangimi.conti.length === 2 && VY.mangimi.diff === -5000 && VY.altriAcq.diff === 0, VY.mangimi);
t('lo spostamento non cambia il risultato', Y.totBil.rn === 59200 && Y.totBil.cc === -120000, Y.totBil);

// un conto generico di merci non si propone per un servizio, anche se l'importo è uguale
metti({ fatture: [fatt('Acquisto', [['Contoterzisti', 28000]])], bilanci: [{ id: '2025', ce: { 37: 28000 }, bilancino: { dati: { blocchi: [{}], conti: [conto('COSTI', '66/99/001', 'ACQUISTI VARI ZOOTECNIA', 28000)] } } }] });
t('merci generiche mai proposte per i contoterzisti', R.differenze(R.confronto(2025)).every(d => d.proposta === null), R.differenze(R.confronto(2025)));

metti({});
const Z = R.confronto(2025); t('anno senza dati: tutto a zero e nessuna differenza', !Z.haBil && !Z.haFatt && Z.totBil.rn === 0 && R.differenze(Z).length === 0, Z.totBil);
fine('conti-rica');
