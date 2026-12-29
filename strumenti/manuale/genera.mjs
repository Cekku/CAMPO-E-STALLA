// Crea il manuale PDF dell'app: node strumenti/manuale/genera.mjs [--out file.pdf]   (istruzioni in LEGGIMI.md)
// Serve Node e Chrome o Edge (anche CES_BROWSER=percorso); niente da installare. Lo lancia da solo .github/workflows/pubblica.yml.
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { RADICE, leggi, versione, testi, html, pezzi, capitoli, mancanze } from './contenuto.mjs';

const i = process.argv.indexOf('--out');
const uscita = resolve(i > 0 ? process.argv[i + 1] : join(RADICE, 'manuale', 'Cecutti-Hub-manuale.pdf'));
const browser = [process.env.CES_BROWSER, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/opt/pw-browsers/chromium'].filter(Boolean).find(existsSync);
if (!browser) { console.error('Manuale: non trovo Chrome o Edge (si può indicare con CES_BROWSER).'); process.exit(2); }

const manca = await mancanze();
if (manca.length) console.warn('Manuale: parti da descrivere in testi.md:\n - ' + manca.join('\n - '));

const md = testi(), corpo = html(md, await pezzi()), base = pathToFileURL(RADICE + '/').href;
const { AREE_GUIDA } = await import(pathToFileURL(join(RADICE, 'js/guida.js')).href);
// indice: capitoli e paragrafi, e sotto le funzioni le aree della Guida
const voci = capitoli(md).flatMap(c => c.id.startsWith('tutte-le-funzioni') ? [c, ...AREE_GUIDA.map(([k, n]) => ({ n: 2, titolo: n, id: 'area-' + k }))] : [c]);
const oggi = new Date().toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Rome' });
const pagina = pag => { let k = 0; return `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><base href="${base}"><title>Cecutti Hub, manuale completo ${versione()}</title><link rel="stylesheet" href="fonts/fonts.css"><style>${leggi('strumenti/manuale/stile.css')}</style></head><body>
<div class="copertina"><img src="icons/icon-512.png" alt=""><p class="t">Cecutti Hub</p><p class="s">Manuale completo: tutte le funzioni, quello che succede da solo e come è fatta l'infrastruttura.</p><p class="v">Versione dell'app ${versione()} · ${oggi}</p></div>
<nav class="indice"><h1 style="break-before:auto">Indice</h1>${voci.map(v => `<a class="n${v.n}" href="#${v.id}">${v.n === 1 ? ++k + '. ' : ''}${v.titolo}<span></span><b>${pag.get(v.id) ?? ''}</b></a>`).join('')}</nav>${corpo}</body></html>`; };

const tmp = mkdtempSync(join(tmpdir(), 'ces-manuale-'));
function stampa(testo) {
  const h = join(tmp, 'manuale.html'), p = join(tmp, 'manuale.pdf'); writeFileSync(h, testo); rmSync(p, { force: true });
  // i collegamenti dell'indice puntano dentro il documento: senza <base> i #… andrebbero alla cartella del progetto
  writeFileSync(h, testo.replace(`<base href="${base}">`, '').replaceAll('href="fonts/', `href="${base}fonts/`).replaceAll('src="icons/', `src="${base}icons/`));
  const r = spawnSync(browser, ['--headless=new', '--no-sandbox', '--disable-gpu', '--allow-file-access-from-files', `--user-data-dir=${join(tmp, 'profilo')}`, '--no-pdf-header-footer', '--generate-pdf-document-outline', '--virtual-time-budget=10000', `--print-to-pdf=${p}`, pathToFileURL(h).href], { encoding: 'utf8', timeout: 120000 });
  if (!existsSync(p)) throw new Error('il browser non ha creato il PDF: ' + (r.error || r.stderr || r.status));
  return readFileSync(p);
}
// numero di pagina di ogni voce dell'indice, letto dai collegamenti del PDF stesso
async function numeri(pdf) {
  const L = await import(pathToFileURL(join(RADICE, 'vendor/pdfjs/pdf.min.mjs')).href);
  L.GlobalWorkerOptions.workerSrc = pathToFileURL(join(RADICE, 'vendor/pdfjs/pdf.worker.min.mjs')).href;
  const d = await L.getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise, m = new Map(), id = new Set(voci.map(v => v.id));
  for (const [nome, dest] of Object.entries(await d.getDestinations())) { const n = decodeURIComponent(nome); if (id.has(n) && dest) m.set(n, await d.getPageIndex(dest[0]) + 1); }
  const pagine = d.numPages; await d.destroy();
  return { m, pagine };
}
try {
  const uno = await numeri(stampa(pagina(new Map())));   // prima stampa: solo per sapere le pagine
  if (uno.m.size !== voci.length) throw new Error(`indice incompleto: ${uno.m.size} voci trovate su ${voci.length}`);
  const pdf = stampa(pagina(uno.m)), due = await numeri(pdf);
  if ([...due.m].some(([k, v]) => uno.m.get(k) !== v)) throw new Error('i numeri di pagina sono cambiati fra le due stampe');
  mkdirSync(dirname(uscita), { recursive: true }); writeFileSync(uscita, pdf);
  console.log(`Manuale ${versione()}: ${due.pagine} pagine, ${Math.round(pdf.length / 1024)} KB, ${uscita}`);
} finally { try { rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { } }
