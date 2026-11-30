// Cecutti Hub per il PC (Electron, dal 30/11/2026; fino alla 1.86.0 "Campo e Stalla"). Una finestra con l'app (pagine dentro il programma, indirizzo campoestalla://app),
// icona vicino all'orologio con lo stato e i comandi che prima erano nei .bat, avvio con Windows, aggiornamenti dalle Release di GitHub.
// I lavori del PC (ponte, giri dell'archivio) sono in lavori.js. Note in .claude/rules/app-pc.md.
'use strict';
const { app, BrowserWindow, Tray, Menu, Notification, protocol, shell, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const L = require('./lavori.js');
const { icona } = require('./icona.js');

const SCHEMA = 'campoestalla', HOST = 'app';
const SITO = path.join(__dirname, 'sito');
let NASCOSTO = process.argv.includes('--nascosto');        // all'avvio di Windows (o dopo un aggiornamento a finestra chiusa): solo l'icona
const VERSIONE = (() => { try { return fs.readFileSync(path.join(SITO, 'js', 'version.js'), 'utf8').match(/VERSION = '([\d.]+)'/)[1]; } catch { return app.getVersion(); } })();

protocol.registerSchemesAsPrivileged([{ scheme: SCHEMA, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } }]);
app.setAppUserModelId('it.cecutti.campoestalla.pc');
// Dalla 1.87.0 il programma si chiama "Cecutti Hub": i dati (accesso, IndexedDB, impostazioni) restano nella cartella di prima,
// che Electron ricava dal nome del programma. Va messa prima del blocco "un programma solo" (anche lui sta lì dentro).
app.setPath('userData', path.join(app.getPath('appData'), 'Campo e Stalla'));
const NOME = 'Cecutti Hub';

if (!app.requestSingleInstanceLock()) { app.quit(); return; }   // un programma solo: il secondo doppio clic mostra il primo

let fin = null, tray = null, esco = false, aggiornamento = null, nascostoDa = 0, primaVoltaNascosto = true;

