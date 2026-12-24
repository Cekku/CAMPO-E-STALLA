// Prove degli estratti conto in PDF letti fino alla 1.101.2, che perdevano i movimenti con la data e l'importo ad altezze un po'
// diverse: lettura (banca.js), rilettura una volta sola e niente doppioni (automatico.js), scelta della fattura e F24.
// Dati INVENTATI; il ponte dell'archivio è finto (fetch), i PDF si fanno qui con prove/documenti/pdf.mjs.
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
import { modulo } from './lettori.mjs';
import { Pagina, creaPdf } from './documenti/pdf.mjs';
const { S } = await modulo('state.js');
const B = await modulo('conti/banca.js');
const P = await modulo('conti/paghe.js');
const AU = await modulo('conti/automatico.js');

const IBAN = 'IT60X0542811101000000123456';
// [giorno/mese, importo con il segno, righe della descrizione, storto]: storto = descrizione 4 punti sopra la data e importo
// 0,8 sotto, come nelle stampe vere che il lettore vecchio leggeva a metà
const lista = (mov, anno = 2025) => {
  const p = new Pagina(); p.t(40, 40, 'LISTA MOVIMENTI', { size: 9, font: 'B' }); p.t(40, 52, 'SALDO CONTABILE + 1.000,00 €');
  p.t(40, 65, 'DATA MOV.'); p.t(90, 65, 'VALUTA'); p.t(200, 65, 'IMPORTO'); p.t(310, 65, 'DESCRIZIONE');
  let y = 95; for (const [g, imp, desc, storto] of mov) { const d = `${g}/${anno}`; p.t(40, y, d); p.t(90, y, d); p.d(230, y + (storto ? 0.8 : 0), imp); desc.forEach((x, i) => p.t(310, y - (storto ? 4 : 0) + 9 * i, x)); y += 9 * desc.length + 14; }
  return creaPdf([p]);
};
const bonifico = (chi, causale) => [`BONIFICO A FAVORE DI ${chi}`, `RICON. ${causale}`];
const M = 'MANGIMI FINTI SRL', O = 'OFFICINA INVENTATA SNC';
const fatt = (id, numero, data, totale, controparte = M, altro = {}) => Object.assign({ id, numero, data, totale, controparte, tipo: 'Acquisto', piva: '01234567890', righe: [] }, altro);
// una fattura sempre presente: i documenti si prendono dal primo anno con le fatture
const vecchia = () => fatt('z', '1', '2025-01-05', 1, 'DITTA PRIMA');
const reset = (fatture = [vecchia()]) => { S.fatture = fatture; S.econfig = []; S.pagamenti = []; S.paghe = []; S.bilanci = []; };
const pagata = id => (S.fatture.find(f => f.id === id).pagamentiBanca || []).length;
const mov = (data, importo, chi, causale) => B.arricchisci({ data, importo, descrizione: `BONIFICO A FAVORE DI ${chi} RICON. ${causale}` });

