// Mappa: disegno dei campi e delle note, campo scelto con la sua scheda, scelta di più campi, legenda.
// Un file solo perché disegno, scelta e barra in basso si richiamano fra loro
import { get, S, UI } from '../state.js';
import { $, esc, nf, fd } from '../util.js';
import { ic } from '../icons.js';
import { centroid } from '../geo.js';
import { campoHa, campoInfo, storicoColture } from '../domain.js';
import { getMeteo, wmo } from '../meteo.js';
import { closeSheet } from '../ui.js';
import { soloLettura } from '../store.js';
import { openEdit } from '../forms.js';
import { aggiornaNdvi } from '../ndvimappa.js';
import { contiVisibili } from '../conti/visibili.js';
import { aggiornaProp } from '../proprietamappa.js';
import { aggiornaPac } from '../pacmappa.js';
import { MP, prefs } from './stato.js';
import { colorFor, SENZA_COLTURA, legendItems } from './colori.js';
import { prendiPunto } from './punto.js';

// Aspetto dei campi (novembre 2026). Tre strati per campo:
//  - tinta (riquadro "campiTinta"): solo il riempimento. Da vicino sull'ortofoto si fonde con la foto (mix-blend-mode: color):
//    cambia la tonalità e lascia luce e trama del terreno, così si vedono ancora righe di semina, tracce e fossi;
//    da lontano (e sugli sfondi chiari) è un riempimento normale, altrimenti i campi piccoli sparivano.
//  - alone (riquadro "campiAlone"): tratto scuro sottile sotto il bordo, per leggerlo su qualsiasi sfondo
//  - linea (overlayPane): bordo sottile del colore della coltura, angoli arrotondati; riceve tocchi e clic
// La forza della tinta si regola con "Intensità dei colori" (CSS --tinta e --tinta-lontano sul contenitore della mappa).
const VICINO = 14;
export const lontano = () => MP.map.getZoom() < VICINO;

