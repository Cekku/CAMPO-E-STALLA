// App per telefono (Capacitor, Android e iPhone): le funzioni che il browser fa da solo e la WebView no, più quelle del telefono
// (notifiche native, fotocamera, GPS, rete; 1.88.0). Nel sito tutto resta com'era: queste funzioni lavorano solo dentro l'app.
// Dalla 1.88.0 le pagine stanno dentro l'app (scelta di Marco del 1/12/2026): note in .claude/rules/app-telefono.md.
import { $ } from './util.js';
import { ic } from './icons.js';
import { toast } from './ui.js';

const CAP = window.Capacitor;
export const nativa = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
/** 'android', 'ios' o 'web'. */
export const piattaforma = nativa && CAP.getPlatform ? CAP.getPlatform() : 'web';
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

/** Stampa (o salva in PDF dal dialogo del telefono) una pagina HTML completa. Plugin dell'app: StampaPlugin.java e StampaPlugin.swift. */
export function stampaHtml(html, titolo) {
  return P.Stampa.html({ html, titolo: titolo || 'Cecutti Hub', orizzontale: /size:\s*A4\s+landscape/i.test(html) }).catch(e => toast('Stampa non riuscita: ' + (e.message || e), 'err'));
}

/** Tasto Indietro di Android: `gestisci(puoTornare)` restituisce true se ha fatto qualcosa, altrimenti l'app va in secondo piano. */
export function alTastoIndietro(gestisci) {
  if (!nativa) return;
  P.App.addListener('backButton', ({ canGoBack }) => { if (!gestisci(canGoBack)) P.App.minimizeApp(); });
}

/* ---------------- funzioni del telefono (1.88.0) ---------------- */

// cosa sa fare questa app: lo scrive app-telefono/copia-web.mjs quando prepara le pagine (su Android le notifiche vogliono Firebase)
let _tel = null;
export const telefono = () => _tel || (_tel = nativa ? fetch('telefono.json').then(r => r.json()).catch(() => ({})) : Promise.resolve({}));

/** Posizione { lat, lon, precisione }: nell'app dal GPS del telefono, nel browser da navigator.geolocation. */
export async function posizione() {
  if (nativa && P.Geolocation) {
    try {
      const p = await P.Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 });
      return { lat: p.coords.latitude, lon: p.coords.longitude, precisione: p.coords.accuracy };
    } catch (e) {
      const m = String((e && e.message) || e);
      throw new Error(/denied|permission|permesso/i.test(m) ? 'Consenti la posizione a Cecutti Hub nelle impostazioni del telefono' : /disabled|services/i.test(m) ? 'Accendi la posizione (GPS) del telefono' : 'Posizione non disponibile: riprova all\'aperto');
    }
  }
  if (!navigator.geolocation) throw new Error('Questo dispositivo non dà la posizione');
  return new Promise((ok, ko) => navigator.geolocation.getCurrentPosition(
    p => ok({ lat: p.coords.latitude, lon: p.coords.longitude, precisione: p.coords.accuracy }),
    () => ko(new Error('Posizione non disponibile: controlla il permesso della posizione')),
    { enableHighAccuracy: true, timeout: 15000 }));
}

