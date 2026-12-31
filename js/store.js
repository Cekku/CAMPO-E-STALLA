// Archivio local-first: IndexedDB sul dispositivo, sincronizzazione con Supabase quando configurata
import { S, COLS, COLS_DOPO, UI, bus } from './state.js';
import { uid, lsGet, lsSet, debounce, today, diff, attendi as P } from './util.js';
import { CONFIG } from './config.js';
import { indirizzoPubblico } from './nativo.js';
import { stabile, decidi, unisci } from './unione.js';
import { avvioVeloce, spegniPerGuasto } from './avvio-veloce.js';

const DBN = 'campoestalla', VER = 1;
let idb = null;
const mem = {}; COLS.forEach(c => (mem[c] = new Map()));
const listeners = new Set();
export const onSync = fn => { listeners.add(fn); return () => listeners.delete(fn); };

// found: aziende di cui l'utente è già membro, cercate dopo l'accesso quando il dispositivo non ne ha una collegata
// (null = non ancora cercate, 'cerco' = ricerca in corso); locali = registrazioni del dispositivo che non sono esempi né impostazioni
export const sync = { mode: 'local', status: 'idle', pending: 0, lastSync: null, user: null, farm: null, members: [], error: '', found: null, locali: 0, perm: null };
// Permessi di chi usa il dispositivo nell'azienda collegata (dalla 1.26.0), decisi dal titolare: { role: 'titolare'|'membro'|'lettore', allegati }
// Si ricordano sul dispositivo per quando si è offline; le regole vere sono nel database (supabase/aggiornamento-ruoli.sql).
const permKey = () => 'ces.perm.' + (sync.farm && sync.farm.id);
export const soloLettura = () => !!(sync.farm && sync.perm && sync.perm.role === 'lettore');
export const puoAllegati = () => !sync.farm || !sync.perm || sync.perm.role === 'titolare' || (sync.perm.role === 'membro' && sync.perm.allegati !== false);
const NO_SCRITTURA = "Sei in sola lettura: puoi guardare i dati dell'azienda ma non registrare. Se ti serve, chiedi al titolare.";
const emitSync = () => listeners.forEach(f => { try { f(sync); } catch (e) { } });

function openIDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DBN, VER);
    r.onupgradeneeded = () => { const db = r.result; db.createObjectStore('records', { keyPath: 'k' }); db.createObjectStore('outbox', { keyPath: 'k' }); db.createObjectStore('meta'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
function tx(stores, mode, fn) {
  return new Promise((res, rej) => { const t = idb.transaction(stores, mode); let out; Promise.resolve(fn(t)).then(v => (out = v)); t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
}
const getAll = name => tx([name], 'readonly', t => P(t.objectStore(name).getAll()));
const metaGet = k => tx(['meta'], 'readonly', t => P(t.objectStore('meta').get(k)));
const metaSet = (k, v) => tx(['meta'], 'readwrite', t => { t.objectStore('meta').put(v, k); });

function rebuild(cols) { (cols || COLS).forEach(c => { S[c] = [...mem[c].values()]; }); }
const schedule = () => bus.render();
const clean = o => { const r = {}; for (const k in o) { if (k === 'id' || o[k] === undefined) continue; r[k] = o[k]; } return JSON.parse(JSON.stringify(r)); };

// Dati tutti in memoria: risolta alla fine della lettura. Con l'apertura veloce c'è un momento in cui mancano ancora i Conti
// (UI.parziale): chi scrive o copia tutto aspetta questa promessa, altrimenti lavorerebbe su un archivio a metà.
let segnaTutto, segnaGuasto;
export const tutto = new Promise((ok, ko) => { segnaTutto = ok; segnaGuasto = ko; });
tutto.catch(() => { });
const inMemoria = recs => recs.forEach(r => { if (!r.deleted && mem[r.col]) mem[r.col].set(r.id, Object.assign({}, r.data, { id: r.id })); });
function statoSalvato(coda, ultima, farm) { sync.pending = coda; sync.lastSync = ultima || null; if (farm) { sync.farm = farm; sync.perm = lsGet(permKey(), null); } }

// Lettura in due tempi, in una sola transazione: campagna, stalla e Conti sono la stessa fotografia dell'archivio, anche se
// un'altra scheda sta scrivendo. Le richieste si servono in ordine: `prima` arriva senza aspettare i Conti.
function leggiInDueTempi() {
  const t = idb.transaction(['records', 'outbox', 'meta'], 'readonly'), rs = t.objectStore('records'), m = t.objectStore('meta');
  const righe = cols => Promise.all(cols.map(c => P(rs.getAll(IDBKeyRange.bound(c + '/', c + '0', false, true)))));   // '0' viene subito dopo '/'
  const prima = Promise.all([P(t.objectStore('outbox').count()), P(m.get('lastSync')), P(m.get('farm')), righe(COLS.filter(c => !COLS_DOPO.includes(c)))]);
  const poi = righe(COLS_DOPO); poi.catch(() => { });
  return { prima, poi };
}

export async function initStore() {
  try { idb = await openIDB(); } catch (e) { console.warn('IndexedDB non disponibile', e); }
  if (idb && avvioVeloce()) {
    let chiusa = false; window.addEventListener('pagehide', () => { chiusa = true; }, { once: true });   // chiudendo la pagina la lettura si interrompe: non è un guasto
    try {
      const l = leggiInDueTempi(), [coda, ultima, farm, recs] = await l.prima;
      recs.forEach(inMemoria); statoSalvato(coda, ultima, farm);
      sync.conflitti = conflitti().length;
      rebuild(); UI.parziale = true; UI.loaded = true; schedule();
      (await l.poi).forEach(inMemoria);
      rebuild(COLS_DOPO); UI.parziale = false;
    } catch (e) {
      // lettura non riuscita: non si resta con i dati a metà. Si torna all'apertura di sempre, ricaricando
      segnaGuasto(new Error('Non sono riuscito a leggere tutti i dati: chiudi e riapri l\'app.'));
      if (!chiusa && spegniPerGuasto()) location.reload();
      throw e;
    }
  } else {
    if (idb) { inMemoria(await getAll('records')); statoSalvato((await getAll('outbox')).length, await metaGet('lastSync'), await metaGet('farm')); }
    sync.conflitti = conflitti().length;
    rebuild(); UI.loaded = true;
  }
  segnaTutto(); schedule();
  proteggiDati();
  initCloud();
}

/* ---------------- Protezione dei dati sul dispositivo (dalla 1.32.0) ---------------- */
const NON_SUOI = new Set(['config', 'errori', 'satellite']);   // impostazioni, errori dell'app e conti del satellite: non sono registrazioni di chi usa l'app
const haDatiVeri = () => COLS.some(c => !NON_SUOI.has(c) && S[c].some(r => !r.esempio));
const contaVeri = () => COLS.reduce((n, c) => n + (NON_SUOI.has(c) ? 0 : S[c].filter(r => !r.esempio).length), 0);
// Archiviazione permanente: senza, il browser può cancellare da solo i dati del sito quando sul dispositivo manca spazio.
// Chrome la concede senza chiedere (app installata o usata spesso), Firefox chiede il permesso: per questo si domanda
// una volta sola per apertura e solo quando ci sono dati veri. stato: null = non si sa, true = permanente, false = non concessa.
export const protezione = { stato: null };
let chiesto = false;
export async function proteggiDati() {
  try {
    if (!navigator.storage || !navigator.storage.persist) return;
    const prima = protezione.stato;
    protezione.stato = await navigator.storage.persisted();
    if (!protezione.stato && !chiesto && haDatiVeri()) { chiesto = true; protezione.stato = await navigator.storage.persist(); }
    if (protezione.stato !== prima) schedule();
  } catch (e) { }
}
// Copia di sicurezza: la data dell'ultima sta sul dispositivo (ces.copia) e, con la sincronizzazione, anche nell'azienda
// (config 'copia'), così il titolare non riceve il promemoria su ogni dispositivo. La copia di un collaboratore non conta:
// i Conti sul suo dispositivo non ci sono.
const titolare = () => !sync.farm || !!(sync.perm && sync.perm.role === 'titolare');
export function ultimaCopia() {
  const qui = (lsGet('ces.copia', null) || {}).quando || '', az = sync.farm ? (S.config.find(c => c.id === 'copia') || {}).quando || '' : '';
  return (qui > az ? qui : az) || null;
}
export async function segnaCopia() {
  const quando = today();
  lsSet('ces.copia', { quando });
  if (sync.farm && titolare()) { try { await put('config', 'copia', { quando }); } catch (e) { } }
  schedule();
}
// Promemoria: ogni 14 giorni se i dati stanno solo su questo dispositivo, ogni 60 se c'è anche la sincronizzazione;
// la prima volta quando ci sono almeno 20 registrazioni vere. → { giorni (null = mai fatta), ogni } oppure null
export function copiaDaFare() {
  if (UI.parziale || !titolare() || soloLettura()) return null;
  const u = ultimaCopia(), ogni = sync.farm ? 60 : 14;
  if (!u) return contaVeri() >= 20 ? { giorni: null, ogni } : null;
  const giorni = diff(u, today());
  return giorni >= ogni && haDatiVeri() ? { giorni, ogni } : null;
}

// Centro automatico (js/automazioni.js): chi vuole sapere quali record scrive questo dispositivo, con la versione di prima
// (serve al diario per annullare un giro). Le modifiche che arrivano dal cloud (applyRemote) non passano di qui.
export const osservatori = new Set();
function osserva(col, id, deleted) {
  if (!osservatori.size) return;
  const prima = (mem[col] && mem[col].get(id)) || null;
  for (const f of osservatori) { try { f(col, id, prima, deleted); } catch (e) { console.warn(e); } }
}
async function writeLocal(col, id, data, deleted) {
  if (soloLettura()) throw new Error(NO_SCRITTURA);
  if (UI.parziale) await tutto;
  if (col !== 'errori') osserva(col, id, deleted);   // il registro degli errori non va nel diario del Centro automatico
  const k = col + '/' + id; const rec = { k, col, id, data, deleted, ts: Date.now() };
  if (deleted) mem[col].delete(id); else mem[col].set(id, Object.assign({}, data, { id }));
  rebuild([col]); schedule();
  if (idb) {
    // Nella coda va anche la base: i dati com'erano prima della prima modifica non ancora inviata (dalla 1.82.0), per unire
    // all'invio le modifiche fatte intanto da un altro dispositivo (unione.js). Modifiche di fila: resta la base della prima.
    await tx(['records', 'outbox'], 'readwrite', t => {
      const rs = t.objectStore('records'), os = t.objectStore('outbox');
      if (!sync.farm) { rs.put(rec); return; }
      // in 'records' senza la base (raddoppierebbe lo spazio e tornerebbe vecchia nella coda ricollegando l'azienda)
      const q = Object.assign({}, rec), g = os.get(k);
      g.onsuccess = () => {
        if (g.result) { if ('base' in g.result) q.base = g.result.base; rs.put(rec); os.put(q); return; }
        const v = rs.get(k);   // prima di scrivere il nuovo: la base è quello che c'era
        v.onsuccess = () => { const p = v.result; if (p) q.base = p.deleted ? null : p.data; rs.put(rec); os.put(q); };
      };
    });
    if (sync.farm) { sync.pending = (await getAll('outbox')).length; emitSync(); syncSoon(); }
  }
  if (!protezione.stato && !chiesto) proteggiDati();
}
export async function put(col, id, data) { const nid = id || uid(); await writeLocal(col, nid, clean(data), false); return nid; }
export async function remove(col, id) { await writeLocal(col, id, {}, true); }

// Più record cambiati insieme, tutti o nessuno (1.92.0, "Dividi il campo"): una sola transazione, con la base per l'unione
// come writeLocal (bulkPut non la tiene: un'altra modifica fatta intanto su un altro dispositivo andrebbe persa).
// righe: [{ col, id, data }] oppure [{ col, id, via: true }] per cancellare
export async function scriviInsieme(righe) {
  if (soloLettura()) throw new Error(NO_SCRITTURA);
  if (UI.parziale) await tutto;
  const ts = Date.now(), recs = righe.map(r => ({ k: r.col + '/' + r.id, col: r.col, id: r.id, data: r.via ? {} : clean(r.data), deleted: !!r.via, ts }));
  if (idb) await tx(['records', 'outbox'], 'readwrite', t => {
    const rs = t.objectStore('records'), os = t.objectStore('outbox');
    recs.forEach(rec => {
      if (!sync.farm) { rs.put(rec); return; }
      const q = Object.assign({}, rec), g = os.get(rec.k);
      g.onsuccess = () => {
        if (g.result) { if ('base' in g.result) q.base = g.result.base; rs.put(rec); os.put(q); return; }
        const v = rs.get(rec.k);
        v.onsuccess = () => { const p = v.result; if (p) q.base = p.deleted ? null : p.data; rs.put(rec); os.put(q); };
      };
    });
  });
  // in memoria solo dopo la scrittura riuscita: se lo spazio è pieno non resta un campo diviso a metà sullo schermo
  recs.forEach(r => { osserva(r.col, r.id, r.deleted); if (r.deleted) mem[r.col].delete(r.id); else mem[r.col].set(r.id, Object.assign({}, r.data, { id: r.id })); });
  rebuild([...new Set(recs.map(r => r.col))]); schedule();
  if (sync.farm) { sync.pending = (await getAll('outbox')).length; emitSync(); syncSoon(); }
  if (!protezione.stato && !chiesto) proteggiDati();
}

// Importazione in blocco (backup o dati di esempio)
export async function bulkPut(rows) {
  if (soloLettura()) throw new Error(NO_SCRITTURA);
  if (UI.parziale) await tutto;
  rows.forEach(({ col, id }) => osserva(col, id, false));
  rows.forEach(({ col, id, data }) => mem[col].set(id, Object.assign({}, data, { id })));
  rebuild(); schedule();
  if (!idb) return;
  const ts = Date.now();
  await tx(['records', 'outbox'], 'readwrite', t => { rows.forEach(({ col, id, data }) => { const rec = { k: col + '/' + id, col, id, data: clean(data), deleted: false, ts }; t.objectStore('records').put(rec); if (sync.farm) t.objectStore('outbox').put(rec); }); });
  if (sync.farm) { sync.pending = (await getAll('outbox')).length; emitSync(); syncSoon(); }
  if (!protezione.stato && !chiesto) proteggiDati();
}

/* ---------------- Cloud ---------------- */
let sb = null, channel = null, syncing = false, again = false;
// Indirizzo del progetto: solo https://xxxx.supabase.co (chi incolla "…/rest/v1/" dalla pagina API di Supabase non deve rompere sincronizzazione e catasto)
const baseSupabase = u => { const s = String(u || '').trim(); try { return new URL(s).origin; } catch (e) { return s.replace(/\/+$/, ''); } };
export function cloudConfig() { const o = lsGet('ces.cloud', null); if (o && o.url && o.key) return Object.assign({}, o, { url: baseSupabase(o.url) }); if (CONFIG.supabaseUrl && CONFIG.supabaseKey) return { url: baseSupabase(CONFIG.supabaseUrl), key: CONFIG.supabaseKey, fromConfig: true }; return null; }
export function setCloudConfig(url, key) { if (!url) { try { localStorage.removeItem('ces.cloud'); } catch (e) { } } else lsSet('ces.cloud', { url: baseSupabase(url), key: key.trim() }); location.reload(); }
export const cloudReady = () => !!sb;
export const cloudClient = () => sb;   // per lo spazio file (js/allegati.js)

async function initCloud() {
  const cfg = cloudConfig();
  if (!cfg || !window.supabase) { sync.mode = 'local'; emitSync(); return; }
  try {
    sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  } catch (e) { sync.mode = 'local'; sync.error = 'Configurazione cloud non valida'; emitSync(); return; }
  sync.mode = 'cloud';
  const { data } = await sb.auth.getSession();
  sync.user = data.session ? data.session.user : null;
  sb.auth.onAuthStateChange((ev, s) => { const was = sync.user && sync.user.id; sync.user = s ? s.user : null; emitSync(); if (sync.user && sync.user.id !== was) afterLogin(); });
  emitSync();
  if (sync.user) afterLogin();
  window.addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  setInterval(() => syncNow(), 90000);
}
async function afterLogin() {
  if (!sync.farm) { await findFarms(); return; }
  try {
    const { data, error } = await sb.from('farms').select('id,name').eq('id', sync.farm.id).maybeSingle();
    if (error) throw error;
    if (!data) { sync.error = 'Non fai più parte dell\'azienda collegata.'; emitSync(); return; }
    sync.farm = Object.assign({}, data, sync.farm.join_code ? { join_code: sync.farm.join_code } : {}); await metaSet('farm', sync.farm);
    loadMembers();
  } catch (e) { /* offline: si usa la copia locale */ }
  startRealtime(); syncNow();
}
export async function loadMembers() {
  if (!sb || !sync.farm) return;
  let { data, error } = await sb.from('farm_members').select('user_id,email,role,allegati,joined_at').eq('farm_id', sync.farm.id).order('joined_at');
  if (error) ({ data } = await sb.from('farm_members').select('user_id,email,role,joined_at').eq('farm_id', sync.farm.id).order('joined_at'));   // database senza aggiornamento-ruoli.sql
  sync.members = data || [];
  const me = sync.user && sync.members.find(m => m.user_id === sync.user.id);
  if (me) {
    sync.perm = { role: me.role, allegati: me.allegati !== false }; lsSet(permKey(), sync.perm);
    if (me.role === 'titolare') await caricaCodice();
    else if (sync.farm.join_code) { delete sync.farm.join_code; await metaSet('farm', sync.farm); }
    // tolti gli allegati: via anche le copie già scaricate su questo dispositivo
    if (!puoAllegati()) { try { await caches.delete('ces-allegati-1'); localStorage.removeItem('ces.allegatiDaInviare'); } catch (e) { } }
  }
  emitSync();
}
// Il codice di invito lo legge solo il titolare: dalla 1.26.0 il database non lo dà agli altri (get_join_code)
async function caricaCodice() {
  let { data: code, error } = await sb.rpc('get_join_code', { f: sync.farm.id });
  if (error) { const r = await sb.from('farms').select('join_code').eq('id', sync.farm.id).maybeSingle(); code = r.data && r.data.join_code; }   // database senza aggiornamento-ruoli.sql
  if (code && code !== sync.farm.join_code) { sync.farm.join_code = code; await metaSet('farm', sync.farm); }
}
// Il titolare sceglie i permessi di una persona: 'collaboratore', 'senzaAllegati' oppure 'lettore'
export async function setMemberRole(userId, scelta) {
  const ruolo = scelta === 'lettore' ? 'lettore' : 'membro';
  const { error } = await sb.rpc('set_member_role', { f: sync.farm.id, u: userId, ruolo, con_allegati: scelta === 'collaboratore' });
  if (error) { loadMembers(); throw /set_member_role|function/i.test(error.message || '') && !/titolare|valido|trovata/i.test(error.message || '') ? new Error('Prima va aggiornato il database: esegui supabase/aggiornamento-ruoli.sql in Supabase → SQL Editor.') : error; }
  await loadMembers();
}
export async function signIn(email, password) { const { error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw error; }
export async function signUp(email, password) { const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: indirizzoPubblico() } }); if (error) throw error; return data; }
export async function resetPassword(email) { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: indirizzoPubblico() }); if (error) throw error; }
export async function signOut() { await sb.auth.signOut(); stopRealtime(); sync.found = null; sync.locali = 0; }

