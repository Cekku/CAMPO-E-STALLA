// Prove delle fatture e note di addebito stampate da chi le emette (addebiti-parse.js) e di quello che ci gira intorno in automatico.js:
// rilettura una volta sola, copie riconosciute dal testo, documenti di altri, distinte RiBa riprovate. Ditte, numeri e importi INVENTATI.
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
import { modulo } from './lettori.mjs';
import { Pagina, creaPdf } from './documenti/pdf.mjs';
const { S } = await modulo('state.js');
const AP = await modulo('conti/addebiti-parse.js'), AU = await modulo('conti/automatico.js'), LK = await modulo('archivio-link.js'), EL = await modulo('conti/elenco.js');
const { svuota } = await modulo('views/archivio-dati.js');
const NOSTRA = '01111111111', LORO = '02222222222';
const pdf = pagine => creaPdf(pagine.map(righe => { const p = new Pagina(); righe.forEach((r, i) => p.t(40, 40 + 11 * i, r, { size: 8 })); return p; }));

const sanitaria = ({ n = '12', data = '14/11/2024', magg = '0,07', fuori = '13,40', tot = '13,40', bollo = '', righe = ['K.8 Vidimazione documento 10,000 M * 13,330 0'] } = {}) => ['Azienda Sanitaria Finta', 'Via Prova, 1', `CF: ${LORO} PI: ${LORO}`, 'Sezionale Fuori Campo', 'Spett.le:', 'STALLA FINTA S.S.', 'tipo documento data emissione codice fiscale partita IVA',
  `nota di addebito 46 / ${n} ${data} ${NOSTRA} ${NOSTRA}`, "descrizione prestazione quantita' um importo iva* %enp", ...righe, '* legenda IVA: Importo imponibile: 0,00', '0) Escluso art. 1-4 DPR 633/72', `Maggiorazione del 0,50% ${magg} IVA: 0,00`, `Importo fuori campo IVA: ${fuori}`, ...(bollo ? ['Bollo: ' + bollo] : []), 'Totale: ' + tot];
const TIT = "DESCRIZIONE DEI BENI U.M. QUANTITA' PREZZO UN. SCONTO IMPORTO C. IVA", TOT9 = 'TOT. MERCE SC. CASSA NETTO OMAGGI SPESE INCAS SPESE IMBAL SPESE TRAS SPESE VARIE BOLLI';
const nota = (testa, righe, tot, piede = true) => [...testa, 'SPETT.LE', 'BONIFICO 60 GG 1/2', 'STALLA FINTA S.S.', 'COND. RESA CLIENTE CODICE FISCALE PARTITA IVA', `9-9 ${NOSTRA} IT ${NOSTRA}`, TIT, ...righe, TOT9,
  ...(piede ? [`EUR ${tot} EUR 0,00 EUR ${tot} EUR 0,00 EUR 0,00 EUR 0,00 EUR 0,00 EUR 0,00 EUR 0,00`] : []), 'C. IVA IMPONIBILE IVA NON IMPO./ESENTE ART. E NORM. LEGG. SCADENZE', `EUR ${tot} Escluso art.4 31/12/2025 EUR ${tot}`, 'TOTALE IMPONIBILE TOTALE IMPOSTA TOT. N. IMP./ES. TOTALE FATTURA', `EUR 0,00 EUR 0,00 EUR ${tot} EUR ${tot}`, 'segreteria@allevatori.example'];
const testaA = ['NOTA DI DEBITO NUMERO DATA', '[ND-09] NOTA DI ADDEBITO 77 / 2025 21/10/2025', 'IST.'], testaB = ['[ND-09] NOTA DI ADDEBITO IST.', 'NUMERO DATA PAGINA VIA PROVA, 4', '77 / ND-09 21/10/2025 1/2'];
const vendita = ['TIPO FATTURA NUMERO DATA SPETT.LE', '[FT-F ] FATTURA VENDITA 88 / FT-F 30/11/2025 STALLA FINTA S.S.', 'RICEVUTA BANCARIA 60 GG 1/1', 'COND. RESA CLIENTE CODICE FSCALE PARTITA IVA', `9-9 ${NOSTRA} IT ${NOSTRA}`, 'CODICE ARTICOLO ' + TIT, 'LOTTO', '[BV-1 ]DDT VENDITA RECAPITO nr. 45 del', '12/11/2025',
  'R06-AB002 CREMA FINTA 5 KG pz 2,00 100,00 10% 180,00 22%', '28022182 2,00', 'R01-X1 GUAINE FINTE (pz.50) pz 1,00 19,00 19,00 22%', 'TOT. MERCE SC. CASSA VALORE NETTO SPESE OMAGGI', 'EUR 199,00 EUR 0,00 EUR 199,00 EUR 1,00 EUR 0,00', 'C. IVA IMPONIBILE IVA NON IMPO./ESENTE ART. E NORM. LEGG. SCADENZE', '22% EUR 200,00 EUR 44,00 31/01/2026 EUR 244,00', 'TOTALE IMPONIBILE TOTALE IMPOSTA TOT. N. IMP./ES. TOTALE FATTURA TOTALE FATTURA IN EURO', 'EUR 200,00 EUR 44,00 EUR 0,00 EUR 244,00 EUR 244,00', 'segreteria@allevatori.example'];
