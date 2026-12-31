// Documenti dall'archivio del PC caricati da soli nei Conti (dalla 1.41.0).
// Il catalogo dell'archivio (strumenti/archivio, ponte sulla porta 1236) trova e classifica ogni giorno i file nuovi;
// quando l'app è aperta sul PC prende quelli dei Conti che non conosce ancora, li legge con gli stessi lettori di
// "Carica documenti" e:
//  - salva da sola quello che è sicuro: fatture XML/P7M, fatture PDF con i totali che tornano e l'anno giusto,
//    cedolini, bilancini paghe, elenchi delle fatture, dichiarazione IVA di un anno che non l'ha ancora, movimenti
//    della banca riconosciuti con certezza (spese, stipendi con il dipendente, F24, fatture per numero o nome e importo);
//  - mette fra i dubbi il resto (bilancini del commercialista, che sostituiscono il conto economico; fatture PDF
//    con controlli che non tornano; omonimi, dipendenti nuovi, fatture trovate solo per importo).
// Gli estratti conto si sovrappongono spesso (lo stesso periodo scaricato più volte): per ogni conto si ricorda il
// periodo già letto e i movimenti di quei giorni si saltano. Le contabili dei bonifici nei giorni coperti da un estratto
// conto si saltano se il pagamento è già registrato; se la fattura risulta ancora da pagare, valgono come le altre.
// Un record per documento nella raccolta riservata econfig, id "au-<impronta>":
//   { tipo: 'automatico', impronta, docId, nome, tipoDoc, data, stato: 'fatto'|'dubbi'|'nonletto'|'ignorato', msg,
//     quando, conto?, da?, a?, dubbi?: [righe di movimenti da rivedere] }
// L'originale resta sul PC: riga "do-<impronta>" con copia: false e il numero del catalogo (si apre dal ponte).
import { S, bus, azienda } from '../state.js';
import * as store from '../store.js';
import { today } from '../util.js';
import { r2 } from '../numeri.js';
import { LETTORE_BONIFICI } from './bonifici-parse.js';
import { elenco, numNorm } from './elenco.js';
import { pivaPropria } from './dati-base.js';

export const PRE = 'au-';
export const record = imp => S.econfig.find(x => x.id === PRE + imp) || null;
export const records = () => S.econfig.filter(x => x.tipo === 'automatico');
const cfgAuto = () => (S.econfig.find(x => x.id === 'cfg') || {}).auto || {};

// tipi del catalogo (strumenti/archivio/classifica.py) che l'app sa leggere; gli altri restano solo nell'archivio
const TIPI = /^(Fattura(-elettronica|-acconto)?|Nota-di-credito|Nota-di-addebito|Busta-paga|Bilancino-paghe|Estratto-conto|Bonifico|Distinta-bonifici|Dichiarazione-IVA|Bilancio|Elenco-fatture(-passive|-attive)?)$/;
const EST = /^\.?(pdf|xml|p7m|zip|xlsx)$/i; // il catalogo scrive l'estensione con il punto (".pdf")
const ORDINE = t => /^Estratto-conto$/.test(t) ? 0 : /^(Fattura|Nota)/.test(t) ? 1 : /^(Busta-paga|Bilancino-paghe)$/.test(t) ? 2 : /^(Bonifico|Distinta-bonifici)$/.test(t) ? 3 : 4;
const LETTORE_ESTRATTI = 3; // versione del lettore degli estratti conto in PDF: 2 = movimenti che si perdevano, 3 = stampa dello sportello Intesa
const giorni = (a, b) => Math.abs(new Date(a) - new Date(b)) / 864e5;

/** Da quando prendere i documenti: impostazione, altrimenti il primo anno con le fatture. */
export function dataInizio() {
  const c = cfgAuto(); if (c.da) return c.da;
  const anni = S.fatture.map(f => +String(f.data || '').slice(0, 4)).filter(Boolean);
  return (anni.length ? Math.min(...anni) : new Date().getFullYear()) + '-01-01';
}
export const attivo = () => cfgAuto().attivo !== false;