export async function createFarm(name) {
  const { data, error } = await sb.rpc('create_farm', { farm_name: name }); if (error) throw error;
  await attachFarm(data, true);
}
export async function joinFarm(code) {
  const { data, error } = await sb.rpc('join_farm', { code }); if (error) throw error;
  await attachFarm(data, false);
}

// Registrazioni vere del dispositivo: gli esempi e le impostazioni (config) non contano, quelle dell'azienda condivisa vincono
const datoVero = r => !r.deleted && !NON_SUOI.has(r.col) && !(r.data && r.data.esempio);

// Dopo l'accesso su un dispositivo senza azienda: cerca le aziende di cui l'utente è già membro.
// Una sola azienda e nessun dato vero sul dispositivo → collegamento automatico; altrimenti la scelta la fa l'utente.
export async function findFarms() {
  if (!sb || !sync.user || sync.farm) return;
  sync.found = 'cerco'; emitSync();
  try {
    const { data: mem, error } = await sb.from('farm_members').select('farm_id,role').eq('user_id', sync.user.id);
    if (error) throw error;
    let farms = [];
    if (mem.length) {
      const { data, error: e2 } = await sb.from('farms').select('id,name,created_at').in('id', mem.map(m => m.farm_id));
      if (e2) throw e2;
      farms = data.map(f => Object.assign(f, { role: (mem.find(m => m.farm_id === f.id) || {}).role })).sort((a, b) => (a.role === 'titolare' ? 0 : 1) - (b.role === 'titolare' ? 0 : 1) || String(a.created_at).localeCompare(b.created_at));
    }
    sync.locali = idb ? (await getAll('records')).filter(datoVero).length : 0;
    sync.found = farms;
  } catch (e) { sync.found = null; sync.error = e.message || String(e); emitSync(); return; }
  if (sync.found.length === 1 && !sync.locali) { await attachFarm(sync.found[0].id, false); return; }
  emitSync();
}
// Collega un'azienda già esistente trovata dopo l'accesso: 'unisci' carica anche i dati veri del dispositivo, 'sostituisci' li scarta
export async function attachExisting(farmId, modo) { await attachFarm(farmId, modo === 'unisci' ? datoVero : false); }

