// Avvisi sul telefono anche ad app chiusa (passo 10 del piano 10/10, chiesto da Marco il 30/11/2026: "tutti e 4 subito").
// 1. Coda: con l'app aperta si calcolano i prossimi avvisi (carenze, mezzi, magazzino, fatture) con le stesse funzioni dell'agenda
//    e si salvano in config/avvisi-coda e, solo per il titolare, econfig/avvisi-coda (riservata dalle RLS). Si riscrive solo se cambia.
// 2. Iscrizione: Web Push del browser (service worker, sw.js → 'push'), riga dell'utente in push_iscrizioni (RLS: solo le proprie).
//    Nell'app per telefono (1.88.0) notifiche native: codice del telefono "fcm:…" (Android) o "apns:…" (iPhone) al posto dell'indirizzo.
// 3. Invio: funzione Supabase "avvisi" ogni mattina con pg_cron (supabase/aggiornamento-avvisi.sql). Regole comuni in _shared/avvisi.js.
// La chiave VAPID pubblica la dà la funzione (segreto VAPID_PUBBLICA): nel repository non c'è nessuna chiave.
import { S, UI, bus } from './state.js';
import { esc, today, addDays, okD, N, nf } from './util.js';
import { ic } from './icons.js';
import { toast } from './ui.js';
import * as store from './store.js';
import { campoInfo, giac } from './domain.js';
import { previsione } from './razauto.js';
import { isTrattore, compDi, stato } from './trattori.js';
import { statoPagamento } from './conti/banca.js';
import { contiVisibili } from './views/conti.js';
import { nativa, pc, pushDisponibile, pushPermesso, pushRegistra, pushAscolta, pushTogli } from './nativo.js';
import { stabile } from './unione.js';
import { TIPI, tipiDi, sceltePredefinite, vociScadenza, VOCI_MAX } from '../supabase/functions/_shared/avvisi.js';

export const ID_CODA = 'avvisi-coda';
const GIORNI = 60;

/* ---------------- 1. coda dei prossimi avvisi ---------------- */

