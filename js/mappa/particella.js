// Mappa: particella del catasto toccata o cercata per foglio e mappale
import { S, azienda, UI, get } from '../state.js';
import { $, esc, nf, lsGet, lsSet } from '../util.js';
import { ic } from '../icons.js';
import { areaHa } from '../geo.js';
import { openSheet, closeSheet, toast } from '../ui.js';
import * as store from '../store.js';
import { openEdit } from '../forms.js';
import { contiVisibili } from '../conti/visibili.js';
import { conParticelle, particelleDa } from '../particelle.js';
import { aggiornaProp } from '../proprietamappa.js';
import { MP, prefs, savePrefs } from './stato.js';
import { applyLayers } from './strati.js';
import { closeCat, select } from './campi.js';

/* ---------- catasto: particella toccata o cercata per foglio e mappale ---------- */

const CAT = () => import('../catasto.js');
function mostraParticella(p, adatta) {
  if (MP.catLayer) MP.map.removeLayer(MP.catLayer);
  MP.catLayer = L.geoJSON(p.geom, { style: { color: '#F5D547', weight: 3, fillColor: '#F5D547', fillOpacity: .18, dashArray: '6 4' }, pane: 'catSel', pmIgnore: true, interactive: false }).addTo(MP.map);
  if (adatta) MP.map.fitBounds(MP.catLayer.getBounds(), { padding: [70, 70], maxZoom: 18 });
}
function cardParticella(p) {
  MP.catPart = p; const box = $('#catCard'); box.hidden = false;
  const ha = Math.round(areaHa(p.geom) * 10000) / 10000; const txt = `Fg. ${p.foglioTxt} mapp. ${p.particella}`;
  const gia = S.campi.filter(c => String(c.catasto || '').replace(/\s/g, '').toLowerCase().includes(txt.replace(/\s/g, '').toLowerCase()) && (!c.comune || !p.comune || c.comune.toLowerCase() === p.comune.toLowerCase()));
  const campi = [...S.campi].sort((a, b) => (a.nome || '').localeCompare(b.nome || '', 'it'));
  box.innerHTML = `<div class="cc-row">${ic('grid-2x2')}<div><b>${esc(p.comune)} · Foglio ${esc(p.foglioTxt)} · Particella ${esc(p.particella)}</b><span>${nf(ha, 4)} ha (${nf(ha * 10000, 0)} m²)${(() => { const ar = (p.multi || [p]).reduce((t, x) => t + (x.areaCatasto || 0), 0); return ar ? ' · in catasto ' + nf(ar, 0) + ' m²' : ''; })()} · ${esc((p.multi || [p]).map(x => x.ref).join(', '))}${gia.length ? ' · già nel campo ' + gia.map(c => esc(c.nome)).join(', ') : ''}</span></div><button class="iconbtn ghost" data-act="catClose" aria-label="Chiudi">${ic('x')}</button></div>
  <div class="cc-actions"><button class="btn sm primary" data-act="catNuovo">${ic('plus')}Crea un campo</button>${campi.length ? `<select class="inp sm" id="catCampo" aria-label="Campo"><option value="">Aggiungi al campo…</option>${campi.map(c => `<option value="${c.id}"${c.id === MP.selected ? ' selected' : ''}>${esc(c.nome)}</option>`).join('')}</select><button class="btn sm" data-act="catAggiungi">Aggiungi</button>` : ''}<button class="btn sm" data-act="catVisura" title="Apre l'area riservata dell'Agenzia delle Entrate e copia i dati della particella">${ic('file-text')}Visura</button>${contiVisibili() ? `<button class="btn sm" data-act="catValuta" title="Valuta se conviene comprare o prendere in affitto questa particella">${ic('landmark')}Valuta</button>` : ''}<button class="btn sm ghost" data-act="catSearch">${ic('search')}Altra particella</button><button class="btn sm ghost" data-act="copy" data-txt="${esc(p.comune + ' ' + txt)}">${ic('copy')}Copia</button></div>`;
}
export async function queryParcel(latlng) {
  if (MP.clickMarker) MP.map.removeLayer(MP.clickMarker);
  MP.clickMarker = L.circleMarker(latlng, { radius: 6, color: '#F5D547', weight: 3, fillOpacity: 0 }).addTo(MP.map);
  const box = $('#catCard'); box.hidden = false;
  box.innerHTML = `<div class="cc-row">${ic('scan-search')}<span>Cerco la particella…</span></div>`;
  const coords = latlng.lat.toFixed(6) + ', ' + latlng.lng.toFixed(6);
  try {
    const C = await CAT(); const p = await C.particellaNelPunto(latlng.lng, latlng.lat);
    if (p) { mostraParticella(p, false); cardParticella(p); return; }
    box.innerHTML = `<div class="cc-row">${ic('info')}<div><b>Nessuna particella in questo punto</b><span>${coords}</span></div><button class="iconbtn ghost" data-act="catClose" aria-label="Chiudi">${ic('x')}</button></div>`;
  } catch (e) {
    box.innerHTML = `<div class="cc-row">${ic('info')}<div><b>${e.code === 'NO_PROXY' ? 'Serve il collegamento al catasto' : 'Il catasto non risponde'}</b><span>${esc(e.message)} · ${coords}</span></div><button class="iconbtn ghost" data-act="catClose" aria-label="Chiudi">${ic('x')}</button></div>${e.code === 'NO_PROXY' || e.code === 'PROXY' ? `<div class="cc-actions"><button class="btn sm" data-act="catImposta">${ic('settings')}Imposta il collegamento</button></div>` : ''}`;
  }
}
/** Pannello di ricerca: comune, foglio, particella (mappale). */
export async function cercaPanel() {
  const C = await CAT(); const ult = lsGet('ces.cat.ultimo', {}) || {};
  const comuni = await C.comuni();
  const az = azienda(); const def = ult.comune || '';
  openSheet('Cerca particella catastale', `<div class="fgrid" id="catForm">
    <label class="fld"><span class="flabel">Comune</span><div class="inwrap"><input id="cat_com" list="dlComuni" value="${esc(def)}" placeholder="Es. Povoletto" autocomplete="off"></div><datalist id="dlComuni">${comuni.map(c => `<option value="${esc(c.nome)} (${c.sigla})">`).join('')}</datalist></label>
    <label class="fld half"><span class="flabel">Foglio</span><div class="inwrap"><input id="cat_fg" inputmode="numeric" value="${esc(ult.foglio || '')}" placeholder="Es. 12"></div></label>
    <label class="fld half"><span class="flabel">Particella (mappale)</span><div class="inwrap"><input id="cat_pa" value="" placeholder="Es. 428"></div><small>Anche più numeri separati da virgola: 428, 430, 431</small></label>
    <label class="fld half"><span class="flabel">Sezione</span><div class="inwrap"><input id="cat_sz" value="${esc(ult.sezione || '')}" placeholder="Solo se c'è"></div></label>
    <p class="fld muted small" id="cat_msg">La prima ricerca in un comune scarica i fogli di mappa e può richiedere qualche secondo; poi è veloce.</p></div>
    <div class="factions"><button class="btn" data-act="close">Chiudi</button><span class="sp"></span><button class="btn primary" data-act="catFind">${ic('search')}Cerca</button></div>`);
  setTimeout(() => { const el = $(def ? '#cat_fg' : '#cat_com'); if (el) el.focus(); }, 100);
  void az;
}
const TROVATE = [];
export async function cercaEsegui(btn) {
  const C = await CAT(); const com = $('#cat_com').value.trim(), fg = $('#cat_fg').value.trim(), sz = $('#cat_sz').value.trim();
  const parti = $('#cat_pa').value.split(/[,;\s]+/).map(x => x.trim()).filter(Boolean);
  const msg = $('#cat_msg'); const avanz = t => { if (msg) msg.textContent = t; };
  if (!parti.length) { avanz('Scrivi il numero della particella.'); return; }
  btn.disabled = true; TROVATE.length = 0; const err = [];
  try {
    for (const pa of parti) { try { TROVATE.push(await C.cercaParticella(com, fg, pa, { sezione: sz, avanz })); } catch (e) { if (e.code === 'NO_PROXY' || e.code === 'PROXY' || e.code === 'COMUNE' || e.code === 'FOGLIO' || e.code === 'TIMEOUT') throw e; err.push(e.message); } }
    lsSet('ces.cat.ultimo', { comune: com, foglio: fg, sezione: sz });
    if (!TROVATE.length) throw new Error(err.join(' '));
    closeSheet(); if (UI.tab !== 'mappa' || !MP.map) { const b = document.createElement('button'); b.dataset.act = 'nav'; b.dataset.tab = 'mappa'; b.hidden = true; document.body.appendChild(b); b.click(); b.remove(); for (let i = 0; i < 20 && !MP.map; i++) await new Promise(r => setTimeout(r, 100)); await new Promise(r => setTimeout(r, 300)); }
    const p = TROVATE.length === 1 ? TROVATE[0] : Object.assign({}, TROVATE[0], { particella: TROVATE.map(x => x.particella).join(', '), geom: TROVATE.slice(1).reduce((g, x) => C.unisci(g, x.geom), TROVATE[0].geom), multi: TROVATE.slice() });
    mostraParticella(p, true); cardParticella(p);
    if (err.length) toast(err.join(' '), 'err');
  } catch (e) {
    avanz(e.message); if (e.code === 'NO_PROXY' || e.code === 'PROXY') { const f = $('#catForm'); if (f && !f.querySelector('[data-act=catImposta]')) f.insertAdjacentHTML('beforeend', `<div class="fld"><button class="btn" data-act="catImposta">${ic('settings')}Imposta il collegamento al catasto</button></div>`); }
  } finally { btn.disabled = false; }
}
/** Visura: apre l'area riservata dell'Agenzia delle Entrate (visure per immobile gratuite anche su immobili di altri dal 2025,
 *  accesso con SPID/CIE/CNS) e copia i dati da inserire. Il servizio non accetta i dati nell'indirizzo: vanno incollati. */