// "Fotografa" (caselle <input type=file capture>, es. allegati del libretto): nell'app si apre la fotocamera del telefono e la foto
// entra nella casella come se l'avesse scelta il browser (stesso evento 'change'), così le pagine non cambiano.
async function scatta(casella) {
  try {
    const f = await P.Camera.getPhoto({ source: 'CAMERA', resultType: 'uri', quality: 85, correctOrientation: true, saveToGallery: false });
    const b = await (await fetch(f.webPath)).blob();
    const ora = new Date(), d = x => String(x).padStart(2, '0');
    const nome = `foto-${ora.getFullYear()}${d(ora.getMonth() + 1)}${d(ora.getDate())}-${d(ora.getHours())}${d(ora.getMinutes())}${d(ora.getSeconds())}.${f.format || 'jpg'}`;
    const dt = new DataTransfer(); dt.items.add(new File([b], nome, { type: b.type || 'image/jpeg' }));
    casella.files = dt.files;
    casella.dispatchEvent(new Event('change', { bubbles: true }));
  } catch (e) {
    const m = String((e && e.message) || e);
    if (/cancel/i.test(m)) return;
    toast(/denied|permission/i.test(m) ? 'Consenti la fotocamera a Cecutti Hub nelle impostazioni del telefono' : 'Foto non riuscita: ' + m, 'err');
  }
}
if (nativa) document.addEventListener('click', e => {
  const c = e.target;
  if (!(c instanceof HTMLInputElement) || c.type !== 'file' || !c.hasAttribute('capture') || !P.Camera) return;
  e.preventDefault(); scatta(c);
}, true);

/** Striscia "Senza rete" in alto (nell'app e nel sito): i dati restano sul telefono e partono da soli al ritorno del segnale (store.js). */
export function avviaRete() {
  if (document.getElementById('senzaRete')) return;
  const b = document.createElement('div'); b.id = 'senzaRete'; b.className = 'senza-rete'; b.setAttribute('role', 'status');
  b.innerHTML = ic('wifi-off') + '<span>Senza rete: lavori sul telefono, i dati partono da soli quando torna il segnale.</span>';
  document.body.append(b);
  const metti = c => { b.hidden = !!c; document.body.classList.toggle('offline', !c); };
  metti(navigator.onLine);
  addEventListener('online', () => metti(true)); addEventListener('offline', () => metti(false));
  // nell'app la rete la dice il telefono (la WebView a volte non se ne accorge): al ritorno si fa partire la sincronizzazione
  if (nativa && P.Network) {
    P.Network.getStatus().then(s => metti(s.connected)).catch(() => { });
    P.Network.addListener('networkStatusChange', s => { const prima = b.hidden; metti(s.connected); if (s.connected && !prima) dispatchEvent(new Event('online')); });
  }
}

/* Notifiche native (avvisi del mattino, js/avvisi.js) al posto della Web Push, che nella WebView non c'è.
   Codice del telefono salvato in push_iscrizioni.endpoint come "fcm:<codice>" (Android, Firebase) o "apns:<codice>" (iPhone). */
export async function pushDisponibile() {
  if (!nativa || !P.PushNotifications) return false;
  return piattaforma === 'ios' || !!(await telefono()).firebase;
}
/** 'granted', 'denied' o 'prompt'. */
export async function pushPermesso() {
  try { return (await P.PushNotifications.checkPermissions()).receive; } catch (e) { return 'prompt'; }
}
/** Chiede il permesso (se `chiedi`) e restituisce il codice del telefono, già con "fcm:" o "apns:" davanti. */
export async function pushRegistra(chiedi) {
  let s = await pushPermesso();
  if (s !== 'granted' && chiedi) s = (await P.PushNotifications.requestPermissions()).receive;
  if (s !== 'granted') throw new Error(s === 'denied' ? 'Le notifiche di Cecutti Hub sono bloccate: sbloccale nelle impostazioni del telefono (App → Cecutti Hub → Notifiche), poi torna qui.' : 'Senza il permesso per le notifiche gli avvisi non possono arrivare.');
  if (piattaforma === 'android') await P.PushNotifications.createChannel({ id: 'avvisi', name: 'Avvisi del mattino', description: 'Carenze, mezzi, magazzino e fatture', importance: 4, visibility: 1 }).catch(() => { });
  const codice = await new Promise((ok, ko) => {
    const via = []; let finito = false;
    const fine = (f, x) => { if (finito) return; finito = true; clearTimeout(t); via.forEach(h => Promise.resolve(h).then(x => x.remove()).catch(() => { })); f(x); };
    const t = setTimeout(() => fine(ko, new Error('Il telefono non ha dato il codice per le notifiche: controlla la rete e riprova.')), 20000);
    via.push(P.PushNotifications.addListener('registration', r => fine(ok, r.value)));
    via.push(P.PushNotifications.addListener('registrationError', e => fine(ko, new Error('Registrazione delle notifiche non riuscita: ' + ((e && e.error) || e)))));
    P.PushNotifications.register().catch(e => fine(ko, e));
  });
  if (!codice) throw new Error('Il telefono non ha dato il codice per le notifiche.');
  return (piattaforma === 'ios' ? 'apns:' : 'fcm:') + codice;
}
/** Annulla il codice del telefono (come unsubscribe del browser): se la riga in push_iscrizioni non si è potuta togliere (senza rete),
 *  il servizio risponde "non registrato" al primo invio e la funzione la toglie da sola. */