/** Voci per tutti i membri: carenze, mezzi, magazzino. T = oggi (per le prove). */
export function vociTutti(T = today()) {
  const fine = addDays(T, GIORNI), out = [];
  const anno = Number(T.slice(0, 4));
  // carenza: il giorno dopo la fine si può raccogliere o pascolare (stesso calcolo dell'agenda, domain.js campoInfo)
  S.campi.forEach(c => {
    const i = campoInfo(c, anno); if (!i.carenza) return;
    const d = addDays(i.carenza.fine, 1); if (d > fine) return;
    out.push({ k: 'cr:' + c.id + ':' + i.carenza.fine, t: 'carenza', d, fino: addDays(d, 1), tx: (c.nome || 'Campo') + ': finita la carenza' + (i.carenza.prodotto ? ' di ' + i.carenza.prodotto : '') + ', da oggi si può raccogliere', go: { type: 'campo', id: c.id } });
  });
  // mezzi: revisione, assicurazione, scadenze del libretto 30, 7 e 0 giorni prima; controllo funzionale 60, 7 e 0; pezzi a calendario 7 e 0
  const SCAD = [['scadenzaRevisione', 'Revisione', [30, 7, 0]], ['scadenzaAssicurazione', 'Assicurazione', [30, 7, 0]], ['controlloFunzionale', 'Controllo funzionale', [60, 7, 0]]];
  S.mezzi.forEach(m => {
    if (m.dismesso || m.venduto) return;
    const go = { type: 'mezzo', id: m.id }, nome = m.nome || 'mezzo';
    SCAD.forEach(([k, l, a]) => { if (okD(m[k]) && m[k] <= fine) out.push(...vociScadenza('mz:' + m.id + ':' + k, m[k], a, T, { t: 'mezzi', tx: l + ' · ' + nome, go })); });
    (m.scadenze || []).forEach((x, n) => { if (okD(x.data) && x.data <= fine) out.push(...vociScadenza('mz:' + m.id + ':s' + n + ':' + (x.titolo || ''), x.data, [30, 7, 0], T, { t: 'mezzi', tx: (x.titolo || 'Scadenza') + ' · ' + nome, go })); });
    if (isTrattore(m)) compDi(m).forEach(c => {
      const st = stato(m, c.id); if (!okD(st.prossData) || st.prossData > fine || (st.restOre !== null && st.restOre <= 0)) return;
      out.push(...vociScadenza('mz:' + m.id + ':c:' + c.id, st.prossData, [7, 0], T, { t: 'mezzi', tx: c.nome + ' · ' + nome, go }));
    });
  });
  // magazzino: finisce con il consumo delle razioni (7 e 3 giorni prima), sotto la scorta minima. La chiave non ha la data della fine
  // (si sposta di un giorno quando cambia il consumo, e la funzione non rimanda la stessa chiave per 30 giorni) ma l'ultimo carico o
  // inventario: un prodotto ricomprato che sta di nuovo per finire avvisa di nuovo. Una voce sola per prodotto e per giorno (revisione)
  const ultimo = new Map();
  S.movimenti.forEach(m => { if ((m.tipo === 'Carico' || m.tipo === 'Inventario') && okD(m.data) && !(ultimo.get(m.prodottoId) >= m.data)) ultimo.set(m.prodottoId, m.data); });
  S.prodotti.forEach(p => {
    if (p.categoria === 'Effluente' || p.archiviato) return;
    const g = giac(p), min = N(p.scortaMin), go = { type: 'prodotto', id: p.id }, nome = p.nome || 'prodotto';
    const base = 'mg:' + p.id + ':' + (ultimo.get(p.id) || 'x') + ':';
    const v = previsione(p); let finisce = false;
    if (v && g > 0) {
      const F = addDays(T, Math.floor(v.giorni)), a7 = addDays(F, -7), a3 = addDays(F, -3);
      const voce = (a, d) => out.push({ k: base + a, t: 'magazzino', d, fino: F, quando: F, tx: nome + ' finisce', go });
      if (F <= fine) { finisce = true; if (a3 <= T) voce(3, T); else { voce(7, a7 < T ? T : a7); voce(3, a3); } }
    }
    if (!finisce && min > 0 && g <= min) out.push({ k: base + 'min', t: 'magazzino', d: T, fino: addDays(T, 7), tx: nome + ' sotto la scorta minima (' + nf(g, 1) + ' ' + (p.unita || '') + ')', go });
  });
  return out.sort((a, b) => a.d.localeCompare(b.d) || a.k.localeCompare(b.k)).slice(0, VOCI_MAX);
}

/** Voci dei Conti (solo titolare): fatture d'acquisto da pagare, 3 giorni prima e il giorno della scadenza; scadute nel riepilogo del lunedì. */
export function vociConti(T = today()) {
  const fine = addDays(T, GIORNI), out = [];
  (S.fatture || []).forEach(f => {
    if (f.tipo !== 'Acquisto' || !okD(f.scadenza) || f.scadenza > fine) return;
    const st = statoPagamento(f); if (!['da pagare', 'in parte', 'scaduta'].includes(st.stato) || !(st.residuo > 0.01)) return;
    const tx = 'Fattura ' + (f.numero || '') + ' di ' + (f.controparte || 'fornitore') + ', ' + nf(st.residuo, 2) + ' €';
    const go = { tab: 'conti', sub: 'fatture', f: 'cf_stato', v: 'nonpagate' };
    if (f.scadenza < T) out.push({ k: 'ft:' + f.id + ':scaduta', t: 'fatture', scaduta: true, d: T, fino: addDays(T, 60), quando: f.scadenza, tx, go });
    else out.push(...vociScadenza('ft:' + f.id, f.scadenza, [3, 0], T, { t: 'fatture', tx, go }));
  });
  return out.sort((a, b) => a.d.localeCompare(b.d) || a.k.localeCompare(b.k)).slice(0, VOCI_MAX);
}

