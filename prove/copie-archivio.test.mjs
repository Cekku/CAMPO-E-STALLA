// Prove delle fatture dell'archivio prese per copie (automatico.js), delle contabili "dettaglio movimento" (bonifici-parse.js), della
// ritenuta d'acconto e dei pagamenti finiti sulla fattura sbagliata (pagamenti-fatture.js). Dati INVENTATI, ponte finto (fetch).
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
import { documento, modulo } from './lettori.mjs';
import { Pagina, creaPdf } from './documenti/pdf.mjs';
const { S } = await modulo('state.js');
const AU = await modulo('conti/automatico.js');
const BP = await modulo('conti/bonifici-parse.js');
const PF = await modulo('conti/pagamenti-fatture.js');
const LK = await modulo('archivio-link.js');
const { svuota } = await modulo('views/archivio-dati.js');

const pdf = righe => { const p = new Pagina(); righe.forEach((r, i) => p.t(40, 40 + 11 * i, r, { size: 8 })); return creaPdf([p]); };
const fatt = (id, numero, data, totale, altro = {}) => Object.assign({ id, numero, data, totale, imponibile: totale, controparte: 'MANGIMI FINTI SRL', tipo: 'Acquisto', piva: '01234567890', righe: [] }, altro);
const reset = (fatture, econfig = []) => { S.fatture = fatture; S.econfig = econfig; S.pagamenti = []; S.paghe = []; S.bilanci = []; };
const f = id => S.fatture.find(x => x.id === id);
let docs = [], file = {}, chiesti = [];
globalThis.fetch = async u => {
  const url = new URL(u); const J = (o, status = 200) => new Response(JSON.stringify(o), { status });
  if (url.pathname === '/documenti') { const L = url.searchParams.get('area') === '03' ? docs : []; return J({ totale: L.length, documenti: L }); }
  const imp = url.pathname.split('/').pop(); if (url.pathname.startsWith('/documenti/')) { const d = docs.find(d => d.impronta === imp); return d ? J(d) : J({ errore: 'non trovato' }, 404); }
  chiesti.push(imp); return file[imp] ? new Response(file[imp], { headers: { 'X-Nome-File': imp + '.pdf' } }) : J({ errore: "il file non c'è più in quella cartella" }, 410);
};
const doc = (imp, altro = {}) => Object.assign({ id: 1, impronta: imp, tipo: 'Fattura', estensione: '.pdf', data: '2025-03-10', nome_file: imp + '.pdf', dimensione: 1000, codice: '03' }, altro);
const copia = (imp, msg, altro = {}) => Object.assign({ id: 'au-' + imp, tipo: 'automatico', impronta: imp, docId: 1, nome: imp + '.pdf', tipoDoc: 'Fattura', data: '2025-03-10', stato: 'fatto', msg }, altro);
const giro = async () => { chiesti = []; svuota(); await AU.esegui(() => { }); };
const TOT = 1181.6; // totale di fattura-ade.pdf: n. 123/A del 10/03/2025

sezione('1. Copia solo se il numero è quello');
file = { x: documento('fattura-ade.pdf') }; docs = [doc('x')];
reset([fatt('a', '122/A', '2025-02-10', TOT)]); await giro();
t('stessa ditta e importo, altro numero: è una fattura nuova', S.fatture.length === 2 && S.fatture.some(x => x.numero === '123/A'), AU.record('x'));
reset([fatt('a', '122/A', '2025-03-10', TOT)]); await giro();
t('stessa data e nessun elenco del portale: da controllare', S.fatture.length === 1 && AU.record('x').stato === 'dubbi', AU.record('x'));
reset([fatt('a', '000123-A', '2025-03-09', TOT)]); await giro();
t('stesso numero scritto in altro modo: è la copia, collegata', S.fatture.length === 1 && /^copia/.test(AU.record('x').msg) && LK.collegatiA('fatture', 'a').length === 1, AU.record('x'));
reset([fatt('a', '123', '2025-03-10', TOT)]); await giro();
t('numero scritto corto e stessa data: copia', S.fatture.length === 1, AU.record('x'));
reset([fatt('a', '123', '2025-03-20', TOT)]); await giro();
t('numero corto e altra data: è un\'altra fattura', S.fatture.length === 2, AU.record('x'));
const el = righe => ({ id: 'el-Acquisto-2025', tipo: 'Acquisto', anno: 2025, righe });
reset([fatt('a', '124/A', '2025-03-10', TOT)], [el([{ numero: '124/A', totale: TOT, data: '2025-03-10' }])]); await giro();
t("simile a un'altra e fuori dall'elenco del portale: da controllare", S.fatture.length === 1 && AU.record('x').stato === 'dubbi' && /elenco del portale/.test(AU.record('x').msg), AU.record('x'));
reset([fatt('a', '124/A', '2025-03-10', TOT)], [el([{ numero: '123/A', totale: TOT, data: '2025-03-10' }])]); await giro();
t("è nell'elenco: si carica", S.fatture.length === 2, AU.record('x'));