const uno = (righe, piva = () => LORO) => AP.leggiAddebiti([righe.join('\n')], piva);

sezione('1. Azienda sanitaria');
let [f] = uno(sanitaria());
t('numero, data, P.IVA, totale', f.numero === '46/12' && f.data === '2024-11-14' && f.pivaFornitore === LORO && f.pivaCliente === NOSTRA && f.totale === 13.4 && f.iva === 0 && f.controllo.startsWith('OK') && f.fuoriPortale, f);
t('righe: prestazione e maggiorazione', f.righe.length === 2 && f.righe[0].quantita === 10 && f.righe[0].um === 'M' && f.righe[0].importo === 13.33, f.righe);
[f] = uno(sanitaria({ righe: ['A7 Tariffa per ispezione in caso di', "macellazione d'urgenza 1,000 CP *20,000 0", 'K.8 Vidimazione 45,000 M 59,990 0'], magg: '0,40', fuori: '80,39', bollo: '2,00', tot: '82,39' }));
t('descrizione su due righe, asterisco attaccato, bollo', f.righe.length === 4 && /ispezione in caso di macellazione/.test(f.righe[0].descrizione) && f.righe[3].importo === 2 && f.totale === 82.39 && f.controllo.startsWith('OK'), f);
[f] = uno(sanitaria({ tot: '31,40' })); t('totale che non torna: controllo non OK', !f.controllo.startsWith('OK'), f.controllo);
[f] = uno(sanitaria().slice(0, -2)); t('totale illeggibile: non passa per buona', !f.controllo.startsWith('OK'), f.controllo);
[f] = uno(sanitaria().map(r => r.startsWith('nota di') ? r.replace('nota di addebito 46 / 12', 'nnoottaa ddii aaddddeebbiittoo:: 4466 // 1122') : r));
t('titolo in finto grassetto (lettere doppie)', f && f.numero === '46/12', f);
t('un documento qualsiasi non è una nota', !AP.pareAddebito('nota di addebito 46 / 12 14/11/2024\naltro testo') && !AP.pareAddebito(''));

ff0(); function ff0() {
  const a = sanitaria(), b = sanitaria({ n: '13', data: '10/12/2024', righe: ['A7 Ispezione 1,000 CP 20,000 0'], magg: '0,10', fuori: '20,10', tot: '20,10' });
  const x = AP.leggiAddebiti([[...a, '', ...b].join('\n')]);
  t('scansione con due note in un testo solo: escono tutte e due', x.length === 2 && x[0].totale === 13.4 && x[1].numero === '46/13' && x[1].totale === 20.1 && x[1].pivaFornitore === LORO && x.every(y => y.controllo.startsWith('OK')), x);
}

