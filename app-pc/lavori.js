// Lavori del PC che prima partivano dai .bat e dalle attività di Windows (scelta di Marco del 30/11/2026: "tutto al programma"):
// ponte dell'archivio (porta 1236) tenuto acceso con ponte-guardiano.py, file nuovi dell'archivio ogni 2 ore dalle 7 alle 21,
// rilettura delle scansioni vecchie una volta al giorno, comandi a richiesta, stato per l'icona vicino all'orologio.
// I programmi Python restano quelli della cartella del progetto (strumenti/), con il Python installato sul PC.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const os = require('node:os');
const { spawn, execFile } = require('node:child_process');

const ORIGINE = 'campoestalla://app';                  // ammessa da ponte-archivio.py e ponte-lmstudio.py
const DATI = process.env.ARCHIVIO_DATI || path.join(os.homedir(), 'ArchivioAzienda');
const LOG = path.join(DATI, 'programma-pc-log.txt');
const ATTIVITA = ['Archivio documenti - ponte', 'Archivio documenti - file nuovi', 'Archivio documenti - scansioni vecchie'];
const ORE_NUOVI = [7, 21.5];                           // finestra dei giri dei file nuovi (come l'attività di prima)
const OGNI_NUOVI = 2 * 3600e3;

let imp = {}, fileImp = '', avvisa = () => {}, cambiato = () => {};
const inCorso = {};                                    // nome del lavoro -> processo
const stato = { ponte: 'controllo', versionePonte: null, ultimoAggiornamento: null, copia: null, ponteVecchioRiacceso: false };

/* ---------- impostazioni (nella cartella del programma in AppData) ---------- */
function carica(cartellaUtente) {
  fileImp = path.join(cartellaUtente, 'impostazioni.json');
  try { imp = JSON.parse(fs.readFileSync(fileImp, 'utf8')); } catch { imp = {}; }
  return imp;
}
function salva() { try { fs.writeFileSync(fileImp, JSON.stringify(imp, null, 2)); } catch (e) { scrivi('impostazioni non salvate: ' + e.message); } }

function scrivi(testo) {
  try {
    fs.mkdirSync(DATI, { recursive: true });
    if (fs.existsSync(LOG) && fs.statSync(LOG).size > 300_000) {           // tiene l'ultima metà
      const t = fs.readFileSync(LOG, 'utf8'); fs.writeFileSync(LOG, t.slice(t.length / 2).replace(/^[^\n]*\n/, ''));
    }
    const d = new Date(), z = n => String(n).padStart(2, '0');
    fs.appendFileSync(LOG, `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}  ${testo}\n`);
  } catch { /* il registro non deve fermare niente */ }
}

const ps = comando => new Promise(ok => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', comando],
  { windowsHide: true, timeout: 60e3 }, (err, out) => ok({ err, out: String(out || '').trim() })));
const esiste = p => { try { return !!p && fs.existsSync(p); } catch { return false; } };
const archivio = () => imp.cartella && path.join(imp.cartella, 'strumenti', 'archivio');
const valida = c => esiste(path.join(c || '', 'strumenti', 'archivio', 'ponte-guardiano.py'));

/* ---------- dove sono il progetto e Python ---------- */
async function trova() {
  if (!valida(imp.cartella)) {
    imp.cartella = null;
    // 1) dall'attività di Windows del ponte (la sua cartella di lavoro è strumenti\archivio)
    const r = await ps(`(Get-ScheduledTask -TaskName '${ATTIVITA[0]}' -ErrorAction SilentlyContinue).Actions[0].WorkingDirectory`);
    const dalTask = r.out && path.resolve(r.out, '..', '..');
    // 2) i posti soliti
    const casa = os.homedir();
    const posti = [dalTask, ...['OneDrive\\Desktop', 'Desktop', 'OneDrive\\Documenti', 'Documents'].map(d => path.join(casa, d, 'PROGETTO CAMPO E STALLA'))];
    imp.cartella = posti.find(valida) || null;
  }
  if (!esiste(imp.python)) {
    const r = await ps(`(Get-Command pythonw.exe -ErrorAction SilentlyContinue).Source; (Get-ScheduledTask -TaskName '${ATTIVITA[0]}' -ErrorAction SilentlyContinue).Actions[0].Execute`);
    imp.python = r.out.split(/\r?\n/).map(s => s.trim()).find(esiste) || null;
  }
  salva();
  return { cartella: imp.cartella, python: imp.python };
}
function usaCartella(c) { if (!valida(c)) return false; imp.cartella = c; salva(); return true; }

