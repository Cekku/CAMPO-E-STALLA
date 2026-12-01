// Livello "Superfici PAC" della mappa: particelle del brogliaccio di un anno (js/pac.js), colorate per coltura, con un
// fumetto al tocco. Solo da vedere: i campi dell'azienda (raccolta `campi`) non si toccano mai.
// Le geometrie vengono dal catasto dell'Agenzia (catasto.js → particelleFoglio), un foglio alla volta, e si salvano nella
// raccolta `pac` (record geo-…): la seconda volta, e sugli altri dispositivi, non si chiedono più.
import { S, get } from './state.js';
import { esc, nf } from './util.js';
import { ic } from './icons.js';
import * as store from './store.js';
import { openSheet, closeSheet, toast, arm } from './ui.js';
import { leggiBrogliaccio, idAnno, anniPac, brogliaccio, fogliPac, particellePac, riepilogo, arrotonda, colorePac } from './pac.js';

let mappa = null, prefs = null, salvaPrefs = () => { }, gruppo = null, legenda = null, firma = '', annoMostrato = null;
let stato = '', corsa = null, aperta = typeof innerWidth === 'undefined' || innerWidth > 600;   // sul telefono parte chiusa
const falliti = new Map();          // fogli non scaricati (rete, servizio) → ora: si riprovano dopo RIPROVA_MS o quando torna la rete
const RIPROVA_MS = 5 * 60000;
if (typeof window !== 'undefined') window.addEventListener('online', () => { falliti.clear(); firma = ''; aggiornaPac(); });
const MEM = new Map();              // geometrie trovate da chi non può salvare (sola lettura)
const geoDi = id => MEM.get(id) || get('pac', id) || null;
const ha4 = v => nf(v, 4);
const nomeComune = x => `${x.comune.charAt(0)}${x.comune.slice(1).toLowerCase()}${x.sezione ? ' sez. ' + x.sezione : ''}`;

/** Chiamata da map.js quando crea la mappa. */
export function pacAggancia(m, p, salva) {
  mappa = m; prefs = p; salvaPrefs = salva;
  if (!m.getPane('pac')) { m.createPane('pac').style.zIndex = 410; }   // sopra ai campi (400): il tocco apre il fumetto PAC
}
/** Anno da mostrare: quello scelto se è caricato, altrimenti il più recente. */
export function annoPac() { const a = anniPac(); return a.includes(+prefs?.pacAnno) ? +prefs.pacAnno : (a[0] || null); }

/** Ridisegna se serve (spunta, anno, dati cambiati). Chiamata da applyLayers e mapUpdate. */
export function aggiornaPac() {
  if (!mappa || !prefs) return;
  const anno = prefs.pac ? annoPac() : null;
  if (!anno) { togli(); return; }
  const f = anno + '|' + S.pac.filter(r => r.id === idAnno(anno) || (r.tipo === 'geo' && +r.anno === anno)).map(r => r.id + ':' + (r.caricato || r.cercato || '')).join(',') + '|' + MEM.size;
  if (annoMostrato !== anno || f !== firma || !gruppo || !mappa.hasLayer(gruppo)) { firma = f; annoMostrato = anno; disegna(anno); }
  cercaMancanti(anno);
}
function togli() {
  annoMostrato = null; firma = '';
  if (gruppo && mappa) mappa.removeLayer(gruppo);
  if (legenda && mappa) { mappa.removeControl(legenda); legenda = null; }
}

