// App Android (Capacitor): le funzioni che il browser fa da solo e la WebView no.
// Nel sito tutto resta com'era: queste funzioni lavorano solo dentro l'APK.
import { $ } from './util.js';
import { ic } from './icons.js';
import { toast } from './ui.js';

const CAP = window.Capacitor;
export const nativa = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
const P = nativa ? CAP.Plugins : {};
export const SITO = 'https://cekku.github.io/CAMPO-E-STALLA/';
const RILASCI = 'https://github.com/Cekku/CAMPO-E-STALLA/releases/latest';

/** Programma per il PC (app-pc/, Electron, 1.86.0): pagine dentro il programma, indirizzo campoestalla://app. */
export const pc = location.protocol === 'campoestalla:';

/** Indirizzo per i collegamenti nelle mail (conferma account, nuova password): nell'app e nel programma del PC è quello del sito. */
export const indirizzoPubblico = () => nativa || pc ? SITO : location.origin + location.pathname;

const base64 = blob => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => ko(r.error); r.readAsDataURL(blob); });

function avvisoFisso(testo, bottone, azione) {
  const t = $('#toast'); t.innerHTML = ic('circle-check') + `<span>${testo}</span><button class="btn sm" id="tstBtn">${bottone}</button>`;
  t.className = 'toast show sticky'; t.hidden = false;
  const chiudi = () => { t.classList.remove('show'); setTimeout(() => (t.hidden = true), 250); };
  $('#tstBtn').onclick = () => { chiudi(); azione(); };
  setTimeout(chiudi, 9000);
}

/** Salva un file nella cartella Documenti/Cecutti Hub del telefono; se non si può, apre subito Condividi. */
export async function salvaFile(nome, blob) {
  const data = await base64(blob);
  try {
    const { uri } = await P.Filesystem.writeFile({ path: 'Cecutti Hub/' + nome, data, directory: 'DOCUMENTS', recursive: true });
    avvisoFisso(`Salvato in Documenti › Cecutti Hub`, 'Condividi', () => P.Share.share({ title: nome, files: [uri] }).catch(() => { }));
  } catch (e) {
    try {
      const { uri } = await P.Filesystem.writeFile({ path: nome, data, directory: 'CACHE' });
      await P.Share.share({ title: nome, files: [uri] });
    } catch (e2) { if (!/cancel/i.test(String(e2 && e2.message))) toast('Non riesco a salvare il file: ' + (e2.message || e2), 'err'); }
  }
}

/** Stampa (o salva in PDF dal dialogo di Android) una pagina HTML completa. */
export function stampaHtml(html, titolo) {
  return P.Stampa.html({ html, titolo: titolo || 'Cecutti Hub', orizzontale: /size:\s*A4\s+landscape/i.test(html) }).catch(e => toast('Stampa non riuscita: ' + (e.message || e), 'err'));
}

/** Tasto Indietro di Android: `gestisci(puoTornare)` restituisce true se ha fatto qualcosa, altrimenti l'app va in secondo piano. */
export function alTastoIndietro(gestisci) {
  if (!nativa) return;
  P.App.addListener('backButton', ({ canGoBack }) => { if (!gestisci(canGoBack)) P.App.minimizeApp(); });
}

/** Scanner di documenti del telefono (Google, dentro l'APK dalla 1.112.0): bordi, raddrizzamento e più pagine li fa lui. */
export const scannerTelefono = () => !!(nativa && P.DocumentScanner);
const daScanner = async r => {
  const f = await P.Filesystem.readFile({ path: r.pdf.uri });
  return { bytes: Uint8Array.from(atob(f.data), c => c.charCodeAt(0)), pagine: r.pdf.pageCount };
};
/** → { bytes, pagine } | null se Marco ha chiuso lo scanner; errore se sul telefono non parte. */
export async function scansiona() {
  let r;
  try { r = await P.DocumentScanner.scanDocument({ resultFormats: 'PDF', scannerMode: 'FULL', galleryImportAllowed: true, pageLimit: 20 }); }
  catch (e) { if (/Result code: 0$/.test(String(e && e.message))) return null; throw e; }
  if (!r || !r.pdf) throw new Error('lo scanner non ha dato il PDF');
  return daScanner(r);
}
/** Se Android ha chiuso l'app mentre lo scanner era aperto, la scansione arriva qui alla riapertura. */
export function allaRiapertura(fn) {
  if (scannerTelefono()) P.App.addListener('appRestoredResult', x => { if (x.pluginId === 'DocumentScanner' && x.success && x.data && x.data.pdf) daScanner(x.data).then(fn).catch(e => toast('Scansione non recuperata: ' + (e.message || e), 'err')); });
}

const piuNuova = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
/** Controlla su GitHub se è uscito un APK più nuovo di quello installato.
 *  Le pagine arrivano dal sito e si aggiornano da sole: si confronta la versione dell'APK (App.getInfo), non quella del sito.
 *  Un APK nuovo esce solo quando cambia la parte Android (app-android/). */
export async function controllaAggiornamento(versione) {
  if (!nativa || !navigator.onLine) return;
  try {
    try { const info = await P.App.getInfo(); if (info && info.version) versione = info.version; } catch (e) { }
    // dalla 1.86.0 ogni versione ha la sua Release (programma per il PC): conta solo l'ultima che ha dentro l'APK
    const r = await fetch('https://api.github.com/repos/Cekku/CAMPO-E-STALLA/releases?per_page=20', { cache: 'no-store' }); if (!r.ok) return;
    const rel = (await r.json()).find(x => !x.draft && !x.prerelease && (x.assets || []).some(a => /\.apk$/i.test(a.name)));
    const nuova = rel ? String(rel.tag_name || '').replace(/^v/, '') : '';
    if (nuova && piuNuova(nuova, versione)) avvisoFisso(`C'è l'app nuova (${nuova})`, 'Scarica', () => window.open(rel.html_url || RILASCI, '_blank'));
  } catch (e) { }
}

// I file preparati dall'app (Excel, CSV, PDF, copie, allegati) passano tutti da un <a download> con un indirizzo blob:
// la WebView di Android non li scarica, quindi li prendo qui e li salvo con le funzioni del telefono.
if (nativa) document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[download]'); if (!a || !/^blob:/.test(a.href)) return;
  e.preventDefault();
  fetch(a.href).then(r => r.blob()).then(b => salvaFile(a.getAttribute('download') || 'file', b)).catch(err => toast('Non riesco a salvare il file: ' + err.message, 'err'));
}, true);
