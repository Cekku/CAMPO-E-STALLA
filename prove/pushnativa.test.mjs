// Prove delle notifiche native dell'app per telefono (supabase/functions/_shared/pushnativa.js, 1.88.0) con chiavi INVENTATE create qui:
//  - firme dei JWT (Firebase RS256, Apple ES256) controllate con node:crypto (strada diversa da Web Crypto del codice);
//  - messaggi per Firebase e Apple, codici ammessi, errori che tolgono l'iscrizione;
//  - invio con un fetch finto: indirizzi, intestazioni, token di Google tenuto in memoria;
//  - stesso controllo dei codici nel codice e in supabase/aggiornamento-avvisi-app.sql.
// Nessun servizio vero: Firebase e Apple veri non sono provati qui.
// Uso: npm test   oppure   node --import ./prove/avvio.mjs prove/pushnativa.test.mjs  (PROVE_TUTTE=1 per vedere anche quelle che passano)
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
import nodeCrypto from 'node:crypto';
import { readFileSync } from 'node:fs';
const N = await import(new URL('../supabase/functions/_shared/pushnativa.js', import.meta.url).href);

const FCM = 'fcm:' + 'dAbC123_-:xyz'.repeat(12);           // codice finto di Firebase (156 caratteri)
const APNS = 'apns:' + 'a1b2c3d4'.repeat(8);                // 64 cifre esadecimali
const parti = jwt => jwt.split('.');
const da64 = s => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const json64 = s => JSON.parse(da64(s).toString('utf8'));

/* ---------------- codici ---------------- */
sezione('codici');
t('codice Firebase ammesso', N.codiceAmmesso(FCM) && N.tipoDi(FCM) === 'fcm');
t('codice Apple ammesso', N.codiceAmmesso(APNS) && N.tipoDi(APNS) === 'apns');
t('indirizzo web = tipo web', N.tipoDi('https://fcm.googleapis.com/fcm/send/x') === 'web' && !N.codiceAmmesso('https://fcm.googleapis.com/fcm/send/x'));
t('codice Apple non esadecimale rifiutato', !N.codiceAmmesso('apns:' + 'zz'.repeat(40)));
t('codice Apple corto rifiutato', !N.codiceAmmesso('apns:abcd'));
t('codice Firebase con / rifiutato (niente percorsi nell\'indirizzo)', !N.codiceAmmesso('fcm:' + 'a'.repeat(30) + '/../x'));
t('codice Firebase troppo lungo rifiutato', !N.codiceAmmesso('fcm:' + 'a'.repeat(401)));
t('vuoto rifiutato', !N.codiceAmmesso('') && !N.codiceAmmesso(null));
// stesso controllo nel database
const sql = readFileSync(new URL('../supabase/aggiornamento-avvisi-app.sql', import.meta.url), 'utf8');
t('SQL: stesso formato del codice Firebase', sql.includes("'^fcm:[A-Za-z0-9_:.-]{20,400}$'") && N.CODICE.source.includes('fcm:[A-Za-z0-9_:.-]{20,400}'));
t('SQL: stesso formato del codice Apple', sql.includes("'^apns:[0-9a-fA-F]{64,200}$'") && N.CODICE.source.includes('apns:[0-9a-fA-F]{64,200}'));

/* ---------------- chiavi ---------------- */
sezione('chiavi');
const rsa = nodeCrypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const servizio = { client_email: 'prova@progetto-finto.iam.gserviceaccount.com', project_id: 'progetto-finto', private_key: rsa.privateKey.export({ type: 'pkcs8', format: 'pem' }) };
t('servizio letto dal JSON', N.leggiServizio(JSON.stringify(servizio))?.project_id === 'progetto-finto');
t('servizio letto dal JSON in base64', N.leggiServizio(Buffer.from(JSON.stringify(servizio)).toString('base64'))?.client_email === servizio.client_email);
t('servizio senza chiave = null', N.leggiServizio(JSON.stringify({ client_email: 'x', project_id: 'y' })) === null && N.leggiServizio('') === null && N.leggiServizio('{rotto') === null);
// chiave incollata su una riga con "\n" scritti come testo
t('PEM con \\n come testo', N.pemDer(servizio.private_key.replace(/\n/g, '\\n')).length === N.pemDer(servizio.private_key).length);

/* ---------------- JWT ---------------- */
sezione('jwt');
{
  const ora = 1764567890, jwt = await N.jwtGoogle(servizio, ora), [a, b, c] = parti(jwt);
  const testa = json64(a), corpo = json64(b);
  t('Google: testa RS256', testa.alg === 'RS256' && testa.typ === 'JWT');
  t('Google: emittente, scope, destinatario', corpo.iss === servizio.client_email && corpo.scope === 'https://www.googleapis.com/auth/firebase.messaging' && corpo.aud === 'https://oauth2.googleapis.com/token');
  t('Google: valido un\'ora', corpo.iat === ora && corpo.exp === ora + 3600);
  t('Google: firma valida per node:crypto', nodeCrypto.verify('RSA-SHA256', Buffer.from(a + '.' + b), rsa.publicKey, da64(c)));
  t('Google: firma con un\'altra chiave non vale', !nodeCrypto.verify('RSA-SHA256', Buffer.from(a + '.' + b), nodeCrypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey, da64(c)));
}
const ec = nodeCrypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const apple = { chiave: ec.privateKey.export({ type: 'pkcs8', format: 'pem' }), idChiave: 'ABC123DEFG', team: 'TEAM123456', bundle: 'it.cecutti.campoestalla' };
{
  const ora = 1764567890, jwt = await N.jwtApple(apple, ora), [a, b, c] = parti(jwt);
  t('Apple: testa ES256 con kid', json64(a).alg === 'ES256' && json64(a).kid === 'ABC123DEFG');
  t('Apple: team e ora', json64(b).iss === 'TEAM123456' && json64(b).iat === ora);
  t('Apple: firma di 64 byte valida per node:crypto', da64(c).length === 64 && nodeCrypto.verify('sha256', Buffer.from(a + '.' + b), { key: ec.publicKey, dsaEncoding: 'ieee-p1363' }, da64(c)));
}

/* ---------------- messaggi ---------------- */
sezione('messaggi');
const msg = { titolo: 'Cecutti Hub', testo: '3 cose per oggi\n- Revisione', go: { type: 'mezzo', id: 'm1' }, tag: 'ces-2026-12-01' };
{
  const m = N.messaggioFcm('CODICE', msg).message;
  t('Firebase: codice, titolo, testo', m.token === 'CODICE' && m.notification.title === 'Cecutti Hub' && m.notification.body === msg.testo);
  t('Firebase: dati solo testi, go in JSON', Object.values(m.data).every(v => typeof v === 'string') && JSON.parse(m.data.go).id === 'm1');
  t('Firebase: canale "avvisi", icona e tag', m.android.notification.channel_id === 'avvisi' && m.android.notification.icon === 'ic_avviso' && m.android.notification.tag === msg.tag);
  t('Firebase: senza go = testo vuoto', N.messaggioFcm('C', { titolo: 't', testo: 'x' }).message.data.go === '');
  const a = N.messaggioApns(msg);
  t('Apple: alert con titolo e testo, suono', a.aps.alert.title === 'Cecutti Hub' && a.aps.alert.body === msg.testo && a.aps.sound === 'default');
  t('Apple: go come oggetto fuori da aps', a.go.type === 'mezzo' && !('go' in a.aps));
}

/* ---------------- errori ---------------- */
sezione('errori');
t('Firebase 404 = togli', N.fcmVia(404, ''));
t('Firebase UNREGISTERED = togli', N.fcmVia(400, '{"error":{"details":[{"errorCode":"UNREGISTERED"}]}}'));
t('Firebase 400 codice non valido = togli', N.fcmVia(400, 'The registration token is not a valid FCM registration token'));
t('Firebase 500 = riprova', !N.fcmVia(500, 'internal') && !N.fcmVia(429, 'quota'));
t('Firebase 401 (chiave sbagliata nostra) = non togliere', !N.fcmVia(401, 'UNAUTHENTICATED'));
t('Apple 410 = togli', N.apnsVia(410, '{"reason":"Unregistered"}'));
t('Apple BadDeviceToken = togli', N.apnsVia(400, '{"reason":"BadDeviceToken"}'));
t('Apple 403 (chiave sbagliata nostra) = non togliere', !N.apnsVia(403, '{"reason":"InvalidProviderToken"}') && !N.apnsVia(400, '{"reason":"BadTopic"}'));

