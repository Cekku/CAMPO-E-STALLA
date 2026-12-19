// Vigore (NDVI) sulla mappa, solo dentro i campi scelti: un'immagine per campo ritagliata sul confine e la barra con data, media e legenda.
// map.js dice quali campi (il campo toccato o la selezione di più campi) e chiama aggiornaNdvi a ogni cambio.
import { $, esc, fd } from './util.js';
import { ic } from './icons.js';
import { campoHa } from './domain.js';
import { scene, valoriCampo, disegnaCampo, ndviLabel, ndviColor } from './ndvi.js';

let cx = null, giro = 0, firma = '', strati = new Map(), st = null;
const d2 = v => v.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function avviaNdvi(contesto) { cx = contesto; firma = ''; }
const togli = id => { const s = strati.get(id); if (s) { cx.map.removeLayer(s.l); strati.delete(id); } };

/** Rifà immagini e barra solo se sono cambiati i campi scelti, i loro confini o l'accensione. */
export function aggiornaNdvi() {
  if (!cx) return;
  const el = $('#ndviBar'), on = !!cx.prefs.ndvi, campi = on ? cx.scelti() : [];
  $('#mapView').classList.toggle('con-ndvi', on);
  if (el) el.hidden = !on;   // mentre si disegna o si taglia un campo la nasconde il CSS (has-bar)
  const f = on + '|' + campi.map(c => c.id + JSON.stringify(c.geom)).join('|');
  if (f === firma) return; firma = f;
  const ids = new Set(campi.map(c => c.id)); [...strati.keys()].forEach(id => { if (!ids.has(id)) togli(id); });
  carica(campi);
}

async function carica(campi) {
  const mio = ++giro, vale = () => mio === giro;
  st = { campi, scene: null, dati: new Map(), sc: null, errore: '', attesa: campi.length > 0 };
  barra(); if (!campi.length) return;
  try {
    const list = await scene(campi.map(c => c.geom)); if (!vale()) return;
    st.scene = list; st.sc = list.find(x => x.data === cx.prefs.ndviData) || list[0] || null;
    if (!st.sc) { st.attesa = false; campi.forEach(c => togli(c.id)); barra(); return; }
    barra();
    await Promise.all(campi.map(async c => {
      try {
        const d = await valoriCampo(c, st.sc, vale); if (!vale() || !d) return;
        st.dati.set(c.id, d); mostra(c, d); barra();
      } catch (e) { if (vale()) { st.errore = e.message; togli(c.id); } }
    }));
  } catch (e) { if (vale()) { st.errore = e.message; campi.forEach(c => togli(c.id)); } }
  if (!vale()) return;
  st.attesa = false; barra();
}

// con «Differenze nel campo» la scala va dal punto più debole al più forte di ogni campo (almeno 0,1 di ampiezza: un campo uniforme resta uniforme)
function scalaDi(d) {
  if (!cx.prefs.ndviDiff) return null;
  const m = (d.basso + d.alto) / 2, a = Math.max(.05, (d.alto - d.basso) / 2); return { da: m - a, a: m + a };
}
function mostra(c, d) {
  if (d.media === null) { togli(c.id); return; }
  const k = st.sc.data + '|' + !!cx.prefs.ndviDiff + JSON.stringify(c.geom), gia = strati.get(c.id); if (gia && gia.k === k) return;
  const { tela, angoli } = disegnaCampo(c, d, scalaDi(d));
  togli(c.id);
  strati.set(c.id, { k, l: L.imageOverlay(tela.toDataURL(), angoli, { pane: 'ndvi', interactive: false, opacity: .95, className: 'ndvi-campo', attribution: 'Sentinel-2 © Copernicus, servizio Esri' }).addTo(cx.map) });
}

function barra() {
  const el = $('#ndviBar'); if (!el) return;
  const sx = (el.querySelector('.nd-dates') || {}).scrollLeft || 0, { campi, dati, sc } = st;
  const tit = h => `<div class="nd-tit">${ic('satellite')}<span>${h}</span></div>`;
  if (!campi.length) { el.innerHTML = tit('Tocca un campo per vedere il suo vigore (NDVI)'); return; }
  const buoni = campi.filter(c => dati.has(c.id) && dati.get(c.id).media !== null), senza = campi.filter(c => dati.has(c.id) && dati.get(c.id).media === null);
  let t;
  if (st.errore && !buoni.length) t = `<span class="t-bad">${esc(st.errore)}</span> <button type="button" class="btn sm ghost" data-nd="riprova">Riprova</button>`;
  else if (st.attesa) t = campi.length > 1 && sc ? `Leggo il satellite… ${dati.size} campi su ${campi.length}` : 'Leggo il satellite…';
  else if (!sc) t = 'Nessuna immagine serena negli ultimi mesi';
  else if (!buoni.length) t = `L'immagine del ${fd(sc.data)} non copre ${campi.length > 1 ? 'questi campi' : 'questo campo'}: scegli un'altra data`;
  else {
    const ha = buoni.reduce((a, c) => a + campoHa(c), 0), m = ha ? buoni.reduce((a, c) => a + dati.get(c.id).media * campoHa(c), 0) / ha : dati.get(buoni[0].id).media;
    t = `NDVI ${campi.length > 1 ? `medio di ${buoni.length} campi ` : ''}<b>${d2(m)}</b> · ${ndviLabel(m)}${senza.length || st.errore ? `<br><small class="muted">${campi.length - buoni.length} senza dati in questa immagine</small>` : ''}`;
    t = `<i style="display:inline-block;background:${ndviColor(m)}"></i> ` + t;
  }
  const diff = !!cx.prefs.ndviDiff, uno = campi.length === 1 && buoni.length ? scalaDi(dati.get(campi[0].id)) : null;
  el.innerHTML = tit(t) + (sc ? `<span class="nd-leg"><i></i><em>${diff ? `più debole${uno ? ' ' + d2(uno.da) : ''}` : 'suolo nudo'}</em><em>${diff ? `più forte${uno ? ' ' + d2(uno.a) : ''}` : 'vigore alto'}</em></span>
    <label class="nd-scala" title="Allarga i colori fra il punto più debole e il più forte di ogni campo"><input type="checkbox" data-nd="diff"${diff ? ' checked' : ''}>Differenze nel campo</label>
    <div class="nd-dates">${st.scene.map(x => `<button type="button" data-nd="data" data-data="${x.data}" class="${x === sc ? 'on' : ''}">${fd(x.data)}${x.nuvole !== null && x.nuvole !== undefined ? `<small>${Math.round(x.nuvole * 100)}% nuvole</small>` : ''}</button>`).join('')}</div>` : '');
  const nd = el.querySelector('.nd-dates'); if (nd) nd.scrollLeft = sx;
  el.onclick = e => {
    const b = e.target.closest('button[data-nd]'); if (!b) return;
    // la più recente non si fissa: quando arriva un'immagine nuova si vede quella
    if (b.dataset.nd === 'data') { cx.prefs.ndviData = b.dataset.data === st.scene[0].data ? null : b.dataset.data; cx.savePrefs(); }
    carica(st.campi);
  };
  el.onchange = e => {
    if (!e.target.matches('input[data-nd=diff]')) return;
    cx.prefs.ndviDiff = e.target.checked; cx.savePrefs(); st.campi.forEach(c => { const d = st.dati.get(c.id); if (d) mostra(c, d); }); barra();
  };
}
