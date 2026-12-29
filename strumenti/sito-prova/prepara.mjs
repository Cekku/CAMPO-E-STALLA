// Prepara il SITO DI PROVA nella cartella _sito-prova/ (non cambia nessun file dell'app). Lo lancia Cloudflare a ogni invio:
//   node strumenti/sito-prova/prepara.mjs
// Il sito di prova è staccato dai dati veri con due barriere indipendenti:
//  1. nei file: niente indirizzo né chiave di Supabase, e cloudConfig() risponde sempre "nessun cloud" (anche se qualcuno
//     scrive un indirizzo a mano nelle impostazioni). Senza cloud non ci sono accesso, sincronizzazione né iscrizione agli avvisi;
//  2. nel browser: la regola Content-Security-Policy (_headers) lascia parlare la pagina e il service worker solo con mappe,
//     meteo, satellite e catasto. Supabase, il ponte dell'archivio (1236), LM Studio (1235) e Anthropic sono bloccati.
// Se un punto del codice da cambiare non si trova più, lo script si ferma con errore e Cloudflare non pubblica niente.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DA_COPIARE = ['index.html', 'manifest.webmanifest', 'sw.js', 'robots.txt', 'css', 'js', 'fonts', 'vendor', 'icons', 'modelli', 'data', 'supabase/functions/_shared'];

// i soli servizi con cui il sito di prova può parlare: tutti pubblici, nessuno contiene dati dell'azienda
export const CONSENTITI = [
  'https://api.open-meteo.com', 'https://archive-api.open-meteo.com',
  'https://planetarycomputer.microsoft.com', 'https://*.blob.core.windows.net',
  'https://server.arcgisonline.com', 'https://tile.openstreetmap.org', 'https://*.tile.opentopomap.org',
  'https://nominatim.openstreetmap.org',
  'https://wms.cartografia.agenziaentrate.gov.it', 'https://wfs.cartografia.agenziaentrate.gov.it',
];
export const CSP = [
  "default-src 'self'",
  `connect-src 'self' data: blob: ${CONSENTITI.join(' ')}`,
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",   // blob: e wasm: lettura ottica (Tesseract) e pdf.js
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://irdat-ortofoto.regione.fvg.it https://geoportale.agea.gov.it ${CONSENTITI.join(' ')}`,
  "font-src 'self' data:", "worker-src 'self' blob:", "frame-src 'self' blob:", "object-src 'self' blob:", "media-src 'self' blob:",
  "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

export function prepara({ uscita = join(RADICE, '_sito-prova'), commit = '' } = {}) {
  rmSync(uscita, { recursive: true, force: true }); mkdirSync(uscita, { recursive: true });
  for (const f of DA_COPIARE) if (existsSync(join(RADICE, f))) cpSync(join(RADICE, f), join(uscita, f), { recursive: true });
  const leggi = f => readFileSync(join(uscita, f), 'utf8'), scrivi = (f, s) => writeFileSync(join(uscita, f), s);
  const cambia = (f, da, a) => {
    const s = leggi(f), n = s.split(da).length - 1;
    if (n !== 1) throw new Error(`${f}: il punto da cambiare compare ${n} volte invece di 1: ${da}`);
    scrivi(f, s.replace(da, () => a));
  };
  const versione = (leggi('js/version.js').match(/VERSION\s*=\s*'([^']+)'/) || [])[1];
  if (!versione) throw new Error('js/version.js: versione non trovata');
  const sigla = String(commit).slice(0, 7) || 'locale';

  // 1. nessun cloud
  scrivi('js/config.js', "// SITO DI PROVA: nessun cloud (strumenti/sito-prova/prepara.mjs)\nexport const CONFIG = { supabaseUrl: '', supabaseKey: '' };\n");
  cambia('js/store.js', 'export function cloudConfig() {', 'export function cloudConfig() { return null; /* SITO DI PROVA: mai il cloud */');

  // 2. si vede che è la prova: nome, colore della barra e fascia
  cambia('index.html', '<title>Cecutti Hub</title>', '<title>PROVA · Cecutti Hub</title>');
  cambia('index.html', '<meta name="apple-mobile-web-app-title" content="Cecutti Hub">', '<meta name="apple-mobile-web-app-title" content="Hub PROVA">');
  cambia('index.html', '</head>', `<style>
.fascia-prova{position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:2147483000;pointer-events:none;background:#B3261E;color:#fff;font:600 11px/1 "IBM Plex Sans",sans-serif;letter-spacing:.03em;padding:4px 10px 5px;border-radius:0 0 8px 8px;white-space:nowrap}
@media (max-width:700px){.fascia-prova{top:auto;bottom:calc(66px + env(safe-area-inset-bottom));left:0;transform:none;border-radius:0 8px 0 0;font-size:10px}}
@media print{.fascia-prova{display:none}}
</style>
</head>`);
  cambia('index.html', '<body>', `<body>\n<div class="fascia-prova">SITO DI PROVA · dati finti · ${versione} (${sigla})</div>`);
  const man = JSON.parse(leggi('manifest.webmanifest'));
  scrivi('manifest.webmanifest', JSON.stringify({ ...man, name: 'PROVA Cecutti Hub', short_name: 'Hub PROVA', theme_color: '#B3261E' }, null, 2));

  // 3. service worker: una copia nuova a ogni pubblicazione, anche con la stessa versione. Cloudflare rimanda /index.html a /:
  // una risposta rimandata non si può dare a una navigazione, quindi si usa sempre './'
  cambia('sw.js', `'ces-${versione}'`, `'ces-${versione}-prova-${sigla}'`);
  cambia('sw.js', "'./', './index.html',", "'./',");
  cambia('sw.js', "caches.match('./index.html'", "caches.match('./'");

  scrivi('_headers', `/*\n  Content-Security-Policy: ${CSP}\n  X-Robots-Tag: noindex, nofollow\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n/sw.js\n  Cache-Control: no-cache\n`);
  scrivi('404.html', '<!doctype html><html lang="it"><meta charset="utf-8"><title>Pagina non trovata</title><p>Pagina non trovata. <a href="/">Torna al sito di prova</a></p></html>\n');

  // controllo finale: nei file pronti non resta traccia del progetto vero né di una chiave
  const vero = (readFileSync(join(RADICE, 'js/config.js'), 'utf8').match(/https:\/\/([a-z0-9]{15,})\.supabase\.co/) || [])[1];
  if (!vero) throw new Error('js/config.js: progetto Supabase non trovato, non so cosa controllare');
  for (const f of readdirSync(uscita, { recursive: true }).map(String)) {
    if (!/\.(m?js|html|css|json|webmanifest|ts|sql|txt)$/.test(f)) continue;
    const s = leggi(f);
    if (s.includes(vero) || /eyJhbGciOi[\w-]+\.eyJ[\w-]+\./.test(s)) throw new Error(`${f}: contiene il collegamento al Supabase vero`);
  }
  return { uscita, versione, sigla };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let commit = process.env.CF_PAGES_COMMIT_SHA || process.env.WORKERS_CI_COMMIT_SHA || '';
  if (!commit) try { commit = execSync('git rev-parse HEAD', { cwd: RADICE, encoding: 'utf8' }).trim(); } catch (e) { /* senza git */ }
  const r = prepara({ commit });
  console.log(`Sito di prova pronto in ${r.uscita}: versione ${r.versione} (${r.sigla}), senza Supabase.`);
}
