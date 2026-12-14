// Conti → Proprietari dei terreni: mappa delle particelle colorate per proprietario ed elenco dei proprietari con i loro
// appezzamenti. Dati e calcoli in js/conti/proprieta.js (raccolta riservata econfig: solo il titolare).
// La mappa è un elemento che resta in memoria: a ogni ridisegno della pagina si rimette al suo posto senza ricrearla.
import { S, UI } from '../state.js';
import { esc, nf, fd, plural, debounce } from '../util.js';
import { ic } from '../icons.js';
import { openSheet, closeSheet, toast, arm, empty } from '../ui.js';
import * as store from '../store.js';
import { sync } from '../store.js';
import { registro, bottoniExport } from '../conti/tabelle.js';
import { arrotonda, togliNulle } from '../pac.js';
import { bbox, insidePoint, pointInGeom } from '../geo.js';
import * as P from '../conti/proprieta.js';

const L = /** @type {any} */ (globalThis).L;   // Leaflet, caricato da index.html prima dei moduli
const RIS = 'Dati personali di terzi presi dalle visure catastali: documento riservato, da non consegnare ad altri.';
const ha = v => nf(v, 2) + ' ha';
const ha4 = v => Number(v || 0).toLocaleString('it-IT', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) + ' ha';
const kpi = (l, v, s, icn) => `<div class="kpi static"><span class="k-l">${ic(icn)}${esc(l)}</span><span class="k-v sm">${v}</span><span class="k-s">${s}</span></div>`;
const nomePosto = k => { const [c, s] = k.split('|'); return c + (s ? ' sez. ' + s : ''); };
const posto = t => `${t.comune}${t.sezione ? ' sez. ' + t.sezione : ''} · Fg. ${t.foglio} part. ${t.particella}`;
const filtri = () => ({ q: UI.f.pr_q || '', comune: UI.f.pr_com || '', foglio: UI.f.pr_fg || '', tipo: UI.f.pr_tipo || '', ordine: UI.f.pr_ord || 'ha' });
const TIPI = { intera: 'Intera', comune: 'Comproprietà', ignota: 'Quota non indicata' };
const PASSO = 40;
let quanti = PASSO, firmaFiltri = '';