sezione('2. Rilettura una volta sola di quelle prese per copie');
reset([fatt('a', '12', '2025-03-01', 50, { piva: '09999999999', controparte: 'DITTA ALTRA' })], [copia('x', 'copia della fattura n. 12 già caricata: collegata'), { id: 'ar-x', impronta: 'x', link: [{ col: 'fatture', id: 'a' }, { col: 'campi', id: 'c1' }], scad: [] }]);
await giro(); const nuova = S.fatture.find(x => x.numero === '123/A');
t('entra e il documento passa sulla fattura giusta', !!nuova && !LK.collegatiA('fatture', 'a').length && AU.record('x').copie === 2, S.econfig);
t('gli altri collegamenti del documento restano', LK.collegatiA('campi', 'c1').length === 1, LK.recDi('x'));
await giro(); t('secondo giro: non si rilegge', !chiesti.length && S.fatture.length === 2, chiesti);
file.muto = pdf(['Copia di cortesia senza dati']); docs = [doc('muto', { nome_file: 'Mangimi Finti - Fattura 77.pdf', controparte: 'Mangimi Finti', data: '2025-04-01' })];
reset([fatt('a', '77', '2025-04-01', 10)], [copia('muto', 'copia della fattura n. 77 già caricata: collegata', { data: '2025-04-01' })]); await giro();
t('PDF che non si legge: resta la copia di quella con ditta e numero', S.fatture.length === 1 && LK.collegatiA('fatture', 'a').length === 1 && AU.record('muto').copie === 2, AU.record('muto'));
docs = [doc('sparito')]; reset([fatt('a', '77', '2025-04-01', 10)], [copia('sparito', 'copia della fattura n. 77 già caricata: collegata')]); await giro();
t('file non trovato: il record non cambia', !AU.record('sparito').copie, AU.record('sparito'));

sezione('3. Contabile con il dettaglio del movimento');
const movimento = ({ chi, causale, importo = '1.000,00', verso = 'Dare', data = '15/04/2025' }) => pdf(["Denominazione: AZIENDA FINTA", 'DATI CONTO', 'Conto IT60X0542811101000000123456', 'Denominazione conto AZIENDA AGRICOLA FINTA S.S.', 'DATI MOVIMENTO', 'Data esecuzione ' + data, 'Data valuta ' + data, 'Tipo movimento ' + verso, 'Importo - ' + importo + ' €', 'Causale abi 26 - VOSTRA DISPOSIZIONE A FAVORE DI',
  'DISPOSIZIONI DI BONIFICO Coordinate benef: IT60X0542811101000000654321 A fav:', 'Descrizione operazione', chi + ' - UDINE ID.MSG.:PROVA01', 'ID.END TO END:PROVA02 RICON.1.: ' + causale, '20/04/2025 - 12:51:31 - Denominazione: AZIENDA FINTA Pagina 1 di 1']);
const [b] = await BP.leggiBonifici(movimento({ chi: 'MANGIMI FINTI SRL', causale: 'PAG. FATTURA 41/00 DEL 02/04/2025' }));
t('beneficiario, IBAN, data, importo e causale', b.beneficiario === 'MANGIMI FINTI SRL - UDINE' && b.iban === 'IT60X0542811101000000654321' && b.data === '2025-04-15' && b.importo === 1000 && b.causale === 'PAG. FATTURA 41/00 DEL 02/04/2025', b);
const muta = await BP.leggiBonifici(pdf(['DATI MOVIMENTO', 'Data esecuzione 15/04/2025', 'Tipo movimento Dare', 'Importo - 10,00 €', 'DISPOSIZIONI DI BONIFICO A fav: DITTA ID.END TO END:NOTPROVIDED RICON.1.: X']));
t('codice generico della banca: non vale come codice del bonifico', muta[0].id === '' && muta[0].importo === 10, muta);
t('un incasso non è un bonifico fatto', !BP.pareBonifico('DATI MOVIMENTO\nTipo movimento Avere\nDISPOSIZIONI DI BONIFICO A fav: X'));
file.m = movimento({ chi: 'MANGIMI FINTI SRL', causale: 'document nr 42/00 del 02/04/2025' });
const scartata = { id: 'au-m', tipo: 'automatico', impronta: 'm', nome: 'm.pdf', tipoDoc: 'Bonifico', data: '2025-04-15', stato: 'ignorato', lettore: 2, msg: "formato di contabile che l'app non sa leggere: il pagamento arriverà dall'estratto conto" };
docs = [doc('m', { tipo: null, data: '2025-04-15' })];
reset([fatt('a', '41/00', '2025-04-01', 1000), fatt('b', '42/00', '2025-04-02', 1000)], [scartata]); await giro();
t('scartata prima, riletta: paga la fattura con quel numero e non la più vecchia', !f('a').pagamentiBanca && f('b').pagamentiBanca.length === 1, S.fatture);

