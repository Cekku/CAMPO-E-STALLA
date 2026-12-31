// Scansioni dal telefono (1.112.0): PDF dalle foto, giro telefono → online → PC → archivio con un ponte e uno spazio file finti
// (dati INVENTATI), e la consegna sul PC (strumenti/archivio/scansioni.py, prova_scansioni.py).
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = new URL('../js', import.meta.url).href, qui = p => fileURLToPath(new URL(p, import.meta.url));
globalThis.window = globalThis.window || { addEventListener: () => { } };
globalThis.location = { href: 'http://127.0.0.1:8765/', hash: '', protocol: 'http:' };

sezione('1. PDF dalle foto');
{
  const { pdfDaFoto } = await import(ROOT + '/pdf-foto.js');
  const jpg = new Uint8Array([255, 216, 1, 2, 3, 255, 217]);
  const pdf = Buffer.from(pdfDaFoto([{ jpg, w: 100, h: 200 }, { jpg, w: 200, h: 100 }])).toString('latin1');
  t('due pagine', pdf.startsWith('%PDF-1.4') && pdf.includes('/Count 2') && pdf.endsWith('%%EOF\n'));
  t('dritta e coricata', pdf.includes('[0 0 595.28 841.89]') && pdf.includes('[0 0 841.89 595.28]'));
  // ogni posizione dell'elenco punta davvero al suo oggetto
  const x = +pdf.match(/startxref\n(\d+)/)[1], pos = [...pdf.slice(x).matchAll(/^(\d{10}) 00000 n/gm)].map(m => +m[1]);
  t('posizioni giuste', pdf.slice(x, x + 4) === 'xref' && pos.length === 8 && pos.every((p, i) => pdf.startsWith(`${i + 1} 0 obj`, p)), pos);
}