function disegna(anno) {
  if (!gruppo) gruppo = L.featureGroup();
  gruppo.clearLayers();
  for (const p of particellePac(anno)) {
    const g = geoDi(p.geoId); const geom = g && g.part ? g.part[p.particella] : null; if (!geom) continue;
    const col = colorePac(p.coltura); const piu = new Set(p.righe.map(r => r.coltura)).size > 1;
    const l = L.geoJSON(geom, { pane: 'pac', pmIgnore: true, bubblingMouseEvents: false, style: () => ({ color: col, weight: 2, opacity: .95, fillColor: col, fillOpacity: .38, dashArray: piu ? '6 4' : null }) });
    // margini: il fumetto non finisce sotto la colonna dei pulsanti a destra (sul telefono copriva gli ettari)
    l.bindPopup(() => fumetto(anno, p), { maxWidth: Math.min(300, (typeof innerWidth === 'number' ? innerWidth : 400) - 110), className: 'pac-pop', autoPanPaddingTopLeft: L.point(16, 70), autoPanPaddingBottomRight: L.point(72, 60) });
    l.addTo(gruppo);
  }
  if (!mappa.hasLayer(gruppo)) gruppo.addTo(mappa);
  disegnaLegenda(anno);
}
function fumetto(anno, p) {
  const r0 = p.righe[0];
  return `<div class="pp"><div class="pp-tit">PAC ${anno} · ${esc(nomeComune(p))}</div>
    <div class="pp-rif">Foglio <b>${esc(p.foglio)}</b> · Particella <b>${esc(p.particella)}</b></div>
    <table>${p.righe.map(r => `<tr title="${esc(r.colturaDesc || r.uso)}"><td><i style="background:${colorePac(r.coltura)}"></i>${esc(r.coltura)}</td><td>${ha4(r.supUtil)} ha</td></tr>`).join('')}
    ${p.righe.length > 1 ? `<tr class="pp-tot"><td>Totale usato</td><td>${ha4(p.ha)} ha</td></tr>` : ''}</table>
    <div class="pp-note">${r0.supGra != null ? `Superficie grafica ${ha4(r0.supGra)} ha` : ''}${r0.conduzione ? ` · ${esc(r0.conduzione.toLowerCase())}` : ''}</div></div>`;
}

/* ---------------- legenda sulla mappa ---------------- */
function nonTrovate(anno) {
  const out = [];
  for (const p of particellePac(anno)) { const g = geoDi(p.geoId); if (g && g.part && p.particella in g.part && !g.part[p.particella]) out.push(p); }
  return out;
}
function disegnaLegenda(anno) {
  if (!mappa) return;
  if (!legenda) {
    legenda = L.control({ position: 'bottomleft' });
    legenda.onAdd = () => { const d = L.DomUtil.create('div', 'pac-leg'); L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d); d.addEventListener('click', clicLegenda); return d; };
    legenda.addTo(mappa);
  }
  const el = legenda.getContainer(); const b = brogliaccio(anno); if (!b) return;
  const voci = riepilogo(b.righe || []); const tot = voci.reduce((s, v) => s + v.ha, 0); const nt = nonTrovate(anno);
  el.classList.toggle('chiusa', !aperta);
  el.innerHTML = `<button type="button" class="pl-tit" data-pl="apri" aria-expanded="${aperta}">${ic('layers')}<b>Superfici PAC ${anno}</b><span>${nf(tot, 2)} ha</span>${ic('chevron-down', 'pl-giu')}</button>
    <div class="pl-corpo">${voci.map(v => `<div class="pl-r"><i style="background:${colorePac(v.nome)}"></i><span>${esc(v.nome)}</span><b>${nf(v.ha, 2)}</b></div>`).join('')}
    ${stato ? `<div class="pl-stato">${esc(stato)}</div>` : ''}
    ${nt.length ? `<details class="pl-nt"><summary>${nt.length} particell${nt.length === 1 ? 'a' : 'e'} non trovat${nt.length === 1 ? 'a' : 'e'} nel catasto di oggi</summary><div class="muted small">Forse divise o rinumerate dopo il ${anno}: non si vedono sulla mappa ma contano negli ettari.</div>${nt.map(p => `<div class="small">${esc(nomeComune(p))} · Fg. ${esc(p.foglio)} part. ${esc(p.particella)} · ${esc(p.coltura)} ${ha4(p.ha)} ha</div>`).join('')}</details>` : ''}
    <button type="button" class="pl-vai" data-pl="vai">${ic('scan-search')}Vai alle superfici</button></div>`;
}
function clicLegenda(e) {
  const b = e.target.closest('[data-pl]'); if (!b) return;
  if (b.dataset.pl === 'apri') { aperta = !aperta; if (annoMostrato) disegnaLegenda(annoMostrato); }
  if (b.dataset.pl === 'vai' && gruppo && gruppo.getLayers().length) mappa.fitBounds(gruppo.getBounds(), { padding: [30, 30] });
}