/* ---------- attività di Windows: si spengono (non si cancellano) quando il programma prende i lavori ---------- */
async function attivita(accese) {
  const nomi = ATTIVITA.map(n => `'${n}'`).join(',');
  const verbo = accese ? 'Enable-ScheduledTask' : 'Disable-ScheduledTask';
  const r = await ps(`foreach ($n in @(${nomi})) { $t = Get-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue; if ($t) { try { $t | ${verbo} -ErrorAction Stop | Out-Null; Write-Output $n } catch { Write-Output "ERRORE $n" } } }`);
  if (r.err || /ERRORE/.test(r.out)) avvisa('Attività di Windows', `Non riesco a ${accese ? 'riaccenderle' : 'spegnerle'} tutte: ${r.out.replace(/\r?\n/g, ', ') || 'errore di PowerShell'}`);
  else { imp.attivitaSpente = !accese; salva(); }
  scrivi(`attività di Windows ${accese ? 'riaccese' : 'spente'}: ${r.out.replace(/\r?\n/g, ', ') || 'nessuna trovata'}`);
  return r.out;
}

/* ---------- ponte ---------- */
function chiedi(porta, percorso, ms = 20000) {
  return new Promise(ok => {
    const q = http.get({ host: '127.0.0.1', port: porta, path: percorso, headers: { Origin: ORIGINE }, timeout: ms }, r => {
      let b = ''; r.setEncoding('utf8'); r.on('data', d => { b += d; });
      r.on('end', () => { let j = null; try { j = JSON.parse(b); } catch { /* non JSON */ } ok({ codice: r.statusCode, j }); });
    });
    q.on('timeout', () => { q.destroy(); ok({ codice: 0 }); });
    q.on('error', e => ok({ codice: e.code === 'ECONNREFUSED' ? -1 : 0 }));
  });
}

function lanciaStaccato(script, args, cwd) {
  if (!imp.python) return false;
  const p = spawn(imp.python, [script, ...args], { cwd, detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, PYTHONUTF8: '1' } });
  p.on('error', e => scrivi(`${script} non partito: ${e.message}`));
  p.unref();
  return true;
}

function accendiPonte() {
  if (!archivio()) return false;
  scrivi('accendo il guardiano del ponte');
  return lanciaStaccato('ponte-guardiano.py', [], archivio());        // un guardiano solo alla volta (mutex nel guardiano)
}
async function spegniPonte() {
  await ps(`Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'ponte-(guardiano|archivio)\\.py' } | Sort-Object { $_.CommandLine -notmatch 'guardiano' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`);
  scrivi('ponte spento');
}
async function riaccendiPonte() {
  imp.ponteSpento = false; salva();
  await spegniPonte();
  await new Promise(r => setTimeout(r, 2000));
  accendiPonte();
  for (let i = 0; i < 20; i++) {                         // aspetta che risponda (fino a ~40 s)
    await new Promise(r => setTimeout(r, 2000));
    if ((await chiedi(1236, '/stato', 3000)).codice === 200) break;
  }
  return controlla();
}
async function lasciaSpento() { imp.ponteSpento = true; salva(); await spegniPonte(); return controlla(); }

/* ---------- copia di sicurezza: il file più recente copia-AAAA-MM-GG.json.gz ---------- */
function ultimaCopia() {
  try {
    const n = fs.readdirSync(path.join(DATI, 'copie-sicurezza')).map(f => (f.match(/^copia-(\d{4}-\d{2}-\d{2})\.json\.gz$/) || [])[1]).filter(Boolean).sort();
    return n.length ? n[n.length - 1] : null;
  } catch { return null; }
}

/* ---------- controllo periodico ---------- */
let guasti = 0, mancaDetto = false;
async function controlla() {
  const r = await chiedi(1236, '/stato');
  const prima = stato.ponte;
  if (r.codice === 200 && r.j) {
    guasti = 0;
    stato.ponte = 'acceso'; stato.versionePonte = r.j.versione;
    stato.ultimoAggiornamento = (r.j.ultimo_aggiornamento && r.j.ultimo_aggiornamento.quando) || null;
  } else if (r.codice === 403 && !stato.ponteVecchioRiacceso) {
    // un ponte acceso prima dell'aggiornamento che non conosce ancora il programma: si riaccende una volta
    stato.ponteVecchioRiacceso = true; stato.ponte = 'vecchio';
    scrivi('il ponte acceso non ammette il programma (versione vecchia): lo riaccendo');
    riaccendiPonte();
  } else if (imp.ponteSpento) {
    stato.ponte = 'spento-da-te';
  } else {
    stato.ponte = r.codice === 403 ? 'vecchio' : 'spento';
    guasti++;
    if (guasti === 1 || guasti % 5 === 0) accendiPonte();            // subito, poi ogni 5 controlli se non torna
    if (guasti === 3) avvisa('Il ponte dell\'archivio non risponde', 'Provo a riaccenderlo. Se resta spento: icona di Campo e Stalla vicino all\'orologio → Riaccendi il ponte.');
  }
  stato.copia = ultimaCopia();
  if (prima !== stato.ponte) cambiato();
  return stato;
}

