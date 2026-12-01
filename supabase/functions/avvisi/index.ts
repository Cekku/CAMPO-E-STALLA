// Cecutti Hub — avvisi sul telefono anche ad app chiusa (funzione Supabase "avvisi", passo 10 del piano 10/10).
//
// L'app calcola la coda dei prossimi avvisi e la salva in records (config/avvisi-coda per tutti, econfig/avvisi-coda con le fatture,
// riservata). Ogni mattina pg_cron (supabase/aggiornamento-avvisi.sql) chiama questa funzione con il segreto AVVISI_SEGRETO:
//  1. legge le iscrizioni dei telefoni (tabella push_iscrizioni) e, per ogni azienda, i membri, le due code e gli avvisi già mandati;
//  2. per ogni telefono tiene le voci di oggi dei tipi scelti e permessi al ruolo (le fatture SOLO al titolare: la coda dei Conti
//     non si legge nemmeno per gli altri), toglie quelle già mandate negli ultimi 30 giorni, fa UNA notifica e la manda con Web Push;
//  3. segna le voci mandate (avvisi_inviati), toglie le iscrizioni che non valgono più e quelle di chi non è più nell'azienda.
// Dall'app: { chiave: true } → la chiave VAPID pubblica (è pubblica per natura); { prova: true, farm, endpoint } con l'accesso →
// un avviso di prova solo a quel telefono dell'utente.
// Segreti (Edge Functions → Secrets, mai nel repository): VAPID_PUBBLICA, VAPID_PRIVATA, VAPID_SOGGETTO (indirizzo del sito), AVVISI_SEGRETO.
// App per telefono (1.88.0): i telefoni con l'app hanno endpoint "fcm:<codice>" (Android, Firebase) o "apns:<codice>" (iPhone) e si
// mandano con _shared/pushnativa.js. Segreti: FCM_SERVIZIO (JSON del service account di Firebase), APNS_CHIAVE (testo del file .p8),
// APNS_ID_CHIAVE, APNS_TEAM, APNS_BUNDLE (it.cecutti.campoestalla), APNS_SVILUPPO=1 solo per le prove da Xcode.
import { daMandare, componi, piuGiorni, GIORNI_RIPETI } from '../_shared/avvisi.js';
import { manda, servizioAmmesso } from '../_shared/webpush.js';
import { mandaNativa, codiceAmmesso, tipoDi, leggiServizio } from '../_shared/pushnativa.js';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const URL_SB = Deno.env.get('SUPABASE_URL') || '';
const SERVIZIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const ANON = Deno.env.get('SUPABASE_ANON_KEY') || '';
const CHIAVI = { pubblica: Deno.env.get('VAPID_PUBBLICA') || '', privata: Deno.env.get('VAPID_PRIVATA') || '', soggetto: Deno.env.get('VAPID_SOGGETTO') || 'https://cekku.github.io/CAMPO-E-STALLA/' };
const NATIVA = {
  fcm: leggiServizio(Deno.env.get('FCM_SERVIZIO') || ''),
  apns: { chiave: Deno.env.get('APNS_CHIAVE') || '', idChiave: Deno.env.get('APNS_ID_CHIAVE') || '', team: Deno.env.get('APNS_TEAM') || '', bundle: Deno.env.get('APNS_BUNDLE') || 'it.cecutti.campoestalla', sviluppo: Deno.env.get('APNS_SVILUPPO') === '1' },
};
const ERRORI_MAX = 5, VECCHIA = 7;

type Iscr = { id: string; user_id: string; farm_id: string; endpoint: string; p256dh: string | null; auth: string | null; scelte: Record<string, boolean> | null; pausa_fino: string | null; errori: number | null };
type Coda = { calcolato?: string; voci?: unknown[] };

const oggi = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date());
const q = encodeURIComponent;