// contabili lasciate fuori da un lettore più vecchio (fino alla 1.100 quelle con "fattura" nella causale): si rileggono una
// volta sola, poi il record tiene la versione del lettore (`lettore`). Se il file non si trova il record non cambia e si riprova.
const CONTABILE = /^(Bonifico|Distinta-bonifici)$/;
const NON_LETTA = "formato di contabile che l'app non sa leggere", NON_LETTA_COPERTA = "formato non letto, ma quei giorni sono già nell'estratto conto";
const contabileDaRileggere = r => r.stato === 'ignorato' && CONTABILE.test(r.tipoDoc || '') && (r.lettore || 1) < LETTORE_BONIFICI && [NON_LETTA, NON_LETTA_COPERTA].some(m => String(r.msg || '').startsWith(m));
// estratti conto in PDF letti fino alla 1.101.2, che perdeva dei movimenti, e quelli che non si leggevano per niente
// (non quelli che hai lasciato fuori tu)
const estrattoDaRileggere = r => r.tipoDoc === 'Estratto-conto' && /\.pdf$/i.test(r.nome || '') && r.stato !== 'ignorato' && (r.lettore || 1) < (r.stato === 'nonletto' ? LETTORE_ESTRATTI : 2);
// fatture prese per copie fino alla 1.106.3, che guardava solo ditta e importo (o un numero corto nel nome del file) senza leggere il
// PDF: si rileggono una volta sola, anche quelle collegate alla fattura sbagliata
const copiaDaRileggere = r => r.stato === 'fatto' && !r.copie && !CONTABILE.test(r.tipoDoc || '') && r.tipoDoc !== 'Estratto-conto' && /^copia (della fattura|di una fattura)\b/.test(r.msg || '');
// fatture e note di addebito che il lettore di prima della 1.113.0 non riconosceva: si riprovano una volta sola
const LETTORE_FATTURE = 2, FATTURA = /^(Fattura|Nota-di)/;
// buste paga, bilancini delle paghe ed elenchi in Excel che il lettore di prima della 1.114.0 non riconosceva: lo stesso
const LETTORE_PAGHE = 2, PAGA = /^(Busta-paga|Bilancino-paghe)$/, ALTRI = /^(Busta-paga|Bilancino-paghe|Elenco-fatture(-passive|-attive)?)$/;
const versione = tipo => (FATTURA.test(tipo) ? LETTORE_FATTURE : ALTRI.test(tipo) ? LETTORE_PAGHE : 0);
const fatturaDaRileggere = r => r.stato === 'nonletto' && (r.lettore || 1) < versione(r.tipoDoc || '');
// distinte con RiBa rimaste senza fattura: si riprovano quando arriva una fattura con quell'importo (ogni fattura si prova una volta)
const euro = v => (+v || 0).toLocaleString('it-IT', { minimumFractionDigits: 2 });
const SENZA_FATTURA = /\d+ RiBa senza fattura: /;
function fattureArrivate(r) {
  if (r.stato === 'ignorato' || !CONTABILE.test(r.tipoDoc || '') || !SENZA_FATTURA.test(r.msg || '')) return [];
  const imp = new Set([...r.msg.split(SENZA_FATTURA)[1].split(' · ')[0].matchAll(/(\S+) €/g)].map(m => m[1])), viste = new Set(r.provate || []);
  return S.fatture.filter(f => f.tipo === 'Acquisto' && f.caricata && f.caricata >= r.quando && !(f.pagamentiBanca || []).length && !viste.has(f.id)
    && imp.has(euro(f.totale))).map(f => f.id);
}
export const daRileggere = r => contabileDaRileggere(r) || estrattoDaRileggere(r) || copiaDaRileggere(r) || fatturaDaRileggere(r) || fattureArrivate(r).length > 0;

/** Impronte dei documenti che l'app conosce già (registrazioni, originali, documenti già passati di qui). */
async function note() {
  const OR = await import('./originali.js');
  const s = new Set(OR.perFile().map(g => g.imp).filter(Boolean));
  for (const x of S.econfig) { const id = String(x.id); if (id.startsWith('do-')) s.add(id.slice(3)); if (id.startsWith(PRE) && !daRileggere(x)) s.add(id.slice(PRE.length)); if (x.imp) s.add(x.imp); }
  for (const f of S.fatture) for (const p of f.pagamentiBanca || []) if (p.imp) s.add(p.imp);
  for (const r of records()) if (estrattoDaRileggere(r) || copiaDaRileggere(r) || fatturaDaRileggere(r) || fattureArrivate(r).length) s.delete(r.impronta); // anche se i suoi movimenti sono già salvati
  return s;
}

/** Documenti del catalogo da leggere: tipi giusti, dalla data di inizio, non ancora visti. */
export async function daLeggere() {
  const OR = await import('./originali.js');
  OR.svuotaCatalogo(); const docs = await OR.caricaCatalogo(); const n = await note(); const da = dataInizio();
  // un documento da rileggere vale con il tipo di allora, se il catalogo intanto non glielo dà più
  const conTipo = d => { const r = d.tipo ? null : record(d.impronta); return r && r.tipoDoc && daRileggere(r) ? Object.assign({}, d, { tipo: r.tipoDoc }) : d; };
  return docs.map(conTipo).filter(d => TIPI.test(d.tipo || '') && EST.test(d.estensione || '') && d.data && String(d.data) >= da.slice(0, String(d.data).length) && !n.has(d.impronta))
    .sort((a, b) => ORDINE(a.tipo) - ORDINE(b.tipo) || (ORDINE(a.tipo) === 0 ? b.dimensione - a.dimensione : String(a.data).localeCompare(String(b.data))));
}

/* ---------------- periodi già coperti dagli estratti conto ---------------- */
/** Conto (IBAN) e periodo dalla prima pagina dell'estratto conto. */
export async function intestazione(bytes) {
  // CSV o altro file che non è un PDF: niente intestazione da leggere
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== '%PDF') return { conto: '', da: '', a: '' };
  const { leggiPdf, testoPagina } = await import('./pdftext.js');
  const pg = await leggiPdf(bytes); const t = pg.slice(0, 1).map(testoPagina).join('\n').replace(/\s+/g, ' ');
  // stampa dello sportello: il conto è "filiale/categoria/numero"
  if ((await import('./banca.js')).pareSportello(pg.map(testoPagina).join('\n'))) return { conto: (/\b\d{5}\/\d{4}\/\d{8}\b/.exec(t) || [])[0] || '', da: '', a: '', sportello: true };
  const ib = (t.replace(/(IT\s?\d\d)\s?([A-Z])\s?/g, '$1$2').match(/IT\d{2}[A-Z]\d{10}[0-9A-Z]{12}/) || [])[0] || '';
  const p = t.match(/(\d{2})\/(\d{2})\/(\d{4})\s*-\s*(\d{2})\/(\d{2})\/(\d{4})/);
  return { conto: ib, da: p ? `${p[3]}-${p[2]}-${p[1]}` : '', a: p ? `${p[6]}-${p[5]}-${p[4]}` : '' };
}
const periodi = () => records().filter(r => r.da && r.a);
// lo stesso conto scritto come IBAN e come "filiale/categoria/numero": l'IBAN finisce con categoria e numero
const codaConto = c => { const m = /^\d{5}\/(\d{4})\/(\d{8})$/.exec(c || ''); return m ? m[1] + m[2] : ''; };
const stessoConto = (a, b) => a === b || (!!codaConto(a) && b.endsWith(codaConto(a))) || (!!codaConto(b) && a.endsWith(codaConto(b)));
const coperto = (data, conto, escluso) => periodi().some(p => p.impronta !== escluso && (!conto || !p.conto || stessoConto(p.conto, conto)) && data >= p.da && data <= p.a);

