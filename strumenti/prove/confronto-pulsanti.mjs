// Prima e dopo: due copie dell'app devono comportarsi allo stesso modo, pagina per pagina e pulsante per pulsante.
// Serve quando si sposta il codice senza voler cambiare niente (fase 7 del piano, 22/12/2026).
//   git worktree add /tmp/prima origin/main
//   node strumenti/prove/confronto-pulsanti.mjs /tmp/prima .            (computer; con --telefono sul telefono)
// Serve Playwright, che su GitHub non c'è: si lancia a mano. Usa l'azienda finta, un browser vuoto e nessuna rete.
// Le due copie ricevono gli stessi gesti, nello stesso ordine, e dopo ognuno si confrontano: pagina, menu, foglio aperto, messaggio,
// posizione (UI), file scaricati, errori. Tre giri:
//   1. ogni pagina del menu e, in ognuna, i pulsanti che ci sono (al massimo PER_AZIONE per ogni data-act in tutto il giro);
//   2. ogni data-act scritto nel codice, premuto con un pulsante finto (anche quelli che nel primo giro non si sono visti);
//   3. caselle, moduli e tasti.
// Le differenze si scrivono per esteso; esce con 1 se ce n'è almeno una. Per sapere quanto è fermo il confronto: la stessa copia due volte.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { aziendaFinta, OGGI } from '../../prove/azienda-finta.mjs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_DA || import.meta.url)('playwright');

const cartelle = process.argv.slice(2).filter(x => !x.startsWith('--')).map(x => resolve(x));
if (cartelle.length !== 2) { console.error('Servono due cartelle: prima e dopo'); process.exit(2); }
// --senza-pagine salta il giro delle pagine e fa il resto
// --parte=1/4 fa solo un quarto dei gesti: quattro parti insieme, in quattro processi, finiscono molto prima
const [PARTE, PARTI] = ((process.argv.find(x => x.startsWith('--parte=')) || '--parte=1/1').slice(8)).split('/').map(Number); let turno = 0;
const tocca = () => turno++ % PARTI === PARTE - 1;
const SOLO3 = process.argv.includes('--solo-tasti');   // solo esportazioni, caselle, moduli e tasti
const TELEFONO = process.argv.includes('--telefono'), PER_AZIONE = Math.ceil(4 / PARTI), MAX_DIVERSI = 40;
const USCITA = (process.argv.find(x => x.startsWith('--out=')) || '').slice(6);
const pausa = ms => new Promise(r => setTimeout(r, ms));
const TIPI = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };

/* ---------- i gesti: si leggono dal codice delle due copie ---------- */
const file = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? file(p) : p.endsWith('.js') ? [p] : []; });
const azioni = new Set();
for (const c of cartelle) for (const f of file(join(c, 'js'))) {
  const t = readFileSync(f, 'utf8');
  for (const m of t.matchAll(/data-act="([\w-]+)"/g)) azioni.add(m[1]);
  if (/js[\\/]app(\.js$|[\\/])/.test(f)) for (const m of t.matchAll(/^\s*(?:case '([\w-]+)'|'?([\w-]+)'?: (?:async )?\(|'?([\w-]+)'?: attesa\()/gm)) azioni.add(m[1] || m[2] || m[3]);
}
for (const x of ['wipe', 'nav', 'tab', 'area', 'sub', 'open', 'signOut']) azioni.add(x);
// ricaricano la pagina o la portano via
const SALTA = new Set(['cloudForget', 'leaveFarm', 'install', 'lockNow']);

await import('../../prove/avvio.mjs');
const { exampleRows } = await import('../../js/esempi.js');
const RIGHE = JSON.parse(JSON.stringify([...exampleRows(), ...aziendaFinta()]));   // una volta sola: gli id sono uguali nelle due copie

/* ---------- una copia dell'app nel suo browser ---------- */
const SEME = oggi => {
  const V = Date, d = V.parse(oggi + 'T12:00:00Z') - V.now(); class F extends V { constructor(...a) { if (a.length) super(...a); else super(V.now() + d); } static now() { return V.now() + d; } } window.Date = F;
  let s = 7; const caso = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  Math.random = caso;
  localStorage.setItem('ces.prova.nostampa', '1');
  window.__scaricati = []; window.__blob = new Map();
  const crea = URL.createObjectURL; URL.createObjectURL = b => { const u = crea.call(URL, b); window.__blob.set(u, b); return u; };
  const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (!this.download) return click.call(this); const b = window.__blob.get(this.href); window.__scaricati.push(Promise.resolve(b ? b.text() : '').then(t => [this.download, /^PK/.test(t) ? 0 : t.length, /^PK/.test(t) ? 'zip' : t.slice(0, 20000)])); };
  window.open = u => { window.__scaricati.push(Promise.resolve(['finestra', String(u)])); return null; };
  window.print = () => window.__scaricati.push(Promise.resolve(['stampa']));
};
// gli errori dell'app si salvano uno al minuto: quanti ce ne sono dipende dal momento (i messaggi della console invece si confrontano)
const FOTO = async () => {
  const pul = t => t.replace(/\b1\.\d{2,3}\.\d+\b/g, 'VERSIONE').replace(/\b20\d\d-\d\d-\d\dT[\d:.]+Z/g, 'QUANDO').replace(/"quando":\d+|\b1[67]\d{11}\b/g, 'ORA').replace(/\bsv\d+\b/g, 'sv').replace(/\bad-c?mw[a-z0-9]{6}\b/g, 'ad-GIRO').replace(/\b\d{1,2}[:.]\d\d([:.]\d\d)?\b/g, 'HH:MM').replace(/blob:[^"' )]+/g, 'blob').replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{22}\b/g, 'ID').replace(/\b(?=[0-9a-f]*\d)[0-9a-f]{8}\b/g, 'id8').replace(/127\.0\.0\.1:\d+/g, 'QUI').replace(/<i class="badge">\d+<\/i>/g, '').replace(/(ces\.dispositivo","\\")\w+/g, '$1').replace(/fra \d+ minut[oi]/g, 'fra N minuti').replace(/<ul class="er-pila">.*?<\/ul>/gs, '');   // la pila degli errori dice file e riga: cambia per forza
  const { UI, S, COLS } = await import('/js/state.js'), h = q => { const e = document.querySelector(q); return e ? pul((e.hidden ? '[nascosto]' : '') + e.outerHTML) : ''; };
  const o = { ui: pul(JSON.stringify(UI, (k, v) => typeof v === 'function' ? 'f' : v)), righe: COLS.filter(c => c !== 'errori').map(c => c + S[c].length).join(' '), corpo: document.body.className + '|' + JSON.stringify(document.body.dataset) + location.hash, titolo: document.title };
  for (const q of ['.appbar', '#topnav', '#drawer', '#bnav', '#view', '#chiedi', '#mapControls', '#mapView .leaflet-draw, #mapBar']) o[q] = h(q);
  const sh = document.querySelector('#sheet'), to = document.querySelector('#toast');   // il foglio e il messaggio compaiono e spariscono con calma: conta quello che dicono
  o.foglio = !sh.hidden && sh.classList.contains('open') ? pul(sh.querySelector('.sheet-box').innerHTML).replace(/ style="[^"]*px[^"]*"/g, '') : 'chiuso'; o.messaggio = pul(to.textContent);
  o.premuti = [...document.querySelectorAll('#view input, #view textarea, #view select, #sheet input, #sheet textarea, #sheet select')].map(x => x.type === 'checkbox' || x.type === 'radio' ? +x.checked : x.type === 'file' ? '' : x.value).join('|');
  o.scaricati = pul(JSON.stringify(await Promise.all(window.__scaricati.splice(0)))); o.conservati = pul(JSON.stringify(Object.entries(localStorage).sort()));
  return o;
};
async function apri(cartella) {
  const srv = createServer(async (q, r) => { try { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = join(cartella, p === '/' ? 'index.html' : p); const b = await readFile(f); r.writeHead(200, { 'content-type': TIPI[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}`;
  const b = await chromium.launch(), ctx = await b.newContext(TELEFONO ? { viewport: { width: 375, height: 812 }, colorScheme: 'dark', hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
  await ctx.route(u => !u.href.startsWith(base) && !/^(blob|data):/.test(u.href), r => r.abort());
  await ctx.addInitScript(SEME, OGGI);
  const pg = await ctx.newPage(), err = [];
  // chi porta fuori dall'app (es. il ponte sul PC) resta dov'è e si annota dove voleva andare: altrimenti da lì in poi si confronterebbero due pagine vuote
  await pg.route(u => !u.href.startsWith(base) && /^http/.test(u.href), (r, q) => { if (!q.isNavigationRequest() || q.frame() !== pg.mainFrame()) return r.abort(); err.push('va a ' + q.url()); return r.fulfill({ status: 204 }); });
  const pulErr = t => String(t).replace(/127\.0\.0\.1:\d+/g, 'QUI').split('\n')[0];
  pg.on('pageerror', e => err.push('errore ' + pulErr(e.message))); pg.on('console', m => { if (/error|warn/.test(m.type()) && !/net::|Failed to load resource|WebGL|GL Driver/.test(m.text())) err.push(m.type() + ' ' + pulErr(m.text())); });
  pg.on('dialog', d => { err.push('finestra ' + d.message()); d.dismiss(); });
  const pronta = () => pg.waitForFunction(() => document.querySelector('[data-act=area]') && !document.querySelector('#view .loading'), null, { timeout: 60000 });
  await pg.goto(base + '/'); await pronta();
  // il giro "all'apertura" parte dopo 3 secondi, a volte prima e a volte dopo l'arrivo dei dati finti: qui e dopo il ricaricamento non deve partire
  await pg.evaluate(async () => { const m = await import('/js/automazioni.js'); m.STATO.ultimo = new Date().toISOString(); m.elenco().forEach(d => { d.segui = null; }); });
  await pg.evaluate(async r => { const s = await import('/js/store.js'); await s.bulkPut(r); }, RIGHE);
  // la banca dati dei fitofarmaci si scarica da sola: si aspetta, e gli esiti del Centro ripartono da zero
  await pg.waitForFunction(async () => (await import('/js/fitodb.js')).fitoMeta.n > 0, null, { timeout: 60000, polling: 500 }).catch(() => { });
  await pg.evaluate(() => { localStorage.removeItem('ces.centro.esiti'); localStorage.setItem('ces.centro.ultimo', JSON.stringify(new Date().toISOString())); });
  await pg.reload(); await pronta(); 
  // il Centro automatico non deve partire da solo in momenti diversi nelle due copie: si ferma e gli si fanno fare due giri interi
  await pg.evaluate(async () => { const m = await import('/js/automazioni.js'); m.elenco().forEach(d => { d.segui = null; }); }); await pausa(4500);
  for (let i = 0; i < 2; i++) {
    await pg.waitForFunction(async () => !(await import('/js/automazioni.js')).STATO.attivo, null, { timeout: 90000, polling: 300 });
    await pg.evaluate(async () => { await (await import('/js/automazioni.js')).avviaTutto(); });
  }
  await pausa(3000); err.length = 0;
  return {
    pg, chiudi: async () => { await b.close(); srv.close(); },
    foto: async () => { const f = await pg.evaluate(FOTO).catch(e => ({ rotta: pulErr(e.message) })); f.errori = err.splice(0).join('\n'); return f; },
  };
}

/* ---------- stessi gesti alle due copie ---------- */
const note = new Set();   // la stessa differenza si scrive una volta sola
const due = await Promise.all(cartelle.map(apri));
const [A, B] = due; let gesti = 0; const diversi = [], senza = new Set();
const scarto = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; const d = Math.max(0, i - 80); return [a.slice(d, i + 160), b.slice(d, i + 160)]; };
async function fai(nome, f, arg, attesa = 180) {
  gesti++;
  const err = await Promise.all(due.map(x => x.pg.evaluate(f, arg).then(() => '', e => e.message.split('\n')[0]))); if (err[0] !== err[1]) { diversi.push({ nome, cosa: 'gesto', prima: err[0], dopo: err[1] }); console.log(`✗ ${nome}: il gesto dà un errore solo in una\n   prima: ${err[0]}\n   dopo:  ${err[1]}`); }
  await pausa(attesa);
  let a, b, giri = 0;   // le due copie non vanno alla stessa velocità: prima di dire "diverse" si aspetta
  let errA = '', errB = '';
  const nuova = k => { const [p, d] = scarto(String(a[k]), String(b[k])); return !note.has(k + p + d); };
  do { if (giri) await pausa(300); [a, b] = await Promise.all([A.foto(), B.foto()]); errA += a.errori; errB += b.errori; a.errori = errA; b.errori = errB; } while (Object.keys(a).some(k => a[k] !== b[k] && k !== 'scaricati' && nuova(k)) && ++giri < 8);
  for (const k of Object.keys(a)) if (a[k] !== b[k]) { const [p, d] = scarto(String(a[k]), String(b[k])); if (note.has(k + p + d)) continue; note.add(k + p + d); diversi.push({ nome, cosa: k, prima: p, dopo: d }); console.log(`✗ ${nome}: ${k}\n   prima: ${p}\n   dopo:  ${d}`); }
  if (a.rotta || b.rotta) throw new Error(`${nome}: la pagina non risponde più (${a.rotta || b.rotta})`);
  if (diversi.length >= MAX_DIVERSI) throw new Error('troppe differenze');
  return a;
}
const premi = d => { const x = document.createElement('button'); x.hidden = true; Object.assign(x.dataset, d); document.body.append(x); x.click(); x.remove(); };
const pulito = () => { const s = document.querySelector('#sheet'); const era = s && !s.hidden; if (era) document.querySelector('#sheet [data-act=close]')?.click(); document.body.classList.remove('drawer-open'); return era; };
const nav = p => p.sub ? { act: 'nav', tab: p.tab, sub: p.sub } : { act: 'nav', tab: p.tab };
const vai = p => Promise.all(due.map(async x => { if (await x.pg.evaluate(pulito)) await pausa(350);   // il foglio ci mette un momento a chiudersi
  await x.pg.evaluate(premi, { act: 'area', area: p.area }); await x.pg.evaluate(premi, nav(p)); await pausa(60); }));
const elenco = () => A.pg.evaluate(() => [...document.querySelectorAll('[data-act=nav],[data-act=tab]')].map(b => [b.dataset.tab, b.dataset.sub || '']));

let uscita = 0;
try {
  // 1. pagine e pulsanti veri
  if (!SOLO3 && !process.argv.includes('--senza-pagine')) {
  const viste = new Set(), quante = {}, pagine = [];
  for (const area of await A.pg.evaluate(() => [...new Set([...document.querySelectorAll('[data-act=area]')].map(b => b.dataset.area))])) {
    await fai('area ' + area, premi, { act: 'area', area }); const coda = await elenco();
    while (coda.length) {
      const [tab, sub] = coda.shift(), k = `${area}/${tab}/${sub}`; if (viste.has(k)) continue; viste.add(k);
      const p = { area, tab, sub }; pagine.push(p); await vai(p);
      const mia = tocca(); if (mia) await fai('pagina ' + k, premi, nav(p));
      for (const [t, s] of await elenco()) if (!viste.has(`${area}/${t}/${s}`)) coda.push([t, s]);
      if (!mia) continue;
      const btn = await A.pg.evaluate(() => [...document.querySelectorAll('#view [data-act], #mapView [data-act], .appbar [data-act], #topnav [data-act], #drawer [data-act], #bnav [data-act]')].map((b, i) => [i, b.dataset.act, b.tagName]).filter(x => x[2] !== 'INPUT' && x[2] !== 'SELECT' && x[2] !== 'TEXTAREA'));
      for (const [i, act] of btn) {
        if (SALTA.has(act) || ['nav', 'tab', 'area'].includes(act) || (quante[act] = (quante[act] || 0)) >= PER_AZIONE) continue; quante[act]++;
        await vai(p);
        await fai(`${k} → ${act}`, i => { const b = document.querySelectorAll('#view [data-act], #mapView [data-act], .appbar [data-act], #topnav [data-act], #drawer [data-act], #bnav [data-act]')[i]; if (b) b.click(); }, i, 420);
      }
    }
  }
  console.log(`1. ${pagine.length} pagine, ${Object.keys(quante).length} azioni diverse trovate, ${gesti} gesti, ${diversi.length} differenze`);
  }

  // 2. ogni azione del codice, con un pulsante finto
  const ids = await A.pg.evaluate(async () => { const { S } = await import('/js/state.js'); const x = c => (S[c][0] || {}).id; return { campo: x('campi'), capo: x('capi'), op: x('operazioni'), raz: x('razioni') }; });
  const dati = act => ({ act, id: /razS/.test(act) ? ids.raz : act === 'done' || act === 'edit' ? ids.op : ids.campo, form: act === 'new' || act === 'edit' ? 'operazioni' : '', type: 'campo', tab: act === 'sub' ? '' : 'campi', sub: 'elenco', sec: 'campi', area: 'campagna', k: act === 'quickgo' || act === 'cmdAz' ? 'nota' : 'x', what: 'quaderno', go: '{"tab":"meteo"}', txt: 'testo', q: 'quanti campi', v: 'x', f: 'prova', target: 'view' });
  for (const act of SOLO3 ? [] : [...azioni].sort()) {
    if (SALTA.has(act)) { senza.add(act); continue; } if (!tocca()) continue;
    for (const p of /^(map|cat|ndvi|pac|prop|vt|campo)/.test(act) ? [{ area: 'campagna', tab: 'mappa' }, { area: 'campagna', tab: 'campi', sub: 'elenco' }] : [{ area: 'campagna', tab: 'impostazioni' }]) { await vai(p); await fai(`finto ${act} da ${p.tab}`, premi, dati(act), 420); }
  }
  for (const what of ['registro', 'registroHtml', 'registroJson', 'quaderno', 'trattamenti', 'latte', 'movimenti', 'prodotti', 'mezzi', 'note']) if (tocca()) await fai('esporta ' + what, premi, { act: 'export', what });
  for (const k of ['att', 'plan', 'campo', 'carico', 'nota', 'man', 'ev', 'tr', 'latte', 'capo', 'chiedi']) if (tocca()) { await vai({ area: 'campagna', tab: 'oggi' }); await fai('registra ' + k, premi, { act: 'quickgo', k }, 600); }
  for (const go of [{ tab: 'impostazioni', el: 'datiSez' }, { form: 'note' }, { edit: 'campi', id: ids.campo }, { type: 'capo', id: ids.capo }, { ar: 'x', c: 'y' }]) if (tocca()) { await vai({ area: 'campagna', tab: 'oggi' }); await fai('go ' + JSON.stringify(go), premi, { act: 'go', go: JSON.stringify(go) }, 420); }
  console.log(`2. ${azioni.size} azioni nel codice, ${gesti} gesti in tutto, ${diversi.length} differenze; saltate perché ricaricano o bloccano: ${[...senza].join(', ')}`);

  // 3. caselle, moduli, tasti
  const scrivi = ([q, v, ev]) => { const e = document.querySelector(q); if (!e) throw new Error('manca ' + q); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event(ev, { bubbles: true })); };
  const finta = d => { const x = document.createElement('input'); const { _v, _file, ...r } = d; if (_file) { x.type = 'file'; const t = new DataTransfer(); t.items.add(new File([_file], 'prova.json')); x.files = t.files; } else x.value = _v ?? 'x'; Object.assign(x.dataset, r); document.querySelector('#view').append(x); x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); x.remove(); };
  const invia = ([k, v]) => { const f = document.querySelector(`#view form[data-form-act=${k}]`) || Object.assign(document.createElement('form'), { __finto: 1 }); f.dataset.formAct = k; if (f.__finto) document.querySelector('#view').append(f); for (const [q, x] of Object.entries(v || {})) { let e = document.querySelector(q); if (!e) { e = document.createElement('input'); e.id = q.slice(1); f.append(e); } e.value = x; } f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); };
  const tasto = ([key, o]) => { (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...o })); };
  await vai({ area: 'conti', tab: 'conti', sub: 'fatture' }); await fai('annata', scrivi, ['#yearSel', '2025', 'change']); await fai('annata di nuovo', scrivi, ['#yearSel', '2026', 'change']);
  const copia = JSON.stringify({ note: [{ id: 'nota-di-prova', titolo: 'prova', data: '2026-11-20' }], errori: [{ id: 'no' }] });
  for (const act of ['mapImport', 'pacFile', 'pacDomanda', 'restore', 'aiaImport', 'p3dFile', 'misureImport', 'fitoImport']) for (const t of ['non è un file giusto', copia]) if (tocca()) { await vai({ area: 'campagna', tab: 'impostazioni' }); await fai(`file ${act}`, finta, { act, _file: t }, 700); }
  for (const d of [{ sc: 'x' }, { nz: 'x' }, { act: 'nz-x' }, { act: 'av-x' }, { act: 'authTab', _v: 'signup' }, { act: 'avvioVeloce' }, { act: 'tema', _v: 'dark' }, { act: 'tema', _v: 'light' }, { act: 'memberRole', id: 'u', _v: 'lettore' }, { act: 'view', v: 'griglia' }, { act: 'ar-q' }, { act: 'mf-x' }, { act: 'tr-x' }, { act: 'c-x' }, { filter: 'q' }]) if (tocca()) { await vai({ area: 'campagna', tab: 'impostazioni' }); await fai('casella ' + JSON.stringify(d), finta, d, 420); }
  for (const m of [['azienda', { '#az_nome': 'Azienda di prova', '#az_lat': '46,1', '#az_lon': '13,2' }], ['nitrati'], ['aiKey', { '#ai_key': 'chiave-finta' }], ['aiKey', { '#ai_key': '' }], ['llmSave', { '#llm_url': 'http://localhost:1', '#llm_model': 'x' }], ['cloudCfg', { '#cfg_url': 'no', '#cfg_key': 'no' }], ['login', { '#au_email': 'a@b.c', '#au_pw': '1' }], ['signup', { '#au_email': 'a@b.c', '#au_pw': '1' }], ['createFarm', { '#farm_name': 'x' }], ['joinFarm', { '#farm_code': 'x' }], ['lockSet']]) if (tocca()) { await vai({ area: 'campagna', tab: m[0] === 'nitrati' ? 'nitrati' : 'impostazioni' }); await fai('modulo ' + m[0], invia, m, 700); }
  if (tocca()) {
  await vai({ area: 'campagna', tab: 'oggi' }); await Promise.all(due.map(x => x.pg.evaluate(() => document.activeElement?.blur())));
  await fai('tasto /', tasto, ['/']); for (const q of ['a', 'prad', 'fatture', 'quanti ettari di mais ho']) await fai('cerca ' + q, scrivi, ['#gq', q, 'input']);
  await fai('Esc', tasto, ['Escape'], 500); await fai('Ctrl+K', tasto, ['k', { ctrlKey: true }]); await fai('cerca meteo', scrivi, ['#gq', 'meteo', 'input']);
  await fai('Invio', () => { const g = document.querySelector('#gq'); g.focus(); g.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }, null, 600);
  await fai('tasto N', () => { document.activeElement?.blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true })); }, null, 500);
  for (const [t, area] of [['ieri diserbo su Pradone', 'campagna'], ['munti 2.300 litri', 'stalla']]) { await vai({ area, tab: 'oggi' }); await fai('Registra', premi, { act: 'quick' }, 400); await fai('scrive: ' + t, t => { document.querySelector('#nlText').value = t; document.querySelector('#nlForm').requestSubmit(); }, t, 500); await fai('apre: ' + t, premi, { act: 'nlApply' }, 700); }
  await vai({ area: 'campagna', tab: 'campi', sub: 'elenco' }); await fai('scheda', premi, { act: 'open', type: 'campo', id: ids.campo }); await fai('indietro del browser', () => history.back(), null, 500);
  await fai('vai alla mappa', () => document.dispatchEvent(new CustomEvent('ces:vai', { detail: { tab: 'mappa' } })), null, 600);
  await fai('modifica dei dati', async () => { const s = await import('/js/store.js'); await s.put('note', 'nota-nuova', { titolo: 'nuova', data: '2026-11-24' }); }, null, 500);
  }
} catch (e) { console.log('Giro interrotto: ' + e.message); uscita = 2; }
// ordine in cui si mettono in ascolto i gesti e si iscrivono le automazioni: conta quanto le azioni
const ordine = await Promise.all(due.map(x => x.pg.evaluate(async () => { const m = await import('/js/automazioni.js'); return JSON.stringify((m.elenco ? m.elenco() : []).map(a => a.id)); })));
if (ordine[0] !== ordine[1]) diversi.push({ nome: 'automazioni', cosa: 'ordine', prima: ordine[0], dopo: ordine[1] }), console.log('✗ automazioni in un altro ordine', ordine);
await Promise.all(due.map(x => x.chiudi()));
if (USCITA) writeFileSync(USCITA, JSON.stringify(diversi, null, 1));
console.log(`\n${gesti} gesti uguali sulle due copie, ${diversi.length} differenze${TELEFONO ? ' (telefono)' : ' (computer)'}`);
process.exit(diversi.length ? 1 : uscita);