async function db(percorso: string, init: RequestInit = {}) {
  const r = await fetch(`${URL_SB}/rest/v1/${percorso}`, { ...init, headers: { apikey: SERVIZIO, authorization: `Bearer ${SERVIZIO}`, 'content-type': 'application/json', ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`database ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.status === 204 || init.method === 'POST' || init.method === 'PATCH' || init.method === 'DELETE' ? null : r.json();
}
// segnate subito dopo ogni invio riuscito: se il giro si ferma a metà, il giorno dopo non si rimandano
const segna = (righe: unknown[]) => righe.length ? db('avvisi_inviati?on_conflict=farm_id,user_id,chiave,giorno', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify(righe) }) : null;
// confronto del segreto a tempo costante
function uguali(a: string, b: string) { if (!a || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
const togli = (id: string) => db(`push_iscrizioni?id=eq.${q(id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
const cambia = (id: string, campi: Record<string, unknown>) => db(`push_iscrizioni?id=eq.${q(id)}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(campi) });

async function invia(i: Iscr, msg: Record<string, unknown>) {
  // app per telefono: Firebase o Apple; browser: Web Push
  const r = tipoDi(i.endpoint) === 'web' ? await manda(i, msg, CHIAVI) : await mandaNativa(i.endpoint, msg, NATIVA);
  if (r.ok) await cambia(i.id, { ultimo_invio: new Date().toISOString(), errori: 0 });
  else if (r.stato === 0 && !r.via) { /* mancano le chiavi di Firebase o Apple su Supabase: l'iscrizione resta com'è (revisione del 1/12/2026) */ }
  else if (r.via || (i.errori || 0) + 1 >= ERRORI_MAX) await togli(i.id);
  else await cambia(i.id, { errori: (i.errori || 0) + 1 });
  return r;
}

/** Giro del mattino: tutte le aziende con almeno un telefono iscritto. */
async function giro() {
  const T = oggi(), da = piuGiorni(T, -GIORNI_RIPETI);
  const tutte: Iscr[] = await db('push_iscrizioni?select=id,user_id,farm_id,endpoint,p256dh,auth,scelte,pausa_fino,errori') || [];
  const esito = { telefoni: tutte.length, mandati: 0, vuoti: 0, errori: 0, tolti: 0 };
  const perAzienda = new Map<string, Iscr[]>();
  tutte.forEach(i => { if (!perAzienda.has(i.farm_id)) perAzienda.set(i.farm_id, []); perAzienda.get(i.farm_id)!.push(i); });
  for (const [farm, iscr] of perAzienda) {
    try {
      const membri: { user_id: string; role: string }[] = await db(`farm_members?farm_id=eq.${q(farm)}&select=user_id,role`) || [];
      const ruoli = new Map(membri.map(m => [m.user_id, m.role]));
      const righe: { col: string; data: Coda }[] = await db(`records?farm_id=eq.${q(farm)}&col=in.(config,econfig)&id=eq.avvisi-coda&deleted=eq.false&select=col,data`) || [];
      const tutti = righe.find(r => r.col === 'config')?.data || {}, conti = righe.find(r => r.col === 'econfig')?.data || {};
      const giaMandati: { user_id: string; chiave: string }[] = await db(`avvisi_inviati?farm_id=eq.${q(farm)}&giorno=gte.${da}&select=user_id,chiave`) || [];
      for (const i of iscr) {
        const ruolo = ruoli.get(i.user_id);
        if (!ruolo) { await togli(i.id); esito.tolti++; continue; }           // non è più nell'azienda
        if (i.pausa_fino && i.pausa_fino >= T) continue;
        const inviati = new Set(giaMandati.filter(x => x.user_id === i.user_id).map(x => x.chiave));
        // la coda dei Conti si passa solo per il titolare (daMandare la guarda comunque solo con ruolo titolare)
        const voci = daMandare({ coda: { tutti: tutti.voci || [], conti: ruolo === 'titolare' ? (conti.voci || []) : [] }, ruolo, scelte: i.scelte || {}, oggi: T, inviati });
        const msg = componi(voci, { oggi: T, dettagli: !!(i.scelte && i.scelte.dettagli) });
        if (!msg) { esito.vuoti++; continue; }
        // la coda più vecchia fra quelle usate (quella dei Conti solo per il titolare)
        const cal = [tutti.calcolato, ruolo === 'titolare' && (conti.voci || []).length ? conti.calcolato : null].filter(Boolean).map(x => String(x).slice(0, 10)).sort()[0] || '';
        if (cal && cal < piuGiorni(T, -VECCHIA)) msg.testo += '\n(Elenco del ' + cal.split('-').reverse().join('/') + ': apri l\'app per aggiornarlo)';
        try {
          const r = await invia(i, { titolo: msg.titolo, testo: msg.testo, go: msg.go, tag: msg.tag });
          if (r.ok) { esito.mandati++; await segna(msg.chiavi.map((k: string) => ({ farm_id: farm, user_id: i.user_id, chiave: k, giorno: T }))); }
          else { esito.errori++; if (r.via) esito.tolti++; console.warn('avvisi: invio non riuscito', r.stato, r.testo); }
        } catch (e) { esito.errori++; console.warn('avvisi: invio', String((e as Error).message || e)); }
      }
    } catch (e) { esito.errori++; console.warn('avvisi: azienda', farm, String((e as Error).message || e)); }
  }
  await db(`avvisi_inviati?giorno=lt.${piuGiorni(T, -90)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }).catch(() => null);
  console.log('avvisi', T, JSON.stringify(esito));
  return esito;
}

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
function dopo(p: Promise<unknown>) {
  const q2 = p.catch(e => console.error('avvisi:', e));
  if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime) EdgeRuntime.waitUntil(q2);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ errore: 'Metodo non ammesso' }, 405);
  let corpo: { chiave?: boolean; prova?: boolean; farm?: string; endpoint?: string } = {};
  try { corpo = await req.json(); } catch (_) { /* corpo vuoto */ }
  try {
    // giro del mattino: lo chiama pg_cron con il segreto
    const segreto = Deno.env.get('AVVISI_SEGRETO');
    if (segreto && uguali(req.headers.get('x-avvisi-segreto') || '', segreto)) { dopo(giro()); return json({ avviato: true }, 202); }
    // chiave pubblica per iscrivere il telefono
    if (corpo.chiave) return CHIAVI.pubblica ? json({ pubblica: CHIAVI.pubblica }) : json({ errore: 'Gli avvisi non sono ancora pronti: manca la chiave su Supabase.' }, 503);
    // avviso di prova: solo all'utente che chiede, solo al telefono indicato
    if (corpo.prova) {
      const auth = req.headers.get('authorization') || '';
      const farm = String(corpo.farm || ''), endpoint = String(corpo.endpoint || '');
      const tipo = tipoDi(endpoint);
      if (tipo === 'web' && (!CHIAVI.pubblica || !CHIAVI.privata)) return json({ errore: 'Gli avvisi non sono ancora pronti: mancano le chiavi su Supabase.' }, 503);
      if (tipo === 'fcm' && !NATIVA.fcm) return json({ errore: 'Gli avvisi dell\'app Android non sono ancora pronti: manca FCM_SERVIZIO su Supabase.' }, 503);
      if (tipo === 'apns' && !NATIVA.apns.chiave) return json({ errore: 'Gli avvisi dell\'app iPhone non sono ancora pronti: mancano le chiavi di Apple su Supabase.' }, 503);
      if (!/^Bearer .{20,}/.test(auth) || !/^[0-9a-f-]{36}$/i.test(farm) || !(tipo === 'web' ? servizioAmmesso(endpoint) : codiceAmmesso(endpoint))) return json({ errore: 'Accedi all\'azienda per provare gli avvisi' }, 401);
      const u = await fetch(`${URL_SB}/auth/v1/user`, { headers: { apikey: ANON, authorization: auth } });
      const utente = u.ok ? await u.json() : null;
      if (!utente || !utente.id) return json({ errore: 'Accesso scaduto: rientra e riprova' }, 401);
      const righe: Iscr[] = await db(`push_iscrizioni?user_id=eq.${q(utente.id)}&farm_id=eq.${q(farm)}&endpoint=eq.${q(endpoint)}&select=id,user_id,farm_id,endpoint,p256dh,auth,scelte,pausa_fino,errori`) || [];
      if (!righe.length) return json({ errore: 'Questo telefono non è iscritto agli avvisi' }, 409);
      const r = await invia(righe[0], { titolo: 'Cecutti Hub', testo: 'Gli avvisi funzionano su questo telefono.', go: { tab: 'impostazioni' }, tag: 'ces-prova' });
      return r.ok ? json({ mandato: true }) : json({ errore: 'Il servizio delle notifiche ha risposto ' + r.stato + (r.via ? ': iscrizione tolta, riattiva gli avvisi' : '') }, 502);
    }
    return json({ errore: 'Richiesta non valida' }, 400);
  } catch (e) {
    return json({ errore: String((e as Error).message || e) }, 500);
  }
});
