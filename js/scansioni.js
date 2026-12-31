// Scansioni dal telefono (1.112.0, chiesto da Marco il 31/12/2026): il documento fotografato diventa un PDF, va nello spazio
// online riservato al titolare e l'app aperta sul PC lo consegna al ponte, che lo mette fra i file arrivati. Lettura, cartella
// e nome li propone "File nuovi" (strumenti/archivio/smista.py): qui si porta solo avanti e indietro la proposta, così la
// conferma si può dare anche dal telefono.
// Ogni scansione è un record econfig "scn-<id>" (riservato al titolare):
//   { tipo: 'scansione', quando, pagine, kb, stato, impronta, nomeFile, proposta: {cartella, altre, nome, sicuro, motivo},
//     genere: che documento è (TIPI, facoltativo), generePC: quello che il PC conosce, base: la proposta del PC com'era,
//     scelta: {cartella, nome, originale?}, sposta: id dello spostamento, dove, nome, annulla, errore }
// stato: telefono (non ancora online) → online → sulpc (il PC la sta leggendo) → proposta → archiviata | gia (c'era già)
// | aparte (il PC l'ha in Download ma non la propone, per esempio perché contiene delle password)
import { S } from './state.js';
import * as store from './store.js';
import { uid, base64, senzaId } from './util.js';
import * as ALL from './allegati.js';
import { registra, controllaPonte } from './automazioni.js';
import { contiVisibili } from './conti/visibili.js';
import { confronta } from './lettore-confronto.js';

export const PRE = 'scn-', CARTELLE = 'scansioni-cartelle', MAX_MB = 14;
const PONTE_MIN = 9, PONTE_TIPO = 10;      // dalla 10 il PC usa il tipo scelto da Marco (1.117.0)
/** Tipi che si possono toccare dopo lo scatto: restringono le cartelle proposte. [chiave, etichetta, icona] */
export const TIPI = [['fattura', 'Fattura', 'file-text'], ['ddt', 'DDT', 'truck'], ['bonifico', 'Bonifico', 'wallet'], ['stalla', 'Stalla', 'cow'], ['personale', 'Personale', 'users'], ['altro', 'Altro', 'folder-open']];
export const nomeTipo = k => (TIPI.find(t => t[0] === k) || [])[1] || '';
const PROVE_TIPO = 3;
/** La stessa cartella nell'anno scelto: "03 FATTURE/2026/RICEVUTE", 2025 → "03 FATTURE/2025/RICEVUTE" */
export const conAnno = (c, anno) => (anno ? String(c || '').replace(/(^|\/)20\d\d(?=\/|$)/, '$1' + anno) : c || '');
export const haAnno = c => /(^|\/)20\d\d(\/|$)/.test(c || '');
/** Il PC sta ancora rifacendo la proposta con il tipo scelto? */
export const attendeTipo = r => inCorso(r) && !r.scelta && r.generePC !== undefined && (r.genere || '') !== ((r.proposta || {}).tipo || '') && (r.ricercheTipo || 0) < PROVE_TIPO;
export const fileDi = r => 'conti/scan-' + r.id.slice(PRE.length);      // la cartella "conti" la vede solo il titolare
export const tutte = () => S.econfig.filter(x => String(x.id).startsWith(PRE)).sort((a, b) => String(b.quando).localeCompare(String(a.quando)));
export const cartelle = () => (S.econfig.find(x => x.id === CARTELLE) || {}).elenco || [];
const una = id => S.econfig.find(x => x.id === id);
const FINITE = new Set(['archiviata', 'gia', 'aparte']);
export const inCorso = r => !FINITE.has(r.stato);

async function segna(id, agg) { const r = una(id); if (r) await store.put('econfig', id, Object.assign(senzaId(r), agg)); }

/** Perché da qui non si può scansionare ('' = si può). */
export function impedimento() {
  if (!contiVisibili()) return "Le scansioni le può fare solo il titolare dell'azienda.";
  if (store.sync.mode !== 'cloud' || !store.sync.farm) return "Per mandare le scansioni al PC collega prima l'azienda (La mia azienda → Sincronizzazione).";
  return '';
}