/* ---------------- cosa è sicuro ---------------- */
const MOTIVI_SICURI = new Set(['numero e importo', 'nome e importo', 'scadenza e importo']);
function rigaSicura(r, CON_DIP) {
  if (r.gia || r.altro || r.stessoGiorno || r.doppio) return false;
  if (r.tipo === 'banca') return true;
  if (['f24', 'contributi', 'fondo'].includes(r.tipo)) return true;
  if (CON_DIP.has(r.tipo)) return !!r.dip && !r.ambigui && !r.nuovo && !r.incerto;
  if (r.tipo === 'fattura') return (r.fatt || []).length > 0 && MOTIVI_SICURI.has(r.motivo);
  return false;
}
// i campi che servono per rivedere una riga più tardi (tabellaMovimenti e salvaRighe)
const CAMPI_RIGA = ['id', 'data', 'importo', 'entrata', 'descrizione', 'beneficiario', 'iban', 'causale', 'fonte', 'imp', 'tipo', 'dip', 'ambigui', 'nuovo', 'incerto', 'fatt', 'proposte', 'motivo', 'comp', 'modalita', 'voce'];
const snella = r => Object.fromEntries(CAMPI_RIGA.filter(k => r[k] !== undefined && r[k] !== '').map(k => [k, r[k]]));

/** La stessa fattura già caricata da un altro file. Stessa ditta e stesso importo non bastano (canoni, rate, noleggi): il numero deve
 *  essere quello, o quello scritto corto ("6" per "6/001") con la stessa data. Ritorna { copia } oppure { altra } = simile ma con un altro numero. */
function fatturaSimile(f) {
  const p = [f.pivaFornitore, f.pivaCliente].filter(Boolean); const tot = Math.abs(+f.totale || 0);
  const sim = S.fatture.filter(g => g.piva && p.includes(g.piva) && Math.abs(Math.abs(+g.totale || 0) - tot) <= 0.05 && g.data && f.data && giorni(g.data, f.data) <= 60);
  const n = numNorm(f.numero), corto = s => String(s || '').toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean).map(x => x.replace(/^0+(?=.)/, ''));
  const uguale = g => { const m = numNorm(g.numero); if (!n || !m || n.replace(/^0+/, '') === m.replace(/^0+/, '')) return true; const a = corto(f.numero), b = corto(g.numero); return g.data === f.data && (a.length === 1 || b.length === 1) && a[0] === b[0]; };
  return { copia: sim.find(uguale) || null, altra: sim[0] || null, stessoGiorno: sim.find(g => g.data === f.data && !(f.fuoriPortale && g.fuoriPortale)) || null };
}
/** L'elenco del portale di quell'anno c'è e la fattura non è fra le sue righe: può essere una versione sostituita. */
function fuoriElenco(f, propria) {
  const e = elenco(propria && f.pivaFornitore === propria ? 'Vendita' : 'Acquisto', +String(f.data).slice(0, 4)); if (!e || !(e.righe || []).length) return null;
  const n = numNorm(f.numero).replace(/^0+/, ''), tot = Math.abs(+f.totale || 0); return !e.righe.some(r => numNorm(r.numero).replace(/^0+/, '') === n && Math.abs(Math.abs(+r.totale || 0) - tot) <= 0.05);
}

/** Il PDF di cortesia (o la copia) di una fattura già caricata dall'XML: si riconosce dai dati del catalogo
 *  (ditta, numero, data, importo nel nome), come le "fatture mancanti" (originali.puntiFattura). Vale solo se il PDF non si legge. */
function giaCaricata(d, OR) {
  if (!/^(Fattura|Nota)/.test(d.tipo || '') || !d.data) return null;
  const rif = d.data.length === 10 ? d.data : d.data.length === 7 ? d.data + '-15' : null; if (!rif) return null;
  const sc = S.fatture.filter(f => f.data && giorni(f.data, rif) <= 40)
    .map(f => Object.assign({ f }, OR.puntiFattura({ numero: f.numero, controparte: f.controparte, data: f.data, totale: f.totale }, d)))
    .filter(s => s.p >= 8 && (s.perche.includes('numero') || (s.perche.includes('data') && s.perche.includes('importo')))).sort((a, b) => b.p - a.p);
  if (!sc.length || (sc[1] && sc[1].p >= sc[0].p - 1)) return null;
  return sc[0].f;
}

/** Il nome dell'azienda c'è nel testo (tutte le parole)? Senza un nome nelle impostazioni si risponde sì: nel dubbio non si scarta. */
const nominaAzienda = (testo, una = false) => { const w = s => String(s || '').toUpperCase().split(/[^A-Z0-9]+/).filter(x => x.length >= 4 && !/^(AZIENDA|AGRICOLA|SOCIETA|SEMPLICE)$/.test(x)); const n = w(azienda().nome), t = new Set(w(testo)); return !n.length || (una ? n.some(x => t.has(x)) : n.every(x => t.has(x))); }; // una: basta una parola del nome (testi letti male)

