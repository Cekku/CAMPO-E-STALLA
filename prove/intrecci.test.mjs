// Prova della struttura (1.103.0): nessun file dell'app ne richiama un altro che, a giro, richiama lui.
// Con un giro l'ordine di lettura dei file decide chi trova già pronto cosa: spostare una riga può rompere l'apertura.
// Contano gli import in testa al file; quelli dentro le funzioni (import('…')) partono dopo e non danno questo problema.
// Uso: npm test
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const JS = join(dirname(fileURLToPath(import.meta.url)), '..', 'js');
let ok = 0, ko = 0;
const t = (nome, si, nota = '') => { if (si) ok++; else { ko++; console.log('  NO  ', nome, nota); } };

/** File richiamati in testa: import … from '…', import '…', export … from '…'. */
export function richiami(testo) {
  const pulito = testo.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
  return [...pulito.matchAll(/^(?:import|export)\s*(?:[\w$*\s{},]*?\bfrom\s*)?['"](\.[^'"]+)['"]/gm)].map(m => m[1]);
}
/** Gruppi di file che si richiamano a giro. */
export function giri(g) {
  const num = new Map(), basso = new Map(), pila = [], out = [];
  const visita = a => {
    num.set(a, num.size); basso.set(a, num.get(a)); pila.push(a);
    for (const b of g.get(a) || []) {
      if (!g.has(b)) continue;
      if (!num.has(b)) { visita(b); basso.set(a, Math.min(basso.get(a), basso.get(b))); } else if (pila.includes(b)) basso.set(a, Math.min(basso.get(a), num.get(b)));
    }
    if (basso.get(a) === num.get(a)) { const c = pila.splice(pila.indexOf(a)); if (c.length > 1 || (g.get(a) || []).includes(a)) out.push(c); }
  };
  for (const a of g.keys()) if (!num.has(a)) visita(a);
  return out;
}

// la prova vede i giri: a → b → c → a sì, d → a no
t('un giro finto si vede', JSON.stringify(giri(new Map([['a', ['b']], ['b', ['c']], ['c', ['a']], ['d', ['a']]])).map(x => x.sort())) === '[["a","b","c"]]');
t('import su più righe, export da un altro file, import dentro una funzione', JSON.stringify(richiami("import {\n a,\n b } from './x.js';\nexport * from './y.js';\nimport './z.js';\nexport async function f() { return import('./no.js'); }\n// import './no.js';")) === '["./x.js","./y.js","./z.js"]');

const file = readdirSync(JS, { recursive: true }).map(String).filter(f => f.endsWith('.js')).map(f => f.replaceAll('\\', '/'));
const grafo = new Map(file.map(f => [f, richiami(readFileSync(join(JS, f), 'utf8')).map(x => relative(JS, join(JS, dirname(f), x)).replaceAll('\\', '/'))]));
t('file letti', file.length > 150 && grafo.get('app.js').length > 20, file.length);
const trovati = giri(grafo);
t('nessun giro fra i file', !trovati.length, trovati.map(c => c.join(', ')).join(' | '));
// i calcoli dei Conti si provano senza pagine: non devono richiamare quelle
const salgono = [...grafo].filter(([f]) => f.startsWith('conti/')).flatMap(([f, r]) => r.filter(x => x.startsWith('views/')).map(x => f + ' → ' + x));
t('js/conti non richiama le pagine (js/views)', !salgono.length, salgono.join(', '));

console.log(`intrecci: ${ok} prove passate, ${ko} non passate`);
process.exit(ko ? 1 : 0);