export function vProprieta() {
  const ix = P.indice();
  const carica = `<label class="btn sm ${ix.terreni.length ? '' : 'action'} filebtn">${ic('file-up')}Carica proprieta.json<input type="file" accept=".json,application/json" data-act="c-prFile" hidden></label>`;
  if (!ix.terreni.length) return `<section class="card">${empty('landmark', 'Nessun proprietario caricato', 'Carica il file proprieta.json creato dalle visure catastali: vedrai sulla mappa di chi sono i terreni attorno ai tuoi campi.', carica)}</section>
    <p class="muted small pad-x">I nomi e i codici fiscali li vede solo il titolare: i collaboratori non li ricevono.</p>`;
  const f = filtri(), po = P.posti(ix, f.comune);
  if (f.comune && !po.comuni.some(c => c[0] === f.comune)) f.comune = UI.f.pr_com = '';
  if (f.foglio && !po.fogli.includes(f.foglio)) f.foglio = UI.f.pr_fg = '';   // foglio di un altro comune
  const ff = JSON.stringify(f); if (ff !== firmaFiltri) { firmaFiltri = ff; quanti = PASSO; }
  const E = P.elenco(ix, f), T = E.tot, filtro = !!(f.q || f.comune || f.foglio || f.tipo);
  tabelle(E, f);
  monta(ix, filtro ? new Set(E.terreni.map(t => t.k)) : null);
  const op = (v, l, c) => `<option value="${esc(v)}"${v === c ? ' selected' : ''}>${esc(l)}</option>`;
  const sel = (k, l, opts, dis) => `<label class="fl-sel"><span>${l}</span><select class="inp" data-filter="${k}"${dis ? ' disabled' : ''}>${opts}</select></label>`;
  const nonTrovate = ix.terreni.filter(t => t.cercata && !t.geom);
  const ult = P.fogliSalvati().map(r => r.aggiornato || '').sort().pop();
  return `<section class="card pr-mappa"><div class="card-h"><h2>${ic('map')}Mappa dei proprietari</h2><div class="btns">${carica}</div></div>
    <div id="prPosto" class="pr-posto"></div>
    <p class="pr-leg muted small"><span><i class="pr-campo"></i>I tuoi campi</span><span><i style="background:${P.SENZA}"></i>Titolari non indicati</span><span>Ogni colore è un proprietario o un gruppo di comproprietari. Tocca una particella.</span></p></section>
  <div class="fl-tools pr-filtri"><div class="search">${ic('search')}<input class="inp" id="prq" data-filter="pr_q" placeholder="Cerca nome, comune, foglio o particella" value="${esc(f.q)}" autocomplete="off"></div>
    ${sel('pr_com', 'Comune', op('', 'Tutti', f.comune) + po.comuni.map(([k, n]) => op(k, `${nomePosto(k)} (${n})`, f.comune)).join(''))}
    ${sel('pr_fg', 'Foglio', op('', f.comune ? 'Tutti' : 'Scegli il comune', f.foglio) + po.fogli.map(x => op(x, x, f.foglio)).join(''), !f.comune)}
    ${sel('pr_tipo', 'Proprietà', op('', 'Tutte', f.tipo) + op('intera', 'Intera', f.tipo) + op('comune', 'Comproprietà', f.tipo) + op('ignota', 'Quota non indicata', f.tipo))}
    ${sel('pr_ord', 'Ordina per', op('ha', 'Più terra', f.ordine) + op('n', 'Più terreni', f.ordine) + op('nome', 'Nome', f.ordine))}
    ${filtro ? `<button class="btn sm ghost" data-act="c-prReset">${ic('x')}Togli i filtri</button>` : ''}</div>
  <div class="kpis">${kpi(filtro ? 'Terreni trovati' : 'Terreni', nf(T.n, 0), ha(T.ha) + (T.nIgn ? ` · ${nf(T.nIgn, 0)} con quota non indicata` : '') + (T.nSenza ? ` · ${nf(T.nSenza, 0)} senza titolari` : ''), 'grid-2x2')}${kpi('Proprietari', nf(T.persone, 0), 'persone e ditte', 'users')}${kpi('Proprietà intera', ha(T.haInt), plural(T.nInt, 'terreno', 'terreni'), 'user')}${kpi('In comproprietà', ha(T.haCom), plural(T.nCom, 'terreno', 'terreni') + ', contati una volta', 'users')}</div>
  <section class="card"><div class="card-h"><h2>${ic('users')}Proprietari</h2><span class="count">${nf(E.righe.length, 0)}</span>${bottoniExport(['pr_elenco', 'pr_terreni'], 'Proprietari dei terreni')}</div>
    <div class="list flat pr-lista">${E.righe.slice(0, quanti).map(riga).join('') || `<p class="muted pad-x">Nessun proprietario con questi filtri.</p>`}</div>
    ${E.righe.length > quanti ? `<div class="btns center pr-altri"><button class="btn sm" data-act="c-prAltri">Mostra altri (${nf(E.righe.length - quanti, 0)})</button></div>` : ''}
    <p class="muted small pad-x">Gli ettari grandi sono la terra che spetta alla persona: i terreni suoi per intero più la sua quota di quelli in comproprietà.</p></section>
  ${nonTrovate.length ? `<section class="card"><div class="card-h"><h2>${ic('info')}Non trovati sulla mappa</h2><span class="count">${nonTrovate.length}</span><div class="btns"><button class="btn sm" data-act="c-prRiprova">${ic('refresh-cw')}Cerca di nuovo</button></div></div>
    <p class="muted small pad-x">Il catasto di oggi non ha il disegno di queste particelle (forse divise, unite o rinumerate): contano negli elenchi ma non si vedono sulla mappa.</p>
    <div class="list flat">${nonTrovate.slice(0, 60).map(t => `<button class="row" data-act="c-prTer" data-k="${esc(t.k)}"><span class="r-main"><b>${esc(posto(t))}</b><span>${ha4(t.ha)}</span></span></button>`).join('')}</div>${nonTrovate.length > 60 ? `<p class="muted small pad-x">e altre ${nonTrovate.length - 60}.</p>` : ''}</section>` : ''}
  <p class="muted small pad-x pr-fondo">Dati aggiornati il ${fd(String(ult || '').slice(0, 10))}. Li vede solo il titolare. <button class="btn sm ghost danger" data-act="c-prVia">${ic('trash-2')}Elimina tutti i proprietari</button></p>`;
}
function riga(r) {
  const det = [r.nInt ? `${nf(r.nInt, 0)} per intero: ${ha(r.haInt)}` : '', r.nCom ? `${nf(r.nCom, 0)} in comproprietà: ${ha(r.haCom)}, quota ${ha(r.haQuota)}${r.ignote > r.nIgn ? ` (${r.ignote - r.nIgn} senza quota)` : ''}` : '', r.nIgn ? `${nf(r.nIgn, 0)} con quota non indicata: ${ha(r.haIgn)}` : '', r.nUso ? `${nf(r.nUso, 0)} solo in uso o usufrutto` : ''].filter(Boolean).join(' · ');
  return `<button class="row pr-riga${SEL.p === r.k ? ' on' : ''}" data-act="c-prPers" data-k="${esc(r.k)}"><span class="pr-punti">${r.colori.slice(0, 3).map(c => `<i style="background:${c}"></i>`).join('')}</span><span class="r-main"><b>${esc(r.nome)}</b><span>${plural(r.n, 'terreno', 'terreni')} · ${esc(r.comuni.slice(0, 3).join(', '))}${r.comuni.length > 3 ? '…' : ''}</span><span>${det}</span></span><span class="r-end"><b>${ha(r.haTot)}</b></span></button>`;
}
/** Tabelle per l'esportazione (in pagina c'è l'elenco, più comodo sul telefono): seguono i filtri. */
function tabelle(E, f) {
  const sub = [f.q && `Ricerca: ${f.q}`, f.comune && nomePosto(f.comune), f.foglio && 'Foglio ' + f.foglio, f.tipo && { intera: 'Solo proprietà intera', comune: 'Solo comproprietà', ignota: 'Solo quota non indicata' }[f.tipo]].filter(Boolean).join(' · ');
  const T = E.tot;
  registro.set('pr_elenco', { title: 'Proprietari dei terreni', sheet: 'Proprietari', sub, piede: RIS, freeze: 1, rows: E.righe,
    cols: [{ k: 'nome', h: 'Proprietario', xw: 38 }, { k: 'cf', h: 'Codice fiscale', xw: 19 }, { k: 'posti', h: 'Comuni', x: r => (Array.isArray(r.comuni) ? r.comuni.join(', ') : ''), xw: 26 }, { k: 'n', h: 'Terreni', fmt: 'num' }, { k: 'nInt', h: 'Per intero', fmt: 'num' }, { k: 'haInt', h: 'Ettari per intero', fmt: 'num2' }, { k: 'nCom', h: 'In comproprietà', fmt: 'num' }, { k: 'haCom', h: 'Ettari in comproprietà (terreno intero)', fmt: 'num2' }, { k: 'haQuota', h: 'Ettari della sua quota', fmt: 'num2' }, { k: 'haTot', h: 'Ettari che gli spettano', fmt: 'num2' }, { k: 'ignote', h: 'Quote non indicate', fmt: 'num' }],
    tot: { nome: 'Totale (ogni terreno contato una volta)', n: T.n, nInt: T.nInt, haInt: T.haInt, nCom: T.nCom, haCom: T.haCom, haQuota: '', haTot: '', ignote: '' },
    note: ['Un terreno in comproprietà compare nella riga di ogni comproprietario: nel totale conta una volta sola.', 'Chi ha solo usufrutto o uso compare nell\'elenco ma senza ettari.'] });
  registro.set('pr_terreni', { title: 'Appezzamenti', sheet: 'Appezzamenti', sub, piede: RIS, freeze: 0, rows: E.terreni,
    cols: [{ k: 'comune', h: 'Comune', x: t => t.comune || '', xw: 20 }, { k: 'sezione', h: 'Sezione' }, { k: 'foglio', h: 'Foglio' }, { k: 'particella', h: 'Particella' }, { k: 'm2', h: 'Superficie m²', fmt: 'num', x: t => Math.round(t.ha * 1e4) }, { k: 'qual', h: 'Qualità', x: t => (t.qualita || []).join(', '), xw: 24 }, { k: 'tipo', h: 'Proprietà', x: t => (t.totale ? '' : TIPI[t.stato] || 'Non indicata'), xw: 15 }, { k: 'tit', h: 'Titolari con diritto e quota', x: t => (t.titolari ? P.testoTitolari(t) : ''), xw: 80 }],
    tot: { comune: 'Totale', ha: T.ha, totale: true },
    note: E.terreni.some(t => t.haDa === 'disegno') ? ['Dove la superficie della visura manca o è molto diversa dal disegno del catasto, vale quella del disegno.'] : [] });
}

