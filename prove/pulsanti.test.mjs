// Ogni pulsante ha la sua azione (fase 7, 22/12/2026): i data-act scritti nelle pagine devono trovare chi li gestisce in js/app/.
// Prima lo switch di app.js ignorava in silenzio un nome sbagliato: il pulsante non faceva niente e nessuno se ne accorgeva.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { t, sezione, fine } from './aiuto.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RADICE = pathToFileURL(ROOT).href;      // su Windows import() vuole file://, non C:\\

// pagina finta: i moduli di js/app/ si mettono in ascolto appena si caricano
const ascolti = [];
const nodo = () => new Proxy(function () { }, { get: (o, k) => k === Symbol.toPrimitive ? () => '' : k === 'querySelectorAll' ? () => [] : k === 'then' ? undefined : nodo(), set: () => true, apply: () => nodo() });
globalThis.window = globalThis; globalThis.addEventListener = (ev) => ascolti.push('window ' + ev);
globalThis.document = { body: nodo(), documentElement: nodo(), head: nodo(), querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: () => nodo(), addEventListener: ev => ascolti.push(ev) };
globalThis.MutationObserver = class { observe() { } }; globalThis.ResizeObserver = undefined;
globalThis.location ??= { hash: '', search: '', hostname: 'prova', protocol: 'https:' };

const { haAzione, gestorePagina } = await import(RADICE + '/js/app/clic.js');
await import(RADICE + '/js/app/caselle.js');
const { AZIONI_PAGINE } = await import(RADICE + '/js/app/azioni-pagine.js'), { AZIONI_REGISTRO } = await import(RADICE + '/js/app/azioni-registro.js');
const { AZIONI_MAPPA } = await import(RADICE + '/js/app/azioni-mappa.js'), { AZIONI_AZIENDA } = await import(RADICE + '/js/app/azioni-azienda.js');
const { MENU, permessa } = await import(RADICE + '/js/app/menu.js'), { VIEWS, TITLES, TAB_OF } = await import(RADICE + '/js/app/pagine.js');

const file = d => readdirSync(d).flatMap(n => { const p = path.join(d, n); return statSync(p).isDirectory() ? file(p) : p.endsWith('.js') ? [p] : []; });
const testi = [...file(path.join(ROOT, 'js')), path.join(ROOT, 'index.html')].map(p => [path.relative(ROOT, p).replaceAll('\\', '/'), readFileSync(p, 'utf8')]);
const caselle = testi.find(([f]) => f === 'js/app/caselle.js')[1];

sezione('Pulsanti delle pagine');
const visti = new Map();
for (const [f, src] of testi) for (const m of src.matchAll(/(<\w+)?[^<>]{0,400}?data-act="([\w-]+)"/g)) if (!visti.has(m[2])) visti.set(m[2], [f, m[1] || '']);
t('letti i data-act di tutte le pagine (più di 300)', visti.size > 300, visti.size);
const orfani = [...visti].filter(([a]) => !haAzione(a) && !caselle.includes(`'${a}'`));
t('nessun data-act senza chi lo gestisce', !orfani.length, orfani.map(([a, [f]]) => a + ' in ' + f).join(', '));
// quelli con il prefisso (c-, lib-…) li gestisce la pagina: il nome deve comparire fra apici in un gestore, non solo nel pulsante
const tutto = testi.map(x => x[1]).join('\n');
const muti = [...visti].filter(([a]) => gestorePagina(a) && !new RegExp(`['"\`]${a}['"\`]`).test(tutto.replaceAll(`data-act="${a}"`, '')) && !new RegExp(`['"\`]${a.replace(/^[a-z0-9]+-/, '')}['"\`]`).test(tutto));
t('anche i nomi con il prefisso compaiono in un gestore', !muti.length, muti.map(([a, [f]]) => a + ' in ' + f).join(', '));

sezione('Elenco delle azioni');
const tabelle = { AZIONI_PAGINE, AZIONI_REGISTRO, AZIONI_MAPPA, AZIONI_AZIENDA }, dove = {};
for (const [n, o] of Object.entries(tabelle)) for (const k of Object.keys(o)) (dove[k] ??= []).push(n);
t('nessuna azione scritta in due tabelle', !Object.values(dove).some(x => x.length > 1), Object.entries(dove).filter(x => x[1].length > 1).join('; '));
t('ogni azione è una funzione', Object.values(tabelle).every(o => Object.values(o).every(f => typeof f === 'function')));
// una chiave ripetuta nella stessa tabella vince l'ultima, senza avvisi: si conta nel testo
for (const n of ['pagine', 'registro', 'mappa', 'azienda']) {
  const k = [...testi.find(([f]) => f === `js/app/azioni-${n}.js`)[1].matchAll(/^ {2}'?([\w-]+)'?: /gm)].map(m => m[1]);
  t(`azioni-${n}: nessun nome ripetuto`, new Set(k).size === k.length && k.length === Object.keys(tabelle['AZIONI_' + n.toUpperCase()]).length, k.filter((x, i) => k.indexOf(x) !== i).join(', '));
}
t('un nome inventato non ha azione', !haAzione('non-esiste') && !haAzione('toString') && !haAzione('p3dFile'));
t('prefissi: c- ai Conti, tsort e texp ai Conti, inv- al magazzino', gestorePagina('c-x') === gestorePagina('tsort') && gestorePagina('texp') === gestorePagina('c-x') && !!gestorePagina('inv-apri'));

sezione('Menu e pagine');
const voci = Object.entries(MENU).flatMap(([a, s]) => s.flatMap(([, v]) => v.map(x => [a, x[0]])));
t('ogni voce del menu apre una pagina che esiste', voci.every(([, x]) => x === 'mappa' || VIEWS[x]), voci.filter(([, x]) => x !== 'mappa' && !VIEWS[x]).join('; '));
t('ogni pagina ha il titolo', Object.keys(VIEWS).every(k => TITLES[k]), Object.keys(VIEWS).filter(k => !TITLES[k]).join(', '));
t('le schede di dettaglio si aprono in una pagina che esiste', Object.values(TAB_OF).every(x => VIEWS[x]));
t('la voce dei Proprietari resta riservata', permessa(['oggi']) === true && typeof permessa(['proprieta']) === 'boolean');
t('un solo gestore dei clic e uno di change, più quelli che segnano le azioni a mano', ascolti.filter(x => x === 'change').length === 2, ascolti.join(' '));
fine('pulsanti');