/** Tiene la scansione su questo dispositivo e la manda appena c'è rete. bytes = PDF. */
export async function aggiungi(bytes, pagine) {
  const no = impedimento(); if (no) throw new Error(no);
  if (bytes.length > MAX_MB * 1e6) throw new Error(`La scansione supera ${MAX_MB} MB: dividila in due documenti.`);
  const id = PRE + uid(), file = fileDi({ id });
  await ALL.conservaRiservato(file, new Blob([bytes], { type: 'application/pdf' }), 'application/pdf');
  if (!(await ALL.presente(file))) throw new Error('Il telefono non ha salvato la scansione: libera un po\' di memoria e riprova.');
  await store.put('econfig', id, { tipo: 'scansione', quando: new Date().toISOString(), pagine: pagine || null, kb: Math.max(1, Math.round(bytes.length / 1024)), stato: 'telefono' });
  passo();
  return id;
}

/* ---------------- risposte di Marco: le esegue il PC ---------------- */
export const conferma = (id, cartella, nome) => segna(id, { scelta: { cartella, nome }, errore: '' }).then(passo);
/** Al posto della scansione vale l'originale che il PC ha già trovato (proposta.simile). */
export const tieniOriginale = (id, impronta, cartella, nome) => segna(id, { scelta: { cartella, nome, originale: impronta }, errore: '' }).then(passo);
/** Che documento è: '' = tolto. Si può scegliere o cambiare anche quando il PC l'ha già letta. */
export const scegliTipo = (id, genere) => segna(id, { genere: TIPI.some(t => t[0] === genere) ? genere : '', ricercheTipo: 0 }).then(passo);
export const annulla = id => segna(id, { annulla: true, errore: '' }).then(passo);
/** Toglie dall'elenco una scansione. Se è già sul PC il file resta in Download. */
export async function togli(id) { const r = una(id); if (!r) return; await store.remove('econfig', id); await ALL.eliminaSicuro(fileDi(r)); }

/* ---------------- telefono: invio ---------------- */
/** Il motivo vero per cui una scansione è ancora sul telefono, in parole semplici. */
export function perche(m) {
  if (!m) return navigator.onLine === false ? 'Il telefono risulta senza rete: riparte da sola appena torna.' : 'Non è ancora partita: riprovo da sola fra poco.';
  if (/bucket not found/i.test(m)) return 'Manca lo spazio online dei documenti: va creato una volta in Supabase (aggiornamento-allegati.sql).';
  if (/row-level|violates|unauthorized|forbidden|jwt|not authorized/i.test(m)) return 'Lo spazio online ha rifiutato il documento: esci e rientra con l\'accesso del titolare. (' + m + ')';
  if (/exceeded|too large|maximum/i.test(m)) return 'Il documento è troppo grande per lo spazio online: rifallo in due parti.';
  if (/failed to fetch|network|load failed|tempo scaduto|timeout/i.test(m)) return 'Il collegamento si è interrotto durante l\'invio: riprovo da sola fra poco.';
  return 'Lo spazio online non ha accettato il documento: ' + m;
}
const SENZA_ACCESSO = 'Non hai fatto l\'accesso su questo telefono: entra con il tuo account da La mia azienda → Sincronizzazione, poi parte da sola.';
export const daMandare = r => r.stato === 'telefono' && ALL.inFila(fileDi(r));
/** Riprova adesso (pulsante): torna true se non resta niente da mandare da qui. */
export async function riprova() { tentativi = 0; ALL.sblocca(); if (attivo) await attivo.catch(() => { }); await giro(); return !tutte().some(daMandare); }
// Un invio non riuscito si ripete da solo, sempre più di rado (prima restava fermo fino al giro della mezz'ora)
const ATTESE = [15, 60, 180, 600]; let tentativi = 0, tInvio = 0;
function riprovaPoi() {
  clearTimeout(tInvio);
  if (!tutte().some(daMandare)) { tentativi = 0; return; }
  tInvio = setTimeout(passo, ATTESE[Math.min(tentativi++, ATTESE.length - 1)] * 1000);
}
async function manda() {
  await ALL.togliInSospeso();
  // solo quelle fatte su questo dispositivo: le altre le manda il telefono che ha il file
  const L = []; for (const r of tutte()) if (r.stato === 'telefono' && (await ALL.presente(fileDi(r)))) {
    if (ALL.inFila(fileDi(r))) L.push(r); else await segna(r.id, { stato: 'online', errore: '' });   // già inviata da un altro giro
  }
  if (L.length) {
    if (ALL.stato.riservati === false) ALL.stato.riservati = null;      // magari intanto lo spazio è stato aperto
    const ris = await ALL.provaRiservati(), dillo = async (r, m) => { if (r.errore !== m) await segna(r.id, { errore: m }); };
    if (ris === false) { for (const r of L) await dillo(r, 'Manca lo spazio riservato online: aprilo da Conti → Carica documenti.'); }
    else if (ris === null) { for (const r of L) await dillo(r, !store.sync.user ? SENZA_ACCESSO : navigator.onLine === false ? perche('') : 'Lo spazio online non risponde: riprovo da sola fra poco.'); }
    else {
      for (let i = 0; i < 2 && L.some(r => ALL.inFila(fileDi(r))); i++) await ALL.inviaInSospeso();   // un invio già partito non vede le ultime
      for (const r of L) if (!ALL.inFila(fileDi(r))) await segna(r.id, { stato: 'online', errore: '' }); else await dillo(una(r.id) || r, perche(ALL.motivo(fileDi(r))));
    }
  }
  // quelle arrivate al sicuro sul PC non occupano più memoria qui
  for (const r of tutte().filter(x => !inCorso(x)).slice(0, 30)) if (await ALL.presente(fileDi(r))) await ALL.eliminaSicuro(fileDi(r));
}