/* ---------------- mappa ---------------- */
const SEL = { t: null, p: null };   // particella toccata, proprietario scelto
let box = null, mappa = null, strati = new Map(), campi = null, tela = null, indiceVisto = null, campiVisti = null, vistaFatta = false, mossa = false, ammessi = null;
let corsa = null, stato = '', senzaCollegamento = false; const falliti = new Map(); const RIPROVA_MS = 5 * 60000;

function monta(ix, soli) {
  // subito dopo che la pagina è stata scritta, prima che il browser la disegni
  Promise.resolve().then(() => {
    const qui = document.getElementById('prPosto'); if (!qui || !L) return;
    if (!box) crea();
    qui.appendChild(box); mappa.invalidateSize({ animate: false });
    ammessi = soli;
    if (indiceVisto !== ix) disegna(ix); else colora();
    if (campiVisti !== S.campi) disegnaCampi();
    if (!vistaFatta) inquadraTutto();
    scheda(); scriviStato(); cercaConfini();
  });
}
function crea() {
  box = document.createElement('div'); box.className = 'pr-box';
  box.innerHTML = '<div class="pr-map"></div><div class="pr-stato" role="status" hidden></div><div class="pr-scheda" hidden></div>';
  mappa = L.map(box.firstChild, { pmIgnore: true, zoomControl: false, preferCanvas: true, maxZoom: 20, minZoom: 7, zoomSnap: .5 }).setView([46.11, 13.29], 13);
  mappa.attributionControl.setPrefix('');
  L.control.zoom({ position: 'topright', zoomInTitle: 'Avvicina', zoomOutTitle: 'Allontana' }).addTo(mappa);
  const esri = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 19, maxZoom: 20, attribution: 'Esri' });
  const strade = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxNativeZoom: 19, maxZoom: 20, attribution: '© OpenStreetMap' });
  let sfondo = 'foto'; try { sfondo = localStorage.getItem('ces.pr.sfondo') || 'foto'; } catch (e) { }
  (sfondo === 'strade' ? strade : esri).addTo(mappa);
  L.control.layers({ Foto: esri, Stradale: strade }, null, { position: 'topright' }).addTo(mappa);
  mappa.on('baselayerchange', e => { try { localStorage.setItem('ces.pr.sfondo', e.name === 'Foto' ? 'foto' : 'strade'); } catch (x) { } });
  mappa.attributionControl.addAttribution('Catasto © Agenzia delle Entrate');
  mappa.createPane('prCampi').style.zIndex = 450; mappa.getPane('prCampi').style.pointerEvents = 'none';
  tela = L.canvas({ tolerance: 3, padding: .3 });   // un solo disegno per tutte le particelle: regge migliaia di confini anche sul telefono
  mappa.on('click', () => { if (SEL.t || SEL.p) scegli(null, null); });
  mappa.on('dragstart', () => { mossa = true; });
  let eraVicino = null; mappa.on('zoomend', () => { nomiCampi(); const v = mappa.getZoom() >= 15; if (v !== eraVicino) { eraVicino = v; if (indiceVisto) colora(); } });
  new ResizeObserver(debounce(() => { if (box.isConnected) mappa.invalidateSize({ animate: false }); }, 120)).observe(box);
}
function disegna(ix) {
  indiceVisto = ix;
  strati.forEach(l => l.remove()); strati = new Map();
  if (SEL.t && !ix.per.has(SEL.t)) SEL.t = null;
  if (SEL.p && !ix.persone.has(SEL.p)) SEL.p = null;
  for (const t of ix.terreni) {
    if (!t.geom) continue;
    const l = L.polygon(L.GeoJSON.coordsToLatLngs(t.geom.coordinates, t.geom.type === 'Polygon' ? 1 : 2), Object.assign({ renderer: tela, pmIgnore: true, bubblingMouseEvents: false }, stile(t, null)));
    l.on('click', () => scegli(t.k, null));
    l.addTo(mappa); strati.set(t.k, l);
  }
  colora();
}
/** Chiavi dei terreni da evidenziare: quelli del proprietario scelto, o di almeno uno dei titolari della particella toccata. */
function accesi() {
  const ix = indiceVisto; if (!ix) return null;
  const t = SEL.t && ix.per.get(SEL.t); const ps = SEL.p ? [SEL.p] : t ? t.quote.map(q => q.p) : null; if (!ps) return null;
  const s = new Set(ps); const out = new Set(ix.terreni.filter(x => x.quote.some(q => s.has(q.p))).map(x => x.k)); if (t) out.add(t.k); return out;
}
function stile(t, acc) {   // da lontano bordi sottili: con quelli normali i terreni piccoli sembravano tutti bianchi
  const c = t.gruppo.colore, vicino = mappa.getZoom() >= 15, base = { color: '#14201A', weight: vicino ? 1 : .5, opacity: .8, fillColor: c, fillOpacity: .55 };
  if (SEL.t === t.k) return { color: '#FFFFFF', weight: 4, opacity: 1, fillColor: c, fillOpacity: .8 };
  if (acc) return acc.has(t.k) ? { color: '#FFFFFF', weight: vicino ? 2 : 1, opacity: 1, fillColor: c, fillOpacity: .8 } : Object.assign(base, { opacity: .35, fillOpacity: .13 });
  return ammessi && !ammessi.has(t.k) ? Object.assign(base, { opacity: .3, fillOpacity: .07 }) : base;
}
function colora() {
  const acc = accesi(), su = [];
  for (const [k, l] of strati) { l.setStyle(stile(indiceVisto.per.get(k), acc)); if (acc && acc.has(k) && k !== SEL.t) su.push(l); }
  if (su.length < 400) su.forEach(l => l.bringToFront());   // il bordo bianco non resta sotto alle particelle vicine
  if (SEL.t && strati.has(SEL.t)) strati.get(SEL.t).bringToFront();
}
function disegnaCampi() {
  campiVisti = S.campi; if (campi) campi.remove(); campi = L.featureGroup();
  const r = L.svg({ pane: 'prCampi', padding: .3 });
  for (const c of S.campi) {
    if (!c.geom) continue; const o = { pane: 'prCampi', renderer: r, interactive: false, pmIgnore: true };
    L.geoJSON(c.geom, Object.assign({ style: { color: '#14201A', weight: 5.5, opacity: .55, fill: false } }, o)).addTo(campi);
    L.geoJSON(c.geom, Object.assign({ style: { color: '#FFE34D', weight: 2.5, opacity: 1, fill: false, dashArray: '7 5' } }, o)).addTo(campi);
    const p = insidePoint(c.geom); if (p) L.tooltip({ permanent: true, direction: 'center', className: 'pr-nome', pane: 'prCampi', interactive: false }).setLatLng([p[1], p[0]]).setContent(esc(c.nome || 'Campo')).addTo(campi);
  }
  campi.addTo(mappa); nomiCampi();
}
const nomiCampi = () => box.classList.toggle('con-nomi', mappa.getZoom() >= 15);
function inquadra(geoms, o) {
  const b = bbox(geoms); if (!b) return false;
  const basso = box.querySelector('.pr-scheda'), h = basso && !basso.hidden ? basso.offsetHeight : 0, largo = box.offsetWidth > 700;
  mappa.fitBounds([[b[1], b[0]], [b[3], b[2]]], Object.assign({ maxZoom: 17, paddingTopLeft: [24, 24], paddingBottomRight: largo && h ? [340, 24] : [24, Math.min(h, box.offsetHeight * .5) + 24] }, o)); return true;
}
function inquadraTutto() {
  const g = indiceVisto.terreni.map(t => t.geom).filter(Boolean);
  if (g.length) vistaFatta = inquadra(g, { animate: false }); else inquadra(S.campi.map(c => c.geom).filter(Boolean), { animate: false });
}
function scegli(t, p) { SEL.t = t; SEL.p = p; colora(); scheda(); document.querySelectorAll('.pr-riga').forEach(r => r.classList.toggle('on', !!p && r.getAttribute('data-k') === p)); }