async function attachFarm(farmId, uploadLocal) {
  const { data } = await sb.from('farms').select('id,name').eq('id', farmId).single();
  sync.farm = data; sync.lastSync = null; sync.found = null; sync.locali = 0; sync.perm = lsGet(permKey(), null);
  await metaSet('farm', data); await metaSet('lastSync', null);
  if (uploadLocal) {
    // true = tutto (azienda appena creata); una funzione = solo le registrazioni che la soddisfano
    const tutti = await getAll('records'), scelti = typeof uploadLocal === 'function' ? tutti.filter(uploadLocal) : tutti;
    const presi = new Set(scelti.map(r => r.k)), via = tutti.filter(r => !presi.has(r.k));   // esempi e impostazioni del dispositivo: lasciano il posto a quelli dell'azienda
    await tx(['records', 'outbox'], 'readwrite', t => { scelti.forEach(r => { const { base, ...q } = r; t.objectStore('outbox').put(q); }); via.forEach(r => t.objectStore('records').delete(r.k)); });
    via.forEach(r => mem[r.col] && mem[r.col].delete(r.id)); if (via.length) { rebuild(); schedule(); }
  } else {
    // entrando in un'azienda esistente, i dati locali vengono sostituiti da quelli condivisi
    await tx(['records', 'outbox'], 'readwrite', t => { t.objectStore('records').clear(); t.objectStore('outbox').clear(); });
    COLS.forEach(c => mem[c].clear()); rebuild(); schedule();
  }
  sync.pending = (await getAll('outbox')).length;
  loadMembers(); startRealtime(); await syncNow();
}
export async function leaveFarm() {
  if (sb && sync.farm && sync.user) await sb.from('farm_members').delete().eq('farm_id', sync.farm.id).eq('user_id', sync.user.id);
  stopRealtime();
  sync.farm = null; sync.members = []; sync.perm = null; await metaSet('farm', null); await metaSet('lastSync', null);
  await tx(['outbox'], 'readwrite', t => t.objectStore('outbox').clear()); sync.pending = 0; emitSync();
}
export async function removeMember(userId) { const { error } = await sb.from('farm_members').delete().eq('farm_id', sync.farm.id).eq('user_id', userId); if (error) throw error; loadMembers(); }
export async function newJoinCode() { const { data, error } = await sb.rpc('new_join_code', { f: sync.farm.id }); if (error) throw error; sync.farm.join_code = data; await metaSet('farm', sync.farm); emitSync(); }