export async function pushTogli() {
  if (!nativa || !P.PushNotifications) return;
  try { await P.PushNotifications.unregister(); } catch (e) { }
}
/** Notifica toccata (anche ad app chiusa: Capacitor la tiene finché qualcuno ascolta) → `tocco(go)`.
 *  Con l'app aperta su Android la notifica non compare da sola: arriva ad `aperta(titolo, testo)`. */
export function pushAscolta(tocco, aperta) {
  if (!nativa || !P.PushNotifications) return;
  P.PushNotifications.addListener('pushNotificationActionPerformed', a => {
    const d = (a && a.notification && a.notification.data) || {};
    let go = d.go; try { if (typeof go === 'string') go = JSON.parse(go); } catch (e) { go = null; }
    tocco(go);
  });
  if (piattaforma === 'android') P.PushNotifications.addListener('pushNotificationReceived', n => aperta(n.title || 'Cecutti Hub', n.body || ''));
}

const piuNuova = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
/** Controlla su GitHub se è uscito un APK più nuovo di quello installato (solo Android: su iPhone avvisa TestFlight).
 *  Dalla 1.88.0 le pagine sono dentro l'app e GitHub Actions rifà l'APK a ogni versione (.github/workflows/apk.yml). */
export async function controllaAggiornamento(versione) {
  if (!nativa || piattaforma !== 'android' || !navigator.onLine) return;
  try {
    try { const info = await P.App.getInfo(); if (info && info.version) versione = info.version; } catch (e) { }
    // dalla 1.86.0 ogni versione ha la sua Release (programma per il PC): conta solo l'ultima che ha dentro l'APK
    const r = await fetch('https://api.github.com/repos/Cekku/CAMPO-E-STALLA/releases?per_page=20', { cache: 'no-store' }); if (!r.ok) return;
    const rel = (await r.json()).find(x => !x.draft && !x.prerelease && (x.assets || []).some(a => /\.apk$/i.test(a.name)));
    const nuova = rel ? String(rel.tag_name || '').replace(/^v/, '') : '';
    // app 1.70-1.87 (apriva il sito): con la nuova le pagine stanno dentro, cambia l'indirizzo e si rifà l'accesso
    const dalSito = location.hostname !== 'localhost';
    if (nuova && piuNuova(nuova, versione)) avvisoFisso(dalSito ? `C'è l'app nuova (${nuova}): aspetta che i dati siano sincronizzati, poi installala e rifai l'accesso` : `C'è l'app nuova (${nuova})`, 'Scarica', () => window.open(rel.html_url || RILASCI, '_blank'));
  } catch (e) { }
}

// I file preparati dall'app (Excel, CSV, PDF, copie, allegati) passano tutti da un <a download> con un indirizzo blob:
// la WebView di Android non li scarica, quindi li prendo qui e li salvo con le funzioni del telefono.
if (nativa) document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[download]'); if (!a || !/^blob:/.test(a.href)) return;
  e.preventDefault();
  fetch(a.href).then(r => r.blob()).then(b => salvaFile(a.getAttribute('download') || 'file', b)).catch(err => toast('Non riesco a salvare il file: ' + err.message, 'err'));
}, true);