const RIFAI_GIORNI = 3; // anche senza cambiamenti la coda si riscrive ogni 3 giorni: la funzione sa così quanto è vecchia
async function salvaCoda(col, voci) {
  const cur = (S[col] || []).find(x => x.id === ID_CODA);
  const uguali = cur && stabile(cur.voci || []) === stabile(voci);   // jsonb riordina le chiavi: confronto a chiavi ordinate
  if (uguali && cur.calcolato && cur.calcolato.slice(0, 10) > addDays(today(), -RIFAI_GIORNI)) return false;
  await store.put(col, ID_CODA, { tipo: 'avvisi', calcolato: new Date().toISOString(), voci });
  return true;
}

/** Ricalcola e salva la coda se serve. Solo con l'azienda collegata, dati pronti e permesso di scrivere. */
export async function aggiornaCoda() {
  const s = store.sync;
  if (!UI.loaded || !s.farm || store.soloLettura() || s.status === 'error') return false;
  let n = 0;
  if (await salvaCoda('config', vociTutti())) n++;
  if (s.perm && s.perm.role === 'titolare' && contiVisibili() && await salvaCoda('econfig', vociConti())) n++;
  return n > 0;
}

/* ---------------- apertura dalla notifica ---------------- */

// esegue lo stesso "go" dei pulsanti dell'app (gestore 'click' di app.js), così l'avviso apre la pagina giusta
export function apri(go) {
  if (!go || typeof go !== 'object') return;
  const fai = () => { const b = document.createElement('button'); b.hidden = true; b.dataset.act = 'go'; b.dataset.go = JSON.stringify(go); document.body.append(b); b.click(); b.remove(); };
  if (UI.loaded) fai(); else { let n = 0; const t = setInterval(() => { if (UI.loaded || ++n > 60) { clearInterval(t); if (UI.loaded) fai(); } }, 500); }
}

let avviato = false;
/** Dal boot di app.js, dopo initStore: coda ogni 2 minuti e dopo la sincronizzazione; apertura da una notifica. */
export function avviaAvvisi() {
  if (avviato) return; avviato = true;
  let t = null; const presto = () => { clearTimeout(t); t = setTimeout(() => aggiornaCoda().catch(e => console.warn('avvisi: coda', e)), 5000); };
  setTimeout(presto, 15000); setInterval(presto, 120000); store.onSync(presto);
  // notifica toccata con l'app chiusa: sw.js apre ./?avviso=<go>; con l'app aperta manda un messaggio
  try {
    const q = new URLSearchParams(location.search).get('avviso');
    if (q) { history.replaceState(null, '', location.pathname + location.hash); apri(JSON.parse(q)); }
  } catch (e) { }
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.ces === 'avviso') apri(e.data.go); });
  // app per telefono: notifica toccata (anche ad app chiusa) o arrivata con l'app aperta
  pushDisponibile().then(si => { if (si) pushAscolta(apri, (titolo, testo) => toast(titolo + ': ' + testo.split('\n')[0])); }).catch(() => { });
  // app: tornando dalle impostazioni del telefono (notifiche sbloccate o bloccate) la sezione si rilegge
  if (nativa) document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && PUSH.caricato && !PUSH.lavoro) { PUSH.caricato = false; bus.render(); } });
}

/* ---------------- 2. iscrizione del telefono ---------------- */

export const PUSH = { caricato: false, per: '', iscr: null, riga: null, errore: '', lavoro: false, nativo: false, permesso: '' };
// di chi è lo stato letto: cambiando utente o azienda, o quando il cloud diventa pronto, si rilegge (revisione)
const chiDi = () => [store.sync.user && store.sync.user.id, store.sync.farm && store.sync.farm.id, store.cloudReady()].join('|');
const supportato = () => nativa ? PUSH.nativo : typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
// app per telefono: il codice del telefono registrato l'ultima volta (con "fcm:" o "apns:" davanti)
const CODICE = 'ces.avvisi.codice';
const codiceSalvato = () => { try { return localStorage.getItem(CODICE) || ''; } catch (e) { return ''; } };
const salvaCodice = c => { try { if (c) localStorage.setItem(CODICE, c); else localStorage.removeItem(CODICE); } catch (e) { } };