const AREA_RISERVATA_ADE = 'https://portale.agenziaentrate.gov.it/PortaleWeb/home';
export const particellaScelta = () => MP.catPart;
export function catVisura() {
  const p = MP.catPart; if (!p) return;
  window.open(AREA_RISERVATA_ADE, '_blank', 'noopener'); // subito, prima di ogni attesa: altrimenti il browser blocca la finestra
  const txt = (p.multi || [p]).map(x => `Catasto Terreni · ${x.comune}${x.sigla ? ' (' + x.sigla + ')' : ''} · codice ${x.codice}${x.sezione ? ' · Sezione ' + x.sezione : ''} · Foglio ${x.foglioTxt} · Particella ${x.particella}`).join('\n');
  const guida = 'In Area riservata: Servizi → Consultazioni visure, planimetrie e ispezioni ipotecarie → visura per immobile.';
  navigator.clipboard.writeText(txt).then(() => toast('Dati della particella copiati. ' + guida), () => toast(txt + ' — ' + guida));
}
/** Crea un campo nuovo con la particella (o le particelle) trovate. */
export function catNuovo() {
  const p = MP.catPart; if (!p) return;
  const ha = Math.round(areaHa(p.geom) * 10000) / 10000;
  const txt = (p.multi || [p]).map(x => `Fg. ${x.foglioTxt} mapp. ${x.particella}`).join('; ');
  closeCat(); openEdit('campi', null, { geom: p.geom, superficie: ha, catasto: txt, comune: p.comune, nome: `${p.comune} Fg. ${p.foglioTxt} mapp. ${p.particella}` });
}
/** Aggiunge la particella a un campo esistente: confine, superficie e dati catastali. */
export async function catAggiungi() {
  const p = MP.catPart; const id = ($('#catCampo') || {}).value; if (!p || !id) return toast('Scegli il campo', 'err');
  const c = get('campi', id); if (!c) return; const C = await CAT();
  const geom = c.geom ? C.unisci(c.geom, p.geom) : p.geom; const ha = Math.round(areaHa(geom) * 10000) / 10000;
  const add = (p.multi || [p]).map(x => `Fg. ${x.foglioTxt} mapp. ${x.particella}`);
  const cur = (c.catasto || '').trim(); const next = [cur, ...add.filter(a => !cur.includes(a))].filter(Boolean).join('; ');
  const pr = conParticelle(c, (p.multi || [p]).map(x => ({ comune: p.comune, foglio: x.foglioTxt, particella: x.particella, areaUsata: x.geom ? Math.round(areaHa(x.geom) * 10000) / 10000 : null })));
  await store.put('campi', c.id, Object.assign({}, c, { geom, superficie: ha, catasto: next, comune: c.comune || p.comune }, pr || {}));
  toast(`${add.length === 1 ? 'Particella aggiunta' : add.length + ' particelle aggiunte'} a ${c.nome}: ora ${nf(ha, 2)} ha`); closeCat(); select(c.id);
}

