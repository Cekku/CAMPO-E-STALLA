// Prove delle contabili di bonifico che pagano una fattura, con dati INVENTATI: riconoscimento (bonifici-parse.js), fattura
// trovata, rilettura una volta sola di quelle lasciate fuori (automatico.js), niente doppioni con l'estratto conto (banca.js).
// Il ponte dell'archivio è finto (fetch): elenco dei documenti e file fatti qui con prove/documenti/pdf.mjs.
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
import { documento, modulo } from './lettori.mjs';
import { Pagina, creaPdf } from './documenti/pdf.mjs';
const { S } = await modulo('state.js');
const BP = await modulo('conti/bonifici-parse.js');
const PT = await modulo('conti/pdftext.js');
const B = await modulo('conti/banca.js');
const P = await modulo('conti/paghe.js');
const IM = await modulo('conti/importa.js');
const AU = await modulo('conti/automatico.js');

const IBAN = 'IT60X0542811101000000123456';
const pdf = righe => { const p = new Pagina(); let y = 40; for (const [a, b] of righe) { p.t(40, y, a, { size: 8 }); if (b) p.t(200, y, b, { size: 8 }); y += 11; } return creaPdf([p]); };
const contabile = ({ chi = 'MANGIMI FINTI SRL', data = '15/12/2025', importo = '1.000,00', causale, id = 'PROVA0001' }) => pdf([['TIPOLOGIA Bonifici'], ['DATI ORDINANTE'], ['Denominazione Ordinante', 'AZIENDA AGRICOLA FINTA S.S.'], ['DATI BENEFICIARIO'], ['Beneficiario', chi], ['IBAN beneficiario', IBAN],
  ['DATI BONIFICO'], ['Causale bancaria', 'SUPP'], ['Data esecuzione ' + data, 'Data/ora invio ' + data + ' 09.17'], ['Identificativo disposizione', id], ['Stato', 'Inserita'], ['Importo', '- ' + importo + ' €'], ['Causale', causale]]);
const testo = async b => (await PT.leggiPdf(b)).map(PT.testoPagina).join('\n');
const fatt = (id, numero, data, totale, controparte = 'MANGIMI FINTI SRL', altro = {}) => Object.assign({ id, numero, data, totale, controparte, tipo: 'Acquisto', piva: '01234567890', righe: [] }, altro);
const reset = (fatture = []) => { S.fatture = fatture; S.econfig = []; S.pagamenti = []; S.paghe = []; S.bilanci = []; };
const leggi = async (nome, b) => { const o = []; await IM.leggiDocumento(nome, b, o); return o; };
const pagata = id => (S.fatture.find(f => f.id === id).pagamentiBanca || []).length;

sezione('1. Riconoscere la contabile');
const saldo = contabile({ causale: 'Saldo fattura n. 41 del 25/11/2025' });
t('contabile con "Saldo fattura n." nella causale: accettata', BP.pareBonifico(await testo(saldo)));
t('fattura vera (cedente/prestatore): rifiutata', !BP.pareBonifico(await testo(documento('fattura-ade.pdf'))));
const fv = [['Fattura n. 41 del 25/11/2025'], ['Pagamento con bonifico'], ['Beneficiario', 'MANGIMI FINTI SRL'], ['IBAN', IBAN], ['Importo', '1.000,00']];
t('fattura di cortesia con le coordinate del bonifico: rifiutata', !BP.pareBonifico(await testo(pdf(fv))));
t('fattura con imponibile e aliquota: rifiutata anche con una data di esecuzione', !BP.pareBonifico(await testo(pdf([...fv, ['Data esecuzione 25/11/2025'], ['Imponibile', '900,00'], ['Aliquota', '22%']]))));
t('cedente/prestatore scritto con gli spazi: rifiutata', !BP.pareBonifico(await testo(saldo) + '\nCedente / prestatore'));

sezione('2. Fattura trovata');
reset([fatt('a', '41', '2025-11-25', 1000), fatt('b', '40', '2025-11-20', 1000)]);
let r = (await leggi('c.pdf', saldo))[0].righe[0];
t('numero e importo: la 41 e non la 40', r.tipo === 'fattura' && r.fatt.join() === 'a' && r.motivo === 'numero e importo' && r.importo === 1000 && r.data === '2025-12-15', r);
reset([fatt('v', '2/03', '2024-12-31', 1000), fatt('n', '2/03', '2025-12-01', 1000)]);
const due = contabile({ causale: 'Saldo fattura n. 2/03 del 01/12/2025' });
r = (await leggi('c.pdf', due))[0].righe[0];
t('stesso numero in due anni: vale la data scritta nella causale', r.fatt.join() === 'n' && r.motivo === 'numero e importo', r);
reset([fatt('v', '2/03', '2024-12-31', 1000)]);
r = (await leggi('c.pdf', due))[0].righe[0];
t("c'è solo quella dell'anno prima: non è sicuro", /altra data/.test(r.motivo), r.motivo);
reset([fatt('b', '40', '2025-11-20', 1000)]);
r = (await leggi('c.pdf', saldo))[0].righe[0];
t('stessa ditta e importo ma altro numero: non è sicuro', /altro numero/.test(r.motivo), r.motivo);
reset([fatt('x', '41', '2025-11-25', 1000, 'OFFICINA INVENTATA SNC')]);
r = (await leggi('c.pdf', saldo))[0].righe[0];
t('stesso numero e importo ma altra ditta: non è sicuro', /nome è diverso/.test(r.motivo), r.motivo);
t('numeroTorna: anno e zeri davanti non contano', B.numeroTorna('Saldo fattura n. 827/2025', '000827') === true && B.numeroTorna('Saldo fattura n. 830/2025', '827/2025') === false && B.numeroTorna('Bonifico', '827') === null);

/* ---- ponte finto ---- */
let docs = [], file = {}, chiesti = [];
globalThis.fetch = async u => {
  const url = new URL(u); const J = (o, status = 200) => new Response(JSON.stringify(o), { status });
  if (url.pathname === '/documenti') { const L = url.searchParams.get('area') === '04' ? docs : []; return J({ totale: L.length, documenti: L }); }
  const imp = url.pathname.split('/').pop(); chiesti.push(imp);
  return file[imp] ? new Response(file[imp], { headers: { 'X-Nome-File': imp + '.pdf' } }) : J({ errore: "il file non c'è più in quella cartella" }, 410);
};
const doc = (imp, data, tipo = 'Bonifico') => ({ id: 1, impronta: imp, tipo, estensione: '.pdf', data, nome_file: imp + '.pdf', dimensione: 1000 });
const fuori = (imp, data, msg = "formato di contabile che l'app non sa leggere: il pagamento arriverà dall'estratto conto", altro = {}) => Object.assign({ id: 'au-' + imp, tipo: 'automatico', impronta: imp, docId: 1, nome: imp + '.pdf', tipoDoc: 'Bonifico', data, stato: 'ignorato', msg }, altro);
const giro = async () => { chiesti = []; return AU.esegui(() => { }); };

sezione('3. Rilettura una volta sola');
reset([fatt('a', '41', '2025-11-25', 1000), fatt('s', '77', '2025-11-26', 300, 'OFFICINA INVENTATA SNC')]);
S.econfig = [fuori('uno', '2025-12-15'), fuori('illeggibile', '2025-12-15'), fuori('sparito', '2025-12-15'), fuori('importo', '2025-12-16'), fuori('annullato', '2025-12-15', "annullato dal Centro automatico · formato di contabile che l'app non sa leggere"), fuori('altro', '2025-12-15', 'bonifico non riconosciuto: né un dipendente né una fattura caricata'), fuori('fattura', '2025-12-15', undefined, { tipoDoc: 'Fattura' })];
docs = S.econfig.map(x => doc(x.impronta, x.data, x.tipoDoc));
file = { uno: saldo, illeggibile: pdf([['Ricevuta che non dice niente']]), importo: contabile({ chi: 'ROSSI MARIO', data: '16/12/2025', importo: '300,00', causale: 'Saldo fattura', id: 'PROVA0002' }) };
await giro();
t('si rileggono solo le contabili lasciate fuori dal lettore vecchio', chiesti.slice().sort().join() === 'illeggibile,importo,sparito,uno', chiesti);
t('la fattura risulta pagata dalla contabile', pagata('a') === 1 && B.statoPagamento(S.fatture.find(f => f.id === 'a')).stato === 'pagata' && AU.record('uno').stato === 'fatto', AU.record('uno'));
t('trovata solo per importo: va in Da controllare, niente di salvato', AU.record('importo').stato === 'dubbi' && AU.record('importo').dubbi.length === 1 && !pagata('s'), AU.record('importo'));
t('ancora illeggibile: resta fuori, con la versione del lettore', AU.record('illeggibile').stato === 'ignorato' && AU.record('illeggibile').lettore === BP.LETTORE_BONIFICI, AU.record('illeggibile'));
t('file non trovato: il record non cambia', !AU.record('sparito').lettore && AU.record('sparito').stato === 'ignorato', AU.record('sparito'));
await giro();
t('secondo giro: si riprova solo il file che non si trovava', chiesti.join() === 'sparito', chiesti);
t('secondo giro: nessun pagamento in più', pagata('a') === 1);

sezione("4. Niente doppioni con l'estratto conto");
reset([fatt('a', '41', '2025-11-25', 1000)]);
S.econfig = [fuori('uno', '2025-12-15', "formato non letto, ma quei giorni sono già nell'estratto conto"), { id: 'au-ec', tipo: 'automatico', impronta: 'ec', stato: 'fatto', msg: '', da: '2025-12-01', a: '2025-12-31' }];
docs = [doc('uno', '2025-12-15')];
const coperto = S.econfig.map(x => Object.assign({}, x));
await B.salvaRighe(await B.righeEstratto([B.arricchisci({ data: '2025-12-16', importo: -1000, descrizione: 'BONIFICO A FAVORE DI MANGIMI FINTI SRL RICON. SALDO FATTURA N. 41' })], 'estratto.pdf'), 'estratto.pdf');
await giro();
t('giorno coperto e pagamento già preso dall\'estratto: la contabile si salta', pagata('a') === 1 && AU.record('uno').stato === 'fatto' && /già letti/.test(AU.record('uno').msg), AU.record('uno'));

reset([fatt('a', '41', '2025-11-25', 1000)]); S.econfig = coperto; await giro();
t("giorno coperto ma pagamento che l'estratto non ha registrato: vale la contabile", pagata('a') === 1 && AU.record('uno').stato === 'fatto' && !/già letti/.test(AU.record('uno').msg), AU.record('uno'));

// contabile prima, estratto dopo: un'altra fattura uguale della stessa ditta è ancora da pagare e non va presa
const mov = (data, importo, chi, causale) => B.arricchisci({ data, importo, descrizione: `BONIFICO A FAVORE DI ${chi} RICON. ${causale}` });
const conContabile = async () => { reset([fatt('a', '41', '2025-11-25', 1000), fatt('b', '40', '2025-11-20', 1000)]); await B.salvaRighe((await leggi('c.pdf', saldo))[0].righe, 'c.pdf'); };
await conContabile();
let e = await B.righeEstratto([mov('2025-12-16', -1000, 'MANGIMI FINTI SRL', 'SALDO FATTURA N. 41 DEL 25/11/2025')], 'estratto.pdf');
t("l'estratto caricato dopo riconosce il pagamento della contabile", e[0].gia && !e[0].sel && /già registrato/.test(e[0].doppio), e[0]);
await B.salvaRighe(e.filter(x => x.sel), 'estratto.pdf');
t('un pagamento solo, l\'altra fattura resta da pagare', pagata('a') === 1 && !pagata('b'));
e = await B.righeEstratto([mov('2025-12-16', -1000, 'MANGIMI FINTI SRL', 'SALDO FATTURA'), mov('2025-12-17', -1000, 'MANGIMI FINTI SRL', 'SALDO FATTURA')], 'estratto.pdf');
t('due movimenti uguali, una contabile: uno è doppio, il secondo è un pagamento vero', e.filter(x => x.gia).length === 1 && e.some(x => !x.gia && x.fatt.join() === 'b'), e);
e = await B.righeEstratto([mov('2025-12-16', -1000, 'MANGIMI FINTI SRL', 'SALDO FATTURA N. 40 DEL 20/11/2025')], 'estratto.pdf');
t('stesso importo e altro numero: è il pagamento dell\'altra fattura', !e[0].gia && e[0].fatt.join() === 'b' && e[0].motivo === 'numero e importo', e[0]);
e = await B.righeEstratto([mov('2025-12-16', -1000, 'MANGIMI FINTI SRL', 'SALDO FATTURA N. 99')], 'estratto.pdf');
t('stesso importo e un numero che non c\'è: da controllare', !e[0].gia && /già registrato/.test(e[0].motivo), e[0]);
e = await B.righeEstratto([mov('2025-12-28', -1000, 'MANGIMI FINTI SRL', 'SALDO FATTURA')], 'estratto.pdf');
t('oltre 5 giorni dopo: non è lo stesso movimento', !e[0].gia && e[0].fatt.join() === 'b', e[0]);

