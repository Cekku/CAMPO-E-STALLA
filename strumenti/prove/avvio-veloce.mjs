// Prove dell'apertura veloce (js/avvio-veloce.js) in un browser vero, con l'azienda finta (circa 21.000 registrazioni inventate)
// e un Supabase FINTO in memoria: nessun dato vero e nessuna rete. Serve Playwright, che su GitHub non c'è: si lancia a mano.
//   node strumenti/prove/avvio-veloce.mjs            tutte le prove
//   node strumenti/prove/avvio-veloce.mjs fermo      solo una: tempi | fermo | doppioni | dispositivi | guasto
// Più prove si possono lanciare insieme, ognuna con la sua porta: PORTA=8791 node … (predefinita 8790).
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { aziendaFinta, OGGI } from '../../prove/azienda-finta.mjs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_DA || import.meta.url)('playwright');

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'), PORTA = process.env.PORTA || '8790', BASE = `http://127.0.0.1:${PORTA}/`;
const pausa = ms => new Promise(r => setTimeout(r, ms));
const RISERVATE = ['fatture', 'econfig', 'bilanci', 'paghe', 'pagamenti'];
let falliti = 0;
const ok = (cosa, si, nota = '') => { if (!si) falliti++; console.log(`${si ? '  ✓' : '  ✗ NO:'} ${cosa}${nota !== '' ? ' (' + nota + ')' : ''}`); };

/* ---------- Supabase finto: una tabella records in memoria, come la vede store.js ---------- */
function nuvola(righe) {
  const t = new Map(); let n = 0; const T0 = Date.parse('2026-11-01T00:00:00Z');
  const metti = r => t.set(r.col + '/' + r.id, { col: r.col, id: r.id, data: r.data, deleted: !!r.deleted, updated_at: new Date(T0 + (++n)).toISOString() });
  righe.forEach(metti);
  return { t, chiamate: 0, inviate: 0, ultima: () => new Date(T0 + n).toISOString(),
    chiedi(q) {
      this.chiamate++;
      if (q.upsert) { q.upsert.forEach(metti); this.inviate += q.upsert.length; return null; }
      if (q.t !== 'records') return q.t === 'farm_members' ? [{ user_id: 'u1', email: 'prova@example.com', role: 'titolare', allegati: true }] : [];
      let r = [...t.values()];
      if (q.gt) r = r.filter(x => x.updated_at > q.gt); if (q.in) r = r.filter(x => q.in[1].includes(x[q.in[0]]));
      r.sort((a, b) => a.updated_at.localeCompare(b.updated_at)); return r.slice(0, q.limit || 1e9);
    } };
}
const NELLA_PAGINA = ([oggi, riservate]) => {
  // orologio fermo al giorno dell'azienda finta
  const V = Date, d = V.parse(oggi + 'T12:00:00Z') - V.now(); class F extends V { constructor(...a) { if (a.length) super(...a); else super(V.now() + d); } static now() { return V.now() + d; } } window.Date = F;
  localStorage.setItem('ces.prova.nostampa', '1');
  const farm = { id: 'f1', name: 'Azienda di prova' }, user = { id: 'u1', email: 'prova@example.com' };
  const da = t => { const q = { t }, o = {}; o.select = o.eq = o.order = o.delete = () => o; o.gt = (_, v) => { q.gt = v; return o; }; o.in = (c, v) => { q.in = [c, v]; return o; }; o.limit = n => { q.limit = n; return o; };
    o.upsert = r => { q.upsert = r; return o; }; o.single = o.maybeSingle = async () => ({ data: farm, error: null });
    o.then = (a, b) => (navigator.onLine ? window.__sb(q).then(data => ({ data, error: null })) : Promise.resolve({ data: null, error: new Error('Failed to fetch') })).then(a, b); return o; };
  const ch = { on: () => ch, subscribe: () => ch };
  const finto = { createClient: () => ({ auth: { getSession: async () => ({ data: { session: { user } } }), onAuthStateChange: () => ({}) }, from: da, rpc: async () => ({ data: null, error: null }), channel: () => ch, removeChannel() { }, functions: { invoke: async () => ({ data: null, error: null }) }, storage: { from: () => ({}) } }) };
  Object.defineProperty(window, 'supabase', { get: () => finto, set() { } });
  // ces.prova.ferma: la seconda lettura (i Conti) aspetta __via(); = 'guasto' la fa fallire
  const come = localStorage.getItem('ces.prova.ferma'), R = new Set(riservate.map(c => c + '/')), coda = []; let via = !come;
  const P = IDBRequest.prototype, s = Object.getOwnPropertyDescriptor(P, 'onsuccess'), er = Object.getOwnPropertyDescriptor(P, 'onerror'), g = IDBObjectStore.prototype.getAll;
  IDBObjectStore.prototype.getAll = function (k) {
    const r = g.apply(this, arguments); if (!come || !k || !R.has(k.lower)) return r;
    let ko; Object.defineProperty(r, 'onerror', { set(f) { ko = f; er.set.call(r, f); } });
    Object.defineProperty(r, 'onsuccess', { set(f) { s.set.call(r, e => { const fai = () => come === 'guasto' ? Object.defineProperty(r, 'error', { value: new Error('lettura finta non riuscita') }) && setTimeout(() => ko(e)) : f(e); if (via) fai(); else coda.push(fai); }); } }); return r;
  };
  window.__via = () => { via = true; coda.splice(0).forEach(f => f()); };
  const o = new MutationObserver(() => { const v = document.querySelector('#view'); if (v && v.children.length && !v.querySelector('.loading')) { window.__pronta = performance.now(); o.disconnect(); } }); o.observe(document, { childList: true, subtree: true });
  window.__tutto = new Promise(r => { window.addEventListener('DOMContentLoaded', () => import('./js/store.js').then(m => (m.tutto || Promise.resolve()).then(() => { window.__fine = performance.now(); r(); }))); });
  window.__premi = (a, resta) => { const x = document.createElement('button'); Object.assign(x.dataset, a); document.body.append(x); x.click(); if (!resta) x.remove(); };
};

