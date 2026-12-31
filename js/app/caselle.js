// Caselle, elenchi, file scelti, trascinamento e tasti (eventi change, input, drop e keydown di tutta l'app)
import { UI } from '../state.js';
import { $, debounce } from '../util.js';
import * as store from '../store.js';
import { closeSheet, sheetOpen, toast } from '../ui.js';
import * as MAP from '../map.js';
import { setAvvioVeloce } from '../avvio-veloce.js';
import { segna, salvata } from '../ridisegno.js';
import { importFito } from '../fitodb.js';
import { fvFile } from '../views/fotovoltaico.js';
import { misureImport } from '../views/stalle.js';
import { authUI, setTema } from '../views/impostazioni.js';
import { onChange as contiChange, onDrop as contiDrop } from '../views/conti.js';
import { arInput, arChange } from '../views/archivio.js';
import { campo as snCampo } from '../views/scansioni.js';
import { nzAct } from '../views/notizie.js';
import { avAct } from '../avvisi.js';
import { scAct } from '../views/sicurezza.js';
import { closeTn } from './menu.js';
import { render } from './disegno.js';
import { saveUI, drawer } from './naviga.js';
import { nonRiuscita, fileNonValido, traduci } from './errori-azioni.js';
import { quickSheet } from './registra.js';
import { searchSheet, searchRun } from './cerca.js';
import { restore } from './azioni-azienda.js';