/* ---------- pagine dentro il programma ---------- */
const TIPI = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary',
  '.gz': 'application/gzip', '.txt': 'text/plain; charset=utf-8', '.pfb': 'application/octet-stream', '.bcmap': 'application/octet-stream',
};
function pagine() {
  protocol.handle(SCHEMA, async req => {
    const u = new URL(req.url);
    if (u.host !== HOST) return new Response('', { status: 404 });
    let p = decodeURIComponent(u.pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.normalize(path.join(SITO, p));
    if (!f.startsWith(SITO + path.sep)) return new Response('', { status: 403 });
    try {
      const dati = await fs.promises.readFile(f);
      return new Response(dati, { headers: { 'content-type': TIPI[path.extname(f).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' } });
    } catch { return new Response('', { status: 404 }); }
  });
}

/* ---------- finestra ---------- */
function finestra() {
  const imp = L.imp(), b = imp.finestra || {};
  fin = new BrowserWindow({
    width: b.width || 1280, height: b.height || 860, x: b.x, y: b.y, minWidth: 360, minHeight: 500,
    show: false, title: NOME, backgroundColor: '#F3EFE4', autoHideMenuBar: true,
    icon: path.join(SITO, 'icons', 'icon-512.png'),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  if (b.massima) fin.maximize();
  fin.once('ready-to-show', () => { if (!NASCOSTO) fin.show(); });
  const ricorda = () => {
    if (!fin || fin.isMinimized()) return;
    L.imp().finestra = { ...(fin.isMaximized() ? (L.imp().finestra || {}) : fin.getBounds()), massima: fin.isMaximized() };
  };
  fin.on('resize', ricorda); fin.on('move', ricorda);
  fin.on('close', e => {
    ricorda(); L.salva();
    if (esco) return;
    e.preventDefault(); fin.hide(); nascostoDa = Date.now();
    if (primaVoltaNascosto) { primaVoltaNascosto = false; avvisa(NOME + ' resta acceso', 'Il ponte e l\'archivio continuano a lavorare. Lo riapri dall\'icona vicino all\'orologio.'); }
    menu();
  });
  fin.on('show', () => { nascostoDa = 0; menu(); });
  fin.webContents.loadURL(`${SCHEMA}://${HOST}/index.html`);
}

// Regole per tutte le finestre del programma (anche quelle di stampa aperte dall'app)
function regole(wc) {
  wc.setWindowOpenHandler(({ url }) => {
    // finestre di stampa e anteprime fatte dall'app (about:blank, blob:) restano nel programma; i siti fuori vanno nel browser
    if (!url || url === 'about:blank' || url.startsWith('blob:') || url.startsWith(`${SCHEMA}://${HOST}/`))
      return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: path.join(SITO, 'icons', 'icon-512.png') } };
    if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    if (url.startsWith(`${SCHEMA}://${HOST}/`) || url === 'about:blank' || url.startsWith(`blob:${SCHEMA}://${HOST}/`)) return;
    e.preventDefault();
    if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url);
  });
}
app.on('web-contents-created', (_, wc) => regole(wc));
function mostra() {
  if (!fin) return finestra();
  if (fin.isMinimized()) fin.restore();
  fin.show(); fin.focus();
}

/* ---------- avvisi di Windows ---------- */
function avvisa(titolo, testo) {
  try { if (Notification.isSupported()) { const n = new Notification({ title: titolo, body: testo || '', icon: path.join(SITO, 'icons', 'icon-192.png') }); n.on('click', mostra); n.show(); return; } } catch { /* sotto */ }
  if (tray) tray.displayBalloon({ title: titolo, content: testo || ' ' });
}

/* ---------- icona vicino all'orologio ---------- */
const dataIt = s => { if (!s) return 'mai'; const d = new Date(s); if (isNaN(d)) return String(s); const oggi = new Date().toDateString() === d.toDateString();
  return (oggi ? 'oggi' : d.toLocaleDateString('it-IT', { day: 'numeric', month: 'numeric' })) + (String(s).length > 10 ? ' alle ' + d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : ''); };

function testoPonte() {
  const s = L.stato;
  return { acceso: `acceso (versione ${s.versionePonte})`, spento: 'spento: provo a riaccenderlo', 'spento-da-te': 'spento da te', vecchio: 'versione vecchia: lo riaccendo', controllo: 'controllo…' }[s.ponte] || s.ponte;
}
function testoArchivio() {
  if (L.inCorso.nuovi || L.inCorso.scansiona || L.inCorso.doppioni) return 'giro in corso…';
  const u = L.imp().ultimi && L.imp().ultimi.nuovi;
  const quando = [L.stato.ultimoAggiornamento, u && u.quando].filter(Boolean).sort().pop();
  return `ultimo giro ${dataIt(quando)}` + (u && u.codice !== 0 && u.quando === quando ? ' (con errori)' : '');
}
function testoCopia() {
  const c = L.stato.copia;
  if (!c) return 'nessuna sul PC';
  const giorni = Math.floor((Date.now() - Date.parse(c + 'T12:00:00')) / 864e5);
  return dataIt(c) + (giorni > 8 ? ` (${giorni} giorni fa: apri l'app per farne una)` : '');
}

function menu() {
  if (!tray) return;
  const s = L.stato, imp = L.imp(), dati = L.DATI, occ = n => !!L.inCorso[n];
  const colore = s.ponte === 'acceso' ? 'verde' : s.ponte === 'spento-da-te' ? 'grigio' : s.ponte === 'controllo' ? 'giallo' : 'rosso';
  tray.setImage(icona(colore));
  tray.setToolTip(`${NOME} ${VERSIONE}\nPonte: ${testoPonte()}\nArchivio: ${testoArchivio()}`);
  const apri = (label, p) => ({ label, enabled: fs.existsSync(p), click: () => shell.openPath(p) });
  const cart = imp.cartella || '';
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Apri ' + NOME, click: mostra },
    ...(aggiornamento ? [{ label: `Aggiorna ora alla ${aggiornamento}`, click: installa }] : []),
    { type: 'separator' },
    { label: `Ponte dell'archivio: ${testoPonte()}`, enabled: false },
    { label: `Archivio: ${testoArchivio()}`, enabled: false },
    { label: `Copia di sicurezza: ${testoCopia()}`, enabled: false },
    { type: 'separator' },
    { label: 'Ponte dell\'archivio', submenu: [
      { label: 'Riaccendi il ponte', click: () => L.riaccendiPonte().then(() => { menu(); avvisa('Ponte dell\'archivio', L.stato.ponte === 'acceso' ? 'Il ponte risponde.' : 'Il ponte non risponde ancora: guarda il registro del ponte.'); }) },
      { label: 'Spegni il ponte (resta spento finché non lo riaccendi)', click: () => L.lasciaSpento().then(menu) },
      apri('Registro del ponte', path.join(dati, 'ponte-log.txt')),
    ] },
    { label: 'Archivio dei documenti', submenu: [
      { label: occ('nuovi') ? 'Lettura dei file nuovi in corso…' : 'Leggi subito i file nuovi', enabled: !occ('nuovi'), click: () => L.avvia('nuovi', true) },
      { label: occ('scansiona') || occ('doppioni') ? 'Scansione in corso…' : 'Scansiona tutto (rifà l\'elenco dei file)', enabled: !occ('scansiona') && !occ('doppioni'), click: () => L.avvia('scansiona', true) },
      { label: occ('rileggi') ? 'Rilettura delle scansioni in corso…' : 'Rileggi le scansioni vecchie (10 ore, di notte)', enabled: !occ('rileggi'), click: () => L.avvia('rileggi', true) },
      { type: 'separator' },
      apri('Archivio classificato (Excel)', path.join(dati, 'archivio-classificato.xlsx')),
      apri('Cartella ArchivioAzienda', dati),
      apri('Registro dei giri', L.LOG),
    ] },
    { label: 'IA sul PC: accendi il ponte di LM Studio', click: () => L.avviaIaPc() },
    { label: 'Apri', submenu: [
      apri('Copie di sicurezza', path.join(dati, 'copie-sicurezza')),
      apri('Piano 10 su 10: a che punto siamo', path.join(dati, 'piano-10', 'stato.md')),
      apri('Guida completa (LEGGIMI)', path.join(cart, 'LEGGIMI.md')),
      apri('Cartella del progetto', cart),
    ] },
    { type: 'separator' },
    { label: 'Impostazioni', submenu: [
      { label: 'Parti con Windows', type: 'checkbox', checked: app.getLoginItemSettings({ args: ['--nascosto'] }).openAtLogin,
        click: i => { app.setLoginItemSettings({ openAtLogin: i.checked, args: ['--nascosto'] }); imp.avvioSpento = !i.checked; L.salva(); menu(); } },
      { label: imp.attivitaSpente ? 'Ridai i lavori alle attività di Windows' : 'Spegni le attività di Windows (lavori al programma)',
        click: () => (imp.attivitaSpente ? L.attivita(true) : L.attivita(false)).then(menu) },
      { label: 'Cartella del progetto…', click: scegliCartella },
      { label: 'Cerca aggiornamenti', enabled: app.isPackaged, click: () => cerca(true) },
      { label: `Versione ${VERSIONE}`, enabled: false },
    ] },
    { label: 'Esci (il ponte resta acceso)', click: () => { esco = true; app.quit(); } },
  ]));
}

async function scegliCartella() {
  const r = await dialog.showOpenDialog({ title: 'Dov\'è la cartella PROGETTO CAMPO E STALLA?', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return false;
  if (!L.usaCartella(r.filePaths[0])) { dialog.showErrorBox('Cartella sbagliata', 'In questa cartella non c\'è strumenti\\archivio\\ponte-guardiano.py. Scegli la cartella del progetto.'); return false; }
  menu();
  return true;
}

/* ---------- aggiornamenti dalle Release di GitHub ---------- */
let updater = null;
function aggiornamenti() {
  if (!app.isPackaged) return;
  updater = require('electron-updater').autoUpdater;
  updater.autoDownload = true; updater.autoInstallOnAppQuit = true;
  updater.on('update-downloaded', info => {
    aggiornamento = info.version; menu();
    avvisa(`${NOME} ${info.version} è pronto`, 'Si mette da solo quando la finestra è chiusa da 10 minuti, oppure subito dall\'icona vicino all\'orologio.');
  });
  updater.on('error', e => L.scrivi('aggiornamento: ' + (e && e.message ? e.message.split('\n')[0] : e)));
  setTimeout(() => cerca(false), 60e3);
  setInterval(() => cerca(false), 3 * 3600e3);
  // come nel sito: l'aggiornamento si mette quando nessuno sta usando la finestra
  // (e niente lavori dell'archivio partiti da qui ancora in corso: vanno avanti anche da soli, ma il registro li perderebbe)
  setInterval(() => { if (aggiornamento && nascostoDa && Date.now() - nascostoDa > 10 * 60e3 && !Object.keys(L.inCorso).length) installa(); }, 60e3);
}
async function cerca(aMano) {
  if (!updater) return;
  try {
    const r = await updater.checkForUpdates();
    if (aMano && (!r || !r.isUpdateAvailable)) avvisa(NOME, `Hai già l'ultima versione (${VERSIONE}).`);
  } catch (e) { if (aMano) avvisa('Aggiornamenti', 'Non riesco a controllare: manca la rete?'); }
}
function installa() {
  if (!fin || !fin.isVisible()) { L.imp().riapriNascosto = true; L.salva(); }   // dopo l'aggiornamento torna solo vicino all'orologio
  esco = true; L.scrivi(`aggiorno il programma alla ${aggiornamento}`); updater.quitAndInstall(true, true); }

/* ---------- avvio ---------- */
app.on('second-instance', mostra);
app.on('window-all-closed', () => { /* resta vicino all'orologio */ });
app.on('before-quit', () => { esco = true; });

app.whenReady().then(async () => {
  L.carica(app.getPath('userData'));
  if (L.imp().riapriNascosto) { NASCOSTO = true; delete L.imp().riapriNascosto; L.salva(); }
  if (NASCOSTO) nascostoDa = Date.now();                    // partito nascosto: conta come finestra chiusa per gli aggiornamenti
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'Vista', submenu: [
    { role: 'reload', label: 'Ricarica' }, { role: 'forceReload', label: 'Ricarica tutto' }, { type: 'separator' },
    { role: 'zoomIn', label: 'Più grande' }, { role: 'zoomOut', label: 'Più piccolo' }, { role: 'resetZoom', label: 'Grandezza normale' },
    { role: 'togglefullscreen', label: 'Schermo intero' }, { type: 'separator' }, { role: 'toggleDevTools', label: 'Strumenti per sviluppatori' },
  ] }]));
  pagine();
  tray = new Tray(icona('giallo'));
  tray.on('click', mostra);
  menu();
  finestra();
  const primaVolta = !L.imp().avviato;
  // a ogni avvio: il percorso del programma può cambiare (1.87.0: "Campo e Stalla.exe" → "Cecutti Hub.exe"); stessa voce del registro (AppUserModelId)
  if (app.isPackaged && L.imp().avvioSpento === undefined) {      // 1.87.0: la scelta fatta nella 1.86.0 stava solo nel registro
    const voce = p => app.getLoginItemSettings({ path: p, args: ['--nascosto'] }).openAtLogin;
    L.imp().avvioSpento = !!L.imp().avviato && !voce(process.execPath) && !voce(path.join(path.dirname(process.execPath), 'Campo e Stalla.exe'));
    L.salva();
  }
  if (app.isPackaged && !L.imp().avvioSpento) app.setLoginItemSettings({ openAtLogin: true, args: ['--nascosto'] });

  const t = await L.trova();
  if (!t.cartella) { mostra(); await dialog.showMessageBox({ type: 'info', title: NOME, message: 'Non trovo la cartella del progetto', detail: 'Serve per accendere il ponte dell\'archivio. Scegli la cartella PROGETTO CAMPO E STALLA (quella con dentro "strumenti").' }); await scegliCartella(); }
  if (!t.python) avvisa('Non trovo Python', 'Il ponte e l\'archivio hanno bisogno di Python installato sul PC.');
  if (primaVolta) {
    L.imp().avviato = new Date().toISOString();
    if (app.isPackaged) await L.attivita(false);           // scelta di Marco: tutto al programma (le attività si possono riaccendere da Impostazioni)
    L.salva();
  }
  L.parti({ avvisa, cambiato: menu });
  L.scrivi(`programma ${VERSIONE} avviato${NASCOSTO ? ' con Windows' : ''}`);
  aggiornamenti();
  setInterval(menu, 60e3);
});
