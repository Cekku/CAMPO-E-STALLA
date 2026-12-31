// Prove delle distinte RiBa (effetti-parse.js, effetti.js) con ditte e importi INVENTATI: lettura, fattura trovata, note di credito,
// niente doppioni con l'estratto conto, rilettura una volta sola dall'archivio.
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
import { modulo } from './lettori.mjs';
import { Pagina, creaPdf } from './documenti/pdf.mjs';
const { S } = await modulo('state.js');
const IM = await modulo('conti/importa.js'), B = await modulo('conti/banca.js'), PF = await modulo('conti/pagamenti-fatture.js');
const EP = await modulo('conti/effetti-parse.js'), EF = await modulo('conti/effetti.js'), AU = await modulo('conti/automatico.js');

const eu = n => n.toLocaleString('it-IT', { minimumFractionDigits: 2, useGrouping: true });
// ditta = una riga (accanto al riferimento) o due (sopra e sotto), come le stampa la banca
const distinta = (eff, { data = '10/09/2026', tipo = 'Pagamento', totale, senzaData } = {}) => {
  const p = new Pagina(); const s = { size: 8 };
  p.t(268, 145, 'ELENCO DISTINTE', s); p.t(139, 177, 'TIPOLOGIA', s); p.t(319, 177, 'NUMERO DISPOSIZIONI', s); p.t(505, 177, 'IMPORTO', s);
  p.t(35, 201, '1', s); p.t(57, 201, tipo + ' effetti', s); p.t(263, 201, String(eff.length), s); p.t(525, 201, eu(totale ?? eff.reduce((a, e) => a + e[2], 0)), s);
  let y = 301; for (const [rif, ditta, imp] of eff) {
    p.t(35, y, '1', s); p.t(58, y, rif, s); p.t(440, y, eu(imp), s); p.t(484, y, '€', s); p.t(505, y, tipo + ' effetti', s);
    if (Array.isArray(ditta)) { p.t(263, y - 5, ditta[0], { size: 7 }); p.t(263, y + 5, ditta[1], { size: 7 }); } else p.t(263, y, ditta, { size: 7 }); y += 25;
  }
  p.t(100, 806, senzaData ? 'Pagina 1 di 1' : data + ' - 17:42:49 - Denominazione: AZIENDA AGRICOLA FINTA', s); return creaPdf([p]);
};
const fatt = (id, totale, scadenza, controparte = 'MANGIMI FINTI SRL', altro = {}) => Object.assign({ id, numero: id, data: scadenza.slice(0, 5) + '08-10', scadenza, totale, controparte, tipo: 'Acquisto', pagamento: 'MP12 RIBA', piva: '01234567890', righe: [] }, altro);
const reset = (fatture = []) => { S.fatture = fatture; S.econfig = []; S.pagamenti = []; S.paghe = []; S.bilanci = []; };
const leggi = async (b, nome = 'd.pdf') => { const o = []; await IM.leggiDocumento(nome, b, o); return o[0]; };
const F = id => S.fatture.find(f => f.id === id); const stato = id => PF.statoPagamento(F(id)).stato;
const MF = ['MANGIMI FINTI S.R.L. VIA', 'DEI PIOPPI 12 PAESE'];

sezione('1. Lettura');
let e = await EP.leggiEffetti(distinta([['2026A0000001', MF, 1500], ['2026A0000002', 'CO.PRO. PROVA SRL VIA ROMA', 200.5]]));
t('due effetti con ditta senza indirizzo, importo e data', e.length === 2 && e[0].beneficiario === 'MANGIMI FINTI S.R.L.' && e[0].importo === 1500 && e[1].importo === 200.5 && /^CO\.PRO\. PROVA SRL$/.test(e[1].beneficiario) && e[0].data === '2026-09-10', e);
let err = ''; try { await EP.leggiEffetti(distinta([['2026A0000001', MF, 1500]], { totale: 1600 })); } catch (x) { err = x.message; }
t('il totale non torna con quello della banca: non vale', /1600,00/.test(err), err);
e = await EP.leggiEffetti(distinta([['2020A0000001', MF, 10]], { senzaData: true }), undefined, 'Ditta - 2020-07-30.pdf');
t('senza data nella pagina: quella nel nome del file', e[0].data === '2020-07-30', e);
t('sigle con punti, spazi e iniziali; ditte diverse no', EF.stessaDitta('COPRO PROVA SRL', 'CO.PRO. PROVA S.R.L.') && EF.stessaDitta('F.I.N.T.A. SRL', 'F I N T A SRL') && EF.stessaDitta('ALFA GOMME SERVIZIO SRL', 'AGS') && !EF.stessaDitta('MANGIMI FINTI SRL', 'OFFICINA INVENTATA SNC'));