document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.act || t.dataset.filter || t.dataset.nz || t.dataset.sc) salvata(t);   // si salva da sola qui sotto
  if (t.id === 'yearSel') { UI.anno = Number(t.value); return render(); }
  if (t.dataset.filter && t.tagName === 'SELECT') { UI.f[t.dataset.filter] = t.value; return render(); }
  if (t.dataset.act === 'mapImport' && t.files[0]) { MAP.importFile(t.files[0]); t.value = ''; return; }
  if (t.dataset.act === 'pacFile' && t.files[0]) { const f = t.files[0]; t.value = ''; import('../pacmappa.js').then(m => m.pacFile(f)).catch(err => fileNonValido(err)); return; }
  if (t.dataset.act === 'pacDomanda' && t.files[0]) { const f = t.files[0]; t.value = ''; import('../pacmappa.js').then(m => m.pacDomanda(f)).catch(err => fileNonValido(err)); return; }
  if (t.dataset.act === 'restore' && t.files[0]) { restore(t.files[0]); t.value = ''; return; }
  if (t.dataset.act === 'aiaImport' && t.files.length) { const fs = [...t.files]; t.value = ''; import('../views/aia-view.js').then(m => m.aiaImport(fs)).catch(err => fileNonValido(err)); return; }
  if (t.dataset.act === 'p3dFile' && t.files[0]) { const f = t.files[0]; t.value = ''; toast('Carico il modello…'); import('../views/progetto3d.js').then(m => m.caricaModello(f)).catch(err => fileNonValido(err)); return; }
  if (t.dataset.act === 'fvFile' && t.files[0]) { const f = t.files[0]; t.value = ''; fvFile(f).catch(err => fileNonValido(err)); return; }
  if (t.dataset.act === 'misureImport' && t.files[0]) { const f = t.files[0]; t.value = ''; misureImport(f).catch(err => fileNonValido(err)); return; }
  if (t.dataset.act === 'fitoImport' && t.files[0]) { const f = t.files[0]; t.value = ''; toast('Lettura della banca dati…'); importFito(f).then(n => toast('Banca dati caricata: ' + n + ' prodotti')).catch(err => fileNonValido(err)); return; }
  if (t.dataset.sc) return scAct('sc-' + t.dataset.sc, t, t.dataset).catch(err => nonRiuscita(err));
  if (t.dataset.nz) return nzAct(t.dataset.nz, t, t.dataset).catch(err => nonRiuscita(err));
  if (t.dataset.act && t.dataset.act.startsWith('nz-')) return nzAct(t.dataset.act, t, t.dataset).catch(err => nonRiuscita(err));
  if (t.dataset.act && t.dataset.act.startsWith('av-')) return avAct(t.dataset.act, t, t.dataset).catch(err => nonRiuscita(err));
  if (t.dataset.act === 'authTab') { authUI.tab = t.value; return render(); }
  if (t.dataset.act === 'avvioVeloce') { setAvvioVeloce(t.checked); toast(t.checked ? 'Apertura veloce accesa su questo dispositivo: vale dalla prossima apertura' : 'Apertura veloce spenta su questo dispositivo'); return render(); }
  if (t.dataset.act === 'tema') { setTema(t.value); return; }
  if (t.dataset.act === 'memberRole') { store.setMemberRole(t.dataset.id, t.value).then(() => toast('Permessi aggiornati')).catch(err => toast(traduci(err), 'err')).finally(() => render()); return; }
  if (t.dataset.act === 'view') { UI.view = t.dataset.v; saveUI(); return render(); }
  if (t.dataset.act === 'sn-campo') return snCampo(t);
  if (t.dataset.act && t.dataset.act.startsWith('ar-')) return arChange(t);
  if (t.dataset.act && t.dataset.act.startsWith('mf-')) { import('../views/magfatture.js').then(x => x.mfChange(t)).catch(err => nonRiuscita(err, 'Salvataggio non riuscito')); return; }
  if (t.dataset.act && t.dataset.act.startsWith('tr-')) { import('../views/tracciabilita.js').then(x => x.trChange(t)).catch(err => nonRiuscita(err, 'Salvataggio non riuscito')); return; }
  if (t.dataset.act && t.dataset.act.startsWith('c-')) { contiChange(t).catch(err => nonRiuscita(err, 'Salvataggio non riuscito')); return; }
});
['dragover', 'dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { if (ev === 'dragleave') { const z = e.target.closest && e.target.closest('#dropzone'); if (z) z.classList.remove('over'); return; } contiDrop(e); }));
document.addEventListener('input', e => {
  const t = e.target;
  if ($('#view').contains(t)) segna(t);
  if (t.dataset.filter && t.tagName === 'INPUT') { UI.f[t.dataset.filter] = t.value; render(); }
  if (t.id === 'mapSearch') searchSoon(t.value);
  if (t.id === 'gq') searchRun(t.value);
  if (t.dataset.act === 'sn-campo') snCampo(t);
  if (t.dataset.act && t.dataset.act.startsWith('ar-')) arInput(t);
});
const searchSoon = debounce(q => MAP.searchPlace(q), 450);
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.getAttribute && e.target.getAttribute('role') === 'button' && e.target.dataset.act) { e.preventDefault(); e.target.click(); return; }
  const inField = e.target.closest && e.target.closest('input,textarea,select,[contenteditable="true"]');
  if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); if (!sheetOpen()) searchSheet(); else { const i = $('#gq'); if (i) i.focus(); } return; }
  if (!inField && !e.ctrlKey && !e.metaKey && !e.altKey && !sheetOpen() && !document.documentElement.classList.contains('app-locked')) {
    if (e.key === '/') { e.preventDefault(); return searchSheet(); }
    if ((e.key === 'n' || e.key === 'N') && UI.tab !== 'mappa') { e.preventDefault(); return quickSheet(); }
  }
  if (e.key === 'Enter' && e.target.id === 'gq') { e.preventDefault(); const f = $('#gres [data-act]'); if (f) f.click(); return; }
  if (e.key === 'Escape') { if ($('.tn-dd.open')) closeTn(); else if (sheetOpen()) closeSheet(); else if (document.body.classList.contains('drawer-open')) drawer(false); else if (UI.tab === 'mappa') MAP.endMode(); }
  if (e.key === 'Enter' && e.target.id === 'mapSearch') { e.preventDefault(); MAP.searchPlace(e.target.value); }
});