/* ---------------- PC: consegna al ponte, proposta, spostamento ---------------- */
const daPC = r => ['online', 'sulpc', 'proposta'].includes(r.stato) || !!r.annulla;
async function lavoraSulPC() {
  lavora = false;
  if (!tutte().some(daPC)) return;
  const AD = await import('./views/archivio-dati.js');
  if (AD.conf().prova || !AD.pcVicino() || (await controllaPonte()) !== 'acceso') return;
  const chiama = (rotta, corpo, tempo = 60000) => AD.chiamaPonte(rotta, corpo ? { metodo: 'POST', corpo, tempo } : { tempo });
  const st = await chiama('/stato');
  if (!(st && st.versione >= PONTE_MIN)) throw new Error('Il collegamento sul PC è di una versione vecchia: riaccendilo con "Archivio - ponte riaccendi.bat".');
  let cerca = false;
  for (const r of tutte().filter(x => x.stato === 'online')) {
    try {
      const blob = await ALL.apri({ id: fileDi(r), tipo: 'application/pdf' });
      const tipo = (una(r.id) || r).genere || '';
      const x = await chiama('/scansione', Object.assign({ id: r.id.slice(PRE.length), dati: base64(new Uint8Array(await blob.arrayBuffer())) }, tipo ? { tipo } : {}), 120000);
      await segna(r.id, { ...(st.versione >= PONTE_TIPO ? { generePC: tipo } : {}), stato: 'sulpc', impronta: x.impronta, nomeFile: x.nome_file, errore: '' }); cerca = true;
    } catch (e) { if (e.spento) throw e; await errore(r, e); }
  }
  // tipo scelto (o cambiato) dopo la consegna
  if (st.versione >= PONTE_TIPO) for (const r of tutte().filter(x => ['sulpc', 'proposta'].includes(x.stato) && !x.scelta && (x.genere || '') !== (x.generePC || ''))) {
    try { await chiama('/scansione/tipo', { impronta: r.impronta, tipo: r.genere || '' }); await segna(r.id, { generePC: r.genere || '', ricercheTipo: 0 }); cerca = true; }
    catch (e) { if (e.spento) throw e; await errore(r, e); }
  }
  let d = await chiama('/smista');
  // le cartelle vere, per sceglierne una dal telefono
  if (JSON.stringify(d.cartelle) !== JSON.stringify(cartelle())) await store.put('econfig', CARTELLE, { tipo: 'cartelle-archivio', elenco: d.cartelle });
  // scansioni consegnate e non ancora lette: si chiede una ricerca, se il PC non ne sta già facendo una
  const senza = () => tutte().filter(x => x.stato === 'sulpc' && !trovata(d, x));
  // proposte fatte prima che si scegliesse il tipo, o prima di annullare un originale (r.rifai = ora di quelle vecchie): vanno rifatte
  const vecchia = x => { const p = d.proposte.find(y => y.impronta === x.impronta); return !!p && ((x.generePC !== undefined && (p.tipo || '') !== x.generePC) || (!!x.rifai && x.rifai === d.quando)) && ((x.ricercheTipo || 0) < PROVE_TIPO || !!d.cerco); };
  const daRifare = () => tutte().filter(x => ['sulpc', 'proposta'].includes(x.stato) && !x.scelta && vecchia(x));
  if ((senza().length || daRifare().length) && !d.cerco && !d.in_corso && (cerca || Date.now() - ultimaCerca > 3 * 60e3)) {
    ultimaCerca = Date.now();
    try {
      const L = senza(), T = daRifare(); await chiama('/smista/cerca', {});
      for (const r of T) await segna(r.id, { ricercheTipo: (r.ricercheTipo || 0) + 1 });
      for (const r of L) await segna(r.id, { ricerche: (r.ricerche || 0) + 1 });
    } catch (e) { if (e.codice !== 409) throw e; }
    d = await chiama('/smista');
  }
  lavora = !!d.cerco;
  for (const r of tutte().filter(daPC)) {
    const f = d.fatti.find(x => x.impronta === r.impronta && !x.annullato), p = d.proposte.find(x => x.impronta === r.impronta), g = d.gia.find(x => x.nome_file === r.nomeFile);
    try {
      if (r.annulla) {
        // annullata già (risposta persa, o un'altra finestra dell'app): basta aggiornare la scansione
        if (!d.fatti.some(x => x.id === r.sposta && x.annullato)) await chiama('/smista/annulla', { id: r.sposta });
        // il PC la rilegge e la propone di nuovo; `mano` = aspetta la conferma, non torna in archivio da sola
        ultimaCerca = 0;
        if (r.originale) await chiama('/smista/salta', { impronta: r.impronta, si: false });
        await segna(r.id, { annulla: false, scelta: null, stato: 'sulpc', mano: true, originale: false, ...(r.originale ? { rifai: d.quando || null, ricercheTipo: 0 } : {}), ricerche: 0, sposta: null, dove: '', nome: '', errore: '' });
      } else if (f) await archiviata(r, f);           // spostata adesso, prima, o dalla pagina File nuovi
      else if (r.stato === 'online') continue;        // consegna non riuscita: si riprova al prossimo giro
      else if (g && !p) await finita(r, { stato: 'gia', dove: g.dove });
      else if (r.scelta && r.scelta.originale) await originale(r, d, chiama);
      else if (p && p.saltato) await togli(r.id);
      else if (p && !r.scelta && r.stato === 'sulpc' && vecchia(r)) continue;      // aspetta la proposta fatta con il tipo giusto
      else if (p) {
        // l'originale è fra i file arrivati: cartella e nome vengono da lui, che si legge meglio
        const s = p.simile && p.simile.originale && p.simile.impronta ? p.simile : null, o = s && !s.archivio ? d.proposte.find(x => x.impronta === s.impronta) : null, q = o || p;
        let prop = { cartella: q.cartella || '', altre: (q.altre || []).slice(0, 3), nome: q.nome, sicuro: !s && !!p.sicuro, motivo: p.motivo || '' };
        const annoLetto = q.anno_letto !== false, base = JSON.stringify([prop, p.tipo || '', s && s.impronta, annoLetto]);
        if (r.stato === 'sulpc' || (!r.scelta && r.base !== base)) {      // proposta nuova, o rifatta con il tipo scelto
          prop = await confronta(r.impronta, prop);       // la stessa fattura è già nei Conti? data e numero giusti
          const simile = s && (s.archivio || o) ? { nome: s.nome, dove: s.dove, archivio: !!s.archivio, impronta: s.impronta } : null;
          await segna(r.id, { stato: 'proposta', base, rifai: null, proposta: Object.assign({}, prop, { tipo: p.tipo || '', simile, annoLetto }), errore: r.stato === 'sulpc' ? '' : r.errore || '' });
        }
        const x = r.scelta || (r.stato === 'sulpc' && !r.mano && prop.sicuro && prop.cartella ? prop : null);   // sicura: va da sola, si può annullare
        if (x) await archiviata(r, (await chiama('/smista/sposta', { impronta: r.impronta, cartella: x.cartella, nome: x.nome, proposta: { nome: (una(r.id).proposta || prop).nome } })).fatto);
      } else if (r.stato === 'sulpc' && (r.ricerche || 0) >= 3 && !d.cerco && !d.in_corso) await finita(r, { stato: 'aparte' });   // cercata tre volte: il PC non la propone
      else if (r.scelta) await errore(r, { message: 'il PC non trova più il file in Download' });
    } catch (e) {
      if (e.spento) throw e;
      // rifiuto del PC (nome già usato, cartella che non c'è…): magari l'ha appena spostata un'altra finestra dell'app
      const f2 = (await chiama('/smista')).fatti.find(x => x.impronta === r.impronta && !x.annullato);
      if (f2 && !r.annulla) await archiviata(r, f2); else await segna(r.id, { scelta: null, annulla: false, errore: frase(e.message) });
    }
  }
}
let ultimaCerca = 0, lavora = false;      // lavora: il PC sta rifacendo le proposte
/** Marco tiene l'originale: va in archivio lui (se non c'è già) e la scansione resta in Download, senza più proporla. */
async function originale(r, d, chiama) {
  // la proposta può essere cambiata mentre Marco toccava: mai un originale diverso da quello che ha visto
  const s = (r.proposta || {}).simile; if (!s || s.impronta !== r.scelta.originale) return segna(r.id, { scelta: null, errore: 'La proposta è cambiata: guarda e scegli di nuovo' });
  const salta = () => chiama('/smista/salta', { impronta: r.impronta, si: true }).catch(e => console.warn('scansioni', e));   // al peggio torna in File nuovi
  if (s.archivio) { await salta(); return finita(r, { stato: 'gia', dove: s.dove, scelta: null }); }
  const f = d.fatti.find(x => x.impronta === s.impronta && !x.annullato)      // già spostato (risposta persa, o da File nuovi)
    || (await chiama('/smista/sposta', { impronta: s.impronta, cartella: r.scelta.cartella, nome: r.scelta.nome, proposta: { nome: r.proposta.nome } })).fatto;
  await salta(); await archiviata(r, f, { originale: true });
}
const trovata = (d, r) => d.proposte.some(x => x.impronta === r.impronta) || d.fatti.some(x => x.impronta === r.impronta && !x.annullato) || d.gia.some(x => x.nome_file === r.nomeFile);
const frase = s => { const t = String(s || 'errore'); return t[0].toUpperCase() + t.slice(1); };
async function errore(r, e) { const m = frase(e.message); if (r.errore !== m || r.scelta) await segna(r.id, { errore: m, scelta: null }); }
const pezzi = p => String(p).split(/[\\/]/).filter(Boolean);
/** Cartella dell'archivio (relativa) in cui è finito un file, dal percorso intero di Windows. */
function doveSta(a) { const c = pezzi(a).slice(0, -1).join('/'); return cartelle().filter(x => c.endsWith('/' + x)).sort((x, y) => y.length - x.length)[0] || pezzi(c).pop() || ''; }
async function archiviata(r, f, altro) { const scelta = r.scelta || r.proposta || {}; await finita(r, { stato: 'archiviata', sposta: f.id, nome: pezzi(f.a).pop(), dove: doveSta(f.a) || scelta.cartella || '', scelta: null, ...altro }); }
// il file è al sicuro sul PC: la copia online e quella del dispositivo non servono più
async function finita(r, agg) { await segna(r.id, Object.assign({ errore: '', senzaCopia: true }, agg)); await ALL.eliminaSicuro(fileDi(r)); }

