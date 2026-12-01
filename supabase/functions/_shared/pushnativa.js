// Notifiche native dell'app per telefono (1.88.0), senza librerie: solo Web Crypto e fetch (Deno nella funzione "avvisi", Node nelle prove).
//  - Android: Firebase Cloud Messaging, API HTTP v1. Accesso con il "service account" del progetto Firebase (segreto FCM_SERVIZIO, il file
//    JSON scaricato da Firebase): JWT firmato RS256 → token di Google (1 ora) → POST a fcm.googleapis.com/v1/projects/<id>/messages:send.
//  - iPhone: Apple Push Notification service. Chiave .p8 dell'account Apple (APNS_CHIAVE, APNS_ID_CHIAVE, APNS_TEAM): JWT ES256
//    (valido fino a 1 ora) → POST a api.push.apple.com/3/device/<codice> con l'argomento = bundle dell'app (APNS_BUNDLE).
// Il codice del telefono sta in push_iscrizioni.endpoint come "fcm:<codice>" o "apns:<codice>" (js/avvisi.js, attivaNativo).
// Il messaggio è lo stesso della Web Push: { titolo, testo, go, tag } (componi in _shared/avvisi.js).

const cs = () => globalThis.crypto.subtle;
const enc = s => new TextEncoder().encode(s);
const b64url = b => { let s = ''; const u = b instanceof Uint8Array ? b : new Uint8Array(b); for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const jsonB64 = o => b64url(enc(JSON.stringify(o)));

/** Codici ammessi: Firebase (lettere, cifre, : - _ .) e Apple (64-200 cifre esadecimali). Come il controllo in aggiornamento-avvisi-app.sql. */
export const CODICE = /^(fcm:[A-Za-z0-9_:.-]{20,400}|apns:[0-9a-fA-F]{64,200})$/;
export const tipoDi = endpoint => /^fcm:/.test(endpoint || '') ? 'fcm' : /^apns:/.test(endpoint || '') ? 'apns' : 'web';
export const codiceAmmesso = endpoint => CODICE.test(String(endpoint || ''));

/** Da PEM (-----BEGIN PRIVATE KEY----- …) ai byte PKCS#8. Accetta anche "\n" scritti come testo (segreti incollati su una riga). */
export function pemDer(pem) {
  const t = String(pem || '').replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  if (!t) throw new Error('chiave mancante');
  return Uint8Array.from(atob(t), c => c.charCodeAt(0));
}

/* ---------------- Android: Firebase ---------------- */

/** JWT per chiedere il token di Google (scope firebase.messaging). `ora` in secondi, per le prove. */
export async function jwtGoogle(servizio, ora = Math.floor(Date.now() / 1000)) {
  const testa = jsonB64({ alg: 'RS256', typ: 'JWT' });
  const corpo = jsonB64({ iss: servizio.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: ora, exp: ora + 3600 });
  const k = await cs().importKey('pkcs8', pemDer(servizio.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const firma = await cs().sign('RSASSA-PKCS1-v1_5', k, enc(testa + '.' + corpo));
  return testa + '.' + corpo + '.' + b64url(firma);
}

/** Legge il segreto FCM_SERVIZIO (il JSON del service account, così com'è o in base64). null se manca. */
export function leggiServizio(testo) {
  if (!testo) return null;
  let o; try { o = JSON.parse(testo); } catch (_) { try { o = JSON.parse(atob(testo)); } catch (_) { return null; } }
  return o && o.client_email && o.private_key && o.project_id ? o : null;
}

let tokenGoogle = { valore: '', fino: 0, chi: '' };
async function accessoGoogle(servizio, f = fetch) {
  const ora = Math.floor(Date.now() / 1000);
  if (tokenGoogle.valore && tokenGoogle.chi === servizio.client_email && tokenGoogle.fino > ora + 60) return tokenGoogle.valore;
  const r = await f('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + await jwtGoogle(servizio, ora), signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('accesso a Firebase non riuscito (' + r.status + ')');
  tokenGoogle = { valore: j.access_token, fino: ora + (j.expires_in || 3600), chi: servizio.client_email };
  return j.access_token;
}

/** Corpo del messaggio per Firebase. I dati (data) devono essere tutti testi: go va in JSON. */
export function messaggioFcm(codice, m) {
  return { message: {
    token: codice,
    notification: { title: m.titolo || 'Cecutti Hub', body: m.testo || '' },
    data: { go: m.go ? JSON.stringify(m.go) : '', tag: String(m.tag || '') },
    android: { priority: 'high', ttl: '86400s', notification: { channel_id: 'avvisi', tag: String(m.tag || 'ces'), icon: 'ic_avviso' } },
  } };
}

/** Errore di Firebase → il codice non vale più (app tolta o dati cancellati): l'iscrizione va tolta. */
export function fcmVia(stato, testo) {
  return stato === 404 || (stato === 400 && /registration token|INVALID_ARGUMENT.*token|not a valid FCM/i.test(testo || '')) || /UNREGISTERED/.test(testo || '');
}

export async function mandaFcm(codice, m, servizio, f = fetch) {
  if (!servizio) return { ok: false, stato: 0, via: false, testo: 'manca FCM_SERVIZIO su Supabase' };
  const tok = await accessoGoogle(servizio, f);
  const r = await f(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(servizio.project_id)}/messages:send`, { method: 'POST', headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: JSON.stringify(messaggioFcm(codice, m)), signal: AbortSignal.timeout(10000) });
  const testo = r.ok ? '' : (await r.text().catch(() => '')).slice(0, 300);
  return { ok: r.ok, stato: r.status, via: !r.ok && fcmVia(r.status, testo), testo: testo.slice(0, 200) };
}

/* ---------------- iPhone: Apple ---------------- */

/** JWT per Apple (ES256, firma r||s di 64 byte come vuole il formato JWT: è quello che dà Web Crypto). */
export async function jwtApple(ch, ora = Math.floor(Date.now() / 1000)) {
  const testa = jsonB64({ alg: 'ES256', kid: ch.idChiave });
  const corpo = jsonB64({ iss: ch.team, iat: ora });
  const k = await cs().importKey('pkcs8', pemDer(ch.chiave), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const firma = await cs().sign({ name: 'ECDSA', hash: 'SHA-256' }, k, enc(testa + '.' + corpo));
  return testa + '.' + corpo + '.' + b64url(firma);
}
let tokenApple = { valore: '', da: 0, chi: '' };
async function accessoApple(ch) {
  // Apple vuole lo stesso token per almeno 20 minuti e non più vecchio di 1 ora
  const ora = Math.floor(Date.now() / 1000), chi = ch.team + ch.idChiave;
  if (tokenApple.valore && tokenApple.chi === chi && ora - tokenApple.da < 40 * 60) return tokenApple.valore;
  tokenApple = { valore: await jwtApple(ch, ora), da: ora, chi };
  return tokenApple.valore;
}

export function messaggioApns(m) {
  return { aps: { alert: { title: m.titolo || 'Cecutti Hub', body: m.testo || '' }, sound: 'default' }, go: m.go || null, tag: String(m.tag || '') };
}
/** Errore di Apple → il codice non vale più. */
export function apnsVia(stato, testo) {
  return stato === 410 || (stato === 400 && /BadDeviceToken|DeviceTokenNotForTopic/.test(testo || ''));
}

export async function mandaApns(codice, m, ch, f = fetch) {
  if (!ch || !ch.chiave || !ch.idChiave || !ch.team || !ch.bundle) return { ok: false, stato: 0, via: false, testo: 'mancano le chiavi di Apple (APNS_*) su Supabase' };
  const host = ch.sviluppo ? 'api.sandbox.push.apple.com' : 'api.push.apple.com';
  // apns-collapse-id al massimo 64 byte: una notifica nuova dello stesso giorno sostituisce la vecchia
  const r = await f(`https://${host}/3/device/${codice}`, { method: 'POST', headers: { authorization: 'bearer ' + await accessoApple(ch), 'apns-topic': ch.bundle, 'apns-push-type': 'alert', 'apns-priority': '10', 'apns-expiration': String(Math.floor(Date.now() / 1000) + 86400), 'apns-collapse-id': String(m.tag || 'ces').slice(0, 64), 'content-type': 'application/json' }, body: JSON.stringify(messaggioApns(m)), signal: AbortSignal.timeout(10000) });
  const testo = r.ok ? '' : (await r.text().catch(() => '')).slice(0, 200);
  return { ok: r.ok, stato: r.status, via: !r.ok && apnsVia(r.status, testo), testo };
}

/** Manda all'app: sceglie Firebase o Apple dal codice. `conf` = { fcm: servizio, apns: { chiave, idChiave, team, bundle, sviluppo } }. */
export async function mandaNativa(endpoint, m, conf, f = fetch) {
  if (!codiceAmmesso(endpoint)) return { ok: false, stato: 0, via: true, testo: 'codice del telefono non valido' };
  const codice = endpoint.slice(endpoint.indexOf(':') + 1);
  return tipoDi(endpoint) === 'fcm' ? mandaFcm(codice, m, conf.fcm, f) : mandaApns(codice, m, conf.apns, f);
}

/** Per le prove: dimentica i token tenuti in memoria. */
export function azzera() { tokenGoogle = { valore: '', fino: 0, chi: '' }; tokenApple = { valore: '', da: 0, chi: '' }; }