/* ---------------- scheda sopra la mappa ---------------- */
function scheda() {
  const el = /** @type {HTMLElement} */ (box.querySelector('.pr-scheda')), ix = indiceVisto; const t = SEL.t && ix.per.get(SEL.t), p = SEL.p && ix.persone.get(SEL.p);
  const k = (SEL.t || '') + '>' + (SEL.p || ''), alto = el.dataset.k === k ? el.scrollTop : 0; el.dataset.k = k;
  el.hidden = !t && !p; if (el.hidden) { el.innerHTML = ''; return; }
  el.innerHTML = `<button class="iconbtn ghost pr-chiudi" data-act="c-prChiudi" aria-label="Chiudi la scheda">${ic('x')}</button>` + (p ? schedaPersona(ix, p) : schedaTerreno(ix, t));
  el.scrollTop = alto;
}
function campoDi(t) {
  if (!t.geom) return null; const pt = insidePoint(t.geom);
  return S.campi.find(c => c.geom && pointInGeom(pt, c.geom)) || null;
}
const rigaTerreno = t => `<button class="row" data-act="c-prTer" data-k="${esc(t.k)}"><span class="pr-punti"><i style="background:${t.gruppo.colore}"></i></span><span class="r-main"><b>Fg. ${esc(t.foglio)} part. ${esc(t.particella)}</b><span>${esc(t.comune)}${t.sezione ? ' sez. ' + esc(t.sezione) : ''}${t.geom ? '' : ' · non sulla mappa'}</span></span><span class="r-end">${ha4(t.ha)}</span></button>`;
function schedaTerreno(ix, t) {
  const acc = accesi(); acc.delete(t.k); const altri = ix.terreni.filter(x => acc.has(x.k)); const c = campoDi(t);
  return `<h3>Foglio ${esc(t.foglio)} · Particella ${esc(t.particella)}</h3><p class="pr-sub">${esc(t.comune)}${t.sezione ? ' sez. ' + esc(t.sezione) : ''}${c ? ` · <b>nel tuo campo ${esc(c.nome || '')}</b>` : ''}</p>
  <dl class="pr-dati"><div><dt>Superficie</dt><dd>${t.ha ? ha4(t.ha) : 'non indicata'}</dd></div><div><dt>Qualità</dt><dd>${esc(t.qualita.join(', ') || 'non indicata')}</dd></div></dl>
  ${t.haDa === 'disegno' ? `<p class="muted small">Superficie presa dal disegno del catasto${t.mq ? `: la visura dice ${ha4(t.mq / 1e4)}` : ', la visura non la riporta'}.</p>` : ''}
  <h4>${{ intera: 'Proprietà intera', comune: 'Comproprietà', ignota: 'Quota non indicata' }[t.stato] || 'Titolari'}</h4>
  ${t.titolari.length ? `<div class="list flat">${t.titolari.map(x => `<button class="row" data-act="c-prPers" data-k="${esc(P.chiavePersona(x))}"><span class="r-main"><b>${esc(x.nome)}</b><span>${esc(x.diritto || 'Titolare')} · ${esc(P.testoQuota(x.quota))}</span>${x.cf ? `<span class="pr-cf">${esc(x.cf)}</span>` : ''}</span>${ic('chevron-right', 'chev')}</button>`).join('')}</div>` : '<p class="muted small">Il file non riporta i titolari di questa particella.</p>'}
  ${t.quoteStrane ? '<p class="muted small">Le quote della visura superano l\'intero: gli ettari sono divisi in proporzione. Da ricontrollare.</p>' : ''}
  ${t.quoteMancanti ? '<p class="muted small">Le quote della visura non arrivano all\'intero: forse manca un proprietario. Da ricontrollare.</p>' : ''}
  ${t.titolari.length ? `<h4>Altri terreni degli stessi proprietari</h4>${altri.length ? `<p class="muted small">${plural(altri.length, 'terreno', 'terreni')}, ${ha(altri.reduce((s, x) => s + x.ha, 0))}: bordo bianco sulla mappa.</p><div class="list flat">${lista(altri)}</div>` : '<p class="muted small">Nessun altro terreno nel file.</p>'}` : ''}
  ${t.fonte ? `<p class="muted small">Fonte: ${esc(t.fonte)}</p>` : ''}`;
}
const lista = l => l.slice(0, 100).map(rigaTerreno).join('') + (l.length > 100 ? `<p class="muted small">e altri ${l.length - 100}: li trovi tutti nell'esportazione.</p>` : '');
function schedaPersona(ix, p) {
  const e = P.elenco({ terreni: ix.terreni.filter(t => t.quote.some(q => q.p === p.k)), persone: ix.persone }); const r = e.righe.find(x => x.k === p.k);
  const di = f => r.terreni.filter(t => f(t.quote.find(q => q.p === p.k))); const int = di(q => q.intera), ign = r.terreni.filter(t => t.stato === 'ignota' && t.quote.find(q => q.p === p.k).prop), com = di(q => q.prop && !q.intera).filter(t => t.stato !== 'ignota'), uso = di(q => !q.prop);
  const blocco = (t, l, s) => l.length ? `<h4>${t}</h4><p class="muted small">${plural(l.length, 'terreno', 'terreni')}, ${s}</p><div class="list flat">${lista(l)}</div>` : '';
  return `<h3>${esc(p.nome)}</h3><p class="pr-sub pr-cf">${esc(p.cf || 'Codice fiscale non indicato')}</p>
  <dl class="pr-dati"><div><dt>Terreni</dt><dd>${nf(r.n, 0)}</dd></div><div><dt>Terra che gli spetta</dt><dd>${ha(r.haTot)}</dd></div></dl>
  ${r.terreni.some(t => t.geom) ? `<div class="btns"><button class="btn sm" data-act="c-prVai">${ic('scan-search')}Vai ai suoi terreni</button></div>` : ''}
  ${blocco('Proprietà intera', int, ha(r.haInt))}${blocco('In comproprietà', com, `${ha(r.haCom)} in tutto, la sua quota è ${ha(r.haQuota)}${r.ignote > r.nIgn ? ` (${r.ignote - r.nIgn} senza quota indicata)` : ''}`)}${blocco('Quota non indicata', ign, `${ha(r.haIgn)}, non contati nella terra che gli spetta`)}${blocco('Solo usufrutto o uso', uso, 'non contati nella sua terra')}`;
}

