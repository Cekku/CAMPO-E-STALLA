// Copia i file del sito in sito/, che va dentro il programma (le pagine stanno nel programma: scelta di Marco del 30/11/2026),
// e l'icona in build/. Il service worker resta fuori: nel programma i file sono già sul PC.
import { cpSync, rmSync, mkdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const qui = dirname(fileURLToPath(import.meta.url));
const radice = join(qui, '..'), sito = join(qui, 'sito');
const DA_COPIARE = ['index.html', 'manifest.webmanifest', 'css', 'js', 'data', 'fonts', 'icons', 'modelli', 'vendor', 'supabase/functions/_shared'];   // _shared: calcoli in comune con le funzioni di Supabase

rmSync(sito, { recursive: true, force: true });
mkdirSync(sito);
for (const f of DA_COPIARE) cpSync(join(radice, f), join(sito, f), { recursive: true });
mkdirSync(join(qui, 'build'), { recursive: true });
cpSync(join(radice, 'icons', 'icon-512.png'), join(qui, 'build', 'icon.png'));
const v = (readFileSync(join(radice, 'js', 'version.js'), 'utf8').match(/VERSION = '([\d.]+)'/) || [])[1];
console.log(`File del sito ${v} copiati in ${sito}`);