// estratto prima (senza periodo ricordato), contabile dopo
reset([fatt('a', '41', '2025-11-25', 1000), fatt('b', '40', '2025-11-20', 1000)]);
await B.salvaRighe(await B.righeEstratto([mov('2025-12-16', -1000, 'MANGIMI FINTI SRL', 'SALDO FATTURA N. 41 DEL 25/11/2025')], 'estratto.pdf'), 'estratto.pdf');
r = (await leggi('c.pdf', saldo))[0].righe[0];
t('pagamento già preso dall\'estratto: la contabile dopo è un doppione', r.gia && !r.sel && pagata('a') === 1, r);
await conContabile();
r = (await leggi('c2.pdf', contabile({ data: '16/12/2025', causale: 'Saldo fattura n. 40 del 20/11/2025', id: 'PROVA0009' })))[0].righe[0];
t('due contabili diverse con lo stesso importo sono due pagamenti veri', !r.gia && r.fatt.join() === 'b', r);

// un solo bonifico per due fatture
reset([fatt('a', '41', '2025-11-25', 600), fatt('b', '40', '2025-11-20', 400)]);
await B.salvaRighe((await leggi('c.pdf', contabile({ causale: 'Saldo fatture di novembre' })))[0].righe, 'c.pdf');
e = await B.righeEstratto([mov('2025-12-16', -1000, 'MANGIMI FINTI SRL', 'SALDO FATTURE DI NOVEMBRE')], 'estratto.pdf');
t('due fatture pagate insieme: si confronta la somma', pagata('a') === 1 && pagata('b') === 1 && e[0].gia, e[0]);

// contabile ed estratto caricati insieme a mano, e riga rimasta da controllare
reset([fatt('a', '41', '2025-11-25', 1000)]);
const insieme = [...(await leggi('c.pdf', saldo))[0].righe, ...await B.righeEstratto([mov('2025-12-16', -1000, 'MANGIMI FINTI SRL', 'SALDO FATTURA N. 41')], 'estratto.pdf')];
const primaRiga = Object.assign({}, insieme[0]);
P.segnaDoppi(insieme);
t('contabile ed estratto nello stesso caricamento: resta scelta una riga sola', insieme.filter(x => x.sel).length === 1 && insieme[0].sel, insieme);
await B.salvaRighe([insieme[1]].map(x => Object.assign({}, x, { gia: false, sel: true, stessoGiorno: false })), 'estratto.pdf');
t('riga rimasta da controllare: alla revisione risulta già registrata', B.aggiornaDaControllare([primaRiga])[0].gia === true);

sezione('5. Casi al limite (trovati dalla revisione)');
const due1000 = () => reset([fatt('a', '41', '2025-11-25', 1000), fatt('b', '40', '2025-11-20', 1000)]);
due1000(); await B.salvaRighe(await B.righeEstratto([mov('2025-12-16', -1000, 'MANGIMI FINTI SRL', 'SALDO FATTURA')], 'estratto.pdf'), 'estratto.pdf');
r = (await leggi('c.pdf', saldo))[0].righe[0];
t("l'estratto senza numero ha pagato la 40, la contabile dice 41: da controllare, non una seconda pagata", pagata('b') === 1 && !r.gia && !/^(numero|nome) e importo$/.test(r.motivo), r);
t('"2/03" e "5/03" sono numeri diversi, "6" e "6/001" lo stesso', B.numeroTorna('Saldo fattura n. 2/03', '5/03') === false && B.numeroTorna('Saldo fattura n. 6 del 30/01/2025', '6/001') === true && B.numeroTorna('Saldo fattura n.006808', 'GEN25AG-006808') === true && B.numeroTorna('Saldo fatture n.1055/VD, n.1054/VD', '1054/VD') === true);
reset([fatt('v', '5/03', '2025-12-01', 1000)]); r = (await leggi('c.pdf', due))[0].righe[0];
t('aperta solo la 5/03 e la contabile dice 2/03: da controllare', /altro numero/.test(r.motivo), r.motivo);
e = await B.righeEstratto([mov('2025-12-02', -1000, 'MANGIMI FINTI SRL', 'SALDO FATTURA N. 2/03')], 'estratto.pdf');
t("lo stesso controllo vale per l'estratto conto", /altro numero/.test(e[0].motivo), e[0].motivo);
due1000(); const nov = mov('2025-11-29', -1000, 'MANGIMI FINTI SRL', 'SALDO FATTURA'), dic = mov('2025-12-02', -1000, 'MANGIMI FINTI SRL', 'SALDO FATTURA');
await B.salvaRighe(await B.righeEstratto([Object.assign({}, nov)], 'nov.pdf'), 'nov.pdf');
e = await B.righeEstratto([Object.assign({}, dic)], 'dic.pdf');
t('due estratti di mesi vicini: il secondo pagamento non si perde', !e[0].gia && e[0].tipo === 'fattura' && e[0].fatt.join() === 'a', e[0]);
e = await B.righeEstratto([Object.assign({}, nov), Object.assign({}, dic)], 'insieme.pdf');
t('estratto che li ha tutti e due: quello nuovo resta un pagamento della seconda fattura', e[0].gia && !e[1].gia && e[1].fatt.join() === 'a' && e[1].motivo === 'nome e importo', e);
due1000(); const senzaId = d => contabile({ data: d, causale: 'Saldo fattura', id: '' });
await B.salvaRighe((await leggi('c1.pdf', senzaId('15/12/2025')))[0].righe, 'c1.pdf'); r = (await leggi('c2.pdf', senzaId('17/12/2025')))[0].righe[0];
t('due contabili senza identificativo: due pagamenti veri', !r.gia && r.fatt.join() === 'a', r);
r = (await leggi('copia.pdf', senzaId('15/12/2025')))[0].righe[0];
t('la stessa contabile con un altro nome: già registrata, e mostra la sua fattura', r.gia && r.fatt.join() === 'b' && r.proposte.length === 1, r);
reset([fatt('g', '41', '2025-11-25', 2000)]);
await B.salvaRighe((await leggi('c1.pdf', saldo))[0].righe, 'c1.pdf'); r = (await leggi('c2.pdf', contabile({ data: '17/12/2025', causale: 'Saldo fattura n. 41 del 25/11/2025', id: 'PROVA0007' })))[0].righe[0];
t('due rate uguali della stessa fattura: la seconda non è un doppione', !r.gia && r.fatt.join() === 'g', r);
const sopra = pdf([['DATI BENEFICIARIO'], ['Beneficiario', 'MANGIMI FINTI SRL'], ['IBAN beneficiario', IBAN], ['DATI BONIFICO'], ['Causale bancaria', 'SUPP'], ['Data esecuzione 15/12/2025'], ['Stato', 'Inserito'], ['Importo', '- 1.000,00 €'], ['Saldo fattura n. 41 del'], ['Causale'], ['25/11/2025'], ['Transaction ID', 'PROVA']]);
const [bs] = await BP.leggiBonifici(sopra);
t('causale scritta sopra e sotto la parola "Causale"', bs.causale === 'Saldo fattura n. 41 del 25/11/2025', bs.causale);