const { exampleRows } = await (async () => { await import('../../prove/avvio.mjs'); return import('../../js/esempi.js'); })();
const RIGHE = [...new Map([...exampleRows(), ...aziendaFinta(OGGI)].map(r => [r.col + '/' + r.id, JSON.parse(JSON.stringify(r))])).values()];

// un dispositivo collegato alla nuvola finta, con i dati già scaricati
async function dispositivo(b, cloud, { veloce, telefono = false } = {}) {
  const ctx = await b.newContext({ viewport: telefono ? { width: 375, height: 760 } : { width: 1280, height: 800 }, serviceWorkers: 'block', locale: 'it-IT' });
  await ctx.route(u => !u.href.startsWith(BASE), r => r.abort());
  await ctx.exposeFunction('__sb', q => cloud.chiedi(q)); await ctx.addInitScript(NELLA_PAGINA, [OGGI, RISERVATE]);
  const p = await ctx.newPage(); p.errori = []; p.on('pageerror', e => p.errori.push(e.message));
  await p.goto(BASE + 'robots.txt');
  await p.evaluate(async ([righe, ultima]) => {
    const db = await new Promise((ok, ko) => { const r = indexedDB.open('campoestalla', 1); r.onupgradeneeded = () => { r.result.createObjectStore('records', { keyPath: 'k' }); r.result.createObjectStore('outbox', { keyPath: 'k' }); r.result.createObjectStore('meta'); }; r.onsuccess = () => ok(r.result); r.onerror = ko; });
    await new Promise(ok => { const t = db.transaction(['records', 'meta'], 'readwrite'); righe.forEach(r => t.objectStore('records').put({ k: r.col + '/' + r.id, col: r.col, id: r.id, data: r.data, deleted: false, ts: 1 })); t.objectStore('meta').put({ id: 'f1', name: 'Azienda di prova' }, 'farm'); t.objectStore('meta').put(ultima, 'lastSync'); t.oncomplete = ok; }); db.close();
  }, [[...cloud.t.values()].filter(r => !r.deleted), cloud.ultima()]);
  await imposta(p, veloce);
  p.apri = async () => { await p.goto(BASE + 'robots.txt'); await p.goto(BASE); };
  return p;
}
const imposta = (p, veloce, ferma = '') => p.evaluate(([v, f]) => { localStorage.setItem('ces.avvioVeloce', JSON.stringify(v)); if (f) localStorage.setItem('ces.prova.ferma', f); else localStorage.removeItem('ces.prova.ferma'); }, [!!veloce, ferma]);
// giro a mano: waitForFunction non aspetta le funzioni asincrone (una promessa gli sembra già "vero")
async function sincronizzato(p) {
  for (let i = 0; i < 200; i++) { if (await p.evaluate(() => import('./js/store.js').then(m => m.sync.status === 'ok' && !m.sync.pending)).catch(() => false)) return; await pausa(200); }
  throw new Error('sincronizzazione non finita in 40 secondi');
}
const disco = p => p.evaluate(async () => { const db = await new Promise(r => { const q = indexedDB.open('campoestalla'); q.onsuccess = () => r(q.result); }); const P = r => new Promise(k => { r.onsuccess = () => k(r.result); }); const t = db.transaction(['records', 'outbox']); const [a, b] = await Promise.all([P(t.objectStore('records').getAll()), P(t.objectStore('outbox').getAllKeys())]); db.close(); return { vive: a.filter(r => !r.deleted).length, coda: b.length, inCoda: b }; });
const DA_SOLA = /^e?config\/(avvisi|ad-)/;   // scritte dall'app a ogni apertura: coda degli avvisi (dopo 15 secondi) e diario del Centro
const vivi = c => [...c.t.values()].filter(r => !r.deleted);

