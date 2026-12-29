// Manuale PDF: mette insieme i testi scritti a mano (testi.md) e quello che si ricava dal codice.
// Funzioni pure (Node, nessuna libreria): le usano genera.mjs e prove/manuale.test.mjs.
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const leggi = f => readFileSync(join(RADICE, f), 'utf8').replace(/\r\n/g, '\n');
export const fileJs = (d = 'js') => readdirSync(join(RADICE, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? fileJs(d + '/' + e.name) : e.name.endsWith('.js') ? [d + '/' + e.name] : []);
export const versione = () => leggi('js/version.js').match(/VERSION = '([\d.]+)'/)[1];
export const testi = () => leggi('strumenti/manuale/testi.md');
const guida = () => import(pathToFileURL(join(RADICE, 'js/guida.js')).href);

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const inLinea = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
export const ancora = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Righe di una tabella Markdown: le barre dentro il codice (`a|b`) non dividono le celle
const celle = r => r.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim());
const tabella = (testa, righe, classe = '') => `<table class="${classe}"><thead><tr>${testa.map(c => `<th>${inLinea(c)}</th>`).join('')}</tr></thead><tbody>${righe.map(r => `<tr>${r.map(c => `<td>${inLinea(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

/** Markdown minimo: titoli, paragrafi, elenchi, tabelle, grassetto, codice, {{pezzi}} già in HTML. */
export function html(md, pezzi = {}) {
  const righe = md.replace(/<!--[\s\S]*?-->/g, '').split('\n'), out = []; let i = 0, cap = 0;
  while (i < righe.length) {
    const r = righe[i];
    if (!r.trim()) { i++; continue; }
    const t = r.match(/^(#{1,3}) (.+)/), p = r.match(/^\{\{(\w+)\}\}$/);
    if (t) { const n = t[1].length; out.push(n === 1 ? `<h1 id="${ancora(t[2])}"><span class="num">${++cap}</span>${inLinea(t[2])}</h1>` : `<h${n} id="${ancora(t[2])}">${inLinea(t[2])}</h${n}>`); i++; continue; }
    if (p) { if (!(p[1] in pezzi)) throw new Error(`manuale: pezzo sconosciuto {{${p[1]}}}`); out.push(pezzi[p[1]]); i++; continue; }
    if (r.startsWith('|')) { const b = []; while (i < righe.length && righe[i].startsWith('|')) b.push(righe[i++]); out.push(tabella(celle(b[0]), b.slice(2).map(celle))); continue; }
    const el = r.match(/^(- |\d+\. )/);
    if (el) { const ord = el[1] !== '- ', re = ord ? /^\d+\. / : /^- /, v = []; while (i < righe.length && re.test(righe[i])) v.push(righe[i++].replace(re, '')); out.push(`<${ord ? 'ol' : 'ul'}>${v.map(x => `<li>${inLinea(x)}</li>`).join('')}</${ord ? 'ol' : 'ul'}>`); continue; }
    const par = []; while (i < righe.length && righe[i].trim() && !/^(#|\||- |\d+\. |\{\{)/.test(righe[i])) par.push(righe[i++]);
    out.push(`<p>${inLinea(par.join(' '))}</p>`);
  }
  return out.join('\n');
}

/** Automazioni iscritte al Centro automatico, lette dal codice: { nome, area, descr, titolare }. */
export function centro() {
  const out = [];
  for (const f of fileJs()) {
    const src = leggi(f);
    for (const m of src.matchAll(/^registra\(\{/gm)) {
      const b = src.slice(m.index, m.index + 1500), str = k => { const x = b.match(new RegExp(`\\b${k}: ('(?:[^'\\\\]|\\\\.)*'|"(?:[^"\\\\]|\\\\.)*")`)); return x ? x[1].slice(1, -1).replace(/\\(.)/g, '$1') : ''; };
      const area = str('area');
      out.push({ f, nome: str('nome'), area, descr: str('descr'), titolare: /soloTitolare: true/.test(b.split('esegui')[0]) || ['conti', 'personale', 'archivio'].includes(area) });
    }
  }
  const ord = ['campagna', 'stalla', 'magazzino', 'conti', 'personale', 'archivio'];
  return out.sort((a, b) => ord.indexOf(a.area) - ord.indexOf(b.area) || a.nome.localeCompare(b.nome, 'it'));
}

