// Pulsanti della barra in alto che dicono come va: sincronizzazione e Centro automatico
import { UI } from '../state.js';
import { $, esc } from '../util.js';
import { ic } from '../icons.js';
import { sync } from '../store.js';
import { numeroDubbi, STATO as CENTRO } from '../automazioni.js';

export function syncInfo() {
  let icn = 'cloud-off', t = 'Solo su questo dispositivo', cls = 'local';
  if (sync.mode === 'cloud' && !sync.user) { icn = 'user'; t = 'Accedi per sincronizzare'; cls = 'warn'; }
  else if (sync.mode === 'cloud' && sync.user && !sync.farm) { icn = 'building-2'; t = 'Collega un\'azienda'; cls = 'warn'; }
  else if (sync.farm) {
    if (sync.status === 'syncing') { icn = 'refresh-cw'; t = 'Sincronizzo…'; cls = 'busy'; }
    else if (sync.status === 'offline' || !navigator.onLine) { icn = 'wifi-off'; t = sync.pending ? sync.pending + ' modifiche in attesa' : 'Offline'; cls = 'warn'; }
    else if (sync.status === 'error') { icn = 'triangle-alert'; t = 'Errore di sincronizzazione'; cls = 'bad'; }
    else if (sync.pending) { icn = 'cloud-upload'; t = sync.pending + ' da inviare'; cls = 'busy'; }
    else { icn = 'circle-check'; t = 'Sincronizzato'; cls = 'ok'; }
  }
  return { icn, t, cls };
}
// Pulsante del Centro automatico nella barra in alto: numero dei dati da controllare (sul telefono solo se ce ne sono)
export function autoPill() {
  const el = $('#autoBtn'); if (!el || UI.parziale) return; const n = numeroDubbi();
  const t = CENTRO.attivo ? 'Automatico: sto lavorando' : n ? 'Automatico: ' + n + ' da controllare' : 'Automatico';
  el.innerHTML = ic('zap') + (n ? `<i class="badge">${n > 99 ? '99+' : n}</i>` : '');
  el.classList.toggle('vuoto', !n && !CENTRO.attivo); el.classList.toggle('busy', CENTRO.attivo);
  el.title = t; el.setAttribute('aria-label', t); el.setAttribute('aria-current', UI.tab === 'automatico' ? 'page' : 'false');
}
export function syncPill() { const el = $('#syncBtn'); if (!el) return; const s = syncInfo(); $('#menuBtn').classList.toggle('avviso', !!sync.farm && (s.cls === 'warn' || s.cls === 'bad')); el.className = 'ab-btn sync ' + s.cls; el.innerHTML = ic(s.icn); el.title = s.t; el.setAttribute('aria-label', s.t); }
// Riga dell'account nel menu e riquadro in La mia azienda: si aggiornano da soli, senza ridisegnare la pagina
export function rigaUtente() { const si = syncInfo(); return `<span class="dr-av">${ic(sync.user ? 'user' : si.icn)}</span><span><b>${esc(sync.user ? sync.user.email : 'Nessun account')}</b><small class="${si.cls}">${esc(si.t)}</small></span>${ic('chevron-right', 'chev')}`; }