sezione('2. Associazione allevatori');
const analisi = ['CHI/1/25/N-17/09/2025', 'AMMONIO N 1,00 12,60 10% 11,34 204', "QUOTA ANNUALE PER ISCRIZIONE A N 10,00 1,80 18,00 204", 'LIBRO GENEALOGICO'];
const due = [nota(testaA, analisi, '19,34', false), nota(testaA, ['RIDUZIONE SOFTWARE N 1,00 -10,00 -10,00 204'], '19,34')].map(r => r.join('\n'));
let ff = AP.leggiAddebiti(due, () => LORO); f = ff[0];
t('due pagine, un documento: righe di tutte e due', ff.length === 1 && f.righe.length === 3 && f.totale === 19.34 && f.controllo.startsWith('OK'), f);
t('descrizione che continua e titolo del gruppo lasciato fuori', f.righe[0].descrizione === 'AMMONIO' && f.righe[1].descrizione === 'QUOTA ANNUALE PER ISCRIZIONE A LIBRO GENEALOGICO' && f.righe[0].sconto === '-10%', f.righe);
t('scadenza e modo di pagamento', f.pagamenti.length === 1 && f.pagamenti[0].scadenza === '2025-12-31' && /MP05/.test(f.pagamenti[0].modalita), f.pagamenti);
const [g] = uno(nota(testaB, ['QUOTA N 1,00 19,34 19,34 204'], '19,34'));
t('la stessa nota con il numero scritto in altro modo ha la stessa chiave', g.chiave === f.chiave && g.numero === '77/ND-09' && g.controllo.startsWith('OK'), [g.chiave, f.chiave]);
ff = AP.leggiAddebiti([nota(testaA, ['A N 1,00 5,00 5,00 204'], '5,00').join('\n'), nota(testaA.map(r => r.replace('77 /', '78 /')), ['B N 1,00 6,00 6,00 204'], '6,00').join('\n')], () => LORO);
t('più note nello stesso PDF: separate', ff.length === 2 && ff[1].numero === '78/ND-09' && ff[1].totale === 6, ff);
[f] = uno(vendita);
t('fattura con IVA: righe, spese, DDT, codice', f.numero === '88/FT-F' && !f.fuoriPortale && f.righe.length === 3 && f.righe[0].codice === 'R06-AB002' && f.righe[0].ddt === '45 del 12-11-2025' && f.righe[2].descrizione === 'Spese' && f.righe[2].importo === 1 && f.controllo.startsWith('OK') && f.iva === 44 && /RIBA/.test(f.pagamenti[0].modalita), f);
[f] = uno(vendita, () => ''); t('P.IVA di chi la emette non trovata: non si salva da sola', !f.controllo.startsWith('OK'), f.controllo);

t('stessa stampa di un\'altra ditta: non è dell\'associazione', !AP.pareAddebito(vendita.slice(0, -1).join('\n')));
ff = AP.leggiAddebiti([[...nota(testaA, ['A N 1,00 5,00 5,00 204'], '5,00'), ...nota(testaB.map(r => r.replace('77 /', '78 /')), ['B N 1,00 6,00 6,00 204'], '6,00')].join('\n')], () => LORO);
t('due note in un testo solo: separate', ff.length === 2 && ff[0].totale === 5 && ff[1].numero === '78/ND-09' && ff[1].totale === 6, ff);