/** Iscrizione di questo telefono: quella del browser (PushSubscription) o, nell'app, { endpoint: codice }. */
async function iscrizioneAttuale() {
  if (nativa) { const c = codiceSalvato(); return c && PUSH.permesso === 'granted' ? { endpoint: c } : null; }
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? await reg.pushManager.getSubscription() : null;
}
let rinnovato = false;
// app per telefono, una volta per apertura: il codice può cambiare (Firebase lo rinnova); se è cambiato si aggiorna la riga
async function rinnovaCodice() {
  if (rinnovato || !nativa || PUSH.permesso !== 'granted' || !codiceSalvato()) return;
  rinnovato = true;
  const vecchio = codiceSalvato(), nuovo = await pushRegistra(false);
  if (nuovo === vecchio) return;
  const { error } = await store.cloudClient().from('push_iscrizioni').update({ endpoint: nuovo }).eq('endpoint', vecchio).eq('user_id', store.sync.user.id);
  if (!error) salvaCodice(nuovo);
}
const ruolo = () => (store.sync.perm && store.sync.perm.role) || 'membro';
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const daB64 = s => { const t = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); return Uint8Array.from(t, c => c.charCodeAt(0)); };

async function chiamaFunzione(corpo, conAccesso) {
  const c = store.cloudConfig(); if (!c || !store.cloudReady()) throw new Error('Serve la sincronizzazione online: La mia azienda → Sincronizzazione.');
  const h = { 'content-type': 'application/json', apikey: c.key, authorization: 'Bearer ' + c.key };
  if (conAccesso) { const { data } = await store.cloudClient().auth.getSession(); const tok = data && data.session && data.session.access_token; if (!tok) throw new Error('Accedi all\'azienda.'); h.authorization = 'Bearer ' + tok; }
  const r = await fetch(c.url + '/functions/v1/avvisi', { method: 'POST', headers: h, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 404) throw new Error('La funzione "avvisi" non è ancora pubblicata su Supabase.');
  if (!r.ok) throw new Error(j.errore || 'La funzione degli avvisi non ha risposto (' + r.status + ').');
  return j;
}

// chiesta ogni volta che si attiva: se le chiavi su Supabase si rifanno, il telefono si reiscrive con quella nuova (revisione)
async function chiavePubblica() {
  const j = await chiamaFunzione({ chiave: true }, false);
  if (!j.pubblica) throw new Error('Gli avvisi non sono ancora pronti: manca la chiave su Supabase.');
  return j.pubblica;
}

/** Legge lo stato di questo telefono (permesso, iscrizione del browser, riga in push_iscrizioni) e ridisegna. */
export async function caricaStato() {
  PUSH.per = chiDi();
  if (nativa) { PUSH.nativo = await pushDisponibile().catch(() => false); PUSH.permesso = PUSH.nativo ? await pushPermesso() : ''; }
  if (!supportato() || !store.sync.farm || !store.sync.user || !store.cloudReady()) { PUSH.caricato = true; PUSH.iscr = null; PUSH.riga = null; bus.render(); return; }
  try {
    await rinnovaCodice().catch(e => console.warn('avvisi: codice del telefono', e));
    PUSH.iscr = await iscrizioneAttuale();
    PUSH.riga = null;
    if (PUSH.iscr) {
      const { data, error } = await store.cloudClient().from('push_iscrizioni').select('id, scelte, pausa_fino, dispositivo, ultimo_invio').eq('endpoint', PUSH.iscr.endpoint).eq('user_id', store.sync.user.id).maybeSingle();
      if (error) throw error; PUSH.riga = data || null;
    }
    PUSH.errore = '';
  } catch (e) { PUSH.errore = String(e.message || e); }
  PUSH.caricato = true; bus.render();
}

function nomeDispositivo() {
  const u = navigator.userAgent || '';
  const s = /Android/i.test(u) ? 'Telefono Android' : /iPhone|iPad/i.test(u) ? 'iPhone' : /Windows/i.test(u) ? 'Computer Windows' : /Mac/i.test(u) ? 'Mac' : 'Dispositivo';
  if (nativa) return s + ' (app)';
  return s + (/Edg\//.test(u) ? ' (Edge)' : /Firefox/i.test(u) ? ' (Firefox)' : /Chrome/i.test(u) ? ' (Chrome)' : /Safari/i.test(u) ? ' (Safari)' : '');
}

// app per telefono: permesso, codice del telefono e riga in push_iscrizioni (senza le chiavi della Web Push)
async function attivaNativo() {
  const endpoint = await pushRegistra(true);
  const { data: prima } = await store.cloudClient().from('push_iscrizioni').select('scelte').eq('endpoint', endpoint).eq('user_id', store.sync.user.id).maybeSingle();
  const riga = { user_id: store.sync.user.id, farm_id: store.sync.farm.id, endpoint, p256dh: null, auth: null, dispositivo: nomeDispositivo(), scelte: (prima && prima.scelte) || (PUSH.riga && PUSH.riga.scelte) || sceltePredefinite(ruolo()), errori: 0 };
  const { error } = await store.cloudClient().from('push_iscrizioni').upsert(riga, { onConflict: 'endpoint' });
  if (error) throw new Error(/row-level security|violates/i.test(error.message) ? 'Questo telefono riceve già gli avvisi di un altro account: spegnili da quell\'account e riprova.' : /check constraint|null value/i.test(error.message) ? 'Su Supabase manca l\'aggiornamento per gli avvisi dell\'app (supabase/aggiornamento-avvisi-app.sql).' : error.message);
  salvaCodice(endpoint);
}

async function attiva() {
  if (!supportato()) throw new Error('Questo browser non può ricevere avvisi.');
  if (nativa) return attivaNativo();
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) throw new Error('L\'app non è ancora pronta per lavorare senza rete: riapri la pagina e riprova.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Senza il permesso per le notifiche gli avvisi non possono arrivare.');
  const chiave = await chiavePubblica();
  let iscr = await reg.pushManager.getSubscription();
  // iscrizione fatta con un'altra chiave (chiavi rifatte su Supabase): si rifà
  if (iscr && iscr.options && iscr.options.applicationServerKey && b64(iscr.options.applicationServerKey) !== chiave) { await iscr.unsubscribe(); iscr = null; }
  if (!iscr) iscr = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: daB64(chiave) });
  const k = iscr.toJSON().keys || {};
  // le scelte già fatte su questo telefono restano (anche se lo stato in memoria non le aveva ancora lette)
  const { data: prima } = await store.cloudClient().from('push_iscrizioni').select('scelte').eq('endpoint', iscr.endpoint).eq('user_id', store.sync.user.id).maybeSingle();
  const riga = { user_id: store.sync.user.id, farm_id: store.sync.farm.id, endpoint: iscr.endpoint, p256dh: k.p256dh, auth: k.auth, dispositivo: nomeDispositivo(), scelte: (prima && prima.scelte) || (PUSH.riga && PUSH.riga.scelte) || sceltePredefinite(ruolo()), errori: 0 };
  const { error } = await store.cloudClient().from('push_iscrizioni').upsert(riga, { onConflict: 'endpoint' });
  if (error) throw new Error(/row-level security|violates/i.test(error.message) ? 'Questo browser riceve già gli avvisi di un altro account: spegnili da quell\'account e riprova.' : error.message);
}