/* ---------------- giro ---------------- */
const FRESCO = 2 * 60e3;
let attivo = null, ancora = false, tRitorno = 0, ultimoOk = 0, ultimoGiro = 0;
const pronta = () => contiVisibili() && store.sync.mode === 'cloud' && !!store.sync.farm && !store.soloLettura();
/** Un passo avanti per tutte le scansioni: dal telefono manda, dal PC consegna e sposta. Mai due giri insieme. */
export function giro() {
  if (attivo) { ancora = true; return attivo; }
  if (!pronta()) { riprovaPoi(); return Promise.resolve(); }
  const lavoro = async () => {
    await manda();
    // il PC decide solo con dati freschi (una scelta appena cambiata dal telefono deve essere arrivata), ma senza aspettare
    // che la sincronizzazione stia ferma: mentre il Centro automatico carica documenti ricomincia di continuo (1.115.2)
    if (store.sync.status === 'ok' || Date.now() - ultimoOk < FRESCO) await lavoraSulPC();
  };
  // due schede aperte nello stesso browser: una alla volta (l'altra aspetta il giro dopo)
  attivo = (navigator.locks ? navigator.locks.request('ces-scansioni', { ifAvailable: true }, l => (l ? lavoro() : null)) : lavoro()).finally(() => {
    attivo = null; riprovaPoi();
    if (ancora) { ancora = false; setTimeout(passo, 300); }
    // finché il PC legge si torna a guardare ogni 15 secondi, senza aspettare il giro della mezz'ora
    else if (lavora || tutte().some(r => r.stato === 'sulpc')) { clearTimeout(tRitorno); tRitorno = setTimeout(async () => { if ((await controllaPonte().catch(() => '')) === 'acceso') passo(); }, 15000); }
  });
  return attivo;
}
/** Il giro dopo un tocco: un errore resta scritto nel Centro automatico al prossimo giro, qui non ferma niente. */
export const passo = () => giro().catch(e => console.warn('scansioni', e));