sezione('1. Lettura');
const riempi = Array.from({ length: 9 }, (_, i) => [`0${i + 1}/12`, '-10,00', bonifico(['ALFA', 'BETA', 'GAMMA', 'DELTA', 'SIGMA', 'OMEGA', 'KAPPA', 'LAMBDA', 'THETA'][i] + ' SRL', 'ACQUISTO')]);
const base = [...riempi, ['12/12', '-1.000,00', bonifico(M, 'SALDO FATTURA N. 41')], ['15/12', '-300,00', bonifico(O, 'SALDO FATTURA N. 77'), true], ['16/12', '+500,00', ['BONIFICO DA CASEIFICIO FINTO SPA'], true]];
let l = await B.leggiEstrattoPdf(lista(base));
t('data e importo ad altezze diverse: nessun movimento perso', l.length === base.length && l.filter(m => m.recuperato).map(m => m.importo).join() === '-300,500', l);
t('la descrizione è quella del suo movimento', /OFFICINA INVENTATA SNC RICON\. SALDO FATTURA N\. 77$/.test(l.find(m => m.importo === -300).descrizione) && l.find(m => m.importo === -300).data === '2025-12-15', l.find(m => m.importo === -300));
const tre3 = n => [`BONIFICO A FAVORE DI ${M}`, 'ID.MSG.:PROVA0001 ID.END TO END:PROVA0002', `RICON. SALDO FATTURA N. ${n}`];
reset([fatt('a', '41', '2025-11-25', 1000), fatt('b', '42', '2025-11-26', 1000)]);
l = await B.leggiEstrattoPdf(lista([...riempi.map(x => [...x, true]), ['12/12', '-1.000,00', tre3(42), true]]));
t('pagina tutta storta, descrizione di tre righe: la causale non si perde e la fattura è la 42', /RICON\. SALDO FATTURA N\. 42$/.test(l[9].descrizione) && (await B.righeEstratto(l, 'l.pdf'))[9].fatt.join() === 'b', l[9]);
reset(); const uguali = [['12/12', '-50,00', bonifico(M, 'ACCONTO'), true], ['12/12', '-50,00', bonifico(M, 'ACCONTO')]];
let e = await B.righeEstratto(await B.leggiEstrattoPdf(lista(uguali)), 'l.pdf');
t('due movimenti identici: il codice senza x resta a quello che si leggeva già', e.length === 2 && e[0].recuperato && e[0].id === e[1].id + 'x', e.map(x => x.id));

// tabella senza spazi fra un movimento e l'altro: [altezza data, altezza valuta e importo, altezza descrizione]
const fitta = righe => { const p = new Pagina(); p.t(40, 40, 'LISTA MOVIMENTI', { size: 9, font: 'B' }); p.t(40, 65, 'DATA MOV.'); p.t(200, 65, 'IMPORTO'); for (const [yd, yi, y, g, v, imp, desc] of righe) { p.t(40, yd, g); p.t(90, yi, v); p.d(230, yi, imp); desc.forEach((x, i) => p.t(310, y + 9 * i, x)); } return creaPdf([p]); };
const D = '12/12/2025'; const tre = ['ALFA', 'BETA', 'GAMMA'].map((n, i) => [99.5 + 20 * i, 99.5 + 20 * i, 96 + 20 * i, D, D, `-${i + 1}00,00`, bonifico(n + ' SRL', 'FT ' + (i + 1))]);
l = await B.leggiEstrattoPdf(fitta(tre));
t('tabella fitta: ogni descrizione resta al suo movimento', l.length === 3 && l.every((m, i) => m.descrizione === tre[i][6].join(' ')), l.map(m => m.descrizione));
l = await B.leggiEstrattoPdf(fitta([[100, 104.4, 96.2, '15/12/2025', '16/12/2025', '-1.200,00', bonifico('ROSSI MARIO', 'STIPENDIO')]]));
t('la valuta era nella riga dell\'importo (si leggeva già, con quella data): non è un recuperato', l.length === 1 && !l[0].recuperato, l);
l = await B.leggiEstrattoPdf(fitta([[100, 100, 100, D, D, '-0,50', ['COMMISSIONI TENUTA CONTO']], [109, 109.8, 105, D, D, '-0,50', ['COMMISSIONI TENUTA CONTO']]]));
t('due righe uguali attaccate: nessuna si perde', l.length === 2 && l.every(m => /COMMISSIONI/.test(m.descrizione)), l);