async function aggiorna(campi) {
  const { error } = await store.cloudClient().from('push_iscrizioni').update(campi).eq('id', PUSH.riga.id);
  if (error) throw error;
}

/** All'uscita dall'account o dall'azienda (app.js, prima di signOut/leaveFarm): questo browser non riceve più gli avvisi di chi esce. */
export async function avvisiEsci() {
  try {
    if (nativa) {
      const c = codiceSalvato(); if (!c) return;
      salvaCodice('');
      try { if (store.cloudReady() && store.sync.user) await store.cloudClient().from('push_iscrizioni').delete().eq('endpoint', c).eq('user_id', store.sync.user.id); }
      finally { if (PUSH.nativo) await pushTogli(); }   // anche senza rete: il codice vecchio non vale più (revisione del 1/12/2026)
      return;
    }
    if (!supportato() || !store.cloudReady() || !store.sync.user) return;
    const reg = await navigator.serviceWorker.getRegistration(); const iscr = reg && await reg.pushManager.getSubscription(); if (!iscr) return;
    await store.cloudClient().from('push_iscrizioni').delete().eq('endpoint', iscr.endpoint).eq('user_id', store.sync.user.id);
    await iscr.unsubscribe().catch(() => { });
  } catch (e) { console.warn('avvisi: uscita', e); }
  finally { PUSH.caricato = false; PUSH.iscr = null; PUSH.riga = null; }
  PUSH.caricato = false; PUSH.iscr = null; PUSH.riga = null;
}