const PROVE = {
  async tempi(b) {
    const med = a => Math.round([...a].sort((x, y) => x - y)[a.length >> 1]);
    for (const [nome, telefono, freno] of [['computer', false, 1], ['telefono (processore 4 volte più lento)', true, 4]]) {
      const p = await dispositivo(b, nuvola(RIGHE), { telefono }), cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: freno });
      const m = { false: [], true: [] }, fine = { false: [], true: [] };
      for (let i = 0; i < 10; i++) { const v = i % 2 === 1; await imposta(p, v); await p.apri(); await p.waitForFunction(() => window.__pronta && window.__fine); const [a, z] = await p.evaluate(() => [window.__pronta, window.__fine]); m[v].push(a); fine[v].push(z); }
      console.log(`  ${nome}: prima pagina ${med(m.false)} ms → ${med(m.true)} ms; tutti i dati ${med(fine.false)} ms → ${med(fine.true)} ms`);
      ok('la prima pagina arriva prima di oggi', med(m.true) < med(m.false)); await p.context().close();
    }
  },

  // I Conti tenuti fermi: si guarda cosa succede nel momento delicato
  async fermo(b) {
    const cloud = nuvola(RIGHE), p = await dispositivo(b, cloud, { veloce: true }), n0 = vivi(cloud).length;
    await imposta(p, true, 'si'); await p.apri(); await p.waitForFunction(() => window.__pronta); await pausa(4500);   // oltre i 3 secondi del Centro automatico
    ok('pagina mostrata senza aspettare i Conti', await p.evaluate(() => import('./js/state.js').then(m => m.UI.parziale && m.S.campi.length > 100 && !m.S.fatture.length)));
    ok('nessuna sincronizzazione prima della fine', cloud.chiamate === 0, cloud.chiamate);
    const letti = await p.evaluate(async R => {
      const { S } = await import('./js/state.js'), veri = {}, out = []; let pag = '';
      for (const c of R) { veri[c] = S[c]; Object.defineProperty(S, c, { configurable: true, enumerable: true, get() { const st = new Error().stack; if (pag && !/proprieta/.test(st)) out.push(pag + ': ' + c + ' ' + st.split('\n')[2].trim().replace(/.*\/js\//, '')); return veri[c]; }, set(v) { veri[c] = v; } }); }
      for (const [area, tab, sub] of [['campagna', 'oggi'], ['campagna', 'campi', 'elenco'], ['campagna', 'mappa'], ['campagna', 'attivita'], ['campagna', 'carichi'], ['campagna', 'note'], ['campagna', 'meteo'], ['campagna', 'guida'], ['stalla', 'oggi'], ['stalla', 'stalla', 'mandria'], ['stalla', 'stalla', 'stalle'], ['stalla', 'stalla', 'riproduzione'], ['stalla', 'stalla', 'sanitario']]) {
        pag = [area, tab, sub].filter(Boolean).join('/'); window.__premi({ act: 'area', area }); window.__premi(sub ? { act: 'nav', tab, sub } : { act: 'nav', tab }); await new Promise(r => setTimeout(r, 200));
        if (document.querySelector('#view .loading')) out.push(pag + ': non mostrata');
      }
      pag = ''; for (const c of R) { delete S[c]; S[c] = veri[c]; }
      return [...new Set(out)];
    }, RISERVATE);
    ok('le pagine mostrate subito non leggono i Conti', !letti.length, letti.slice(0, 6).join(' | '));
    await p.evaluate(() => { window.__premi({ act: 'area', area: 'conti' }); window.__premi({ act: 'nav', tab: 'conti', sub: 'fatture' }); });
    ok('i Conti dicono "Carico i dati"', await p.evaluate(() => !!document.querySelector('#view .loading')));
    await p.evaluate(() => { window.__premi({ act: 'area', area: 'campagna' }); window.__premi({ act: 'nav', tab: 'oggi' }); });
    // salvataggi, copia e pulsante chiesti adesso: devono aspettare
    const fid = RIGHE.find(r => r.col === 'fatture').id;
    await p.evaluate(async fid => {
      const st = await import('./js/store.js'), { S } = await import('./js/state.js'); window.__esito = {};
      window.__att = Promise.all([st.put('note', 'nota-prova', { testo: 'scritta durante il caricamento' }).then(() => { window.__esito.nota = S.fatture.length; }), st.exportAll().then(o => { window.__esito.copia = Object.values(o).reduce((t, x) => t + x.length, 0); }),
        st.bulkPut([{ col: 'econfig', id: 'prova-blocco', data: { a: 1 } }]).then(() => { window.__esito.blocco = S.econfig.length; }), st.scriviInsieme([{ col: 'fatture', id: fid, data: { cambiata: true } }]).then(() => { window.__esito.insieme = S.fatture.length; })]);
      window.__premi({ act: 'chiedi' }, true); window.__premi({ act: 'nav', tab: 'oggi' });   // dimenticato: si è cambiata pagina
      window.__n = 0; for (const k of [1, 2]) { const x = document.createElement('button'); x.dataset.act = 'prova' + k; x.onclick = () => window.__n++; document.body.append(x); x.click(); x.click(); }
      window.__premi({ act: 'search' }, true); await new Promise(r => setTimeout(r, 300));
      window.__prima = [Object.keys(window.__esito).length, document.querySelector('#sheet').hidden];
    }, fid);
    const d = await disco(p);
    ok('niente scritto a dati incompleti', d.vive === n0 && !d.coda && (await p.evaluate(() => window.__prima[0])) === 0);
    ok('un pulsante premuto aspetta', await p.evaluate(() => window.__prima[1]));
    await p.evaluate(() => window.__via()); await p.evaluate(() => window.__att); await pausa(300);
    const e = await p.evaluate(() => window.__esito);
    ok('dopo, i salvataggi vanno a buon fine con tutti i dati', e.nota >= 3461 && e.insieme >= 3461 && e.blocco > 1, JSON.stringify(e));
    ok('la copia di sicurezza è completa', e.copia >= n0, `${e.copia} su ${n0}`);
    ok('più pulsanti premuti partono tutti, una volta sola', await p.evaluate(() => window.__n) === 2);
    ok('un pulsante premuto prima di cambiare pagina non parte', await p.evaluate(() => { const c = document.querySelector('#chTesto'); return !c || !c.offsetParent; }));
    ok('il pulsante premuto parte da solo', await p.evaluate(() => !document.querySelector('#sheet').hidden && !!document.querySelector('#gq')));
    await p.evaluate(() => localStorage.setItem('ces.centro.ultimo', JSON.stringify(new Date().toISOString()))); await sincronizzato(p);
    ok('arrivati nel cloud una volta sola', cloud.t.has('note/nota-prova') && cloud.t.has('econfig/prova-blocco') && cloud.t.get('fatture/' + fid).data.cambiata === true);
    ok('nessun errore', !p.errori.length, p.errori.slice(0, 2).join(' | '));
  },

  // Stesse aperture ripetute, con le automazioni che girano: alla fine il cloud deve avere le stesse registrazioni nei due modi
  async doppioni(b) {
    const fai = async veloce => {
      const cloud = nuvola(RIGHE), p = await dispositivo(b, cloud, { veloce }); let giri = 0;
      for (let i = 0; i < 4; i++) {
        await p.evaluate(() => localStorage.removeItem('ces.centro.ultimo')); await p.apri();
        await p.waitForFunction(() => localStorage.getItem('ces.centro.ultimo'), null, { polling: 250, timeout: 60000 }); giri++; await pausa(1200); await sincronizzato(p);
        for (let k = 0; k < 3; k++) { await p.apri(); await p.waitForFunction(() => window.__pronta); await pausa(k * 60); }   // chiusa appena aperta, anche con i Conti a metà
      }
      await p.apri(); await sincronizzato(p); const d = await disco(p), e = p.errori; await p.context().close();
      return { cloud, d, giri, e, chiavi: vivi(cloud).filter(r => !/^ad-/.test(r.id)).map(r => r.col + '/' + r.id).sort(), conta: vivi(cloud).filter(r => !/^ad-/.test(r.id)).reduce((o, r) => { o[r.col] = (o[r.col] || 0) + 1; return o; }, {}) };
    };
    const [prima, dopo] = await Promise.all([fai(false), fai(true)]);
    ok('automazioni girate in tutte e due', prima.giri === 4 && dopo.giri === 4);
    ok('stesso numero di registrazioni in ogni raccolta', JSON.stringify(Object.entries(prima.conta).sort()) === JSON.stringify(Object.entries(dopo.conta).sort()), `${prima.chiavi.length} e ${dopo.chiavi.length}, all'inizio ${RIGHE.length}`);
    if (JSON.stringify(prima.chiavi) !== JSON.stringify(dopo.chiavi)) { const A = new Set(prima.chiavi), B = new Set(dopo.chiavi); console.log('    identificativi diversi:', prima.chiavi.filter(x => !B.has(x)).slice(0, 5), dopo.chiavi.filter(x => !A.has(x)).slice(0, 5)); }
    ok('sul dispositivo le stesse del cloud, niente in coda', dopo.d.vive === vivi(dopo.cloud).length && !dopo.d.coda, `${dopo.d.vive} e ${vivi(dopo.cloud).length}`);
    ok('nessun errore', !dopo.e.length && !prima.e.length, [...prima.e, ...dopo.e].slice(0, 2).join(' | '));
  },

  // Due dispositivi, uno senza rete, che cambiano la stessa registrazione
  async dispositivi(b) {
    const cloud = nuvola(RIGHE), [a, c] = await Promise.all([dispositivo(b, cloud, { veloce: true }), dispositivo(b, cloud, { veloce: false })]);
    for (const p of [a, c]) { await p.evaluate(() => localStorage.setItem('ces.centro.ultimo', JSON.stringify(new Date().toISOString()))); await p.apri(); await sincronizzato(p); }
    const n0 = vivi(cloud).length, campo = RIGHE.find(r => r.col === 'campi').id, fatt = RIGHE.filter(r => r.col === 'fatture')[5].id;
    const cambia = (p, col, id, dati) => p.evaluate(async ([col, id, dati]) => { const st = await import('./js/store.js'), { S } = await import('./js/state.js'); await st.tutto; const { id: _, ...v } = S[col].find(x => x.id === id); await st.put(col, id, { ...v, ...dati }); }, [col, id, dati]);
    // senza rete la pagina si apre lo stesso: in uso la dà la copia del service worker, qui il server locale
    await a.addInitScript(() => { if (localStorage.getItem('ces.prova.senzarete')) Object.defineProperty(navigator, 'onLine', { get: () => !localStorage.getItem('ces.prova.senzarete') }); });
    await a.evaluate(() => localStorage.setItem('ces.prova.senzarete', '1')); await a.apri();
    await cambia(a, 'campi', campo, { notaA: 'dal PC' }); await cambia(a, 'fatture', fatt, { notaA: 'dal PC' }); await a.evaluate(() => import('./js/store.js').then(m => m.put('note', 'senza-rete', { testo: 'x' })));
    await cambia(c, 'campi', campo, { notaB: 'dal telefono' }); await cambia(c, 'fatture', fatt, { notaB: 'dal telefono' }); await sincronizzato(c);
    await a.apri(); await a.evaluate(() => window.__tutto); { const q = (await disco(a)).inCoda.filter(k => !DA_SOLA.test(k)); ok('senza rete le modifiche restano in coda anche riaprendo', q.length === 3, q.join(', ')); }
    await a.evaluate(() => localStorage.removeItem('ces.prova.senzarete')); await a.apri(); await sincronizzato(a); await c.apri(); await sincronizzato(c);
    for (const k of ['campi/' + campo, 'fatture/' + fatt]) { const d = cloud.t.get(k).data; ok('unite le modifiche dei due: ' + k.split('/')[0], d.notaA === 'dal PC' && d.notaB === 'dal telefono'); }
    { const era = new Set(RIGHE.map(r => r.col + '/' + r.id)), nuove = vivi(cloud).map(r => r.col + '/' + r.id).filter(k => !era.has(k) && !DA_SOLA.test(k)); ok('una sola registrazione in più', nuove.join() === 'note/senza-rete', nuove.join(', ')); }
    const [da, dc] = await Promise.all([disco(a), disco(c)]); ok('i due dispositivi hanno le stesse registrazioni', da.vive === dc.vive && da.vive === vivi(cloud).length && !da.coda && !dc.coda, `${da.vive} e ${dc.vive}`);
    ok('nessun errore', !a.errori.length && !c.errori.length, [...a.errori, ...c.errori].slice(0, 2).join(' | '));
  },

  // La lettura dei Conti non riesce: l'app deve tornare da sola all'apertura di sempre, senza perdere niente
  async guasto(b) {
    const cloud = nuvola(RIGHE), p = await dispositivo(b, cloud, { veloce: true }); await p.evaluate(() => localStorage.setItem('ces.centro.ultimo', JSON.stringify(new Date().toISOString()))); await imposta(p, true, 'guasto'); await p.apri(); await p.waitForFunction(() => window.__pronta && window.__via);
    await Promise.all([p.waitForNavigation(), p.evaluate(() => { window.__via(); })]).catch(() => { }); await sincronizzato(p);
    const s = await p.evaluate(async () => { const m = await import('./js/state.js'); return { flag: localStorage.getItem('ces.avvioVeloce'), parziale: m.UI.parziale, fatture: m.S.fatture.length }; });
    ok("si spegne da sola e riapre con l'apertura di sempre", s.flag === '"guasto"' && !s.parziale && s.fatture >= 3461, JSON.stringify(s));
    const c = await p.evaluate(() => import('./js/state.js').then(m => m.COLS.flatMap(k => m.S[k].map(x => k + '/' + x.id)))), C = new Set(c), attese = new Set(RIGHE.map(r => r.col + '/' + r.id));
    // in più ci possono stare solo il guasto segnalato e quello che l'app scrive da sola a ogni apertura (coda degli avvisi, diario del Centro)
    const perse = [...attese].filter(k => !C.has(k)), inPiu = c.filter(k => !attese.has(k) && !/^errori\/|^e?config\/(avvisi|ad-)/.test(k));
    ok('nessuna registrazione persa o in più', !perse.length && !inPiu.length && c.length === C.size, [...perse.slice(0, 3), ...inPiu.slice(0, 3)].join(', ')); ok("il guasto è nel registro degli errori", c.some(k => k.startsWith('errori/')));
  },
};

const quali = process.argv.slice(2).filter(x => PROVE[x]), server = spawn(process.platform === 'win32' ? 'python' : 'python3', ['-m', 'http.server', PORTA, '--bind', '127.0.0.1'], { cwd: RADICE, stdio: 'ignore' });
let browser;
try {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + 'robots.txt')).ok) break; } catch { } await pausa(100); }
  browser = await chromium.launch();
  for (const k of quali.length ? quali : Object.keys(PROVE)) { console.log(k); try { await PROVE[k](browser); } catch (e) { ok(k + ' arrivata in fondo', false, e.message); } }
} finally { if (browser) await browser.close(); server.kill(); }
console.log(falliti ? `${falliti} prove NON passate` : 'Tutte passate'); process.exit(falliti ? 1 : 0);
