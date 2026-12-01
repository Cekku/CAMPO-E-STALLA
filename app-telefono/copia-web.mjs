// Copia i file del sito in www/, la cartella che Capacitor mette dentro l'app (Android e iPhone).
// Dalla 1.88.0 (scelta di Marco del 1/12/2026) le pagine stanno dentro l'app: si apre anche senza rete, e a ogni versione
// GitHub Actions rifà l'APK e la build per iPhone. Restano fuori il service worker (i file sono già nel telefono) e ciò che non serve.
import { cpSync, rmSync, mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const qui = dirname(fileURLToPath(import.meta.url));
const sito = join(qui, '..'), www = join(qui, 'www');
// _shared: calcoli in comune con le funzioni di Supabase (avvisi, sicurezza), come in app-pc/prepara.mjs
const DA_COPIARE = ['index.html', 'manifest.webmanifest', 'css', 'js', 'data', 'fonts', 'icons', 'modelli', 'vendor', 'supabase/functions/_shared'];

rmSync(www, { recursive: true, force: true });
mkdirSync(www);
for (const f of DA_COPIARE) cpSync(join(sito, f), join(www, f), { recursive: true });
// cosa sa fare questa app (js/nativo.js → telefono()): su Android le notifiche vogliono Firebase, che c'è solo se GitHub Actions
// ha messo google-services.json dal segreto FIREBASE_ANDROID (senza, il plugin delle notifiche farebbe chiudere l'app)
writeFileSync(join(www, 'telefono.json'), JSON.stringify({ firebase: existsSync(join(qui, 'android', 'app', 'google-services.json')) }));
console.log('File del sito copiati in', www);