registra({
  id: 'scansioni', nome: 'Scansioni dal telefono', area: 'archivio',
  descr: 'Prende i documenti scansionati con il telefono, li porta sul PC e li mette in archivio: da soli quelli sicuri, gli altri dopo la tua conferma',
  raccolte: [],                        // gli spostamenti hanno il loro Annulla: niente nel diario
  segui: () => [tutte().filter(inCorso).map(r => [r.id, r.stato, !!r.scelta, !!r.annulla].join()).join('|') + tutte().filter(r => r.annulla).length],
  pronta: () => pronta() && (ALL.daTogliere() > 0 || tutte().some(r => inCorso(r) || r.annulla)),
  async esegui() { const prima = tutte().filter(inCorso).length; await giro(); const n = prima - tutte().filter(inCorso).length; return { note: n > 0 ? (n === 1 ? '1 scansione sistemata' : n + ' scansioni sistemate') : 'scansioni in corso' }; },
  dubbi: () => tutte().filter(r => r.stato === 'proposta' && !r.scelta).map(r => ({
    id: r.id, area: 'archivio', testo: 'Scansione da mettere in archivio', proposta: (r.proposta || {}).nome || 'scegli cartella e nome',
    apri: () => import('./automazioni.js').then(m => m.vai({ area: 'archivio', tab: 'archivio', sub: 'scansioni' })),
  })),
});
// appena si fa l'accesso con il proprio account le scansioni ferme partono
let eraDentro = false;
store.onSync(() => {
  // il giro del Centro automatico può durare a lungo (rilettura dell'archivio): le scansioni non lo aspettano
  if (store.sync.status === 'ok') { ultimoOk = Date.now(); if (Date.now() - ultimoGiro > 20e3 && tutte().some(daPC)) { ultimoGiro = Date.now(); passo(); } }
  const dentro = !!(store.sync.user && store.sync.farm); if (dentro && !eraDentro) setTimeout(() => subito(), 500); eraDentro = dentro; });
const subito = () => { if (tutte().some(daMandare)) { tentativi = 0; passo(); } };
if (typeof window !== 'undefined') window.addEventListener('online', subito);
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') subito(); });