/* ---------------- confini dal catasto ---------------- */
function scriviStato() { const el = box && box.querySelector('.pr-stato'); if (el) { el.textContent = stato; el.hidden = !stato; } }
async function cercaConfini() {
  if (corsa || store.soloLettura()) return;
  for (const [k, x] of falliti) if (Date.now() - x > RIPROVA_MS) falliti.delete(k);
  const da = P.daCercare().filter(x => !falliti.has(x.id)); if (!da.length) return;
  corsa = (async () => {
    const C = await import('../catasto.js'); senzaCollegamento = !C.collegamento();
    if (senzaCollegamento) { stato = 'Per disegnare le particelle serve il collegamento al catasto (La mia azienda → Catasto).'; return; }
    let i = 0;
    for (const x of da) {
      i++; if (!box.isConnected) return;   // pagina lasciata: si riprende quando si torna
      stato = `Cerco i confini nel catasto: foglio ${i} di ${da.length}…`; scriviStato();
      const { r } = x; let part;
      try {
        const ps = await C.particelleFoglio(r.codice, r.foglio, { sezione: r.sezione });
        const per = new Map(ps.map(p => [p.particella, p.geom])); part = Object.fromEntries(x.mancano.map(p => [p, arrotonda(per.get(p))]));
      } catch (e) {
        if (e && ['COMUNE', 'FOGLIO'].includes(e.code)) part = Object.fromEntries(x.mancano.map(p => [p, null]));   // comune o foglio che non ci sono
        else { falliti.set(x.id, Date.now()); if (e && e.code === 'NO_PROXY') return; continue; }
      }
      const ora = P.geoSalvate().find(g => g.id === x.id);   // com'è adesso: intanto può essere arrivato da un altro dispositivo
      if (!P.fogliSalvati().some(f => f.id === r.id)) continue;   // eliminato durante la ricerca
      await store.put('econfig', x.id, { tipo: 'proprieta-geo', codice: r.codice, sezione: r.sezione, foglio: r.foglio, cercato: new Date().toISOString(), part: Object.assign({}, ora && ora.part, part) });
    }
  })().catch(e => { falliti.set('salva', Date.now()); toast('Non riesco a salvare i confini: ' + ((e && e.message) || ''), 'err'); }).finally(() => {
    corsa = null;
    if (!senzaCollegamento) stato = falliti.size ? `Il catasto non ha risposto per ${plural(falliti.size, 'foglio', 'fogli')}: riprovo fra qualche minuto.` : '';
    scriviStato();
    if (!mossa && !SEL.t && !SEL.p && box.isConnected && indiceVisto) setTimeout(() => { if (box.isConnected) inquadraTutto(); }, 60);
  });
}
if (typeof window !== 'undefined') window.addEventListener('online', () => { falliti.clear(); if (box && box.isConnected) cercaConfini(); });