/* ---- ponte finto ---- */
let docs = [], file = {}, chiesti = [];
globalThis.fetch = async u => {
  const url = new URL(u); const J = (o, status = 200) => new Response(JSON.stringify(o), { status });
  if (url.pathname === '/documenti') { const L = url.searchParams.get('area') === '04' ? docs : []; return J({ totale: L.length, documenti: L }); }
  const imp = url.pathname.split('/').pop(); chiesti.push(imp);
  return file[imp] ? new Response(file[imp], { headers: { 'X-Nome-File': imp + '.pdf' } }) : J({ errore: "il file non c'è più in quella cartella" }, 410);
};
const doc = (imp, tipo = 'Estratto-conto') => ({ id: 1, impronta: imp, tipo, estensione: '.pdf', data: '2025-12-31', nome_file: imp + '.pdf', dimensione: 1000 });
const giro = async () => { chiesti = []; return AU.esegui(() => { }); };
/** Come se il documento fosse già stato letto dal lettore vecchio: salvati solo i movimenti che trovava. */
const giaLetto = async (imp, movs, altro = {}) => {
  file[imp] = lista(movs); docs = [doc(imp)];
  const r = (await B.righeEstratto(await B.leggiEstrattoPdf(file[imp]), imp + '.pdf')).filter(x => !x.recuperato);
  await B.salvaRighe(r.filter(x => x.tipo === 'fattura' && /^(numero|nome) e importo$/.test(x.motivo)), imp + '.pdf');
  S.econfig = [...S.econfig, Object.assign({ id: 'au-' + imp, tipo: 'automatico', impronta: imp, docId: 1, nome: imp + '.pdf', tipoDoc: 'Estratto-conto', data: '2025-12-31', stato: 'fatto', msg: 'letto', conto: '', da: '2025-01-01', a: '2025-12-31' }, altro)];
};
const due = () => [fatt('a', '41', '2025-11-25', 1000), fatt('b', '77', '2025-11-26', 300, O)];

sezione('2. Rilettura una volta sola');
reset(due()); await giaLetto('ec', base);
t('prima: pagata solo la fattura che il lettore vecchio trovava', pagata('a') === 1 && !pagata('b'));
await giro(); let rec = AU.record('ec');
t('la rilettura registra il movimento recuperato e non ripete gli altri', pagata('a') === 1 && pagata('b') === 1 && rec.lettore === 3 && /riletto: 2 movimenti/.test(rec.msg), rec);
await giro(); t('secondo giro: non si rilegge e non si aggiunge niente', !chiesti.length && pagata('b') === 1, chiesti);
reset(due()); await giaLetto('ec', base, { stato: 'ignorato' }); await giro();
t('lasciato fuori da Marco: non si riprende', !chiesti.length && !pagata('b'), chiesti);
reset(due()); await giaLetto('ec', base); delete file.ec; await giro();
t('file non trovato: il record non cambia e si riprova', !AU.record('ec').lettore && AU.record('ec').da === '2025-01-01' && chiesti.join() === 'ec', AU.record('ec'));
const attesa = { id: 'm1', data: '2025-10-01', importo: 5, tipo: 'fattura', fatt: [], descrizione: 'IN ATTESA' };
reset(due()); await giaLetto('ec', base, { stato: 'dubbi', dubbi: [attesa] }); file.ec = creaPdf([new Pagina().t(40, 40, 'Pagina senza movimenti')]); await giro(); rec = AU.record('ec');
t('rilettura non riuscita: periodo, stato e righe da controllare restano, senza riprovare', rec.lettore === 3 && rec.stato === 'dubbi' && rec.dubbi.length === 1 && rec.a === '2025-12-31', rec);
reset(due()); await giaLetto('ec', base, { stato: 'dubbi', dubbi: [attesa] }); await giro(); rec = AU.record('ec');
t('le righe che erano da controllare restano da controllare', pagata('b') === 1 && rec.stato === 'dubbi' && rec.dubbi.some(x => x.id === 'm1'), rec);