function startRealtime() {
  if (!sb || !sync.farm || channel) return;
  channel = sb.channel('farm-' + sync.farm.id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: 'farm_id=eq.' + sync.farm.id }, p => { if (p.new && p.new.col) applyRemote([p.new]); })
    .subscribe();
}
function stopRealtime() { if (channel) { sb.removeChannel(channel); channel = null; } }

const syncSoon = debounce(() => syncNow(), 900);
export async function syncNow() {
  if (UI.parziale || !sb || !sync.user || !sync.farm || !idb) return;
  if (syncing) { again = true; return; }
  if (!navigator.onLine) { sync.status = 'offline'; emitSync(); return; }
  syncing = true; sync.status = 'syncing'; emitSync();
  try { await push(); await pull(); sync.status = 'ok'; sync.error = ''; }
  catch (e) { sync.status = navigator.onLine ? 'error' : 'offline'; sync.error = e.message || String(e); console.warn('sync', e); }
  syncing = false; sync.pending = (await getAll('outbox')).length; emitSync();
  if (again) { again = false; syncNow(); }
}
async function push() {
  const items = await getAll('outbox'); if (!items.length) return;
  // In sola lettura non si invia niente (il database lo rifiuterebbe): la coda rimasta da prima si svuota e si avvisa in Impostazioni
  if (soloLettura()) { sync.scartate = (sync.scartate || 0) + items.length; await tx(['outbox'], 'readwrite', t => t.objectStore('outbox').clear()); return; }
  for (let i = 0; i < items.length; i += 300) {
    const chunk = items.slice(i, i + 300);
    // Unione con le modifiche di un altro dispositivo (1.82.0): per i record cambiati qui si legge prima la versione nel cloud.
    // Resta scoperto il breve tempo fra questa lettura e l'invio: un terzo dispositivo che invia proprio lì si perde come
    // prima (chiuderlo davvero vorrebbe l'unione sul server, con una funzione del database).
    const rem = await remoti(chunk.filter(r => r.base !== undefined));
    const dec = chunk.map(r => decidi(r, rem.get(r.k) || null));
    const rows = chunk.map((r, i) => ({ farm_id: sync.farm.id, col: r.col, id: r.id, data: dec[i].data, deleted: dec[i].deleted }));
    const { error } = await sb.from('records').upsert(rows, { onConflict: 'farm_id,col,id' });
    if (error) throw error;
    const cambiati = [];
    await tx(['outbox', 'records'], 'readwrite', t => {
      const os = t.objectStore('outbox'), rs = t.objectStore('records');
      chunk.forEach((r, i) => {
        const g = os.get(r.k);
        g.onsuccess = () => {
          if (!g.result) return;
          const d = dec[i];
          if (g.result.ts !== r.ts) {
            // Cambiato di nuovo durante l'invio: resta in coda, con base = quello che ora è nel cloud (d) e sopra le
            // modifiche fatte intanto (differenza fra r e g.result), così al prossimo invio non si confonde con l'altro dispositivo
            const n = g.result, base = d.deleted ? null : d.data;
            const data = n.deleted ? n.data : unisci(r.deleted ? {} : r.data, n.data, d.deleted ? {} : d.data).data;
            const rec = { k: r.k, col: r.col, id: r.id, data, deleted: !!n.deleted, ts: n.ts, base };
            os.put(rec); rs.put({ k: r.k, col: r.col, id: r.id, data, deleted: !!n.deleted, ts: n.ts });
            if (!n.deleted && stabile(data) !== stabile(n.data)) cambiati.push([n, { data, deleted: false }]);
            return;
          }
          os.delete(r.k);
          if (d.deleted !== !!r.deleted || stabile(d.data) !== stabile(r.data)) { rs.put({ k: r.k, col: r.col, id: r.id, data: d.data, deleted: d.deleted, ts: r.ts }); cambiati.push([r, d]); }
        };
      });
    });
    if (cambiati.length) {
      // In memoria solo se c'è ancora quello che si è unito: un salvataggio arrivato intanto (writeLocal cambia la memoria
      // prima di scrivere in IndexedDB) non va coperto per un momento con il valore vecchio
      cambiati.forEach(([r, d]) => {
        const m = mem[r.col]; if (!m) return;
        const ora = m.get(r.id), era = r.deleted ? !ora : (ora && stabile(ora) === stabile(Object.assign({}, r.data, { id: r.id })));
        if (!era) return;
        if (d.deleted) m.delete(r.id); else m.set(r.id, Object.assign({}, d.data, { id: r.id }));
      });
      rebuild([...new Set(cambiati.map(([r]) => r.col))]); schedule();
    }
    const nuovi = chunk.map((r, i) => dec[i].avviso && { quando: new Date().toISOString(), col: r.col, id: r.id, tipo: dec[i].avviso.tipo, conflitti: dec[i].avviso.conflitti }).filter(Boolean);
    if (nuovi.length) segnaConflitti(nuovi);
  }
}
// Versione nel cloud dei record in coda (per l'unione) → Map 'col/id' → { data, deleted }
async function remoti(items) {
  const out = new Map(); if (!items.length) return out;
  const ids = [...new Set(items.map(r => r.id))];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await sb.from('records').select('col,id,data,deleted').eq('farm_id', sync.farm.id).in('id', ids.slice(i, i + 100));
    if (error) throw error;
    (data || []).forEach(r => out.set(r.col + '/' + r.id, r));
  }
  return out;
}
// Avvisi delle modifiche dello stesso dato da due dispositivi (sul dispositivo, localStorage 'ces.conflitti', gli ultimi 30)
export const conflitti = () => lsGet('ces.conflitti', []) || [];
// valori accorciati: un elenco o un'impostazione grande riempirebbe localStorage e l'avviso si perderebbe senza dire niente
const corto = v => { if (v === undefined || v === null) return v; const t = typeof v === 'object' ? JSON.stringify(v) : v; return typeof t === 'string' && t.length > 200 ? t.slice(0, 197) + '…' : v; };
function segnaConflitti(nuovi) { nuovi.forEach(n => { n.conflitti = (n.conflitti || []).map(c => ({ campo: c.campo, mio: corto(c.mio), altro: corto(c.altro) })); }); lsSet('ces.conflitti', [...nuovi.reverse(), ...conflitti()].slice(0, 30)); sync.conflitti = conflitti().length; emitSync(); schedule(); }
export function togliConflitti() { try { localStorage.removeItem('ces.conflitti'); } catch (e) { } sync.conflitti = 0; emitSync(); schedule(); }