sezione("4. Ritenuta d'acconto");
const parcella = (altro = {}) => fatt('p', '3', '2025-04-18', 1281, Object.assign({ controparte: 'STUDIO FATTORINI INVENTATO', imponibile: 1050, piva: '05555555555' }, altro)); // 1.000 + cassa 5% + IVA 22%, ritenuta 200
file.m = movimento({ chi: 'STUDIO FATTORINI INVENTATO', causale: 'PAG. PARCELLA 201/2025', importo: '1.081,00' }); docs = [doc('m', { tipo: 'Bonifico', data: '2025-04-15' })];
reset([parcella()], [Object.assign({}, scartata)]); await giro();
t('avviso di parcella pagato al netto prima della fattura: pagata per intero', PF.statoPagamento(f('p')).stato === 'pagata' && f('p').pagamentiBanca[0].importo === 1081 && f('p').pagamentiBanca[0].ritenuta === 200, f('p'));
t('un altro importo non è una ritenuta', PF.ritenutaTrattenuta(parcella(), 1080) === 0 && PF.ritenutaTrattenuta(parcella(), 1281) === 0 && PF.ritenutaTrattenuta(parcella({ tipo: 'Vendita' }), 1081) === 0);
const conRit = parcella({ ritenuta: 200, iva: 231 });
t('ritenuta scritta nella fattura (XML) con il totale lordo', PF.ritenutaTrattenuta(conRit, 1081) === 200 && PF.ritenutaTrattenuta(conRit, 1000) === 0);
t('totale già al netto: non manca niente', PF.ritenutaTrattenuta(parcella({ ritenuta: 200, iva: 231, totale: 1081 }), 881) === 0);
t("acconto dell'80% di una fattura normale: non è una ritenuta", PF.ritenutaTrattenuta(fatt('q', '1', '2025-04-18', 1000), 800) === 0);
reset([parcella()]); for (let i = 0; i < 2; i++) await PF.registraSuFatture({ id: 'm9', data: '2025-04-15', importo: -1081, descrizione: 'X' }, ['p'], 'x.pdf');
t('lo stesso movimento registrato di nuovo tiene la ritenuta', PF.statoPagamento(f('p')).stato === 'pagata' && f('p').pagamentiBanca.length === 1, f('p'));
t('compenso con il bollo da 2 €', PF.ritenutaTrattenuta(fatt('q', '1', '2025-04-18', 102, { imponibile: 102, tipoDoc: 'TD06' }), 82) === 20);
t('"FATTORINI" nel nome non è la parola fattura', PF.numeroTorna('STUDIO FATTORINI · PARCELLA 201/2025', '3') === null);

sezione('5. Pagamento sulla fattura sbagliata');
const paga = (causale, altro = {}) => [Object.assign({ mov: 'm1', data: '2025-06-30', importo: 1000, descrizione: causale }, altro)];
const due = (causale, b = {}) => reset([fatt('a', '41/00', '2025-04-01', 1000, { pagamentiBanca: paga(causale) }), fatt('b', '42/00', '2025-06-20', 1000, b)]);
due('A Fav MANGIMI FINTI document nr 42/00 del 20/06/2025');
t('la causale dice il numero dell\'altra: si sposta', await PF.spostaPagamenti() === 1 && !f('a').pagamentiBanca.length && f('b').pagamentiBanca[0].mov === 'm1', S.fatture);
t('una volta sola', await PF.spostaPagamenti() === 0);
due('PAG. FATTURA 41/00'); t('numero giusto: resta', await PF.spostaPagamenti() === 0);
due('BONIFICO MANGIMI FINTI'); t('senza numero: resta', await PF.spostaPagamenti() === 0);
due('PAG. FATTURA 42/00', { pagamentiBanca: paga('X', { mov: 'm2' }) }); t("l'altra è già pagata: resta", await PF.spostaPagamenti() === 0);
due('PAG. FATTURA 42/00', { totale: 900 }); t('importo diverso: resta', await PF.spostaPagamenti() === 0);
due('PAG. FATTURA 42/00 DEL 20/06/2024'); t('la causale dice un altro anno: resta', await PF.spostaPagamenti() === 0);
due('PAG. FATTURA 42/00', { piva: '07777777777' }); t('altra ditta: resta', await PF.spostaPagamenti() === 0);

fine('copie-archivio');