/* ---------------- invio con fetch finto ---------------- */
sezione('invio');
function finto(risposte) {
  const chiamate = [];
  const f = async (url, init) => { chiamate.push({ url, init }); const r = risposte(url, init, chiamate.length); return new Response(r.corpo ?? '', { status: r.stato ?? 200 }); };
  return { f, chiamate };
}
N.azzera();
{
  const { f, chiamate } = finto(url => url.includes('oauth2') ? { corpo: JSON.stringify({ access_token: 'tok-google', expires_in: 3600 }) } : { corpo: '{"name":"x"}' });
  const r = await N.mandaNativa(FCM, msg, { fcm: servizio, apns: apple }, f);
  t('Firebase: mandato', r.ok && r.stato === 200);
  t('Firebase: prima il token di Google con il JWT', chiamate[0].url === 'https://oauth2.googleapis.com/token' && /grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=[\w-]+\.[\w-]+\.[\w-]+$/.test(chiamate[0].init.body));
  t('Firebase: poi il messaggio al progetto giusto', chiamate[1].url === 'https://fcm.googleapis.com/v1/projects/progetto-finto/messages:send' && chiamate[1].init.headers.authorization === 'Bearer tok-google');
  t('Firebase: codice senza "fcm:"', JSON.parse(chiamate[1].init.body).message.token === FCM.slice(4));
  const r2 = await N.mandaNativa(FCM, msg, { fcm: servizio, apns: apple }, f);
  t('Firebase: token di Google riusato (niente seconda richiesta)', r2.ok && chiamate.length === 3 && !chiamate[2].url.includes('oauth2'));
}
{
  const { f } = finto(url => url.includes('oauth2') ? { corpo: '{"access_token":"t"}' } : { stato: 404, corpo: '{"error":{"status":"NOT_FOUND"}}' });
  const r = await N.mandaNativa(FCM, msg, { fcm: servizio, apns: apple }, f);
  t('Firebase 404: non mandato, iscrizione da togliere', !r.ok && r.via && r.stato === 404);
}
N.azzera();
{
  const { f } = finto(() => ({ stato: 400, corpo: '{"error":"invalid_grant"}' }));
  let errore = ''; try { await N.mandaNativa(FCM, msg, { fcm: servizio, apns: apple }, f); } catch (e) { errore = e.message; }
  t('Firebase: accesso rifiutato = errore (l\'iscrizione resta)', /accesso a Firebase/.test(errore));
}
{
  const r = await N.mandaNativa(FCM, msg, { fcm: null, apns: apple }, () => { throw new Error('non doveva chiamare'); });
  t('Firebase senza FCM_SERVIZIO: niente invio, iscrizione tenuta', !r.ok && !r.via && /FCM_SERVIZIO/.test(r.testo));
}
{
  const { f, chiamate } = finto(() => ({ stato: 200 }));
  const r = await N.mandaNativa(APNS, { ...msg, tag: 'x'.repeat(100) }, { fcm: servizio, apns: apple }, f);
  const h = chiamate[0].init.headers;
  t('Apple: mandato al servizio vero (non sandbox)', r.ok && chiamate[0].url === 'https://api.push.apple.com/3/device/' + APNS.slice(5));
  t('Apple: argomento = bundle, tipo alert', h['apns-topic'] === 'it.cecutti.campoestalla' && h['apns-push-type'] === 'alert');
  t('Apple: token bearer ES256', /^bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(h.authorization) && json64(h.authorization.slice(7).split('.')[0]).alg === 'ES256');
  t('Apple: collapse-id al massimo 64', h['apns-collapse-id'].length === 64);
  const { f: f2, chiamate: c2 } = finto(() => ({ stato: 200 }));
  await N.mandaNativa(APNS, msg, { fcm: servizio, apns: { ...apple, sviluppo: true } }, f2);
  t('Apple: sandbox solo con APNS_SVILUPPO', c2[0].url.startsWith('https://api.sandbox.push.apple.com/3/device/'));
  const { f: f3 } = finto(() => ({ stato: 410, corpo: '{"reason":"Unregistered"}' }));
  const r3 = await N.mandaNativa(APNS, msg, { fcm: servizio, apns: apple }, f3);
  t('Apple 410: iscrizione da togliere', !r3.ok && r3.via);
}
{
  const r = await N.mandaNativa(APNS, msg, { fcm: servizio, apns: { bundle: 'x' } }, () => { throw new Error('non doveva chiamare'); });
  t('Apple senza chiavi: niente invio, iscrizione tenuta', !r.ok && !r.via && /APNS/.test(r.testo));
  const r2 = await N.mandaNativa('apns:../../evil', msg, { fcm: servizio, apns: apple }, () => { throw new Error('non doveva chiamare'); });
  t('codice non valido: niente richiesta, iscrizione tolta', !r2.ok && r2.via);
}

fine('notifiche native');