// Scarica le righe cambiate dopo `since` (solo delle raccolte `cols`, se date) → ora dell'ultima scaricata
async function scarica(since, cols) {
  let maxTs = null;
  for (let guard = 0; guard < 200; guard++) {
    let q = sb.from('records').select('col,id,data,deleted,updated_at').eq('farm_id', sync.farm.id).gt('updated_at', since);
    if (cols) q = q.in('col', cols);
    const { data, error } = await q.order('updated_at', { ascending: true }).limit(1000);
    if (error) throw error;
    if (!data.length) break;
    await applyRemote(data);
    since = data[data.length - 1].updated_at; if (!maxTs || since > maxTs) maxTs = since;
    if (data.length < 1000) break;
  }
  return maxTs;
}
async function pull() {
  // Raccolte nuove (es. `errori` dalla 1.77.0): con la versione di prima il dispositivo ne saltava le righe (applyRemote non
  // conosce la raccolta) ma andava avanti con lastSync, quindi non arriverebbero più. La prima volta si scaricano dall'inizio.
  // L'elenco delle raccolte conosciute sta in meta 'cols' (dalla 1.77.0: se manca, la sola nuova è `errori`).
  const note = await metaGet('cols');
  const nuove = sync.lastSync ? (Array.isArray(note) ? COLS.filter(c => !note.includes(c)) : ['errori']) : [];
  if (nuove.length) await scarica('1970-01-01T00:00:00Z', nuove);
  const t0 = sync.lastSync ? Date.parse(String(sync.lastSync).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1')) : NaN;
  const since = isFinite(t0) ? new Date(t0 - 15000).toISOString() : '1970-01-01T00:00:00Z';
  const m = await scarica(since, null);
  const maxTs = m && (!sync.lastSync || m > sync.lastSync) ? m : sync.lastSync;
  if (maxTs) { sync.lastSync = maxTs; await metaSet('lastSync', maxTs); }
  if (!Array.isArray(note) || nuove.length) await metaSet('cols', COLS);
}
async function applyRemote(rows) {
  if (!idb) return;
  const pend = new Set((await getAll('outbox')).map(r => r.k));
  const touched = new Set();
  const recs = [];
  rows.forEach(r => {
    if (!mem[r.col]) return; const k = r.col + '/' + r.id; if (pend.has(k)) return;
    // Uguale a quello che c'è già (di solito il ritorno di quello appena salvato da qui): niente da fare né da ridisegnare.
    // Prima ogni casella salvata faceva ridisegnare la pagina altre due volte un secondo dopo (1.64.2).
    const cur = mem[r.col].get(r.id);
    if (r.deleted ? !cur : (cur && stabile(cur) === stabile(Object.assign({}, r.data, { id: r.id })))) return;
    if (r.deleted) mem[r.col].delete(r.id); else mem[r.col].set(r.id, Object.assign({}, r.data, { id: r.id }));
    touched.add(r.col); recs.push({ k, col: r.col, id: r.id, data: r.data, deleted: !!r.deleted, ts: Date.parse(r.updated_at) || Date.now() });
  });
  if (!recs.length) return;
  await tx(['records'], 'readwrite', t => recs.forEach(r => t.objectStore('records').put(r)));
  rebuild([...touched]); schedule();
}

// 1 = funzione che manca (database vecchio); null = non si sa (senza rete, servizio occupato): si richiede più tardi
export async function schemaVersion() { if (!sb || !sync.farm) return null; try { const { data, error } = await sb.rpc('ces_schema_version'); return error ? (/PGRST202|42883|could not find|does not exist/i.test(error.code + ' ' + error.message) ? 1 : null) : data; } catch (e) { return null; } }
export async function exportAll() { if (UI.parziale) await tutto; const o = {}; COLS.forEach(c => (o[c] = S[c])); return o; }
export async function wipeLocal() {
  await tx(['records', 'outbox', 'meta'], 'readwrite', t => { t.objectStore('records').clear(); t.objectStore('outbox').clear(); t.objectStore('meta').clear(); });
  location.reload();
}