sezione('3. Dall\'archivio del PC');
let docs = [], file = {}, testi = {}, chiesti = [];
globalThis.fetch = async u => {
  const url = new URL(u); const J = (o, status = 200) => new Response(JSON.stringify(o), { status }); const imp = url.pathname.split('/').pop();
  if (url.pathname === '/documenti') { const L = url.searchParams.get('area') === '03' ? docs : []; return J({ totale: L.length, documenti: L }); }
  if (url.pathname.startsWith('/testo/')) return testi[imp] ? J({ testo: testi[imp] }) : J({ errore: 'senza testo' }, 404);
  if (url.pathname.startsWith('/documenti/')) return J(docs.find(d => d.impronta === imp) || {});
  if (!url.pathname.startsWith('/file/')) return J({ errore: 'no' }, 404);
  chiesti.push(imp); return file[imp] ? new Response(file[imp], { headers: { 'X-Nome-File': imp + '.pdf' } }) : J({ errore: 'non c\'è' }, 410);
};
const doc = (imp, altro = {}) => Object.assign({ id: 1, impronta: imp, tipo: 'Nota-di-addebito', estensione: '.pdf', data: '2024-11-14', nome_file: imp + '.pdf', dimensione: 1000, codice: '03' }, altro);
const nonletto = (imp, altro = {}) => Object.assign({ id: 'au-' + imp, tipo: 'automatico', impronta: imp, nome: imp + '.pdf', tipoDoc: 'Nota-di-addebito', data: '2024-11-14', stato: 'nonletto', msg: 'Non riconosciuto', copie: 2 }, altro);
const fatt = (id, numero, data, totale, altro = {}) => Object.assign({ id, numero, data, totale, imponibile: totale, controparte: 'MANGIMI FINTI SRL', tipo: 'Acquisto', piva: '03333333333', righe: [] }, altro);
const reset = (fatture = [], econfig = []) => { S.fatture = fatture; S.econfig = [{ id: 'cfg', piva: NOSTRA, auto: { da: '2020-01-01', spostati: 1 } }, ...econfig]; S.pagamenti = []; S.paghe = []; S.bilanci = []; };
const giro = async () => { chiesti = []; svuota(); await AU.esegui(() => { }); };
file.n = pdf([sanitaria()]); docs = [doc('n')]; reset([], [nonletto('n')]); await giro();
t('non letta prima: si rilegge ed entra', S.fatture.length === 1 && S.fatture[0].fuoriPortale === true && AU.record('n').stato === 'fatto', AU.record('n'));
await giro(); t('secondo giro: non si rilegge', !chiesti.length && S.fatture.length === 1, chiesti);
file.m = pdf([sanitaria({ n: '13', data: '10/12/2024' })]); docs.push(doc('m', { data: '2024-12-10' })); S.econfig.push({ id: 'el-Acquisto-2024', tipo: 'Acquisto', anno: 2024, righe: [{ numero: '1', totale: 9, data: '2024-01-01' }] }); await giro();
t('stesso importo del mese prima e fuori dal portale: entra lo stesso', S.fatture.length === 2, AU.record('m'));
t("controllo con l'elenco del portale: non è una differenza", EL.confronta(EL.elenco('Acquisto', 2024), S.fatture).inPiu.length === 0);
file.x = pdf([sanitaria({ n: '14' }).map(r => r.replaceAll(NOSTRA, '04444444444'))]); docs = [doc('x')]; reset(); await giro();
t("intestata a un'altra ditta: da controllare", !S.fatture.length && AU.record('x').stato === 'dubbi', AU.record('x'));
file.y = pdf([sanitaria({ n: '15' }).map(r => r.replace(`${NOSTRA} ${NOSTRA}`, 'RSSMRA50A01H501U'))]); docs = [doc('y')]; reset(); await giro();
t('intestata a una persona: non entra', !S.fatture.length && AU.record('y').stato === 'dubbi', AU.record('y'));
docs = [doc('n')]; reset([fatt('v', '12/2024', '2024-11-14', 13.4, { piva: LORO })]); await giro();
t('già inserita a mano con un altro numero, stesso giorno e importo: da controllare', S.fatture.length === 1 && AU.record('n').stato === 'dubbi', AU.record('n'));
const muto = pdf([['Stampa di cortesia']]); const riempi = ' testo di prova'.repeat(15);
const prova = async (testo, fatture, altro = {}) => { file.c = muto; testi.c = testo + riempi; docs = [doc('c', Object.assign({ tipo: 'Fattura', nome_file: 'scansione.pdf' }, altro))]; reset(fatture, [nonletto('c', { tipoDoc: 'Fattura' })]); await giro(); return AU.record('c'); };
let r = await prova(`Mangimi P.IVA 03333333333 cliente ${NOSTRA} fattura n. 550 del 14/11/24 totale 1.250,00`, [fatt('a', '550/A', '2024-11-14', 1250), fatt('b', '551/A', '2024-11-14', 1250)]);
t('copia riconosciuta dal testo: collegata alla fattura giusta', r.stato === 'fatto' && LK.collegatiA('fatture', 'a').length === 1 && !LK.collegatiA('fatture', 'b').length, r);
r = await prova(`Mangimi P.IVA 03333333333 cliente ${NOSTRA} fattura n. 552 del 14/11/2024 totale 1.250,00`, [fatt('a', '550/A', '2024-11-14', 1250)]);
t('stessa ditta, data e importo ma altro numero: non è la copia', r.stato === 'nonletto' && r.lettore === 2, r);
r = await prova(`Conteggio P.IVA 03333333333 di ${NOSTRA} 14/11/2024 totale 1.250,00`, [fatt('a', '16/06', '2024-11-14', 1250, { tipo: 'Vendita' })]);
t('conteggio del cliente su una nostra vendita: basta P.IVA, data e totale', r.stato === 'fatto', r);
r = await prova(`P.IVA 03333333333 cliente ${NOSTRA} NOTA DI CREDITO n. 9 a storno della fattura n. 550 del 14/11/2024 totale 1.250,00`, [fatt('a', '550/A', '2024-11-14', 1250)]);
t('nota di credito: non è la copia della fattura che storna', r.stato === 'nonletto', r);
r = await prova(`P.IVA 03333333333 cliente ${NOSTRA} fattura n. 6 del 14/11/2024 quantità 5 totale 1.250,00`, [fatt('a', '5', '2024-11-14', 1250)]);
t('numero corto trovato altrove nel testo: non basta', r.stato === 'nonletto', r);
r = await prova(`P.IVA 03333333333 cliente ${NOSTRA} fattura n. 5 del 14/11/2024 totale 1.250,00`, [fatt('a', '5', '2024-11-14', 1250)]);
t('numero corto dopo "n.": è la copia', r.stato === 'fatto', r);
S.config = [{ id: 'azienda', nome: 'Az. Agr. Stalla Finta s.s.' }];
r = await prova('Parcella del dott. RSSMRA50A01H501U a STALLA FINTA S.S. del 14/11/2024 totale 80,00', []);
t("il nome dell'azienda c'è: resta fra i non letti", r.stato === 'nonletto', r);
r = await prova('Fattura per ROSSI MARIO RSSMRA50A01H501U del 14/11/2024 totale 80,00', []);
t("intestata a una persona, senza la nostra P.IVA: lasciata fuori", r.stato === 'ignorato' && !S.fatture.length, r);