async function spegni() {
  const iscr = PUSH.iscr;
  if (PUSH.riga) { const { error } = await store.cloudClient().from('push_iscrizioni').delete().eq('id', PUSH.riga.id); if (error) throw error; }
  if (nativa) { salvaCodice(''); await pushTogli(); return; }
  if (iscr) await iscr.unsubscribe().catch(() => { });
}

/** Azioni av-* (gestori 'click' e 'change' di app.js). */
export async function avAct(a, b, d) {
  if (PUSH.lavoro) return; PUSH.lavoro = true; bus.render();
  try {
    if (a === 'av-attiva') { await attiva(); toast('Avvisi attivi su questo telefono'); }
    else if (a === 'av-spegni') { await spegni(); toast('Avvisi spenti su questo telefono'); }
    else if (a === 'av-scelta' && PUSH.riga) { const sc = Object.assign(sceltePredefinite(ruolo()), PUSH.riga.scelte || {}, { [d.k]: !!b.checked }); await aggiorna({ scelte: sc }); }
    else if (a === 'av-pausa' && PUSH.riga) { const p = PUSH.riga.pausa_fino && PUSH.riga.pausa_fino >= today() ? null : addDays(today(), 7); await aggiorna({ pausa_fino: p }); toast(p ? 'Avvisi in pausa fino al ' + p.split('-').reverse().join('/') : 'Pausa tolta'); }
    else if (a === 'av-prova' && PUSH.iscr) { await chiamaFunzione({ prova: true, farm: store.sync.farm.id, endpoint: PUSH.iscr.endpoint }, true); toast('Avviso di prova mandato: arriva fra pochi secondi'); }
  } finally { PUSH.lavoro = false; await caricaStato(); }
}

/* ---------------- sezione in La mia azienda ---------------- */

const sez = corpo => `<section class="card set" id="avvisi"><div class="set-h">${ic('bell')}<div><h2>Avvisi sul telefono</h2><p>Ogni mattina verso le 7 una notifica con le cose del giorno, anche ad app chiusa. Solo nei giorni in cui c'è qualcosa.</p></div></div>${corpo}</section>`;