sezione('2. Dal telefono all\'archivio');
{
  // dispositivi finti: `file` = memoria del dispositivo; il giro online si salta (inFila vuota = già inviato)
  const file = new Map();
  globalThis.caches = { open: async () => ({ match: async k => (file.has(k) ? new Response(file.get(k), { headers: { 'content-type': 'application/pdf' } }) : null), put: async (k, r) => { file.set(k, await r.arrayBuffer()); }, delete: async k => file.delete(k) }) };
  const { S } = await import(ROOT + '/state.js');
  const { sync } = await import(ROOT + '/store.js');
  const SC = await import(ROOT + '/scansioni.js');
  const { lsSet } = await import(ROOT + '/util.js');
  S.econfig = [];
  let no = ''; try { await SC.aggiungi(new Uint8Array([1]), 1); } catch (e) { no = e.message; }
  t('senza azienda collegata si ferma', /collega prima/.test(no) && !S.econfig.length, no);
  sync.mode = 'cloud'; sync.farm = { id: 'f' }; sync.status = 'ok'; sync.pending = 0;

  // ponte finto
  const W = 'C:\\Archivio\\', chiamate = []; let acceso = false, versione = 9, rifiuto = '';
  const D = { quando: 'x', cerco: false, in_corso: false, proposte: [], gia: [], fatti: [], cartelle: ['01 SOCIETA', '03 FATTURE/2026/RICEVUTE'] };
  let testoFinto = ''; const tipi = {}; let suCerca = () => { };
  let nuova = { cartella: '03 FATTURE/2026/RICEVUTE', altre: ['01 SOCIETA'], nome: 'Prova.pdf', sicuro: false, motivo: 'da controllare' };
  globalThis.fetch = async (url, o = {}) => {
    if (!acceso) throw new TypeError('Failed to fetch');
    const p = new URL(url).pathname, c = o.body ? JSON.parse(o.body) : null; chiamate.push([p, c]);
    const r = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json' } });
    if (p === '/stato') return r({ versione });
    if (p.startsWith('/testo/')) return r({ testo: testoFinto });
    if (p === '/scansione') { D.ora = 'imp-' + c.id; return r({ impronta: D.ora, nome_file: 'Scansione x.pdf', gia: false }); }
    if (p === '/smista') return r(D);
    if (p === '/smista/cerca') { D.quando += '+'; suCerca(); if (nuova) D.proposte.push({ impronta: D.ora, ...nuova }); return r({ cerco: true }); }
    if (p === '/smista/sposta') {
      if (rifiuto) return r({ errore: rifiuto }, 409);
      const f = { id: 's' + chiamate.length, impronta: c.impronta, a: W + c.cartella.replace(/\//g, '\\') + '\\' + c.nome }; D.fatti.unshift(f); return r({ fatto: f });
    }
    if (p === '/smista/annulla') { const f = D.fatti.find(x => x.id === c.id); if (!f) return r({ errore: 'spostamento non trovato' }, 409); f.annullato = true; return r({ annullato: c.id }); }
    if (p === '/smista/salta') { const x = D.proposte.find(y => y.impronta === c.impronta); if (x) x.saltato = c.si; return r({ saltati: 1 }); }
    if (p === '/scansione/tipo') { tipi[c.impronta] = c.tipo; return r({ tipo: c.tipo }); }
    return r({ errore: 'richiesta sconosciuta' }, 404);
  };
  const { controllaPonte } = await import(ROOT + '/automazioni.js');
  const accendi = async v => { acceso = v; await controllaPonte(true); };
  const una = id => S.econfig.find(x => x.id === id);
  // il primo giro parte da solo in aggiungi(): qui si aspetta e lo si finge inviato
  const nuovaScansione = async () => { const id = await SC.aggiungi(new TextEncoder().encode('%PDF-finta'), 2); await SC.giro(); await new Promise(r => setTimeout(r, 5)); return id; };
  const inviata = async id => { lsSet('ces.allegatiDaInviare', []); await SC.giro(); };

  const a = await nuovaScansione();
  t('resta sul telefono finché non parte', una(a).stato === 'telefono' && una(a).pagine === 2, una(a));
  await inviata(a);
  t('partita: online', una(a).stato === 'online', una(a));
  t('con il PC spento aspetta', !chiamate.length && file.size === 1);
  await accendi(true); await SC.giro();
  t('consegnata al PC e letta', una(a).stato === 'proposta' && una(a).proposta.nome === 'Prova.pdf' && chiamate.some(c => c[0] === '/scansione' && atob(c[1].dati) === '%PDF-finta'), una(a));
  t('non sicura: non si sposta', !chiamate.some(c => c[0] === '/smista/sposta') && file.size === 1);
  t('cartelle per il telefono', SC.cartelle().length === 2);
  rifiuto = 'c\'è già in quella cartella: cambia il nome';
  await SC.conferma(a, '01 SOCIETA', 'Atto.pdf'); await SC.giro();
  t('rifiuto del PC: si vede e si può riprovare', una(a).stato === 'proposta' && !una(a).scelta && /C'è già/.test(una(a).errore), una(a));
  rifiuto = ''; await SC.conferma(a, '01 SOCIETA', 'Atto 2.pdf'); await SC.giro();
  t('confermata: in archivio con la scelta di Marco', una(a).stato === 'archiviata' && una(a).dove === '01 SOCIETA' && una(a).nome === 'Atto 2.pdf' && !una(a).errore, una(a));
  t('le copie si tolgono solo adesso', file.size === 0);

  nuova = { ...nuova, sicuro: true, nome: 'Sicura.pdf' };
  const b = await nuovaScansione(); await inviata(b); await SC.giro();
  t('sicura: va da sola', una(b).stato === 'archiviata' && una(b).nome === 'Sicura.pdf' && una(b).dove === '03 FATTURE/2026/RICEVUTE', una(b));
  await SC.annulla(b); await SC.giro(); await SC.giro();
  t('annullata: torna da confermare e non riparte da sola', una(b).stato === 'proposta' && !una(b).annulla && !una(b).scelta && D.fatti.find(f => f.impronta === una(b).impronta).annullato, una(b));
  await SC.conferma(b, '01 SOCIETA', 'Ripensata.pdf'); await SC.giro();
  // risposta persa: sul PC l'annulla è riuscito, l'app non lo sa
  D.fatti.find(f => f.id === una(b).sposta).annullato = true; await SC.annulla(b); await SC.giro(); await SC.giro();
  t('annullata già sul PC: si riallinea', una(b).stato === 'proposta' && !una(b).errore, una(b));
  // dopo un giro dell'archivio la proposta vecchia non c'è più: se ne chiede una nuova invece di dire che il file manca
  await SC.conferma(b, '01 SOCIETA', 'Terza.pdf'); await SC.giro(); D.proposte = D.proposte.filter(p => p.impronta !== una(b).impronta); D.ora = una(b).impronta;
  await SC.annulla(b); await SC.giro(); await SC.giro();
  t('annullata tardi: riproposta', una(b).stato === 'proposta' && !una(b).errore, una(b));
  D.fatti.unshift({ id: 'a-mano', impronta: una(b).impronta, a: W + '01 SOCIETA\\A mano.pdf' }); await SC.giro();
  t('spostata da File nuovi: si aggiorna', una(b).stato === 'archiviata' && una(b).nome === 'A mano.pdf', una(b));

  // la fattura scansionata è già nei Conti (1.116.0): data e numero sono i suoi, mai "sicura" se il nome cambia
  const CF = await import(ROOT + '/lettore-confronto.js');
  const F = { id: 'f1', tipo: 'Acquisto', data: '2026-03-05', numero: '45/A', piva: '02222222222', totale: 122, controparte: 'Ditta Finta' };
  S.fatture = [F]; testoFinto = 'Ditta Finta P.IVA 02222222222 Fattura n. 45/A del 05/03/2026 totale 122,00';
  nuova = { cartella: '01 SOCIETA', altre: [], nome: '2021-02-02 - Ditta Finta - n 9.pdf', sicuro: true, motivo: '' };
  const h = await nuovaScansione(); await inviata(h); await SC.giro();
  t('fattura già nei Conti: data e numero giusti, da confermare', una(h).stato === 'proposta' && una(h).proposta.nome === '2026-03-05 - Ditta Finta - n 45-A.pdf' && !una(h).proposta.sicuro && /già nei Conti/.test(una(h).proposta.motivo), una(h));
  t('nel record solo i campi della proposta', Object.keys(una(h).proposta).sort().join() === 'altre,annoLetto,cartella,motivo,nome,sicuro,simile,tipo', una(h).proposta);
  await SC.togli(h); D.proposte = []; testoFinto = '';
  const P0 = { cartella: 'x', altre: [], nome: 'Prova.pdf', sicuro: false, motivo: 'm' };
  t('nessuna fattura uguale: resta com\'era', await CF.confronta('i', P0) === P0);
  await accendi(false); t('ponte che non risponde: resta com\'era', await CF.confronta('i', P0) === P0); await accendi(true);
  testoFinto = 'Ditta Finta P.IVA 02222222222 sollecito della Fattura n. 45/A del 05/03/2026 di euro 122,00'; const P1 = { ...P0, nome: 'Sollecito - Ditta Finta - 2026-06-20.pdf' };
  t('un sollecito che cita la fattura non è la fattura', await CF.confronta('i', P1) === P1);
  t('il motivo di prima resta', /^potrebbe essere.*già nei Conti/.test((await CF.confronta('i', { ...P0, motivo: 'potrebbe essere lo stesso documento' })).motivo));
  t('nome senza data e senza numero', CF.nomeConFattura('Fattura - Ditta.pdf', F) === 'Fattura - Ditta - n 45-A - 2026-03-05.pdf', CF.nomeConFattura('Fattura - Ditta.pdf', F));
  S.fatture = [];

  // tipo toccato da Marco e originale già presente (1.117.0)
  {
    versione = 10; D.proposte = []; D.fatti = [];
    const rotte = (n, da) => chiamate.slice(da).filter(x => x[0] === n).map(x => x[1]);
    nuova = { cartella: '01 SOCIETA', altre: ['A', 'B', 'C', 'E'], nome: 'Foglio.pdf', sicuro: false, motivo: '', tipo: '' };
    let da = chiamate.length; const a1 = await nuovaScansione(); await inviata(a1); await SC.giro();
    t('senza tipo: come prima', una(a1).stato === 'proposta' && !('tipo' in rotte('/scansione', da)[0]) && !rotte('/scansione/tipo', da).length && !SC.attendeTipo(una(a1)), una(a1));
    t('al massimo quattro cartelle', una(a1).proposta.altre.length === 3);
    t('anno: si cambia solo il pezzo della cartella', SC.conAnno('03 FATTURE/2026/RICEVUTE', 2024) === '03 FATTURE/2024/RICEVUTE' && SC.conAnno('07/2026', 2025) === '07/2025' && SC.conAnno('12/AVVISO 2026', 2025) === '12/AVVISO 2026' && SC.conAnno('a/2026', 0) === 'a/2026' && una(a1).proposta.annoLetto);
    // tipo scelto dopo che il PC l'ha già letta: glielo dice e la proposta si rifà
    D.proposte = D.proposte.filter(x => x.impronta !== una(a1).impronta); D.proposte.push({ impronta: una(a1).impronta, ...nuova }); D.ora = 'altro-file';
    const cercaPrima = nuova; nuova = null; da = chiamate.length;
    await SC.scegliTipo(a1, 'ddt'); await SC.giro();
    t('tipo dopo la consegna: detto al PC e nuova ricerca', rotte('/scansione/tipo', da)[0].tipo === 'ddt' && rotte('/smista/cerca', da).length === 1 && SC.attendeTipo(una(a1)) && una(a1).stato === 'proposta', una(a1));
    Object.assign(D.proposte.find(x => x.impronta === una(a1).impronta), { tipo: 'ddt', cartella: '05 DDT', altre: [], sicuro: true }); await SC.giro();
    t('proposta rifatta con il tipo, mai da sola', una(a1).stato === 'proposta' && una(a1).proposta.cartella === '05 DDT' && !SC.attendeTipo(una(a1)) && !rotte('/smista/sposta', da).length, una(a1));
    await SC.scegliTipo(a1, 'inventato'); t('tipo sconosciuto = nessuno', una(a1).genere === ''); await SC.giro(); await SC.togli(a1);
    // tipo scelto prima della consegna
    nuova = { ...cercaPrima, tipo: 'fattura' }; await accendi(false); const a2 = await nuovaScansione(); await SC.scegliTipo(a2, 'fattura'); await inviata(a2); da = chiamate.length; await accendi(true); await SC.giro();
    t('tipo prima della consegna: va con il file', rotte('/scansione', da)[0].tipo === 'fattura' && !rotte('/scansione/tipo', da).length && una(a2).proposta.tipo === 'fattura', una(a2)); await SC.togli(a2);
    // ponte vecchio: la rotta nuova non si usa e la proposta arriva lo stesso
    versione = 9; nuova = { ...cercaPrima }; delete nuova.tipo; da = chiamate.length; const a3 = await nuovaScansione(); await inviata(a3); await SC.scegliTipo(a3, 'stalla'); await SC.giro();
    t('ponte vecchio: niente rotta nuova', una(a3).stato === 'proposta' && !una(a3).errore && !rotte('/scansione/tipo', da).length, una(a3)); await SC.togli(a3); versione = 10;
    // originale già in Download
    const orig = { impronta: 'imp-originale', cartella: '02 ENTI', altre: [], nome: 'Originale giusto.pdf', sicuro: true, motivo: '' };
    D.proposte = [orig]; nuova = { cartella: '01 SOCIETA', altre: [], nome: 'Letto male.pdf', sicuro: false, motivo: 'm', simile: { nome: 'orig.pdf', dove: 'Downloads', archivio: false, impronta: 'imp-originale', originale: true } };
    const a4 = await nuovaScansione(); await inviata(a4); await SC.giro();
    t('originale fra gli arrivati: cartella e nome sono i suoi', una(a4).proposta.nome === 'Originale giusto.pdf' && una(a4).proposta.cartella === '02 ENTI' && una(a4).proposta.simile.impronta === 'imp-originale' && !una(a4).proposta.sicuro, una(a4));
    da = chiamate.length; await SC.tieniOriginale(a4, 'un-altro', '02 ENTI', 'x.pdf'); await SC.giro();
    t('originale diverso da quello visto: non si sposta', !rotte('/smista/sposta', da).length && !una(a4).scelta && /cambiata/.test(una(a4).errore), una(a4));
    da = chiamate.length; const imp4 = una(a4).impronta; await SC.tieniOriginale(a4, 'imp-originale', '02 ENTI', 'Mio nome.pdf'); await SC.giro();
    t('va in archivio l\'originale, la scansione si salta', rotte('/smista/sposta', da).map(x => x.impronta).join() === 'imp-originale' && rotte('/smista/salta', da)[0].impronta === imp4 && una(a4).stato === 'archiviata' && una(a4).originale && una(a4).nome === 'Mio nome.pdf', una(a4));
    D.ora = 'altro-file'; const prop4 = D.proposte.find(x => x.impronta === imp4); prop4.simile = { ...prop4.simile, archivio: true };      // ricalcolata con l'originale in archivio
    suCerca = () => { prop4.simile = { ...prop4.simile, archivio: false }; };
    da = chiamate.length; await SC.annulla(a4); await SC.giro(); await SC.giro();
    t('annulla: torna l\'originale e la scansione si ripropone', rotte('/smista/annulla', da).length === 1 && rotte('/smista/salta', da)[0].si === false && rotte('/smista/cerca', da).length === 1 && una(a4).stato === 'proposta' && !una(a4).originale && !una(a4).proposta.simile.archivio, una(a4)); suCerca = () => { };
    // risposta persa: l'originale è già stato spostato
    D.fatti.unshift({ id: 'perso', impronta: 'imp-originale', a: W + '02 ENTI\\Gia.pdf' }); da = chiamate.length; await SC.tieniOriginale(a4, 'imp-originale', '02 ENTI', 'x.pdf'); await SC.giro();
    t('già spostato: non si sposta due volte', !rotte('/smista/sposta', da).length && una(a4).stato === 'archiviata' && una(a4).nome === 'Gia.pdf', una(a4));
    // originale già in archivio
    nuova = { ...nuova, simile: { ...nuova.simile, dove: '02 ENTI/AVVISI', archivio: true } }; const a5 = await nuovaScansione(); await inviata(a5); await SC.giro(); da = chiamate.length;
    await SC.tieniOriginale(a5, 'imp-originale', '', ''); await SC.giro();
    t('originale in archivio: niente si sposta', una(a5).stato === 'gia' && una(a5).dove === '02 ENTI/AVVISI' && !rotte('/smista/sposta', da).length && rotte('/smista/salta', da).length === 1, una(a5));
    versione = 9; D.proposte = []; D.fatti = [];
  }

  // conteggio delle proposte giuste, dal PC al Report del mese
  const LC = await import(ROOT + '/lettore-conteggio.js'), AUT = await import(ROOT + '/automazioni.js'), RP = await import(ROOT + '/report.js');
  D.conteggio = { '2026-11': { scansioni: { n: 4, cartella: 3, nome: 2, tutto: 2 }, file: { n: 6, cartella: 6, nome: 6, tutto: 6 } } };
  await AUT.elenco().find(x => x.id === LC.ID).esegui({});
  const sz = RP.prepara('2026-11').sezioni.find(x => x.id === 'lettore');
  t('conteggio nel report', sz && sz.kpi[0].v === 10 && sz.kpi[1].v === 80 && sz.tabelle[0].rows[0].cartella === 75 && sz.tabelle[0].rows[0].corretti === 2, sz);
  t('report senza Conti: niente conteggio', !RP.prepara('2026-11', { conti: false }).sezioni.some(x => x.id === 'lettore') && LC.sezione('2026-10') === null);

  nuova = null; const prima = chiamate.length;
  const c = await nuovaScansione(); await inviata(c); await SC.giro();
  const ora = Date.now; let avanti = 0; Date.now = () => ora() + avanti;
  for (let i = 0; i < 6; i++) { avanti += 4 * 60e3; await accendi(true); await SC.giro(); }
  Date.now = ora;
  t('mai proposta: dopo tre ricerche si ferma', una(c).stato === 'aparte' && chiamate.slice(prima).filter(x => x[0] === '/smista/cerca').length === 3, una(c));
  // il PC sta sincronizzando di continuo (rilettura dell'archivio): la scansione non aspetta la fine (1.115.2)
  {
    const { avvisaSync } = await import(ROOT + '/store.js');
    nuova = { cartella: '01 SOCIETA', altre: [], nome: 'Intanto.pdf', sicuro: false, motivo: '' };
    const g = await nuovaScansione(); await accendi(false); await inviata(g); await accendi(true);
    sync.status = 'syncing'; await SC.giro();
    t('dati mai arrivati: il PC aspetta', una(g).stato === 'online', una(g));
    sync.status = 'ok'; avvisaSync(); sync.status = 'syncing'; for (let i = 0; i < 20 && una(g).stato !== 'proposta'; i++) await new Promise(r => setTimeout(r, 20));
    t('sincronizzazione appena finita: la ritira anche se ricomincia', una(g).stato === 'proposta', una(g));
    sync.status = 'ok'; await SC.togli(g);
  }
  // invio non riuscito (1.115.0): si dice il motivo, un file rifiutato non ferma gli altri, poi si riprova
  const ALL = await import(ROOT + '/allegati.js');
  t('motivi in parole semplici', /interrotto/.test(SC.perche('Failed to fetch')) && /Manca lo spazio/.test(SC.perche('Bucket not found')) && /rifiutato/.test(SC.perche('new row violates row-level security policy')) && /strano/.test(SC.perche('strano')));
  {
    const { finto } = await import(ROOT + '/store.js'), su = [];
    let esito = { data: null, error: { message: 'TypeError: Failed to fetch' } }, blocca = '';
    finto.cloud = { storage: { from: () => ({ upload: async p => { su.push(p); return blocca && p.includes(blocca) ? { error: { message: 'mime type not supported' } } : esito; }, remove: async () => ({ error: null }) }) } };
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });      // Node non ce l'ha
    finto.schema = null;
    sync.user = { id: 'u' }; sync.members = [{ user_id: 'u', role: 'titolare' }]; ALL.stato.riservati = null; sync.mode = 'cloud';
    await accendi(false); lsSet('ces.allegatiDaInviare', []);
    const e = await nuovaScansione();
    t('il servizio non risponde: lo dice', una(e).stato === 'telefono' && /non risponde/.test(una(e).errore) && !su.length, una(e));
    sync.user = null; await SC.riprova();
    t('senza accesso: dice di entrare', /Non hai fatto l'accesso/.test(una(e).errore), una(e));
    sync.user = { id: 'u' }; finto.schema = 7; await SC.riprova();
    t('invio interrotto: lo dice', una(e).stato === 'telefono' && /interrotto/.test(una(e).errore), una(e));
    lsSet('ces.allegatiDaInviare', ['conti/altro', SC.fileDi({ id: e })]); file.set(new URL('./allegati/conti/altro', location.href).href, new Uint8Array([1]).buffer);
    blocca = 'altro'; esito = { data: {}, error: null };
    t('un altro file rifiutato non la ferma', (await SC.riprova()) === true && una(e).stato === 'online' && !una(e).errore && ALL.inFila('conti/altro') && ALL.motivo('conti/altro') === 'mime type not supported', una(e));
    await SC.togli(e); file.clear(); lsSet('ces.allegatiDaInviare', []);
    finto.cloud = null; finto.schema = 0; sync.user = null; await accendi(true);
  }
  versione = 8; nuova = {}; const d = await nuovaScansione(); lsSet('ces.allegatiDaInviare', []);
  let err = ''; try { await SC.giro(); } catch (e) { err = e.message; }
  t('ponte vecchio: lo dice e la scansione resta', /versione vecchia/.test(err) && una(d).stato === 'online' && file.size === 1, err);
  await SC.togli(d);
  t('tolta', !una(d) && file.size === 0);
}

sezione('3. Consegna sul PC');
let r;
for (const p of process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python']) {
  r = spawnSync(p, ['-B', qui('./prova_scansioni.py'), qui('../strumenti/archivio')], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' } });
  if (!r.error) break;
}
const righe = String(r.stdout || '').split(/\r?\n/);
for (const l of righe) if (/^(ok|NO) /.test(l)) t(l.slice(3), l.startsWith('ok '), l);
t('arrivate in fondo', righe.includes('fine') && r.status === 0, String(r.stderr || r.error || '').slice(-600));

fine('scansioni');