/* ---------------- geometrie dal catasto ---------------- */
async function cercaMancanti(anno) {
  if (corsa) return;
  for (const [k, t] of falliti) if (Date.now() - t > RIPROVA_MS) falliti.delete(k);
  const da = fogliPac(anno).filter(g => { if (falliti.has(g.id)) return false; const r = geoDi(g.id); return !r || g.particelle.some(p => !(p in (r.part || {}))); });
  if (!da.length) return;
  const C = await import('./catasto.js');
  if (!C.collegamento()) { stato = 'Per disegnare le particelle serve il collegamento al catasto (La mia azienda → Catasto).'; disegnaLegenda(anno); return; }
  corsa = (async () => {
    let i = 0;
    for (const g of da) {
      i++; if (annoMostrato !== anno) break;   // livello spento o anno cambiato
      stato = `Cerco le particelle nel catasto: foglio ${i} di ${da.length}…`; disegnaLegenda(anno);
      let part = null;
      try {
        const ps = await C.particelleFoglio(`${g.comune}${g.sigla ? ' (' + g.sigla + ')' : ''}`, g.foglio, { sezione: g.sezione, avanz: t => { stato = `${t} (foglio ${i} di ${da.length})`; if (annoMostrato === anno) disegnaLegenda(anno); } });
        const per = new Map(ps.map(p => [p.particella, p.geom])); part = {};
        g.particelle.forEach(p => { part[p] = arrotonda(per.get(p)); });
      } catch (e) {
        // comune o foglio che non esistono: si segnano come non trovate (si riprova ricaricando il brogliaccio); rete, servizio
        // o nessun foglio nel comune (il WFS a volte risponde vuoto per caso): si riprova fra qualche minuto
        if (e && ['COMUNE', 'FOGLIO'].includes(e.code)) { part = {}; g.particelle.forEach(p => { part[p] = null; }); }
        else { falliti.set(g.id, Date.now()); if (e && e.code === 'NO_PROXY') break; continue; }
      }
      const vecchio = geoDi(g.id);
      const rec = { tipo: 'geo', anno, comune: g.comune, sezione: g.sezione, foglio: g.foglio, cercato: new Date().toISOString(), part: Object.assign({}, vecchio && vecchio.part, part) };
      if (store.soloLettura()) MEM.set(g.id, Object.assign({ id: g.id }, rec)); else { try { await store.put('pac', g.id, rec); } catch (e) { MEM.set(g.id, Object.assign({ id: g.id }, rec)); } }
      aggiornaPac();
    }
  })().finally(() => {
    corsa = null;
    stato = falliti.size ? `Il catasto non ha risposto per ${falliti.size} fogl${falliti.size === 1 ? 'io' : 'i'}: riprovo fra qualche minuto.` : '';
    firma = ''; aggiornaPac();   // anche se intanto è cambiato l'anno: la sua ricerca era stata saltata
  });
}