/** La fattura già caricata di cui questo testo è una copia (stampa di cortesia, formato che non si legge). Data e totale ci devono essere
 *  sempre; poi P.IVA della ditta e numero, oppure il numero intero con la serie se la P.IVA non è scritta. Per le nostre vendite basta la
 *  P.IVA del cliente (il conteggio che manda lui non ha il nostro numero). Vale solo se una sola fattura corrisponde. */
export function fatturaNelTesto(testo) {
  const t = ' ' + String(testo || '').replace(/\s+/g, ' ').toUpperCase() + ' '; const pive = new Set(t.match(/\d{11}/g) || []);
  const date = new Set([...t.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g)].map(m => `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`));
  const importi = new Set((t.match(/\d[\d.]*,\d{2}(?!\d)/g) || []).map(x => x.replace(/\./g, '')));
  const interi = new Set((t.match(/(?<![\d.,])\d+(?![\d]|[.,]\d)/g) || []).map(x => x.replace(/^0+/, '')));
  // un numero di una o due cifre c'è in ogni testo: deve stare dopo "n." o "fattura", o essere scritto con la sua serie
  const parole = new Set(t.split(' ')), esatto = n => { const k = String(n || '').toUpperCase().replace(/\s+/g, ''); return /\d/.test(k) && /[^\d]/.test(k) && parole.has(k); };
  const nota = /NOTA (DI |D')?(CREDITO|ACCREDITO)|\bSTORNO\b/.test(t); // una nota di credito nomina la fattura che storna: non ne è la copia
  // il numero può essere scritto senza la serie ("55" per "55/A") o con le sole ultime cifre ("12345" per "2500V10012345")
  const numero = n => { const c = (String(n || '').match(/\d+/g) || []).map(x => x.replace(/^0+/, '')).filter(x => x && !/^(19|20)\d\d$/.test(x)).sort((a, b) => b.length - a.length)[0]; if (c && c.length < 3) return esatto(n) || new RegExp('(?:\\bN|NR|NUM|NUMERO|FATTURA|FATT)[.°:º]* ?0*' + c + '(?![\\d.,/])').test(t); return !!c && (interi.has(c) || (c.length >= 7 && [...interi].some(x => x.length >= 5 && c.endsWith(x)))); };
  const intero = n => { const k = String(n || '').toUpperCase().replace(/\s+/g, ''); return k.length >= 5 && /\d{3}/.test(k) && esatto(n); };
  const c = S.fatture.filter(f => f.data && date.has(f.data) && f.totale && nota === f.totale < 0 && importi.has(Math.abs(+f.totale).toFixed(2).replace('.', ',')) && (f.piva && pive.has(f.piva) ? f.tipo === 'Vendita' || numero(f.numero) : intero(f.numero)));
  return c.length === 1 ? c[0] : null;
}

/** Lista di una ricerca (tutti i pagamenti alla stessa persona o ditta): non copre gli altri movimenti di quei giorni. */
function unaSolaPersona(righe) {
  const nomi = righe.filter(r => r.tipo !== 'banca' && r.beneficiario).map(r => new Set(String(r.beneficiario).toUpperCase().split(/[^A-Z0-9]+/).filter(w => w.length >= 4))); if (nomi.length < 8) return false;
  const n = new Map(); for (const s of nomi) for (const w of s) n.set(w, (n.get(w) || 0) + 1);
  return Math.max(0, ...n.values()) / nomi.length > 0.8;
}
/** Rilettura di un estratto conto: valgono solo i movimenti che il lettore vecchio perdeva, e fra questi quelli che non sono già
 *  registrati o in attesa da un altro documento (stesso giorno, importo e verso, e stessa persona o ditta se è scritta;
 *  un ordine di bonifico registrato senza data vale con lo stesso importo e la stessa persona). */
function soloRecuperati(righe, impronta, parole) {
  const propri = new Set(righe.map(r => r.id)); const k = r => r.data + '|' + r2(r.importo) + '|' + !!r.entrata;
  const noti = [...S.pagamenti.filter(p => !propri.has(p.id)).map(p => Object.assign({ entrata: p.tipo === 'rimborso' }, p)), ...records().filter(r => r.impronta !== impronta).flatMap(r => r.dubbi || [])];
  const nome = r => new Set(parole(r.beneficiario));
  const stesso = (a, b) => { if (!a.data ? r2(a.importo) !== r2(b.importo) || !!a.entrata !== !!b.entrata || !a.dip || a.dip !== b.dip : k(a) !== k(b)) return false; if (a.dip && b.dip) return a.dip === b.dip; if (a.iban && b.iban && a.iban === b.iban) return true; const x = nome(a), y = nome(b); return !x.size || !y.size || [...x].filter(w => y.has(w)).length >= Math.min(2, x.size, y.size); };
  const banca = new Map(); for (const b of S.econfig) if (b.tipo === 'banca' && !propri.has(String(b.id).slice(3))) banca.set(k(b), (banca.get(k(b)) || 0) + 1);
  return righe.filter(r => {
    if (!r.recuperato || r.gia) return false;
    if (r.tipo === 'banca') { const n = banca.get(k(r)) || 0; if (n) banca.set(k(r), n - 1); return !n; }
    const i = noti.findIndex(p => stesso(p, r)); if (i >= 0) noti.splice(i, 1); return i < 0;
  });
}