function statoDi(id) {
  if (MP.multi) return MP.multi.has(id) ? 'sel' : MP.multi.size ? 'dim' : '';
  return MP.selected ? (MP.selected === id ? 'sel' : 'dim') : '';
}
function stili(c, st) {
  const col = colorFor(c), far = lontano(), hov = MP.sopra === c.id && st !== 'sel';
  // senza colore (o senza coltura) il bordo è chiaro: un grigio scuro sulla foto non si vedeva
  const bianco = prefs.colorBy === 'nessuno' || col === SENZA_COLTURA;
  const w = st === 'sel' ? (far ? 2.5 : 3) : (far ? 1.25 : 2) + (hov ? 1 : 0);
  return {
    tinta: { stroke: false, fill: true, fillColor: col, fillOpacity: st === 'sel' ? (prefs.ndvi ? 0 : 1) : st === 'dim' ? .45 : .85 },
    alone: { stroke: true, fill: false, color: '#0B1210', weight: w + (st === 'sel' ? 3 : 2.5), opacity: st === 'dim' ? .25 : st === 'sel' ? .55 : .4, lineJoin: 'round', lineCap: 'round' },
    linea: { stroke: true, color: st === 'sel' ? '#FFFFFF' : bianco ? '#E6E2D6' : col, weight: w, opacity: st === 'dim' ? .6 : 1, fill: true, fillColor: col, fillOpacity: 0, lineJoin: 'round', lineCap: 'round', dashArray: null },
  };
}
export function restyle() {
  if (!MP.map) return;
  MP.vis.forEach((v, id) => {
    const c = get('campi', id); if (!c) return; const st = statoDi(id); const s = stili(c, st);
    v.tinta.setStyle(s.tinta); v.alone.setStyle(s.alone); v.linea.setStyle(s.linea);
    if (st === 'sel') { v.alone.bringToFront(); v.linea.bringToFront(); }
  });
  aspettoMappa(); aggiornaNdvi();
}
// classi e variabili del contenitore: tinta fusa con la foto solo da vicino sull'ortofoto
function aspettoMappa() {
  const el = $('#map'); if (!el || !MP.map) return;
  const i = Math.max(.1, Math.min(.9, (prefs.intensita || 30) / 100));
  const foto = prefs.base === 'fvg';
  el.classList.toggle('campi-lontani', lontano());
  el.classList.toggle('tinta-foto', foto && !lontano());
  el.classList.toggle('senza-tinta', prefs.colorBy === 'nessuno');
  el.style.setProperty('--tinta', String(foto ? Math.min(1, i * 1.6) : Math.min(.8, i + .1)));
  el.style.setProperty('--tinta-lontano', String(Math.min(.95, .45 + i)));
}
export function drawFields() {
  if (!MP.map) return;
  MP.fieldsGroup.clearLayers(); MP.vis = new Map();
  if (MP.multi) MP.multi.forEach(id => { if (!get('campi', id)) MP.multi.delete(id); });
  S.campi.filter(c => c.geom).forEach(c => {
    if (MP.editId === c.id) return;
    const st = statoDi(c.id), s = stili(c, st);
    const tinta = L.geoJSON(c.geom, { style: () => s.tinta, pane: 'campiTinta', interactive: false, pmIgnore: true });
    const alone = L.geoJSON(c.geom, { style: () => s.alone, pane: 'campiAlone', interactive: false, pmIgnore: true });
    const linea = L.geoJSON(c.geom, { style: () => s.linea, pmIgnore: true });
    linea.on('click', e => {
      if (MP.map.pacOccupata || MP.mode === 'dividi') return;   // linea di taglio del campo, oppure si indica una particella PAC: il tocco resta alla mappa (vertici del disegno)
      L.DomEvent.stopPropagation(e); if (prendiPunto(e)) return;
      const oe = e.originalEvent || {};
      if (MP.mode === 'multi') toggleMulti(c.id);
      else if (MP.mode === 'view' && (oe.ctrlKey || oe.metaKey || oe.shiftKey)) startMulti(MP.selected && MP.selected !== c.id ? [MP.selected, c.id] : [c.id]);
      else if (MP.mode === 'view') select(c.id);
    });
    linea.on('mouseover', () => { if (MP.mode !== 'view' && MP.mode !== 'multi') return; MP.sopra = c.id; const v = MP.vis.get(c.id); if (v) { const s2 = stili(c, statoDi(c.id)); v.linea.setStyle(s2.linea); v.alone.setStyle(s2.alone); } });
    linea.on('mouseout', () => { if (MP.sopra !== c.id) return; MP.sopra = null; const v = MP.vis.get(c.id); if (v) { const s2 = stili(c, statoDi(c.id)); v.linea.setStyle(s2.linea); v.alone.setStyle(s2.alone); } });
    const ct = centroid(c.geom);
    if (ct) L.marker([ct[1], ct[0]], { icon: L.divIcon({ className: 'field-label', html: `<b>${esc(c.nome)}</b><span>${nf(campoHa(c), 2)} ha</span>`, iconSize: null }), interactive: false, pmIgnore: true }).addTo(linea);
    tinta.addTo(MP.fieldsGroup); alone.addTo(MP.fieldsGroup); linea.addTo(MP.fieldsGroup);
    MP.vis.set(c.id, { tinta, alone, linea });
  });
  // il selezionato sopra agli altri (il bordo bianco non resta coperto dai vicini)
  MP.vis.forEach((v, id) => { if (statoDi(id) === 'sel') { v.alone.bringToFront(); v.linea.bringToFront(); } });
  aspettoMappa(); aggiornaNdvi();
  drawNotes(); renderLegend(); renderWeather();
  if (MP.mode === 'multi') barraMulti();
}
const ICONA_NOTA = { 'Danni da insetti': 'bug', 'Ristagno idrico': 'droplets', 'Presenza di erbe infestanti': 'leaf', 'Campionamento': 'flask-conical', 'Analisi colturale': 'flask-conical', 'Danni da patogeni': 'triangle-alert', 'Danno generico': 'triangle-alert' };
function drawNotes() {
  if (!MP.notesGroup) return; MP.notesGroup.clearLayers(); if (!prefs.note) return;
  S.note.forEach(n => {
    let ll = null; if (n.lat && n.lon) ll = [+n.lat, +n.lon]; else { const c = get('campi', n.campoId); const ct = c && c.geom && centroid(c.geom); if (ct) ll = [ct[1], ct[0]]; }
    if (!ll) return;
    const m = L.marker(ll, { icon: L.divIcon({ className: 'note-pin', html: ic(ICONA_NOTA[n.tipoNota] || 'pencil'), iconSize: [30, 30], iconAnchor: [-6, 46] }), pmIgnore: true, title: (n.titolo || 'Nota') + (n.tipoNota && n.tipoNota !== 'Nota generica' ? ' · ' + n.tipoNota : '') });
    m.on('click', e => { L.DomEvent.stopPropagation(e); if (prendiPunto(e)) return; openEdit('note', n.id); });
    m.addTo(MP.notesGroup);
  });
}
export function renderWeather() {
  const el = $('#mapWeather'); if (!el) return; const { data } = getMeteo();
  if (!data) { el.hidden = true; return; }
  const c = data.current, d = data.daily; el.hidden = false;
  el.innerHTML = `<button data-act="nav" data-tab="meteo">${ic(wmo(c.weather_code)[0])}<b>${Math.round(c.temperature_2m)}°</b></button><span>${ic('thermometer')}${Math.round(d.temperature_2m_min[0])}°</span><span>${ic('thermometer')}${Math.round(d.temperature_2m_max[0])}°</span>`;
}
export function mapUpdate() { if (MP.map) { drawFields(); aggiornaPac(); aggiornaProp(); if (MP.selected) renderCard(); } }

