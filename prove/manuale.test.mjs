// Manuale PDF (strumenti/manuale/): ogni parte dell'app deve esserci. Se una prova non passa, la parte nuova va scritta in strumenti/manuale/testi.md.
import { t, sezione, fine } from './aiuto.mjs';
import * as M from '../strumenti/manuale/contenuto.mjs';

const md = M.testi();
sezione('Il manuale descrive tutto');
const manca = await M.mancanze(md);
t('niente di nuovo senza descrizione', !manca.length, manca.join('; '));
t('controprova: senza la riga di una raccolta se ne accorge', (await M.mancanze(md.replace(/^\| `fotovoltaico` \|.*\n/m, ''))).some(x => x.includes('"fotovoltaico"')));
t('controprova: una raccolta riservata detta di tutti', (await M.mancanze(md.replace(/^(\| `paghe` \|.*)Solo titolare/m, '$1Tutti'))).some(x => x.includes('"paghe"')));
t('controprova: un\'area senza capitolo', (await M.mancanze(md.replace('<!-- note: latte', '<!-- note: '))).length > 0 || (await M.mancanze(md.replace('stalla, latte, tracciabilita', 'stalla, tracciabilita'))).some(x => x.includes('"latte"')));
t('controprova: un sito esterno in meno', (await M.mancanze(md.replace('`open-meteo.com`', ''))).some(x => x.includes('open-meteo')));

sezione('Le parti prese dal codice');
const p = await M.pezzi(), h = M.html(md, p), { GUIDA } = await import('../js/guida.js');
t('tutte le schede della Guida', GUIDA.every(g => h.includes(`id="g-${g.id}"`)), GUIDA.length);
t('tutte le automazioni iscritte', M.centro().length === M.fileJs().reduce((n, f) => n + (M.leggi(f).match(/^registra\(\{/gm) || []).length, 0) && M.centro().length >= 20, M.centro().length);
t('le automazioni di AUTOMAZIONI.md', M.automazioni().length >= 7 && M.automazioni().every(s => s.titolo && s.righe.length && s.righe.every(r => r.length === 3 && r.every(Boolean))));
t('nessun segno di Markdown rimasto', !/\*\*|\{\{|^#/m.test(h.replace(/<style[\s\S]*?<\/style>/g, '')));
const ids = [...h.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
t('titoli tutti diversi (servono all\'indice)', new Set(ids).size === ids.length, ids.filter((x, i) => ids.indexOf(x) !== i).join(', '));
t('niente IBAN, codici fiscali o chiavi', !/\bIT\d{2}[A-Z]\d{10}|\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b|eyJhbGci|sk-ant-/.test(h));
fine('manuale');