/* ---------------- un documento ---------------- */
async function uno(d) {
  const AD = await import('../views/archivio-dati.js'); const M = await import('./importa.js'); const OR = await import('./originali.js');
  const PG = await import('./paghe.js'); const BK = await import('./banca.js');
  let gia = giaCaricata(d, OR); const prima = record(d.impronta); const riletto = !!prima && estrattoDaRileggere(prima) && prima.stato !== 'nonletto';
  const LK = await import('../archivio-link.js'); const arrivate = prima ? fattureArrivate(prima) : [];
  const eraCopia = !!prima && copiaDaRileggere(prima);
  // il documento va sulla sua fattura; quelli presi per copie fino alla 1.106.3 si tolgono da quella sbagliata
  const sue = new Set(); // fatture di questo documento
  const collegaA = async id => { sue.add(id); if (!LK.collegatiA('fatture', id).some(x => x.impronta === d.impronta)) await LK.collega(d, 'fatture', id); };
  const togliSbagliati = async () => { if (eraCopia && sue.size) for (const l of ((LK.recDi(d.impronta) || {}).link || []).filter(l => l.col === 'fatture' && !sue.has(l.id))) await LK.scollega(d.impronta, 'fatture', l.id); };
  const file = await AD.scaricaFile(d.impronta); const nome = file.name || d.nome_file; const bytes = new Uint8Array(await file.arrayBuffer());
  const base = { tipo: 'automatico', impronta: d.impronta, docId: d.id, nome, tipoDoc: d.tipo, data: d.data, quando: today(), ...(CONTABILE.test(d.tipo || '') ? { lettore: LETTORE_BONIFICI } : d.tipo === 'Estratto-conto' ? { lettore: LETTORE_ESTRATTI } : { copie: 2, ...(versione(d.tipo || '') ? { lettore: versione(d.tipo || '') } : {}) }) }; // copie: 2 = confrontata con le altre anche per numero
  const ris = []; await M.leggiDocumento(nome, bytes, ris); await OR.segna(ris, 0, nome, bytes);
  // rilettura non riuscita: resta tutto com'era, periodo compreso
  if (riletto && !ris.some(x => x.tipo === 'bonifici')) { const { id, ...data } = prima; const rec = Object.assign(data, { lettore: LETTORE_ESTRATTI }); await store.put('econfig', PRE + d.impronta, rec); return rec; }
  // fattura che non si legge: il testo dice se è la copia di una già caricata, o se è intestata a qualcun altro
  let altrui = false;
  if (FATTURA.test(d.tipo || '') && ris.every(x => x.tipo === 'errore')) {
    const testo = await AD.testoIntero(d.impronta, { tempo: 20000 }) || '';
    const f = fatturaNelTesto(testo); if (f) gia = f;
    const p = pivaPropria(); altrui = !gia && !!p && !nominaAzienda(testo) && testo.length > 200 && !testo.replace(/\D/g, '').includes(p) && /\b[A-Z]{6}\d\d[A-Z]\d\d[A-Z]\d{3}[A-Z]\b/.test(testo);
  }
  // busta paga che non si legge: di una colf o badante (rapporto privato) o di un altro datore di lavoro
  let estranea = '';
  if (PAGA.test(d.tipo || '') && ris.every(x => x.tipo === 'errore')) {
    const testo = await AD.testoIntero(d.impronta, { tempo: 20000 }) || '', p = pivaPropria();
    if (/LAVORO DOMESTICO|collaboratore familiare/i.test(testo)) estranea = "colf o badante: è un rapporto di lavoro privato, non dell'azienda";
    else if (p && testo.length > 200 && !testo.replace(/\D/g, '').includes(p) && !nominaAzienda(testo, true)) estranea = 'busta paga di un altro datore di lavoro';
  }
  // PDF che non si legge: se il nome del file dice ditta e numero di una fattura già caricata è la sua copia
  if (ris.every(x => x.tipo === 'errore') && (gia || eraCopia)) {
    if (gia) { await collegaA(gia.id); await togliSbagliati(); }
    const { id, ...vecchio } = prima || {}; const rec = gia ? Object.assign(base, { nome: d.nome_file, stato: 'fatto', msg: `copia della fattura n. ${gia.numero} già caricata: collegata` }) : Object.assign(vecchio, { copie: 2 });
    await store.put('econfig', PRE + d.impronta, rec); return rec;
  }
  const fatti = [], dubbi = [], righeDubbie = []; let salvato = false, extra = {};
  for (const x of ris) {
    if (x.tipo === 'errore') { dubbi.push(x.errore); continue; }
    if (x.tipo === 'fattura') {
      const f = x.f; const ida = M.idFattura(f.chiave);
      if (S.fatture.some(g => g.id === ida)) { await M.salvaFatture([f]); await collegaA(ida); fatti.push('fattura già presente'); continue; } // salva solo l'impronta
      if (f.fonte !== 'xml') {
        const sim = fatturaSimile(f);
        if (sim.copia) { await collegaA(sim.copia.id); fatti.push(`copia di una fattura già caricata (n. ${sim.copia.numero})`); continue; }
        const annoOk = !!f.data && (!d.data || Math.abs(+String(f.data).slice(0, 4) - +String(d.data).slice(0, 4)) <= 1);
        // nota di credito letta da un PDF (riconosciuta dal testo): il segno va controllato, non si salva da sola (1.63)
        if (/^TD0[48]$/.test(f.tipoDoc || '')) { dubbi.push(`nota di credito${f.numero ? ' n. ' + f.numero : ''} letta da un PDF: controlla che sia davvero una nota e il segno`); continue; }
        const mia = pivaPropria();
        if (mia && f.pivaFornitore !== mia && (f.pivaCliente ? f.pivaCliente !== mia : f.daTesto)) { dubbi.push(`fattura n. ${f.numero}: non è intestata all'azienda (o la partita IVA non si legge)`); continue; }
        const fuori = !sim.altra ? false : f.fuoriPortale ? null : fuoriElenco(f, mia);
        if (fuori === null && sim.stessoGiorno) { dubbi.push(`fattura n. ${f.numero} del ${f.data}: stessa ditta, data e importo della n. ${sim.stessoGiorno.numero}, controlla che non sia la stessa`); continue; }
        if (fuori) { dubbi.push(`fattura n. ${f.numero} del ${f.data}: stesso importo della n. ${sim.altra.numero} e non è nell'elenco del portale, può essere una versione sostituita`); continue; }
        if (!String(f.controllo || '').startsWith('OK') || !annoOk) { dubbi.push(`fattura${f.numero ? ' n. ' + f.numero : ''}${f.data ? ' del ' + f.data : ''}: ${!f.data ? 'data non letta' : !annoOk ? "l'anno letto non torna con la data del documento" : f.controllo}`); continue; }
      }
      const o = await M.salvaFatture([f]); salvato = true; fatti.push(o.nuove ? `fattura n. ${f.numero}` : 'fattura già presente');
      if (o.ids && o.ids.length) { for (const id of o.ids) sue.add(id); await OR.collegaDaSolo(o.ids).catch(() => { }); }
      continue;
    }
    // cedolini (1.63): si salvano da soli solo quelli che passano i controlli; gli altri restano in attesa in Da controllare
    if (x.tipo === 'cedolini') { if (!x.anno || !x.mese) { dubbi.push('cedolini: mese non letto'); continue; } const o = await PG.salvaCedolini(x, { auto: true }); if (o.nuovi || o.sostituiti || o.uguali) salvato = true; fatti.push(`cedolini ${x.mesePer} (${o.nuovi} nuovi${o.sostituiti ? ', ' + o.sostituiti + ' sostituiti' : ''}${o.uguali ? ', ' + o.uguali + ' già salvati' : ''}${o.inAttesa ? ', ' + o.inAttesa + ' in Da controllare' : ''})`); continue; }
    if (x.tipo === 'bilpaghe') { if (!x.bil || !x.bil.anno) { dubbi.push('bilancino paghe: mese non letto'); continue; } await PG.salvaBilancinoPaghe(x); salvato = true; fatti.push('bilancino paghe ' + x.mesePer); continue; }
    if (x.tipo === 'elenco') { if (!+x.anno) { dubbi.push("elenco delle fatture: anno non letto"); continue; } const EL = await import('./elenco.js'); x.anno = +x.anno; await EL.salvaElenco(x); salvato = true; fatti.push(`elenco fatture ${x.anno}`); continue; }
    if (x.tipo === 'iva') {
      const { bilancio } = await import('./dati.js');
      if (!+x.anno) { dubbi.push("dichiarazione IVA: anno non letto"); continue; }
      if ((bilancio(+x.anno) || {}).iva) { dubbi.push(`dichiarazione IVA ${x.anno}: ce n'è già una, sostituirla?`); continue; }
      await M.salvaIva(x, +x.anno); salvato = true; fatti.push(`dichiarazione IVA ${x.anno}`); continue;
    }
    if (x.tipo === 'bilancino') { dubbi.push(`bilancino ${x.anno || ''}: sostituisce il conto economico dell'anno, va confermato`.replace('  ', ' ')); continue; }
    if (x.tipo === 'excel') { dubbi.push('file Excel del vecchio modello: va confermato'); continue; }
    if (x.tipo === 'bonifici') {
      const estratto = x.etichetta === 'Estratto conto';
      let conto = '';
      // un estratto "filtrato" (per esempio solo commissioni e spese) non copre il periodo: si ricordano solo i periodi
      // degli estratti completi, altrimenti un estratto vero dello stesso anno caricato dopo verrebbe saltato
      // un CSV scaricato dalla banca è spesso una ricerca (per esempio i soli stipendi) e non dice il conto: mai completo
      const completo = !x.csv && x.righe.length >= 8 && x.righe.filter(r => r.tipo === 'banca').length / x.righe.length < 0.85 && !unaSolaPersona(x.righe);
      if (estratto) { const h = await intestazione(bytes); const ds = x.righe.map(r => r.data).filter(Boolean).sort(); conto = h.conto; extra = completo && !h.sportello ? { conto: h.conto, da: h.da || ds[0] || '', a: h.a || ds[ds.length - 1] || '' } : { conto: h.conto, parziale: true }; }
      let saltate = 0;
      // spese della banca già salvate (stessa data, importo e verso), anche da un estratto con le descrizioni scritte diverse
      const giaBanca = new Map(); for (const b of S.econfig) if (b.tipo === 'banca') { const k = b.data + '|' + r2(b.importo) + '|' + !!b.entrata; giaBanca.set(k, (giaBanca.get(k) || 0) + 1); }
      // lo stesso per F24, contributi e fondo pensione: ogni pagamento già salvato vale per una riga sola
      const suoi = new Set(x.righe.map(r => r.id)), giaPers = new Map(); const kPers = r => r.tipo + '|' + r.data + '|' + r2(r.importo);
      for (const p of S.pagamenti) if (['f24', 'contributi', 'fondo'].includes(p.tipo) && !suoi.has(p.id)) giaPers.set(kPers(p), (giaPers.get(kPers(p)) || 0) + 1);
      const vive = riletto ? soloRecuperati(x.righe, d.impronta, BK.parole) : x.righe.filter(r => {
        // giorno coperto: la contabile vale solo se la sua fattura risulta ancora senza questo pagamento (il lettore degli
        // estratti salta dei movimenti); quelle già segnate e tutto il resto si saltano
        if (estratto ? coperto(r.data, conto, d.impronta) : coperto(r.data, '', d.impronta) && !(r.tipo === 'fattura' && !r.gia)) { saltate++; return false; }
        if (r.tipo === 'banca') { const k = r.data + '|' + r2(r.importo) + '|' + !!r.entrata; const n = giaBanca.get(k) || 0; if (n) { giaBanca.set(k, n - 1); saltate++; return false; } }
        if (!r.gia) { const k = kPers(r), n = giaPers.get(k) || 0; if (n) { giaPers.set(k, n - 1); saltate++; return false; } }
        return true;
      });
      const sicure = vive.filter(r => rigaSicura(r, PG.CON_DIP));
      const dub = vive.filter(r => r.tipo !== 'ignora' && !r.altro && !r.gia && !sicure.includes(r));
      // RiBa senza fattura: la ditta è stata pagata ma la sua fattura manca (o ha un altro importo)
      const orfani = x.righe.filter(r => r.effetto && !r.rifiutato && r.tipo === 'ignora'); if (orfani.length) fatti.push(`${orfani.length} RiBa senza fattura: ${orfani.map(r => `${r.beneficiario || 'ditta non letta'} ${euro(r.importo)} €`).join(', ')}`);
      if (x.righe.some(r => r.rifiutato)) fatti.push(`${x.righe.filter(r => r.rifiutato).length} RiBa rifiutate, non pagate`);
      if (!estratto && !orfani.length && !sicure.length && !dub.length && vive.some(r => !r.rifiutato)) fatti.push(vive.some(r => r.gia) ? 'pagamento già registrato da un altro documento' : 'bonifico non riconosciuto: né un dipendente né una fattura caricata');
      if (riletto) { const n = x.righe.filter(r => r.recuperato).length; fatti.push(n ? `riletto: ${n} movimenti che prima non leggeva` : 'riletto: non mancava niente'); }
      if (sicure.length) { const o = await BK.salvaRighe(sicure, nome); salvato = true; fatti.push(`${o.nP} pagamenti del personale, ${o.nF} pagamenti di fatture, ${o.nB} movimenti di banca`); }
      if (saltate) fatti.push(`${saltate} movimenti già letti da un altro estratto`);
      if (dub.length) { righeDubbie.push(...dub.map(snella)); dubbi.push(`${dub.length} movimenti da controllare (omonimi, dipendenti nuovi, fatture trovate solo per importo)`); }
      continue;
    }
  }
  if (riletto && (prima.dubbi || []).length) { righeDubbie.unshift(...prima.dubbi); dubbi.push(`${prima.dubbi.length} movimenti ancora da controllare dalla lettura di prima`); }
  if (salvato) await store.put('econfig', 'do-' + d.impronta, Object.assign({ caricato: today() }, (S.econfig.find(y => y.id === 'do-' + d.impronta)) || {}, { tipo: 'originale', impronta: d.impronta, nome, kb: Math.max(1, Math.round(bytes.length / 1024)), mime: OR.mimeDi(nome), copia: false, archivio: d.id }));
  await togliSbagliati();
  const nonLetto = ris.length > 0 && ris.every(x => x.tipo === 'errore');
  let stato = nonLetto || !ris.length ? 'nonletto' : dubbi.length ? 'dubbi' : 'fatto';
  // contabile o distinta in un formato che l'app non legge, ma di giorni già coperti da un estratto conto: non serve
  // (le altre restano fuori: i pagamenti si prendono dagli estratti conto)
  if (stato === 'nonletto' && CONTABILE.test(d.tipo || '')) { stato = 'ignorato'; dubbi.length = 0; fatti.push(d.data && coperto(String(d.data).slice(0, 10), '', d.impronta) ? NON_LETTA_COPERTA : NON_LETTA + ": il pagamento arriverà dall'estratto conto"); }
  if (stato === 'nonletto' && ris.length && ris.every(x => x.breve)) { stato = 'ignorato'; dubbi.length = 0; fatti.push('riepilogo senza i numeri delle fatture: il confronto si fa con l\'elenco completo'); }
  if (stato === 'nonletto' && estranea) { stato = 'ignorato'; dubbi.length = 0; fatti.push(estranea); }
  if (stato === 'nonletto' && altrui) { stato = 'ignorato'; dubbi.length = 0; fatti.push("intestata a una persona, non all'azienda"); }
  if (stato === 'fatto' && CONTABILE.test(d.tipo || '') && !salvato && fatti.some(t => t.startsWith('bonifico non riconosciuto'))) stato = 'ignorato';
  const provate = prima ? [...(prima.provate || []), ...arrivate] : [];
  const rec = Object.assign(base, extra, provate.length ? { provate } : {}, { stato, msg: [...fatti, ...dubbi].join(' · ') || 'niente da salvare' }, righeDubbie.length ? { dubbi: righeDubbie } : {});
  await store.put('econfig', PRE + d.impronta, rec);
  return rec;
}

/** Estratti conto caricati a mano prima: si ricorda solo il periodo (niente di nuovo da salvare). */
async function periodoDiUnoGiaCaricato(d) {
  const AD = await import('../views/archivio-dati.js');
  const file = await AD.scaricaFile(d.impronta); const h = await intestazione(new Uint8Array(await file.arrayBuffer()));
  if (!h.da) return null;
  const rec = { tipo: 'automatico', impronta: d.impronta, docId: d.id, nome: file.name, tipoDoc: d.tipo, data: d.data, quando: today(), stato: 'fatto', msg: 'caricato prima a mano: ricordato solo il periodo', lettore: LETTORE_ESTRATTI, conto: h.conto, da: h.da, a: h.a };
  await store.put('econfig', PRE + d.impronta, rec); return rec;
}

/* ---------------- il giro completo ---------------- */
export const STATO = { attivo: false, fatti: 0, tot: 0, doc: '', esiti: { fatto: 0, dubbi: 0, nonletto: 0, errori: 0 }, fine: null, errore: '', fermo: false };
const avvisa = () => { try { if (bus.render) bus.render(); } catch (e) { } };

/** Legge tutti i documenti nuovi. onPasso() a ogni documento. Si può fermare con ferma(). */
export async function esegui(onPasso = avvisa) {
  if (STATO.attivo) return STATO;
  const AD = await import('../views/archivio-dati.js');
  if (AD.conf().prova) throw new Error('Con i dati di prova dell\'archivio non si carica niente.');
  Object.assign(STATO, { attivo: true, fatti: 0, tot: 0, doc: 'cerco i documenti nuovi…', esiti: { fatto: 0, dubbi: 0, nonletto: 0, errori: 0 }, fine: null, errore: '', fermo: false }); onPasso();
  try {
    // prima gli estratti conto già caricati a mano senza periodo ricordato
    const OR = await import('./originali.js'); const docs = await OR.caricaCatalogo(); const n = await note();
    for (const d of docs.filter(d => d.tipo === 'Estratto-conto' && /pdf$/i.test(d.estensione || '') && n.has(d.impronta) && !record(d.impronta))) { try { await periodoDiUnoGiaCaricato(d); } catch (e) { console.warn(e); } }
    // una volta sola: dopo, un pagamento messo a mano su un'altra fattura resta dov'è
    if (!cfgAuto().spostati) { await (await import('./pagamenti-fatture.js')).spostaPagamenti(); await impostazioni({ spostati: 1 }); }
    const L = await daLeggere(); STATO.tot = L.length; onPasso();
    for (const d of L) {
      if (STATO.fermo) break;
      STATO.doc = d.nome_file || d.nome; onPasso();
      try { const r = await uno(d); STATO.esiti[r.stato] = (STATO.esiti[r.stato] || 0) + 1; }
      catch (e) {
        STATO.esiti.errori++; console.warn(d.nome_file, e);
        // file sparito, cambiato o riservato: si riprova la prossima volta (niente record), salvo i riservati
        if (/riservat/i.test(e.message || '')) await store.put('econfig', PRE + d.impronta, { tipo: 'automatico', impronta: d.impronta, docId: d.id, nome: d.nome_file, tipoDoc: d.tipo, data: d.data, quando: today(), stato: 'ignorato', msg: 'documento riservato: non si legge' });
      }
      STATO.fatti++; onPasso();
    }
  } catch (e) { STATO.errore = e.message || String(e); }
  finally { STATO.attivo = false; STATO.doc = ''; STATO.fine = new Date().toISOString(); try { localStorage.setItem('ces.auto.ultimo', STATO.fine); } catch (e) { } onPasso(); }
  return STATO;
}
export const ferma = () => { STATO.fermo = true; };