let legendOpen = false;
function renderLegend() {
  const el = $('#mapLegend'); if (!el) return;
  const it = legendItems(); const t = { coltura: 'Colture ' + UI.anno, conduzione: 'Conduzione', gruppo: 'Gruppi', comune: 'Comuni', attivita: 'Ultima attività', nessuno: 'Campi' }[prefs.colorBy];
  el.innerHTML = `<b>${t}</b>` + it.map(([k, v]) => `<span><i style="background:${v.col}"></i>${esc(k)} <em>${nf(v.ha, 1)} ha</em></span>`).join('');
  el.hidden = !legendOpen || !it.length;
  const btn = document.querySelector('.legend-btn'); if (btn) btn.classList.toggle('open', legendOpen);
}
export function toggleLegend() { legendOpen = !legendOpen; renderLegend(); }

export function select(id) {
  MP.selected = id;
  if (id) { const box = $('#catCard'); if (box && box.querySelector('.vt-scelta')) box.hidden = true; }   // l'invito "Scegli il terreno da valutare" non serve più

  restyle();
  renderCard();
}

/* ---------- selezione di più campi ---------- */
// Si entra dal pulsante della mappa, dalla scheda del campo ("Seleziona più campi") o con Ctrl/Maiusc + clic sul computer.
// Ogni tocco aggiunge o toglie un campo; la legenda permette di prendere tutti i campi di una coltura (o gruppo, comune…).
export function startMulti(ids) {
  if (!MP.map) return; closeSheet();
  if (MP.mode !== 'view' && MP.mode !== 'multi') endMode();
  closeCat();
  const pre = ids || (MP.selected ? [MP.selected] : []);
  MP.selected = null; $('#mapCard').hidden = true; $('#mapView').classList.remove('has-card');
  MP.mode = 'multi'; MP.multi = new Set(pre.filter(id => get('campi', id)));
  $('#mapView').classList.add('multi');
  restyle(); barraMulti();
}
function aggiornaMulti() { restyle(); barraMulti(); }
export function toggleMulti(id) {
  if (!MP.multi) return;
  if (MP.multi.has(id)) MP.multi.delete(id); else MP.multi.add(id);
  aggiornaMulti();
}
export function multiVoce(k) {
  if (!MP.multi) return;
  const v = legendItems().find(([x]) => x === k); if (!v) return;
  const ids = v[1].ids; const tutti = ids.every(id => MP.multi.has(id));
  ids.forEach(id => tutti ? MP.multi.delete(id) : MP.multi.add(id));
  aggiornaMulti();
}
export function multiVisibili() {
  if (!MP.multi) return;
  const b = MP.map.getBounds();
  MP.vis.forEach((v, id) => { const c = get('campi', id); const ct = c && centroid(c.geom); if (ct && b.contains([ct[1], ct[0]])) MP.multi.add(id); });
  aggiornaMulti();
}
export function multiSvuota() { if (!MP.multi) return; MP.multi.clear(); aggiornaMulti(); }
export const multiScelti = () => MP.multi ? [...MP.multi].filter(id => get('campi', id)) : [];
export function barraMulti() {
  if (MP.mode !== 'multi' || !MP.multi) return;
  const ids = multiScelti(); const ha = ids.reduce((t, id) => t + campoHa(get('campi', id)), 0); const n = ids.length;
  const no = n ? '' : ' disabled';
  const vv = $('#mapBar .mb-voci'); const sx = vv ? vv.scrollLeft : 0;
  modeBar(`<div class="mb-text"><b>${n ? `${n} ${n === 1 ? 'campo scelto' : 'campi scelti'} · ${nf(ha, 2)} ha` : 'Scegli i campi'}</b><span>Tocca i campi sulla mappa per aggiungerli o toglierli.</span></div>
    <div class="mb-actions"><button class="btn sm ghost mb-ndvi${prefs.ndvi ? ' on' : ''}" data-act="ndviCampo" aria-pressed="${!!prefs.ndvi}" title="Vigore, acqua e foto dal satellite sui campi scelti">${ic('satellite')}Satellite</button><button class="btn sm ghost" data-act="mapMultiVisibili" title="Aggiungi tutti i campi che si vedono ora sulla mappa">${ic('scan-search')}Visibili</button>${n ? `<button class="btn sm ghost" data-act="mapMultiSvuota">Svuota</button>` : ''}<button class="btn sm" data-act="mapCancel">Fine</button></div>
    ${(it => it.length > 1 ? `<div class="mb-voci" aria-label="Prendi tutti i campi di una voce"><span>Prendi tutti:</span>${it.map(([k, v]) => `<button type="button" data-act="mapMultiVoce" data-k="${esc(k)}" class="${v.ids.every(id => MP.multi.has(id)) ? 'on' : ''}"><i style="background:${v.col}"></i>${esc(k)}<em>${nf(v.ha, 1)} ha</em></button>`).join('')}</div>` : '')(legendItems())}
    <div class="mb-go"><button class="btn action sm" data-act="mapMultiAtt"${no}>${ic('notebook-pen')}Registra attività</button><button class="btn sm primary" data-act="mapMultiColtura"${no}>${ic('sprout')}Coltura</button><button class="btn sm" data-act="mapMultiDati"${no}>${ic('pencil')}Gruppo e conduzione</button></div>`);
  $('#mapBar').classList.add('multi-bar');
  const nv = $('#mapBar .mb-voci'); if (nv) nv.scrollLeft = sx;
}
export function renderCard() {
  const card = $('#mapCard');
  if (MP.mode !== 'view') return;
  const c = MP.selected && get('campi', MP.selected);
  $('#mapView').classList.toggle('has-card', !!c);
  if (!c) { card.hidden = true; card.innerHTML = ''; return; }
  const i = campoInfo(c); const ct = centroid(c.geom); const h = campoHa(c); const st = storicoColture(c).slice(0, 4);
  card.hidden = false;
  card.innerHTML = `<div class="grab" aria-hidden="true"></div><div class="mc-head">${ic('map-pin')}<div class="mc-title"><b>${esc(c.nome)}</b><span>${nf(h, 2)} ha${c.comune ? ' · ' + esc(c.comune) : ''}${c.conduzione ? ' · ' + esc(c.conduzione) : ''}${c.gruppo ? ' · ' + esc(c.gruppo) : ''}${c.catasto ? ' · ' + esc(c.catasto) : ''}</span></div><button class="iconbtn ghost" data-act="mapDeselect" aria-label="Chiudi">${ic('x')}</button></div>
  <div class="mc-hist">${st.length ? st.map(e => `<button data-act="coltura" data-id="${c.id}" data-anno="${e.anno}">${ic('sprout')}<span><b>${e.anno}</b> ${esc(e.coltura)}</span><em class="chip ok num">${nf(h, 2)} ha</em></button>`).join('') : `<button data-act="coltura" data-id="${c.id}" data-anno="${UI.anno}">${ic('plus')}<span>Aggiungi la coltura ${UI.anno}</span></button>`}</div>
  <button class="btn sm wide mc-ndvi${prefs.ndvi ? ' on' : ''}" data-act="ndviCampo" aria-pressed="${!!prefs.ndvi}">${ic('satellite')}${prefs.ndvi ? 'Spegni il satellite' : 'Vedi il campo dal satellite'}</button>
  <div class="mc-last">${ic('notebook-pen')}<span>${i.last ? esc(i.last.tipo || 'Attività') + ' il ' + fd(i.last.data) : 'Nessuna attività registrata'}${i.plan.length ? ' · ' + i.plan.length + ' da fare' : ''}${i.carenza ? ' · carenza fino al ' + fd(i.carenza.fine) : ''}</span></div>
  <div class="mc-actions two"><button class="btn sm" data-act="open" data-type="campo" data-id="${c.id}">${ic('list')}Dettagli</button>${ct ? `<a class="btn sm" href="https://www.google.com/maps/dir/?api=1&destination=${ct[1].toFixed(6)},${ct[0].toFixed(6)}" target="_blank" rel="noopener">${ic('navigation')}Indicazioni</a>` : '<span></span>'}</div>
  ${contiVisibili() ? `<div class="mc-actions"><button class="btn sm" data-act="campoValuta" data-id="${c.id}" title="Valuta se conviene comprarlo o scrivi il prezzo d'acquisto">${ic('landmark')}Valuta o prezzo d'acquisto</button></div>` : ''}
  <button class="btn action wide" data-act="new" data-form="operazioni" data-campo="${c.id}">${ic('plus')}Registra attività</button>
  <div class="mc-actions two"><button class="btn ok sm" data-act="mapNote" data-id="${c.id}">${ic('pencil')}Nuova nota</button><button class="btn sm ghost" data-act="mapEdit" data-id="${c.id}">${ic('pentagon')}Modifica confine</button></div>
  ${soloLettura() ? '' : `<button class="btn sm ghost wide" data-act="campoDividi" data-id="${c.id}">${ic('scissors')}Dividi il campo</button>`}
  <button class="btn sm ghost wide" data-act="mapMulti" data-id="${c.id}">${ic('square-check')}Seleziona più campi insieme a questo</button>`;
}

export function modeBar(html) { const b = $('#mapBar'); b.innerHTML = html; b.hidden = !html; b.classList.remove('multi-bar'); $('#mapCard').hidden = !!html || !MP.selected; $('#map').classList.toggle('drawing', !!html && MP.mode !== 'multi'); $('#map').classList.toggle('disegna', MP.mode === 'draw'); $('#mapView').classList.toggle('has-bar', !!html); }

export function endMode() {
  if (!MP.map) return;
  if (MP.taglio) { const t = MP.taglio; MP.taglio = null; t.chiudi(); }
  MP.map.pm.disableDraw();
  if (MP.editLayer) { MP.editLayer.pm.disable(); MP.map.removeLayer(MP.editLayer); MP.editLayer = null; }
  const had = MP.editId, eraMulti = !!MP.multi; MP.editId = null; MP.drawFor = null; MP.mode = 'view'; MP.multi = null; modeBar('');
  $('#mapView').classList.remove('multi');
  if (had) drawFields(); else if (eraMulti) restyle();
  renderCard();   // i livelli possono essere cambiati mentre la scheda era nascosta
}

export function closeCat() { $('#catCard').hidden = true; if (MP.clickMarker) { MP.map.removeLayer(MP.clickMarker); MP.clickMarker = null; } if (MP.catLayer) { MP.map.removeLayer(MP.catLayer); MP.catLayer = null; } MP.catPart = null; }