sezione("3b. Buste paga non dell'azienda ed elenchi senza numeri (1.114.0)");
const paga = async testo => { file.c = muto; testi.c = testo + riempi; docs = [doc('c', { tipo: 'Busta-paga', nome_file: 'cedolino.pdf' })]; reset([], [nonletto('c', { tipoDoc: 'Busta-paga' })]); await giro(); return AU.record('c'); };
r = await paga('BUSTA PAGA datore di lavoro ROSSI UGO, LAVORO DOMESTICO A TEMPO INDETERMINATO'); t('colf o badante: lasciata fuori', r.stato === 'ignorato' && /privato/.test(r.msg), r);
r = await paga("Cedolino AZIENDA DI UN ALTRO P.IVA 03333333333"); t('altro datore di lavoro: lasciata fuori', r.stato === 'ignorato' && /altro datore/.test(r.msg), r);
r = await paga(`Cedolino ${NOSTRA} illeggibile`); t('nostra ma illeggibile: resta fra i non letti e non si riprova', r.stato === 'nonletto' && r.lettore === 2 && !AU.daRileggere(r), r);
t('un elenco non letto prima della 1.114.0 si riprova', AU.daRileggere(nonletto('e', { tipoDoc: 'Elenco-fatture-passive' })) && !AU.daRileggere(nonletto('e', { tipoDoc: 'Bilancio' })));
const foglio = (...righe) => ({ Foglio: Object.fromEntries(righe.flatMap((x, i) => x.map((v, j) => ['ABCDE'[j] + (i + 1), v]))) });
t('riepilogo senza numeri', EL.elencoBreve(foglio(['Tipologia', 'Data fattura', 'Denominazione fornitore', 'Totale'], ['fattura', '01/01/2024', 'DITTA', 10])));
t('elenco completo: non è un riepilogo', !EL.elencoBreve(foglio(['Tipologia', 'Numero', 'Data fattura', 'Denominazione fornitore', 'Totale'], ['fattura', '1', '01/01/2024', 'DITTA', 10])));
t('altro Excel: non è un riepilogo', !EL.elencoBreve(foglio(['Campo', 'Data semina', 'Totale'])));

sezione('4. RiBa rimasta senza fattura: si riprova quando la fattura arriva');
const dist = altro => Object.assign({ id: 'au-d', tipo: 'automatico', impronta: 'd', nome: 'd.pdf', tipoDoc: 'Distinta-bonifici', data: '2026-09-10', stato: 'fatto', quando: '2026-11-20', lettore: 9, msg: '1 RiBa senza fattura: MANGIMI FINTI 1250,00 €' }, altro);
const nuova = altro => fatt('z', '9', '2026-08-01', 1250, Object.assign({ caricata: '2026-11-21' }, altro));
const riprova = (d, f) => { reset([f]); return AU.daRileggere(dist(d)); };
t('arrivata dopo, stesso importo: sì', riprova({}, nuova())); t('altro importo: no', !riprova({}, nuova({ totale: 1251 })));
t('caricata prima della distinta: no', !riprova({}, nuova({ caricata: '2026-11-01' }))); t('messa da parte da te: no', !riprova({ stato: 'ignorato' }, nuova())); t('già provata: no', !riprova({ provate: ['z'] }, nuova())); t('già pagata: no', !riprova({}, nuova({ pagamentiBanca: [{ importo: 1250 }] })));
fine();