/** All'apertura dell'app sul PC: una volta ogni 30 minuti, solo con i dati già scaricati e il ponte acceso. */
export async function avvia() {
  if (STATO.attivo || !attivo()) return;
  try { const u = localStorage.getItem('ces.auto.ultimo'); if (u && Date.now() - new Date(u) < 30 * 60e3) return; } catch (e) { }
  const { sync } = await import('../store.js');
  if (sync.mode === 'cloud' && (!sync.farm || sync.status !== 'ok' || sync.pending)) return;
  const AD = await import('../views/archivio-dati.js'); if (AD.conf().prova) return;
  try { await AD.aspetta('/stato'); } catch (e) { return; } // ponte spento o telefono: niente
  return esegui();
}

/** Dopo un salvataggio a mano da "Carica documenti": i documenti con dubbi di quei file sono sistemati. */
export async function chiudi(imps) {
  const rows = []; for (const imp of new Set(imps.filter(Boolean))) { const r = record(imp); if (r && (r.stato === 'dubbi' || r.stato === 'nonletto')) { const { id, ...data } = r; delete data.dubbi; rows.push({ col: 'econfig', id: PRE + imp, data: Object.assign(data, { stato: 'fatto', msg: (data.msg || '') + ' · rivisto a mano' }) }); } }
  if (rows.length) await store.bulkPut(rows);
  return rows.length;
}
export async function segnaStato(imp, stato) { const r = record(imp); if (!r) return; const { id, ...data } = r; if (stato !== 'dubbi') delete data.dubbi; await store.put('econfig', PRE + imp, Object.assign(data, { stato })); }
export async function impostazioni(patch) { const c = S.econfig.find(x => x.id === 'cfg') || {}; const { id, ...data } = c; await store.put('econfig', 'cfg', Object.assign({}, data, { auto: Object.assign({}, data.auto || {}, patch) })); }