export async function assignCatasto(txt, comune) {
  const c = MP.selected && get('campi', MP.selected); if (!c) return;
  const cur = (c.catasto || '').trim(); const add = txt.replace(/^Fg\. /, 'Fg. ');
  const next = cur ? (cur.includes(add) ? cur : cur + '; ' + add) : add;
  const pr = conParticelle(c, particelleDa(add, comune || c.comune));
  await store.put('campi', c.id, Object.assign({}, c, { catasto: next, comune: c.comune || comune }, pr || {}));
  toast('Dati catastali aggiunti a ' + c.nome); closeCat();
}

/** Da Conti → Valuta un terreno: accende le particelle (il tocco sulla mappa le cerca solo se sono accese) e dice cosa fare. */
export function sceltaParticella() {
  if (!MP.map) return;
  if (prefs.prop) { prefs.prop = false; savePrefs(); aggiornaProp(); }   // con i proprietari accesi il tocco aprirebbe il loro fumetto
  if (!prefs.particelle) { prefs.particelle = true; savePrefs(); applyLayers(); }
  const box = $('#catCard'); box.hidden = false;
  box.innerHTML = `<div class="cc-row vt-scelta">${ic('landmark')}<div><b>Scegli il terreno da valutare</b><span>Avvicinati e tocca la particella${MP.map.getZoom() < 15 ? ' (le particelle si vedono da vicino)' : ''}, oppure cercala con foglio e mappale. Poi premi «Valuta».</span></div><button class="iconbtn ghost" data-act="catClose" aria-label="Chiudi">${ic('x')}</button></div><div class="cc-actions"><button class="btn sm primary" data-act="catSearch">${ic('search')}Cerca con foglio e mappale</button></div>`;
}