sezione('2. Fattura trovata');
reset([fatt('a', 1500, '2026-09-20'), fatt('b', 1500, '2026-12-31'), fatt('c', 1500, '2026-09-20', 'OFFICINA INVENTATA SNC')]);
const una = distinta([['2026A0000001', MF, 1500]]); let r = await leggi(una);
t('stessa ditta, importo e scadenza vicina', r.etichetta === 'Distinta RiBa' && r.righe[0].fatt.join() === 'a' && r.righe[0].motivo === 'scadenza e importo', r.righe);
t('la data è quella della scadenza', r.righe[0].data === '2026-09-20');
await B.salvaRighe(r.righe, 'd.pdf'); t('fattura pagata', stato('a') === 'pagata' && stato('b') !== 'pagata');
r = await leggi(una); t('la stessa distinta di nuovo: già registrata', r.righe[0].gia && !r.righe[0].sel);
reset([fatt('a', 1000, '2026-09-20'), fatt('n', -100, '2026-09-20', undefined, { tipoDoc: 'TD04' }), fatt('b', 600, '2026-09-20')]);
r = await leggi(una); t('due fatture meno la nota di credito', r.righe[0].fatt.length === 3 && r.righe[0].motivo === 'scadenza e importo', r.righe);
await B.salvaRighe(r.righe, 'd.pdf');
t('tutte chiuse, e i soldi usciti sono quelli della RiBa', ['a', 'b', 'n'].every(x => stato(x) === 'pagata') && S.fatture.flatMap(f => f.pagamentiBanca).reduce((s, p) => s + p.importo, 0) === 1500, S.fatture.map(f => f.pagamentiBanca));
await PF.togliPagamentoFattura('b', F('b').pagamentiBanca[0].mov); t('tolto da una: si toglie da tutte, nota di credito compresa', S.fatture.every(f => !f.pagamentiBanca.length));
reset([fatt('a', 1000, '2026-09-18'), fatt('b', 500, '2026-09-20'), fatt('c', 900, '2026-09-19'), fatt('d', 600, '2026-09-21')]);
r = await leggi(una); t('due modi di fare lo stesso importo: da controllare', r.righe[0].motivo === '2 documenti insieme', r.righe);
reset([fatt('a', 1500, '2026-09-20')]);
r = await leggi(distinta([['2026A0000001', MF, 1500]], { tipo: 'Rifiuto' })); t('RiBa rifiutata: non è un pagamento', r.righe[0].tipo === 'ignora' && !r.righe[0].sel, r.righe);

reset([fatt('a', 1500, '2026-09-20', 'MANGIMI ALTRI SRL')]);
r = await leggi(una); t('altra ditta con una parola uguale: niente', r.righe[0].tipo === 'ignora', r.righe);
reset([fatt('a', 1500, '2026-09-20'), fatt('b', 1500, '2026-09-20')]); await B.salvaRighe((await leggi(una)).righe, 'd1.pdf');
r = await leggi(distinta([['2026A0000002', MF, 1500]], { data: '11/09/2026' })); t("un'altra RiBa uguale il giorno dopo è un altro pagamento", !r.righe[0].gia && r.righe[0].fatt.length === 1 && stato(r.righe[0].fatt[0]) !== 'pagata', r.righe);

sezione("3. Niente doppioni con l'estratto conto");
const mov = { data: '2026-09-29', importo: -1500, descrizione: 'PAGAMENTO EFFETTI MANGIMI FINTI SRL' };
reset([fatt('a', 1500, '2026-09-20')]); await B.salvaRighe(await B.righeEstratto([B.arricchisci({ ...mov })], 'ec.pdf'), 'ec.pdf');
r = await leggi(una); t("prima l'estratto: la distinta non ripete", stato('a') === 'pagata' && /già registrato/.test(r.righe[0].doppio || ''), r.righe);
reset([fatt('a', 1500, '2026-09-20'), fatt('z', 1500, '2026-08-20')]); await B.salvaRighe((await leggi(una)).righe, 'd.pdf');
const ec = await B.righeEstratto([B.arricchisci({ ...mov })], 'ec.pdf'); t("prima la distinta: l'estratto non ripete, nemmeno su un'altra fattura uguale", stato('a') === 'pagata' && ec[0].gia, ec);

reset([fatt('a', 1500, '2026-12-20', undefined, { data: '2026-11-01' }), fatt('b', 1500, '2027-01-20', undefined, { data: '2026-11-20' })]); await B.salvaRighe((await leggi(distinta([['2026A0000001', MF, 1500]], { data: '24/11/2026' }))).righe, 'd.pdf');
const ec2 = await B.righeEstratto([B.arricchisci({ ...mov, data: '2026-12-21' })], 'ec.pdf'); t("distinta letta prima della scadenza: l'estratto del mese dopo è lo stesso pagamento", F('a').pagamentiBanca[0].data === '2026-11-24' && ec2[0].gia && ec2[0].fatt.join() === 'a', ec2);

sezione("4. Dall'archivio, una volta sola");
let chiesti = []; const doc = { id: 1, impronta: 'uno', tipo: 'Distinta-bonifici', estensione: '.pdf', data: '2026-09-10', nome_file: 'uno.pdf', dimensione: 1000 };
const file = distinta([['2026A0000001', MF, 1500], ['2026A0000009', 'DITTA SENZA FATTURA SRL', 77]]);
globalThis.fetch = async u => { const url = new URL(u); if (url.pathname === '/documenti') { const L = url.searchParams.get('area') === '04' ? [doc] : []; return new Response(JSON.stringify({ totale: L.length, documenti: L })); } chiesti.push(url.pathname); return new Response(file, { headers: { 'X-Nome-File': 'uno.pdf' } }); };
reset([fatt('a', 1500, '2026-09-20')]);
S.econfig = [{ id: 'au-uno', tipo: 'automatico', impronta: 'uno', docId: 1, nome: 'uno.pdf', tipoDoc: 'Distinta-bonifici', data: '2026-09-10', stato: 'ignorato', lettore: 3, msg: "formato di contabile che l'app non sa leggere: il pagamento arriverà dall'estratto conto" }];
await AU.esegui(() => { }); t('la distinta lasciata fuori si rilegge e paga la fattura', stato('a') === 'pagata' && AU.record('uno').stato === 'fatto', AU.record('uno'));
t('dice quale RiBa non ha la fattura', /1 RiBa senza fattura: DITTA SENZA FATTURA SRL 77,00/.test(AU.record('uno').msg), AU.record('uno').msg);
chiesti = []; await AU.esegui(() => { }); t('secondo giro: non la richiede', !chiesti.length, chiesti);
fine();