/* ---------------- caricamento del brogliaccio ---------------- */
let letto = null;
export async function pacFile(file) {
  toast('Leggo il brogliaccio…');
  const { leggiXlsx } = await import('./conti/xlsx.js');
  letto = leggiBrogliaccio(await leggiXlsx(new Uint8Array(await file.arrayBuffer())), file.name);
  letto.file = file.name;
  const anno = letto.anno || new Date().getFullYear() - 1;
  openSheet('Brogliaccio PAC', `<div class="pac-carica">
    <p>${letto.righe.length} righe con superficie utilizzata, <b>${nf(letto.totale, 2)} ha</b>${letto.scartate ? ` (${letto.scartate} rig${letto.scartate === 1 ? 'a' : 'he'} senza superficie utilizzata, come boschi e fabbricati, non si mostrano)` : ''}.</p>
    <div class="pl-corpo">${letto.colture.map(v => `<div class="pl-r"><i style="background:${colorePac(v.nome)}"></i><span>${esc(v.nome)}</span><b>${nf(v.ha, 2)} ha</b></div>`).join('')}</div>
    <label class="fld"><span class="flabel">Anno della PAC</span><div class="inwrap"><input id="pacAnno" type="number" min="2000" max="2100" value="${anno}" inputmode="numeric"></div></label>
    <p class="muted small" id="pacSost">${avvisoSost(anno)}</p>
    <p class="muted small">Le superfici si vedono solo sulla mappa, sopra i tuoi campi: i campi che hai inserito non cambiano. Le particelle si cercano nel catasto dell'Agenzia delle Entrate, la prima volta ci vuole qualche minuto.</p>
    <button type="button" class="btn ok wide" data-act="pacSalva">Salva e mostra sulla mappa</button></div>`);
  const inp = document.getElementById('pacAnno'); if (inp) inp.oninput = () => { const s = document.getElementById('pacSost'); if (s) s.textContent = avvisoSost(+inp.value); };
}
function avvisoSost(anno) {
  const b = brogliaccio(anno); if (!b) return '';
  return `Sostituisce il brogliaccio ${anno} caricato il ${new Date(b.caricato).toLocaleDateString('it-IT')}${b.file ? ' (' + b.file + ')' : ''}.`;
}
export async function pacSalva() {
  if (!letto) return;
  const anno = +(document.getElementById('pacAnno') || {}).value;
  if (!(anno >= 2000 && anno <= 2100)) { toast('Scrivi l\'anno della PAC (per esempio 2024).', 'err'); return; }
  const rec = { tipo: 'brogliaccio', anno, file: letto.file || '', caricato: new Date().toISOString(), dataRif: letto.dataRif, dataPub: letto.dataPub, righe: letto.righe };
  await store.put('pac', idAnno(anno), rec);
  // geometrie dei fogli che non ci sono più nel nuovo brogliaccio: via (le altre si riusano)
  const tieni = new Set(fogliPac(anno).map(g => g.id));
  for (const r of S.pac.filter(r => r.tipo === 'geo' && +r.anno === anno && !tieni.has(r.id))) await store.remove('pac', r.id);
  // le particelle non trovate si riprovano: ricaricare è il modo per ricercarle (catasto aggiornato, intoppo del servizio)
  for (const r of S.pac.filter(r => r.tipo === 'geo' && +r.anno === anno && Object.values(r.part || {}).some(v => !v))) {
    const { id, ...dati } = r; await store.put('pac', id, Object.assign(dati, { part: Object.fromEntries(Object.entries(r.part).filter(([, v]) => v)) }));
  }
  letto = null; closeSheet();
  if (prefs) { prefs.pac = true; prefs.pacAnno = anno; salvaPrefs(); }
  falliti.clear(); firma = '';
  toast(`Brogliaccio ${anno} salvato: cerco le particelle nel catasto.`);
  aggiornaPac();
}
export function pacElimina(btn) {
  const anno = +btn.dataset.anno; if (!anno) return;
  arm(btn, 'Tocca ancora per eliminare', async () => {
    for (const r of S.pac.filter(r => r.id === idAnno(anno) || (r.tipo === 'geo' && +r.anno === anno))) await store.remove('pac', r.id);
    [...MEM.keys()].filter(k => k.startsWith(`geo-${anno}-`)).forEach(k => MEM.delete(k));
    toast(`Brogliaccio ${anno} eliminato.`); closeSheet(); firma = ''; aggiornaPac();
  });
}
/** Parte del pannello "Livelli mappa": spunta, anno, carica ed elimina. */
export function pannelloPac(sw, solaLettura) {
  const anni = anniPac(); const a = annoPac();
  return `<h3>Superfici PAC</h3>
    ${anni.length ? `${sw('pac', 'Superfici PAC', 'Particelle dichiarate nel brogliaccio, colorate per coltura')}
    <label class="lp-row"><span>Anno</span><select name="pacAnno">${anni.map(x => `<option value="${x}"${x === a ? ' selected' : ''}>${x}</option>`).join('')}</select></label>` : '<p class="muted small">Nessun brogliaccio caricato. Carica l\'Excel del piano colturale grafico (foglio "Brogliaccio") di un anno.</p>'}
    ${solaLettura ? '' : `<label class="btn wide pac-file">${ic('upload')}Carica il brogliaccio di un anno (Excel)<input type="file" accept=".xlsx" data-act="pacFile" hidden></label>
    ${anni.map(x => { const b = brogliaccio(x); return `<div class="lp-row pac-anno"><span>${x}<small>${nf((b.righe || []).reduce((s, r) => s + r.supUtil, 0), 2)} ha · caricato il ${new Date(b.caricato).toLocaleDateString('it-IT')}</small></span><button type="button" class="btn sm" data-act="pacElimina" data-anno="${x}">Elimina</button></div>`; }).join('')}`}`;
}