sezione('3. Niente doppioni');
reset(due()); await giaLetto('ec', base);
await B.registraSuFatture({ id: 'bcontabile', data: '2025-12-13', importo: -300, descrizione: O + ' SALDO FATTURA N. 77' }, ['b'], 'contabile.pdf'); await giro();
t('pagamento già preso dalla contabile: resta uno', pagata('b') === 1 && AU.record('ec').stato === 'fatto', AU.record('ec'));
reset(due()); await giaLetto('ec', base);
await B.salvaRighe(await B.righeEstratto([mov('2025-12-15', -300, O, 'SALDO FT 77')], 'altro.pdf'), 'altro.pdf'); await giro();
t('già preso da un altro estratto con la descrizione scritta diversa: resta uno', pagata('b') === 1, S.fatture[1].pagamentiBanca);
reset([fatt('a', '41', '2025-11-25', 1000)]); await giaLetto('ec', base);
S.econfig.push({ id: 'au-altro', tipo: 'automatico', impronta: 'altro', stato: 'dubbi', tipoDoc: 'Estratto-conto', nome: 'altro.csv', dubbi: [{ id: 'mx', data: '2025-12-15', importo: 300, tipo: 'fattura', beneficiario: O, fatt: [] }] });
await giro(); t('in attesa in Da controllare da un altro documento: non si chiede due volte', !(AU.record('ec').dubbi || []).some(x => x.importo === 300), AU.record('ec'));
const paga = [...riempi, ['12/12', '-1.200,00', bonifico('ROSSI MARIO', 'STIPENDIO NOVEMBRE'), true]];
const ced = [{ id: 'c1', tipo: 'cedolino', nome: 'ROSSI MARIO', cf: 'RSSMRA80A01H501U', anno: 2025, mese: 11, netto: 1200 }];
const persona = async pag => { reset(); S.paghe = ced.map(c => Object.assign({}, c)); const k = P.dipendenti()[0].key; if (pag) S.pagamenti = [Object.assign({ id: 'p1', importo: 1200, tipo: 'stipendio', dip: k, beneficiario: 'ROSSI MARIO', fonte: 'ordine.pdf' }, pag)]; await giaLetto('ec', paga); await giro(); return S.pagamenti.filter(x => x.importo === 1200).length; };
t('stipendio recuperato: registrato', await persona() === 1, S.pagamenti);
t('stipendio già registrato lo stesso giorno: resta uno', await persona({ data: '2025-12-12' }) === 1);
t('stipendio già registrato da un ordine senza data: resta uno', await persona({ data: null }) === 1);
t('stesso giorno e importo a un altro con lo stesso cognome: è un pagamento vero', await persona({ data: '2025-12-12', dip: 'altro', beneficiario: 'ROSSI ANNA' }) === 2);
t('stesso importo un altro mese: è un pagamento vero', await persona({ data: '2025-11-12' }) === 2);
reset([fatt('a', '41', '2025-11-25', 1000), fatt('c', '42', '2025-11-26', 1000)]);
const doppi = [...riempi, ['12/12', '-1.000,00', bonifico(M, 'SALDO FATTURA N. 41')], ['12/12', '-1.000,00', bonifico(M, 'SALDO FATTURA N. 42'), true]];
await giaLetto('ec', doppi); await giro();
t('due pagamenti veri uguali lo stesso giorno: due fatture pagate', pagata('a') === 1 && pagata('c') === 1, S.fatture);
const comm = [...riempi, ['12/12', '-0,50', ['COMMISSIONI TENUTA CONTO']], ['12/12', '-0,50', ['COMMISSIONI TENUTA CONTO'], true]];
reset(); file.ec = lista(comm); await B.salvaRighe((await B.righeEstratto(await B.leggiEstrattoPdf(file.ec), 'ec.pdf')).filter(x => !x.recuperato && x.tipo === 'banca'), 'ec.pdf'); await giaLetto('ec', comm); await giro();
t('due commissioni uguali lo stesso giorno: due movimenti di banca', S.econfig.filter(x => x.tipo === 'banca').length === 2, S.econfig.filter(x => x.tipo === 'banca'));

sezione('4. Lista di una sola persona');
const soli = Array.from({ length: 10 }, (_, i) => [`${10 + i}/12`, '-100,00', bonifico('ROSSI MARIO', 'STIPENDIO'), i % 2 === 0]);
reset(); await giaLetto('ec', soli); await giro(); rec = AU.record('ec');
t('una ricerca filtrata non copre il periodo: gli altri documenti di quei giorni valgono ancora', rec.parziale && !rec.da && !rec.a, rec);
reset(due()); await giaLetto('ec', base); await giro(); rec = AU.record('ec');
t('una lista con ditte diverse sì', !rec.parziale && !!rec.da && !!rec.a, rec);