/* ---------------- caricamento ---------------- */
let letto = null;
async function caricaFile(f) {
  letto = null; const r = P.leggiFile(await f.text()); letto = { terreni: r.terreni, file: f.name };
  const c = P.confronta(r.terreni), comuni = new Map(); r.terreni.forEach(t => comuni.set(t.comune, (comuni.get(t.comune) || 0) + 1));
  const v = (n, l) => `<div class="pr-conf"><b>${nf(n, 0)}</b><span>${l}</span></div>`;
  openSheet('Proprietari dei terreni', `<p>Nel file ci sono <b>${plural(r.terreni.length, 'terreno', 'terreni')}</b>: ${[...comuni].sort((a, b) => b[1] - a[1]).map(([n, q]) => `${esc(n)} (${q})`).join(', ')}.</p>
    <div class="pr-confronto">${v(c.nuovi, 'nuovi')}${v(c.cambiati, 'aggiornati')}${v(c.invariati, 'uguali a prima')}</div>
    ${r.scartati ? `<p class="muted small">${plural(r.scartati, 'riga senza', 'righe senza')} comune, foglio o particella: non si caricano.</p>` : ''}${r.doppi ? `<p class="muted small">${plural(r.doppi, 'terreno scritto', 'terreni scritti')} due volte nel file: vale l'ultimo.</p>` : ''}
    ${c.mancanti ? `<label class="pr-togli"><input type="checkbox" id="prTogli"><span>Togli anche ${c.mancanti === 1 ? 'il terreno salvato che non è' : `i ${nf(c.mancanti, 0)} terreni salvati che non sono`} in questo file</span></label>` : ''}
    <p class="muted small">Sono dati personali di altre persone: li vede solo il titolare, i collaboratori non li ricevono. I confini si prendono dal catasto dell'Agenzia delle Entrate: la prima volta ci vuole qualche minuto.</p>
    <div class="factions"><button class="btn" data-act="close">Annulla</button><span class="sp"></span><button class="btn action" data-act="c-prSalva">${ic('check')}Salva</button></div>`);
}
/** Con l'azienda collegata si salva solo se il database ha le regole che danno `econfig` al solo titolare (schema dalla 3 in poi). */
async function protetto() {
  if (!sync.farm) return;
  const senza = 'Per salvare serve internet: l\'app controlla che i dati restino riservati e che siano aggiornati. Collegati, accedi e riprova.';
  if (!navigator.onLine) throw new Error(senza);
  // schemaVersion dà 1 anche per un errore di rete: non si può dire che il database è vecchio, si chiede di riprovare
  const v = await store.schemaVersion(); if (!(v >= 3)) throw new Error('Non riesco a controllare che i dati restino riservati. Controlla internet e l\'accesso, poi riprova.');
  // prima si ricevono i terreni caricati da altri dispositivi: i fogli si scrivono interi, da una copia vecchia se ne perderebbero
  const fine = Date.now() + 60000; await store.syncNow();
  while (sync.status === 'syncing' && Date.now() < fine) await new Promise(r => setTimeout(r, 200));
  if (sync.status !== 'ok') throw new Error('La sincronizzazione non è riuscita: riprova fra poco.');
}
async function salva(b) {
  if (!letto) return; b.disabled = true;
  try {
    await protetto();
    const togli = !!document.querySelector('#prTogli:checked'); const c = P.confronta(letto.terreni, { togli, file: letto.file });
    if (c.scrivi.length) await store.bulkPut(c.scrivi);
    for (const id of c.elimina) if (S.econfig.some(x => x.id === id)) await store.remove('econfig', id);
    letto = null; closeSheet(); falliti.clear(); vistaFatta = false; mossa = false;
    toast(c.nuovi || c.cambiati || (togli && c.mancanti) ? `Proprietari salvati: ${nf(c.nuovi, 0)} nuovi, ${nf(c.cambiati, 0)} aggiornati${togli && c.mancanti ? `, ${nf(c.mancanti, 0)} tolti` : ''}` : 'Era già tutto aggiornato');
  } catch (e) { b.disabled = false; toast(e.message || 'Salvataggio non riuscito', 'err'); }
}

export async function proprietaAct(a, b, d, rerender) {
  const ix = P.indice();
  switch (a) {
    case 'c-prReset': Object.assign(UI.f, { pr_q: '', pr_com: '', pr_fg: '', pr_tipo: '' }); return rerender();
    case 'c-prAltri': quanti += PASSO * 2; return rerender();
    case 'c-prChiudi': return scegli(null, null);
    case 'c-prPers': case 'c-prVai': case 'c-prTer': {
      if (!box || !indiceVisto) return;
      const daLista = !b.closest('.pr-scheda');
      if (a === 'c-prTer') { if (!ix.per.has(d.k)) return; scegli(d.k, null); } else if (a === 'c-prPers') { if (!ix.persone.has(d.k)) return; scegli(null, d.k); }
      const k = SEL.p; const g = (a === 'c-prTer' ? [ix.per.get(d.k)] : ix.terreni.filter(t => t.quote.some(q => q.p === k))).map(t => t.geom).filter(Boolean);
      if (daLista) box.scrollIntoView({ block: 'center', behavior: 'instant' });
      if (g.length) { mossa = true; inquadra(g); } else if (a !== 'c-prTer' || daLista) toast('I confini non sono ancora sulla mappa.');
      return;
    }
    case 'c-prSalva': return salva(b);
    case 'c-prRiprova': { b.disabled = true; falliti.clear(); for (const r of P.geoSalvate()) if (Object.values(r.part || {}).some(v => !v)) { const { id, ...x } = r; await store.put('econfig', id, Object.assign(x, { part: togliNulle(r.part) })); } return; }
    case 'c-prVia': return arm(b, 'Tocca ancora per eliminare', async () => {
      for (const r of [...P.fogliSalvati(), ...P.geoSalvate()]) await store.remove('econfig', r.id);
      SEL.t = SEL.p = null; vistaFatta = false; mossa = false; toast('Proprietari eliminati'); rerender();
    });
  }
}
export async function proprietaChange(t) {
  if (t.dataset.act !== 'c-prFile' || !t.files.length) return;
  const f = t.files[0]; t.value = '';
  try { await caricaFile(f); } catch (e) { toast(e.message || 'Il file non si legge.', 'err'); }
}