export function avvisiSection() {
  const s = store.sync;
  if (!s.farm || !s.user) return sez(`<p class="muted small">Per gli avvisi serve l'azienda collegata online (Sincronizzazione, più sotto).</p>`);
  if (pc) return sez(`<p class="muted small">Gli avvisi arrivano sul telefono: attivali da qui aprendo l'app sul telefono. Il programma del PC non li riceve.</p>`);
  // app per telefono: prima si legge cosa sa fare (notifiche pronte, permesso), poi la sezione è quella di sempre
  if (nativa && (!PUSH.caricato || PUSH.per !== chiDi())) { PUSH.caricato = false; PUSH.per = chiDi(); caricaStato(); return sez(`<p class="muted small">Controllo…</p>`); }
  if (nativa && !PUSH.nativo) return sez(`<p class="muted small">In questa app le notifiche non sono ancora pronte (manca la configurazione delle notifiche di Android). Arrivano con una prossima versione dell'app.</p>`);
  if (nativa && PUSH.permesso === 'denied') return sez(`<p class="muted small">Le notifiche di Cecutti Hub sono bloccate. Sbloccale nelle impostazioni del telefono (App → Cecutti Hub → Notifiche), poi torna qui.</p>`);
  if (!supportato()) return sez(`<p class="muted small">Questo browser non può ricevere avvisi. Su iPhone: aggiungi il sito alla schermata Home (Condividi → Aggiungi a Home) e aprilo da lì.</p>`);
  if (!PUSH.caricato || PUSH.per !== chiDi()) { PUSH.caricato = false; PUSH.per = chiDi(); caricaStato(); return sez(`<p class="muted small">Controllo…</p>`); }
  const err = PUSH.errore ? `<p class="small" style="color:var(--bad)">${esc(PUSH.errore)}</p>` : '';
  const dis = PUSH.lavoro ? ' disabled' : '';
  if (!nativa && Notification.permission === 'denied') return sez(`${err}<p class="muted small">Le notifiche per questo sito sono bloccate. Sbloccale dalle impostazioni del browser (lucchetto accanto all'indirizzo → Notifiche → Consenti), poi torna qui.</p>`);
  if (!PUSH.riga) return sez(`${err}<div class="fld row-btns"><button class="btn primary" data-act="av-attiva"${dis}>${ic('bell')}Attiva su questo telefono</button></div>
    <p class="muted small">Ti chiede il permesso per le notifiche. Arrivano: ${tipiDi(ruolo()).map(t => esc(TIPI[t].nome.toLowerCase())).join(', ')}.${ruolo() === 'titolare' ? ' Le fatture solo a te, senza fornitori né importi sullo schermo bloccato.' : ''}</p>`);
  const sc = Object.assign(sceltePredefinite(ruolo()), PUSH.riga.scelte || {});
  const pausa = PUSH.riga.pausa_fino && PUSH.riga.pausa_fino >= today();
  const caselle = tipiDi(ruolo()).map(t => `<label class="chk"><input type="checkbox" data-act="av-scelta" data-k="${t}"${sc[t] !== false ? ' checked' : ''}${dis}><span>${esc(TIPI[t].nome)}</span></label>`).join('')
    + (ruolo() === 'titolare' ? `<label class="chk"><input type="checkbox" data-act="av-scelta" data-k="dettagli"${sc.dettagli ? ' checked' : ''}${dis}><span>Fatture con fornitore e importo nella notifica (si vedono anche a telefono bloccato)</span></label>` : '');
  return sez(`${err}<p class="small">Attivi su <b>${esc(PUSH.riga.dispositivo || 'questo telefono')}</b>${pausa ? ` · <b>in pausa fino al ${esc(PUSH.riga.pausa_fino.split('-').reverse().join('/'))}</b>` : ''}${PUSH.riga.ultimo_invio ? ' · ultimo avviso ' + new Date(PUSH.riga.ultimo_invio).toLocaleDateString('it-IT') : ''}</p>
    <div style="display:grid;gap:8px;margin:10px 0">${caselle}</div>
    <div class="fld row-btns"><button class="btn sm" data-act="av-prova"${dis}>${ic('send')}Prova un avviso</button><button class="btn sm ghost" data-act="av-pausa"${dis}>${ic(pausa ? 'play' : 'pause')}${pausa ? 'Togli la pausa' : 'Pausa per una settimana'}</button><button class="btn sm ghost danger" data-act="av-spegni"${dis}>${ic('bell-off')}Spegni su questo telefono</button></div>
    <p class="muted small">${nativa ? 'Se non arrivano: controlla che le notifiche di Cecutti Hub siano accese nelle impostazioni del telefono.' : 'Se non arrivano: togli il risparmio della batteria per Chrome nelle impostazioni di Android.'}</p>`);
}