/* ---------- lavori dell'archivio ---------- */
function lavoro(nome, script, args, cwd, fine) {
  if (inCorso[nome]) return false;
  if (!imp.python || !cwd) {
    if (!mancaDetto) { mancaDetto = true; avvisa('Manca Python o la cartella del progetto', 'Icona vicino all\'orologio → Impostazioni → Cartella del progetto.'); }
    return false;
  }
  scrivi(`${nome}: parte (${[script, ...args].join(' ')})`);
  // staccato e con l'uscita in un file: se il programma si chiude o si aggiorna, il lavoro va avanti fino in fondo
  const uscita = path.join(DATI, `programma-pc-${nome}.txt`);
  let fd = 'ignore';
  try { fs.mkdirSync(DATI, { recursive: true }); fd = fs.openSync(uscita, 'w'); } catch { /* senza file */ }
  const p = spawn(imp.python, ['-u', script, ...args], { cwd, detached: true, windowsHide: true, stdio: ['ignore', fd, fd], env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' } });
  if (typeof fd === 'number') fs.closeSync(fd);
  p.unref();
  inCorso[nome] = p; cambiato();
  let coda = '';
  const chiudi = codice => {
    if (inCorso[nome] !== p) return;
    delete inCorso[nome];
    try { coda = fs.readFileSync(uscita, 'utf8').slice(-4000); } catch { /* niente uscita */ }
    const ultima = coda.trim().split(/\r?\n/).slice(-3).join(' | ');
    scrivi(`${nome}: finito con codice ${codice}${ultima ? ' — ' + ultima : ''}`);
    imp.ultimi = { ...(imp.ultimi || {}), [nome]: { quando: new Date().toISOString(), codice } }; salva();
    if (fine) fine(codice, ultima);
    cambiato();
  };
  p.on('error', e => { scrivi(`${nome}: ${e.message}`); chiudi(-1); });
  p.on('exit', chiudi);
  return true;
}

const COMANDI = {
  nuovi: { titolo: 'Leggi i file nuovi', args: ['archivio.py', 'nuovi', '--log'] },
  scansiona: { titolo: 'Scansiona tutto', args: ['archivio.py', 'scansiona'], poi: 'doppioni' },
  doppioni: { titolo: 'Cerca i doppioni', args: ['archivio.py', 'doppioni'] },
  rileggi: { titolo: 'Rileggi le scansioni (10 ore)', args: ['archivio.py', 'rileggi-ocr', '--minuti', '600'] },
  ocr: { titolo: 'Scansioni vecchie (2 ore)', args: ['archivio.py', 'ocr-avvio', '--minuti', '120'] },
};
function avvia(nome, aMano) {
  const c = COMANDI[nome];
  return lavoro(nome, c.args[0], c.args.slice(1), archivio(), (codice, ultima) => {
    if (c.poi && codice === 0) avvia(c.poi, aMano);
    if (codice !== 0) avvisa(`${c.titolo}: non è andato a buon fine`, (ultima || 'Errore') + ' — dettagli in ArchivioAzienda\\programma-pc-log.txt');
    else if (aMano) avvisa(`${c.titolo}: fatto`, ultima || '');
  });
}

function avviaIaPc() {                                       // ponte di LM Studio (porta 1235), se non è già acceso
  if (!imp.cartella) return false;
  return chiedi(1235, '/v1/models', 3000).then(r => {
    if (r.codice !== -1) { avvisa('IA sul PC', 'Il ponte di LM Studio è già acceso.'); return true; }
    scrivi('accendo il ponte di LM Studio');
    return lanciaStaccato('ponte-lmstudio.py', [], path.join(imp.cartella, 'strumenti'));
  });
}

/* ---------- orari: file nuovi ogni 2 ore dalle 7 alle 21:30, scansioni vecchie una volta al giorno ---------- */
function giro() {
  const ora = new Date(), h = ora.getHours() + ora.getMinutes() / 60;
  const fatto = Math.max(Date.parse((imp.ultimi && imp.ultimi.nuovi && imp.ultimi.nuovi.quando) || 0) || 0, Date.parse(stato.ultimoAggiornamento || 0) || 0);
  if (h >= ORE_NUOVI[0] && h <= ORE_NUOVI[1] && Date.now() - fatto >= OGNI_NUOVI - 5 * 60e3) avvia('nuovi');
  const oggi = ora.toLocaleDateString('sv-SE');             // AAAA-MM-GG del giorno di qui
  if (imp.ocrGiorno !== oggi && Date.now() - avviato >= 10 * 60e3 && !inCorso.nuovi && !inCorso.rileggi) {
    imp.ocrGiorno = oggi; salva(); avvia('ocr');
  }
}

let avviato = Date.now();
function parti(opzioni) {
  avvisa = opzioni.avvisa; cambiato = opzioni.cambiato;
  avviato = Date.now();
  if (!imp.ponteSpento) accendiPonte();
  setTimeout(controlla, 5000);
  setInterval(controlla, 60e3);
  setTimeout(giro, 3 * 60e3);
  setInterval(giro, 5 * 60e3);
}

module.exports = {
  DATI, LOG, ATTIVITA, COMANDI, stato, inCorso, imp: () => imp,
  carica, salva, trova, usaCartella, attivita, parti, controlla, riaccendiPonte, lasciaSpento, avvia, avviaIaPc, scrivi,
};