// AUTOMAZIONI.md è per chi lavora al codice: nel manuale vanno nome, quando e che cosa fa, senza nomi di file e comandi
const pulisci = s => s.replace(/\s*\((?:[^()]|\([^()]*\))*`(?:[^()]|\([^()]*\))*\)/g, '').replace(/\*\*/g, '').replace(/\s+([.,;:])/g, '$1').trim();
// un'automazione a termine ("dal … al gg/mm/aaaa") finito non si elenca più
const scaduta = r => { const m = celle(r)[0].match(/\bal (\d\d)\/(\d\d)\/(\d{4})/); return !!m && `${m[3]}-${m[2]}-${m[1]}` < new Date().toISOString().slice(0, 10); };
export function automazioni() {
  const out = []; let titolo = '';
  const righe = leggi('AUTOMAZIONI.md').split('\n');
  for (let i = 0; i < righe.length; i++) {
    const t = righe[i].match(/^## [\d]+[a-z]?\. (.+)/); if (t) titolo = pulisci(t[1]).replace(/\s*\(.*$/, '');
    if (!righe[i].startsWith('|')) continue;
    const b = []; while (i < righe.length && righe[i].startsWith('|')) b.push(righe[i++]);
    out.push({ titolo, testa: celle(b[0]).slice(0, 3), righe: b.slice(2).filter(r => !scaduta(r)).map(r => celle(r).slice(0, 3).map(pulisci)) });
  }
  return out;
}

const VIDEO = { conti: 'Conti', personale: 'Personale', magazzino: 'Magazzino', stalla: 'Stalla', campagna: 'Campagna', archivio: 'Archivio' };

/** Ultime versioni dalla storia di git (in GitHub Actions serve fetch-depth: 0). */
export function novita(n = 25) {
  let log = ''; try { log = execFileSync('git', ['log', '-400', '--no-merges', '--date=format:%d/%m/%Y', '--pretty=%ad\t%s'], { cwd: RADICE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { }
  const viste = new Set();
  return log.split('\n').map(r => { const m = r.match(/^(\S+)\t(\d+\.\d+\.\d+):\s*(.+?)(?:\s*\(#\d+\))?$/); return m && !viste.has(m[2]) && viste.add(m[2]) ? [m[2], m[1], m[3][0].toUpperCase() + m[3].slice(1)] : null; }).filter(Boolean).sort((a, b) => b[0].localeCompare(a[0], 'it', { numeric: true })).slice(0, n);
}

export async function pezzi() {
  const { GUIDA, AREE_GUIDA } = await guida();
  const scheda = g => `<section class="scheda"><h3 id="g-${esc(g.id)}">${esc(g.titolo)}${g.titolare ? ' <em>solo titolare</em>' : ''}</h3><p class="cosa">${esc(g.cosa)}</p>${g.passi?.length ? `<h4>Come si fa</h4><ol>${g.passi.map(p => `<li>${esc(p)}</li>`).join('')}</ol>` : ''}${g.consigli?.length ? `<h4>Da sapere</h4><ul>${g.consigli.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}</section>`;
  const js = fileJs(), righe = js.reduce((n, f) => n + leggi(f).split('\n').length, 0), it = n => n.toLocaleString('it-IT', { useGrouping: 'always' });
  const nn = novita();
  return {
    schema: leggi('strumenti/manuale/schema.svg'),
    guida: AREE_GUIDA.map(([k, nome]) => `<h2 id="area-${k}">${esc(nome)}${k === 'conti' || k === 'archivio' ? ' <em>solo titolare</em>' : ''}</h2>${GUIDA.filter(g => g.area === k).map(scheda).join('')}`).join(''),
    centro: tabella(['Automazione', 'Area', 'Che cosa fa'], centro().map(a => [a.nome, VIDEO[a.area] + (a.titolare ? ' (titolare)' : ''), a.descr]), 'centro'),
    automazioni: automazioni().map(s => `<h3>${esc(s.titolo)}</h3>${tabella(s.testa, s.righe, 'auto')}`).join(''),
    numeri: `<p>Oggi l'app è fatta di ${it(js.length)} file di codice, circa ${it(Math.round(righe / 100) * 100)} righe, e ${it(GUIDA.length)} schede di Guida.</p>`,
    novita: nn.length ? tabella(['Versione', 'Data', 'Che cosa cambia'], nn, 'nov') : '<p>La storia delle versioni non è disponibile in questa copia.</p>',
  };
}

export const capitoli = md => [...md.matchAll(/^(#{1,2}) (.+)/gm)].map(m => ({ n: m[1].length, titolo: m[2], id: ancora(m[2]) }));

/** Tutto quello che esiste nel codice e che il manuale non nomina: elenco di frasi, vuoto se è completo. */
export async function mancanze(md = testi()) {
  const out = [], cod = n => md.includes('`' + n + '`'), cartelle = d => readdirSync(join(RADICE, d), { withFileTypes: true }).filter(e => e.isDirectory() && !e.name.startsWith('_')).map(e => e.name);
  const cols = [...leggi('js/state.js').match(/COLS = \[([^\]]+)\]/)[1].matchAll(/'(\w+)'/g)].map(m => m[1]);
  const cassetti = (md.split('## I cassetti dei dati')[1] || '').split('\n# ')[0].split('\n');
  cols.filter(c => !cassetti.some(r => r.startsWith(`| \`${c}\` |`))).forEach(c => out.push(`raccolta "${c}" non descritta in "I cassetti dei dati"`));
  const dopo = [...leggi('supabase/schema.sql').match(/records_select[\s\S]*?col not in \(([^)]+)\)/)[1].matchAll(/'(\w+)'/g)].map(m => m[1]);
  cols.forEach(c => { const r = cassetti.find(x => x.startsWith(`| \`${c}\` |`)); if (r && /Solo titolare/.test(r) !== dopo.includes(c)) out.push(`raccolta "${c}": chi la legge non è come nelle regole del database`); });
  cartelle('supabase/functions').filter(f => !cod(f)).forEach(f => out.push(`funzione online "${f}" non descritta`));
  cartelle('vendor').filter(f => !cod(f)).forEach(f => out.push(`libreria "${f}" non descritta`));
  const cit = new Set([...md.matchAll(/<!-- note: ([^>]+?) -->/g)].flatMap(m => m[1].split(',').map(s => s.trim())));
  const note = readdirSync(join(RADICE, '.claude/rules')).map(f => f.replace(/\.md$/, ''));
  note.filter(n => !cit.has(n)).forEach(n => out.push(`area "${n}" (.claude/rules/${n}.md) di cui nessun capitolo parla`));
  [...cit].filter(n => !note.includes(n)).forEach(n => out.push(`il manuale cita la nota "${n}", che non esiste più`));
  const aut = leggi('AUTOMAZIONI.md');
  readdirSync(join(RADICE, '.github/workflows')).filter(f => !aut.includes(f)).forEach(f => out.push(`flusso di GitHub "${f}" non elencato in AUTOMAZIONI.md`));
  centro().filter(a => !a.nome || !a.descr || !VIDEO[a.area]).forEach(a => out.push(`automazione senza nome, area o descrizione leggibile in ${a.f}`));
  // siti chiamati dalle pagine (stringhe con https://): devono stare nella tabella dei servizi esterni
  const IGNORA = /(^|\.)(w3\.org|openxmlformats\.org|purl\.org|example\.com|google\.com|workers\.dev|xxxx\.supabase\.co|campo-e-stalla\.local)$/;
  const nomi = [...(md.split('# I servizi esterni')[1] || '').split('\n# ')[0].matchAll(/`([^`]+)`/g)].map(m => m[1]);
  const siti = new Set(fileJs().flatMap(f => [...leggi(f).matchAll(/https:\/\/(?:\{\w+\}\.)?([a-z0-9.-]+\.[a-z]{2,})/g)].map(m => m[1])));
  [...siti].filter(s => !IGNORA.test(s) && !nomi.some(n => s.includes(n))).forEach(s => out.push(`sito "${s}" non nella tabella dei servizi esterni`));
  return out;
}