sezione('5. Fattura giusta e F24');
const canone = (id, data) => fatt(id, id, data, 134.2, 'FINTA CONNESSIONI SPA', { scadenza: data });
const sdd = (data, d = 'QUOTA CANONE') => B.arricchisci({ data, importo: -134.2, descrizione: `ADDEBITO SDD FINTA CONNESSIONI SPA RIF. ${d}` });
reset([canone('C1', '2023-09-01'), canone('C2', '2023-11-01'), canone('C3', '2025-01-01'), canone('C4', '2025-03-01')]);
e = await B.righeEstratto([sdd('2025-02-20'), sdd('2025-04-20')], 'l.pdf');
t('canoni uguali: paga la fattura di quel periodo, non quella di anni prima', e.map(x => x.fatt.join()).join() === 'C3,C4' && e.every(x => x.motivo === 'nome e importo'), e.map(x => [x.fatt, x.motivo]));
reset([canone('C1', '2023-09-01')]); e = await B.righeEstratto([sdd('2025-02-20')], 'l.pdf');
t("c'è solo una fattura di più di un anno prima: da controllare", /più di un anno prima/.test(e[0].motivo), e[0].motivo);
reset([canone('C2', '2025-01-10'), canone('C3', '2025-02-10')]); e = await B.righeEstratto([sdd('2025-02-20')], 'l.pdf');
t('due aperte negli ultimi mesi: come prima, la più vecchia', e[0].fatt.join() === 'C2', e[0]);
t('i codici lunghi della banca e l\'anno da solo non sono un altro numero', B.numeroTorna('SALDO FT MESE DI NOVEMBRE 0839901234567890486157061570IT Data ordine', '23/06') === null && B.numeroTorna('SALDO FT MESE MAGGIO 2025', '11/06') === null && B.numeroTorna('SALDO FT 008403535584', '008403535584') === true && B.numeroTorna('SALDO FT 008403535584', '008403535999') === false && B.numeroTorna('SALDO FT 12 0839901234567890486157061570IT', '23') === false);
reset(); S.paghe = ced.map(c => Object.assign({}, c));
t('F24 con il codice fiscale di un dipendente: è un F24, non uno stipendio', P.riconosci({ descrizione: 'DELEGA UNIFICATA F24 Scadenza delega:27.01.2025 Cod.Fiscale:RSSMRA80A01H501U' }).tipo === 'f24');
t('un giro fra conti "GIRO CONTRIBUTO" non è un F24 né un contributo INPS', P.riconosci({ beneficiario: 'AZIENDA AGRICOLA FINTA', descrizione: 'BONIFICO A FAVORE DI AZIENDA AGRICOLA FINTA RICON. GIRO CONTRIBUTO REGIONE' }) === null && P.riconosci({ descrizione: 'CONTRIBUTI INPS AGRICOLI' }).tipo === 'contributi' && P.riconosci({ descrizione: 'PAGAMENTO TRIBUTI' }).tipo === 'f24');
const bil = p => ({ periodo: p, irpef: 100, anno: +p.slice(0, 4), mese: +p.slice(5) });
const v = P.versamenti([bil('2023-05'), bil('2025-10')], [{ id: 'm10', tipo: 'f24', data: '2025-12-01', importo: 80, descrizione: 'DELEGA UNIFICATA F24' }, { id: 'm9', tipo: 'f24', data: '2025-11-17', importo: 5000, descrizione: 'DELEGA UNIFICATA F24' }]);
t("un F24 del 2025 non risulta come pagamento delle ritenute di due anni prima", v.find(x => x.periodo === '2023-05').stato === 'non pagato' && v.find(x => x.periodo === '2025-10').stato === 'pagato' && v.find(x => x.periodo === '2025-10').ultimo === '2025-11-17', v);

sezione('6. Stampa dello sportello: si rilegge solo se non era stata letta');
const sportello = () => { const p = new Pagina(); ['S 99999/1000/00001234 *EURO*', 'DATA DESCRIZIONE VALUTA IMPORTO SALDO CONT.', ...Array.from({ length: 10 }, (_, i) => `- ${10 + i}.02 ${i % 2 ? 'CANONE MENSILE' : 'PAGAMENTO ADUE'} ${10 + i}.02.25 ${i + 3},00-`)].forEach((x, i) => p.t(40, 40 + 12 * i, x, { font: 'C' })); return creaPdf([p]); };
const { svuota } = await modulo('views/archivio-dati.js');
const vista = stato => { svuota(); reset(); file = { sp: sportello() }; docs = [doc('sp')]; S.econfig = [{ id: 'au-sp', tipo: 'automatico', impronta: 'sp', docId: 1, nome: 'sp.pdf', tipoDoc: 'Estratto-conto', data: '2025-02-28', lettore: 2, stato, msg: 'prima' }]; };
vista('nonletto'); await giro(); rec = AU.record('sp'); const quanti = S.econfig.filter(x => x.tipo === 'banca').length;
t('non letto dalla versione prima: riletto, con il conto e senza coprire il periodo', rec.stato === 'fatto' && rec.lettore === 3 && rec.conto === '99999/1000/00001234' && rec.parziale && !rec.da && quanti === 5, [rec, quanti]);
await giro(); t('una volta sola, senza doppioni', !chiesti.length && S.econfig.filter(x => x.tipo === 'banca').length === quanti, chiesti);
for (const s of ['fatto', 'dubbi', 'ignorato']) { vista(s); await giro(); t(`già ${s} con la 1.101.3: non si tocca`, !chiesti.length && AU.record('sp').msg === 'prima', AU.record('sp')); }

// lo stesso F24 nella stampa dello sportello e in un estratto normale, letti in un ordine o nell'altro
const stampaF24 = (n = 1) => { const p = new Pagina(); ['S 99999/1000/00001234 *EURO*', 'SALDO CONT.', ...Array(n).fill('- 16.12 DEL.FISCO/INPS/REG 16.12.25 200,00-'), '- 17.12 PAGAMENTO ADUE 17.12.25 7,00-'].forEach((x, i) => p.t(40, 40 + 12 * i, x, { font: 'C' })); return creaPdf([p]); };
const conF24 = [...base, ['16/12', '-200,00', ['DELEGA UNIFICATA F24']]]; const nF24 = () => S.pagamenti.filter(p => p.tipo === 'f24').length;
for (const ordine of [['sp', 'ec'], ['ec', 'sp']]) {
  reset(); file = { sp: stampaF24(), ec: lista(conF24) };
  for (const k of ordine) { svuota(); docs = [doc(k)]; await giro(); }
  t(`stesso F24 in due documenti (${ordine.join(' poi ')}): una volta sola`, nF24() === 1 && AU.record('sp').stato !== 'nonletto' && AU.record('ec').stato !== 'nonletto', [nF24(), AU.record('sp'), AU.record('ec')]);
}
reset(); svuota(); file = { sp: stampaF24(2) }; docs = [doc('sp')]; await giro();
t('due F24 uguali nello stesso documento sono due pagamenti veri', nF24() === 2, nF24());
reset(); svuota(); S.econfig = [{ id: 'au-x', tipo: 'automatico', impronta: 'x', stato: 'fatto', conto: 'IT00X0999999999100000001234', da: '2025-12-01', a: '2025-12-31' }]; docs = [doc('sp')]; await giro();
t('conto scritto come IBAN o come numero: è lo stesso, i giorni sono già coperti', nF24() === 0 && /già letti/.test(AU.record('sp').msg), AU.record('sp'));

fine('estratti-riletti');