const piede = pdf([['DATI BENEFICIARIO'], ['Beneficiario', 'MANGIMI FINTI SRL'], ['IBAN beneficiario', IBAN], ['DATI BONIFICO'], ['Causale bancaria', 'SUPP'], ['Data esecuzione 15/12/2025'], ['Importo', '- 1.000,00 €'], ['Saldo fattura n. 41 del'], ['Causale'], ['25/11/2025'], ['Servizio clienti 800 40'], ['Beneficiario', 'OFFICINA PROVA SNC'], ['VIA FINTA 9 UDINE'], ['Importo', '- 50,00 €'], ['Saldo fattura n. 52'], ['Causale'], ['Servizio clienti 800 40']]);
const bp = await BP.leggiBonifici(piede);
t('il piè di pagina e l\'indirizzo non entrano nella causale', bp[0].causale === 'Saldo fattura n. 41 del 25/11/2025' && bp[1].causale === 'Saldo fattura n. 52', bp.map(x => x.causale));
due1000(); let g2 = P.segnaDoppi([...await B.righeEstratto([Object.assign({}, nov)], 'nov.pdf'), ...await B.righeEstratto([Object.assign({}, dic)], 'dic.pdf')]);
t('due estratti caricati insieme a mano: il secondo non è un doppione, la fattura si sceglie', g2[0].sel && !g2[1].gia && !g2[1].sel && /scegli/.test(g2[1].motivo), g2);
due1000(); g2 = P.segnaDoppi([...(await leggi('c1.pdf', senzaId('15/12/2025')))[0].righe, ...(await leggi('c2.pdf', senzaId('17/12/2025')))[0].righe]);
t('due contabili caricate insieme: mai tutte e due sulla stessa fattura', g2[0].sel && !g2[1].gia && !g2[1].sel, g2);
reset([fatt('g', '41', '2025-11-25', 2000)]); await B.salvaRighe((await leggi('c1.pdf', saldo))[0].righe, 'c1.pdf');
e = await B.righeEstratto([mov('2025-12-15', -1000, 'MANGIMI FINTI SRL', 'SALDO FATTURA N. 41'), mov('2025-12-17', -1000, 'MANGIMI FINTI SRL', 'SALDO FATTURA N. 41')], 'estratto.pdf');
t("una rata dalla contabile e due nell'estratto: la seconda rata resta da registrare", e[0].gia && !e[1].gia && e[1].fatt.join() === 'g', e);

fine('contabili-fatture');
