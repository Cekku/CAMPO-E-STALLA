// Campo e Stalla — invio Web Push senza librerie (solo Web Crypto: va in Deno, in Node 22 e nei browser).
// Cifratura del messaggio "aes128gcm" (RFC 8291 + RFC 8188) e firma del server VAPID (RFC 8292, ES256).
// Scritta a mano per non aggiungere una libreria esterna alla funzione (regola del progetto sulle librerie, CLAUDE.md → Sicurezza).
// Le chiavi VAPID stanno SOLO nei segreti di Supabase (VAPID_PUBBLICA, VAPID_PRIVATA): mai nel repository.

const enc = new TextEncoder();
const cs = () => globalThis.crypto.subtle;

export const b64u = buf => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const daB64u = s => { const t = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)); const a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return a; };
const unisci = (...parti) => { const n = parti.reduce((t, p) => t + p.length, 0), o = new Uint8Array(n); let i = 0; for (const p of parti) { o.set(p, i); i += p.length; } return o; };

async function hmac(chiave, dati) {
  const k = await cs().importKey('raw', chiave, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await cs().sign('HMAC', k, dati));
}
// HKDF con un solo blocco (lunghezze fino a 32 byte): estrai = HMAC(sale, ikm), espandi = HMAC(prk, info || 0x01)
const hkdf = async (sale, ikm, info, lung) => (await hmac(await hmac(sale, ikm), unisci(info, new Uint8Array([1])))).slice(0, lung);

/** Coppia di chiavi VAPID nuova (P-256): { pubblica, privata } in base64url (pubblica = 65 byte non compressi, privata = 32 byte). */
export async function nuoveChiavi() {
  const kp = await cs().generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = new Uint8Array(await cs().exportKey('raw', kp.publicKey));
  const jwk = await cs().exportKey('jwk', kp.privateKey);
  return { pubblica: b64u(pub), privata: jwk.d };
}

async function chiaveFirma(pubblica, privata) {
  const p = daB64u(pubblica);
  if (p.length !== 65 || p[0] !== 4) throw new Error('chiave VAPID pubblica non valida');
  return cs().importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64u(p.slice(1, 33)), y: b64u(p.slice(33, 65)), d: privata, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
}

/** Intestazione Authorization VAPID per l'indirizzo del servizio push. soggetto = "mailto:…" o "https://…". */
export async function vapid(endpoint, { pubblica, privata, soggetto }, ora = Math.floor(Date.now() / 1000)) {
  const aud = new URL(endpoint).origin;
  const testa = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const corpo = b64u(enc.encode(JSON.stringify({ aud, exp: ora + 12 * 3600, sub: soggetto })));
  const firma = await cs().sign({ name: 'ECDSA', hash: 'SHA-256' }, await chiaveFirma(pubblica, privata), enc.encode(testa + '.' + corpo));
  return 'vapid t=' + testa + '.' + corpo + '.' + b64u(firma) + ', k=' + pubblica;
}

/**
 * Cifra il messaggio per un'iscrizione (p256dh e auth in base64url, come li dà PushSubscription.toJSON()).
 * Restituisce il corpo della richiesta (Uint8Array): sale(16) | rs(4) | idlen(1) | chiave del server(65) | testo cifrato.
 * `prova` (solo per le prove): { sale, server: CryptoKeyPair } fissi.
 */
export async function cifra(testo, { p256dh, auth }, prova = null) {
  const ua = daB64u(p256dh), segreto = daB64u(auth);
  if (ua.length !== 65 || segreto.length !== 16) throw new Error('iscrizione non valida');
  const server = prova && prova.server ? prova.server : await cs().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await cs().exportKey('raw', server.publicKey));
  const uaKey = await cs().importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await cs().deriveBits({ name: 'ECDH', public: uaKey }, server.privateKey, 256));
  const ikm = await hkdf(segreto, ecdh, unisci(enc.encode('WebPush: info\0'), ua, asPub), 32);
  const sale = prova && prova.sale ? prova.sale : globalThis.crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(sale, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sale, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const dati = unisci(typeof testo === 'string' ? enc.encode(testo) : testo, new Uint8Array([2])); // 0x02 = ultimo blocco, senza riempimento
  const rs = 4096;
  if (dati.length + 16 > rs) throw new Error('messaggio troppo lungo');
  const k = await cs().importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const cifrato = new Uint8Array(await cs().encrypt({ name: 'AES-GCM', iv: nonce }, k, dati));
  const testa = new Uint8Array(21); testa.set(sale, 0); new DataView(testa.buffer).setUint32(16, rs); testa[20] = asPub.length;
  return unisci(testa, asPub, cifrato);
}

// servizi delle notifiche dei browser: solo questi (un indirizzo qualsiasi farebbe fare alla funzione richieste dove vuole chi si iscrive)
export const SERVIZI = /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)\//;
export const servizioAmmesso = endpoint => SERVIZI.test(String(endpoint || ''));

/** Manda un messaggio (oggetto o testo). Restituisce { ok, stato, via } — via = true se l'iscrizione non vale più (404/410): va tolta. */
export async function manda(iscr, messaggio, chiavi, { ttl = 86400, urgenza = 'normal' } = {}) {
  if (!servizioAmmesso(iscr.endpoint)) return { ok: false, stato: 0, via: true, testo: 'servizio delle notifiche non ammesso' };
  const corpo = await cifra(typeof messaggio === 'string' ? messaggio : JSON.stringify(messaggio), iscr);
  const r = await fetch(iscr.endpoint, {
    method: 'POST',
    headers: { authorization: await vapid(iscr.endpoint, chiavi), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(ttl), urgency: urgenza },
    body: corpo,
    signal: AbortSignal.timeout(10000),   // un servizio lento non ferma il giro degli altri telefoni
  });
  return { ok: r.status >= 200 && r.status < 300, stato: r.status, via: r.status === 404 || r.status === 410, testo: r.ok ? '' : (await r.text().catch(() => '')).slice(0, 200) };
}
