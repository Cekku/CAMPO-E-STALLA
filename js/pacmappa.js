// Livello "Superfici PAC" della mappa: particelle del brogliaccio di un anno (js/pac.js), colorate per coltura, con un
// fumetto al tocco. Solo da vedere: i campi dell'azienda (raccolta `campi`) non si toccano mai.
// Le geometrie vengono dal catasto dell'Agenzia (catasto.js → particelleFoglio), un foglio alla volta, e si salvano nella
// raccolta `pac` (record geo-…): la seconda volta, e sugli altri dispositivi, non si chiedono più.
import { S, get } from './state.js';
import { esc, nf } from './util.js';
import { ic } from './icons.js';
import * as store from './store.js';
import { openSheet, closeSheet, toast, arm } from './ui.js';
import { leggiBrogliaccio, idAnno, anniPac, brogliaccio, fogliPac, particellePac, riepilogo, arrotonda, colorePac, formaPac, manoDi, idMano, togliNulle, unisciGeo,
  idGeo, idSra, sraDi, anniSra, leggiDomandaSra06, abbinaSra06, parcellaBreve } from './pac.js';
import { areaHa } from './geo.js';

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
  // anche le forme indicate a mano e i confini dei campi (forma di riserva delle particelle non trovate)
  const f = anno + '|' + (prefs.pacSra ? 'sra' : '') + '|' + S.pac.filter(r => r.id === idAnno(anno) || r.id === idSra(anno) || r.tipo === 'mano' || (r.tipo === 'geo' && +r.anno === anno)).map(r => r.id + ':' + (r.caricato || r.cercato || r.cambiato || '')).join(',') + '|' + MEM.size
    + '|' + S.campi.map(c => c.id + ':' + (c.catasto || '') + ':' + JSON.stringify(c.particelle || '') + ':' + (c.geom ? JSON.stringify(c.geom).length + JSON.stringify(c.geom.coordinates).slice(0, 40) : '')).join(',');
  if (annoMostrato !== anno || f !== firma || !gruppo || !mappa.hasLayer(gruppo)) { firma = f; annoMostrato = anno; disegna(anno); }
  cercaMancanti(anno);
}
function togli() {
  fineScelta();
  annoMostrato = null; firma = '';
  if (gruppo && mappa) mappa.removeLayer(gruppo);
  if (legenda && mappa) { mappa.removeControl(legenda); legenda = null; }
}

function disegna(anno) {
  if (!gruppo) gruppo = L.featureGroup();
  gruppo.clearLayers(); gruppoSra = [];
  const sm = coverMappa(anno);
  for (const p of particellePac(anno)) {
    const fo = forma(p); if (!fo || !fo.geom) continue;
    const col = colorePac(p.coltura); const piu = new Set(p.righe.map(r => r.coltura)).size > 1;
    // forma non dal catasto di oggi (indicata a mano o presa dai campi): bordo a puntini, riempimento più chiaro
    const fuori = fo.fonte !== 'catasto';
    const cc = sm ? sm.per.get(p.geoId + '|' + p.particella) : null;
    // con "Solo cover crop SRA06": le particelle impegnate piene e con il bordo chiaro, le altre appena accennate
    const stile = !sm ? { color: col, weight: fuori ? 2.5 : 2, opacity: .95, fillColor: col, fillOpacity: fuori ? .22 : .38, dashArray: fuori ? '2 5' : piu ? '6 4' : null }
      : cc ? { color: '#FFFFFF', weight: 2.5, opacity: 1, fillColor: COL_CC, fillOpacity: .6, dashArray: cc.incerto || fuori ? '6 4' : null }
      : { color: '#E6E2D6', weight: 1, opacity: .55, fillColor: '#E6E2D6', fillOpacity: .06, dashArray: null };
    const l = L.geoJSON(fo.geom, { pane: 'pac', pmIgnore: true, bubblingMouseEvents: false, style: () => stile });
    if (cc) gruppoSra.push(l);
    // margini: il fumetto non finisce sotto la colonna dei pulsanti a destra (sul telefono copriva gli ettari)
    l.bindPopup(() => fumetto(anno, p, fo, cc), { maxWidth: Math.min(300, (typeof innerWidth === 'number' ? innerWidth : 400) - 110), className: 'pac-pop', autoPanPaddingTopLeft: L.point(16, 70), autoPanPaddingBottomRight: L.point(72, 60) });
    l.addTo(gruppo);
  }
  if (!mappa.hasLayer(gruppo)) gruppo.addTo(mappa);
  disegnaLegenda(anno);
}
const forma = p => formaPac(p, geoDi(p.geoId), manoDi(p));
const daTesto = fo => fo.fonte === 'mano' ? `Forma indicata a mano${fo.da && fo.da.length ? ' con le particelle di oggi ' + fo.da.join(', ') : ' (contorno disegnato)'}`
  : fo.fonte === 'campo' ? `Forma presa dal campo ${fo.campi.join(', ')}` : '';
function fumetto(anno, p, fo, cc) {
  const r0 = p.righe[0];
  const d = document.createElement('div');
  d.innerHTML = `<div class="pp"><div class="pp-tit">PAC ${anno} · ${esc(nomeComune(p))}</div>
    <div class="pp-rif">Foglio <b>${esc(p.foglio)}</b> · Particella <b>${esc(p.particella)}</b></div>
    <table>${p.righe.map(r => `<tr title="${esc(r.colturaDesc || r.uso)}"><td><i style="background:${colorePac(r.coltura)}"></i>${esc(r.coltura)}</td><td>${ha4(r.supUtil)} ha</td></tr>`).join('')}
    ${p.righe.length > 1 ? `<tr class="pp-tot"><td>Totale usato</td><td>${ha4(p.ha)} ha</td></tr>` : ''}</table>
    <div class="pp-note">${r0.supGra != null ? `Superficie grafica ${ha4(r0.supGra)} ha` : ''}${r0.conduzione ? ` · ${esc(r0.conduzione.toLowerCase())}` : ''}</div>
    ${cc ? `<div class="pp-cc"><i style="background:${COL_CC}"></i><b>Cover crop SRA06: ${ha4(cc.ha)} ha</b><small>Parcell${cc.parcelle.length === 1 ? 'a' : 'e'} ${cc.parcelle.map(esc).join(', ')} della domanda PAC ${anno}${cc.incerto ? '. Abbinamento probabile: le superfici tornano a meno degli arrotondamenti o c\'era un\'altra combinazione possibile' : ''}.</small></div>` : ''}
    ${fo && fo.fonte !== 'catasto' ? `<div class="pp-fuori">Non c'è più nel catasto di oggi. ${esc(daTesto(fo))}.</div>
      ${store.soloLettura() ? '' : `<div class="pp-az"><button type="button" class="btn sm" data-pp="indica">Indica di nuovo</button>${fo.fonte === 'mano' ? '<button type="button" class="btn sm ghost" data-pp="togli">Togli la forma</button>' : ''}</div>`}` : ''}</div>`;
  d.addEventListener('click', e => {
    const b = e.target.closest('[data-pp]'); if (!b) return;
    if (b.dataset.pp === 'indica') { mappa.closePopup(); indica(p, anno); }
    if (b.dataset.pp === 'togli') arm(b, 'Tocca ancora per togliere', () => { mappa.closePopup(); togliMano(p); });
  });
  return d;
}

/* ---------------- cover crop SRA06 (1.90.0) ---------------- */
const COL_CC = '#16C6A9';
let gruppoSra = [], memCover = null;   // strati delle particelle in cover crop (per "Vai alle cover crop")
/** Con "Solo cover crop SRA06" acceso e la domanda dell'anno caricata: particelle del brogliaccio abbinate alle righe della SRA06.
 *  { per: Map(geoId|particella → { ha, parcelle, incerto }), righe: [{ riga, usate, incerto }], mancanti, dichiarati, sullaMappa } */
function coverMappa(anno) {
  if (!prefs || !prefs.pacSra) return null;
  const d = sraDi(anno); const b = brogliaccio(anno); if (!d || !b) return null;
  // la ricerca delle combinazioni costa: si rifà solo se cambiano la domanda o il brogliaccio (la legenda si ridisegna spesso)
  const k = anno + '|' + d.caricato + '|' + b.caricato;
  if (memCover && memCover.k === k) return memCover.v;
  const ab = abbinaSra06(d.righe || [], b.righe || []); const per = new Map();
  for (const a of ab.abbinate) for (const r of a.usate) {
    const k = idGeo(anno, r) + '|' + r.particella; const v = per.get(k) || { ha: 0, parcelle: [], incerto: false };
    v.ha += r.supUtil; const pb = parcellaBreve(a.riga.parcella); if (!v.parcelle.includes(pb)) v.parcelle.push(pb); v.incerto = v.incerto || a.incerto;
    per.set(k, v);
  }
  const somma = l => l.reduce((s, x) => s + x.ha, 0);
  const v = { per, righe: ab.abbinate, mancanti: ab.mancanti, fogli: ab.fogli, dichiarati: d.totale != null ? d.totale : somma(d.righe || []), sullaMappa: somma(ab.abbinate.map(a => a.riga)), b };
  memCover = { k, v };
  return v;
}
function nomeDaCodice(sm, cod) {
  const r = (sm.b.righe || []).find(x => x.codNaz === cod);
  return r ? nomeComune(r) : 'comune ' + cod;
}
function legendaCover(sm) {
  const righe = sm.righe.map(a => {
    const per = new Map(); a.usate.forEach(u => { const l = per.get(u.foglio) || []; if (!l.includes(u.particella)) l.push(u.particella); per.set(u.foglio, l); });
    return `<div class="pl-ccr"><div><b>${[...per].map(([f, ps]) => `Fg. ${esc(f)} part. ${ps.map(esc).join(', ')}`).join(' · ')}</b><small>${esc(nomeComune(a.usate[0]))} · parcella ${esc(parcellaBreve(a.riga.parcella))}${a.incerto ? ' · probabile' : ''}</small></div><span>${ha4(a.riga.ha)}</span></div>`;
  }).join('');
  const manc = sm.mancanti.map(m => {
    const f = sm.fogli.get(m.comune + '|' + m.parcella);
    return `<div class="pl-ccr manca"><div><b>Parcella ${esc(parcellaBreve(m.parcella))}</b><small>${esc(nomeDaCodice(sm, m.comune))}${f ? ` · forse nel foglio ${[...f].map(x => { const i = x.indexOf(' '); return esc(i < 0 ? x : x.slice(i + 1) + ' sez. ' + x.slice(0, i)); }).join(', ')}` : ''}: non trovo particelle del brogliaccio con questa superficie</small></div><span>${ha4(m.ha)}</span></div>`;
  }).join('');
  return `<div class="pl-r"><i style="background:${COL_CC}"></i><span>Sulla mappa</span><b>${nf(sm.sullaMappa, 2)}</b></div>
    ${sm.mancanti.length ? `<div class="pl-r"><i class="vuota"></i><span>Non trovati</span><b>${nf(sm.mancanti.reduce((s, m) => s + m.ha, 0), 2)}</b></div>` : ''}
    <details class="pl-cc"${apertaCc ? ' open' : ''}><summary>${sm.righe.length + sm.mancanti.length} righe della domanda PAC</summary>${righe}${manc}
    ${sm.mancanti.length ? '<div class="muted small">Le righe non trovate sono pezzi di una particella più grande: la domanda dice solo la parcella grafica, non quali particelle. Si vedono sulla grafica del fascicolo (CAA).</div>' : ''}</details>`;
}
let apertaCc = false;
if (typeof document !== 'undefined') document.addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('pl-cc')) apertaCc = e.target.open; }, true);

/* ---------------- legenda sulla mappa ---------------- */
let listaNt = [];   // particelle non trovate mostrate nella legenda (per i pulsanti "Indica")
function nonTrovate(anno) {
  const out = [];
  for (const p of particellePac(anno)) { const g = geoDi(p.geoId); if (g && g.part && p.particella in g.part && !g.part[p.particella]) out.push(Object.assign(p, { fo: forma(p) })); }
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
  const voci = riepilogo(b.righe || []); const tot = voci.reduce((s, v) => s + v.ha, 0); const nt = listaNt = nonTrovate(anno);
  const viste = nt.filter(p => p.fo).length; const ro = store.soloLettura(); const sm = coverMappa(anno);
  el.classList.toggle('chiusa', !aperta);
  el.innerHTML = `<button type="button" class="pl-tit" data-pl="apri" aria-expanded="${aperta}">${ic('layers')}<b>${sm ? 'Cover crop SRA06' : 'Superfici PAC'} ${anno}</b><span>${nf(sm ? sm.dichiarati : tot, 2)} ha</span>${ic('chevron-down', 'pl-giu')}</button>
    <div class="pl-corpo">${sm ? legendaCover(sm) : voci.map(v => `<div class="pl-r"><i style="background:${colorePac(v.nome)}"></i><span>${esc(v.nome)}</span><b>${nf(v.ha, 2)}</b></div>`).join('')}
    ${stato ? `<div class="pl-stato">${esc(stato)}</div>` : ''}
    ${nt.length ? `<details class="pl-nt"${apertaNt ? ' open' : ''}><summary>${nt.length} particell${nt.length === 1 ? 'a' : 'e'} non trovat${nt.length === 1 ? 'a' : 'e'} nel catasto di oggi${viste ? ` (${viste} si vede${viste === 1 ? '' : 'no'} lo stesso)` : ''}</summary>
      <div class="muted small">Forse divise, unite o rinumerate dopo il ${anno}: contano negli ettari. Si vedono con il bordo a puntini se sono in un tuo campo o se le indichi tu.</div>
      ${nt.map((p, i) => `<div class="pl-ntr"><div><b>Fg. ${esc(p.foglio)} part. ${esc(p.particella)}</b> · ${esc(p.coltura)} ${ha4(p.ha)} ha<small>${esc(nomeComune(p))}${p.fo ? ' · ' + esc(p.fo.fonte === 'mano' ? 'indicata a mano' : 'dal campo ' + p.fo.campi.join(', ')) : ' · non si vede'}</small></div>${ro ? '' : `<button type="button" data-pl="indica" data-i="${i}">${p.fo && p.fo.fonte === 'mano' ? 'Cambia' : 'Indica'}</button>`}</div>`).join('')}
      ${ro ? '' : `<button type="button" class="pl-vai" data-pl="riprova">${ic('refresh-cw')}Cerca di nuovo nel catasto</button>`}</details>` : ''}
    <button type="button" class="pl-vai" data-pl="vai">${ic('scan-search')}${sm ? 'Vai alle cover crop' : 'Vai alle superfici'}</button></div>`;
}
function clicLegenda(e) {
  const b = e.target.closest('[data-pl]'); if (!b) return;
  if (b.dataset.pl === 'apri') { aperta = !aperta; if (annoMostrato) disegnaLegenda(annoMostrato); }
  if (b.dataset.pl === 'vai' && gruppo && gruppo.getLayers().length) {
    const ls = prefs.pacSra && gruppoSra.length ? gruppoSra : gruppo.getLayers();
    mappa.fitBounds(L.featureGroup(ls).getBounds(), { padding: [30, 30] });
  }
  if (b.dataset.pl === 'indica') { const p = listaNt[+b.dataset.i]; if (p) indica(p, annoMostrato); }
  if (b.dataset.pl === 'riprova') riprova(annoMostrato);
}
let apertaNt = false;   // l'elenco delle non trovate resta aperto quando la legenda si ridisegna
if (typeof document !== 'undefined') document.addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('pl-nt')) apertaNt = e.target.open; }, true);

/** "Cerca di nuovo nel catasto": le particelle non trovate dell'anno si cercano un'altra volta (catasto aggiornato, intoppo del servizio). */
async function riprova(anno) {
  if (!anno) return;
  for (const r of S.pac.filter(r => r.tipo === 'geo' && +r.anno === anno && Object.values(r.part || {}).some(v => !v))) {
    const { id, ...dati } = r; const rec = Object.assign(dati, { part: togliNulle(r.part) });
    if (store.soloLettura()) MEM.set(id, Object.assign({ id }, rec)); else await store.put('pac', id, rec);
  }
  for (const [k, r] of MEM) if (k.startsWith(`geo-${anno}-`)) MEM.set(k, Object.assign({}, r, { part: togliNulle(r.part) }));
  falliti.clear(); firma = ''; stato = '';
  toast('Cerco di nuovo nel catasto le particelle non trovate.');
  aggiornaPac();
}

/* ---------------- indicare a mano una particella che non c'è più ---------------- */
/** Chiamata da map.js prima di disegnare o modificare un campo: chiude la scelta PAC (e il suo disegno). */
export function pacAnnullaScelta() { fineScelta(); }
// Si mostrano le particelle di oggi dello stesso foglio: si toccano quelle che hanno preso il suo posto
// (o si disegna il contorno). La forma si salva nel record mano-… e vale per tutti gli anni.
let scelta = null;   // { p, anno, sel: Set, per: Map(particella → geom), gruppo, bar, disegno, cerca, errore, suCrea }
const stileScelta = (on, usata) => ({ color: on ? '#F5D547' : '#fff', weight: on ? 3 : 1.2, opacity: on ? 1 : .85, fillColor: '#F5D547', fillOpacity: on ? .45 : .06, dashArray: usata && !on ? '3 4' : null });
async function indica(p, anno) {
  if (!mappa || !anno || store.soloLettura()) return;
  fineScelta();
  if (!mappa.getPane('pacScelta')) mappa.createPane('pacScelta').style.zIndex = 420;   // sopra le superfici PAC
  const bar = document.createElement('div'); bar.className = 'map-bar pac-bar';
  const dove = document.getElementById('mapBar'); (dove ? dove.parentElement : mappa.getContainer()).appendChild(bar);
  const s = scelta = { p, anno, sel: new Set(), per: new Map(), gruppo: L.featureGroup().addTo(mappa), bar, disegno: false, cerca: true, errore: '' };
  bar.addEventListener('click', clicBarra);
  mappa.getContainer().classList.add('pac-scegli');   // legenda PAC nascosta: sul telefono copriva la barra
  mappa.pacOccupata = true;   // map.js non apre schede di campi o del catasto ai tocchi
  const fo = forma(p);
  if (fo && fo.fonte !== 'catasto' && fo.geom) { try { mappa.fitBounds(L.geoJSON(fo.geom).getBounds(), { padding: [60, 60], maxZoom: 18 }); } catch (e) { } }
  if (fo && fo.fonte === 'mano') (fo.da || []).forEach(x => s.sel.add(x));
  barra();
  let ps = [];
  try {
    const C = await import('./catasto.js');
    if (!C.collegamento()) throw new Error('serve il collegamento al catasto (La mia azienda → Catasto).');
    ps = await C.particelleFoglio(`${p.comune}${p.righe[0].sigla ? ' (' + p.righe[0].sigla + ')' : ''}`, p.foglio, { sezione: p.sezione });
  } catch (e) { if (scelta === s) { s.cerca = false; s.errore = (e && e.message) || 'il catasto non ha risposto.'; barra(); } return; }
  if (scelta !== s) return;   // annullata intanto
  const usate = new Set(fogliPac(anno).filter(g => g.id === p.geoId).flatMap(g => g.particelle));
  for (const x of ps) {
    if (!x.geom) continue; s.per.set(x.particella, x.geom);
    const l = L.geoJSON(x.geom, { pane: 'pacScelta', pmIgnore: true, bubblingMouseEvents: false, style: () => stileScelta(s.sel.has(x.particella), usate.has(x.particella)) });
    l.bindTooltip(`Part. ${esc(x.particella)}${usate.has(x.particella) ? ' (già nel brogliaccio)' : ''}`, { sticky: true });
    l.on('click', () => { if (s.disegno) return; s.sel.has(x.particella) ? s.sel.delete(x.particella) : s.sel.add(x.particella); l.setStyle(stileScelta(s.sel.has(x.particella), usate.has(x.particella))); barra(); });
    l.addTo(s.gruppo);
  }
  [...s.sel].forEach(x => { if (!s.per.has(x)) s.sel.delete(x); });   // indicate prima ma oggi sparite anche loro
  s.cerca = false; barra();
  if (!(fo && fo.geom) && s.gruppo.getLayers().length) mappa.fitBounds(s.gruppo.getBounds(), { padding: [30, 30] });
}
function barra() {
  const s = scelta; if (!s) return; const p = s.p; const sg = p.righe[0].supGra;
  const geoms = [...s.sel].map(x => s.per.get(x)).filter(Boolean); const ha = geoms.length ? areaHa(unisciGeo(geoms)) : 0;
  const testo = s.disegno ? 'Tocca gli angoli uno dopo l\'altro, poi tocca il primo punto per chiudere.'
    : s.cerca ? `Cerco le particelle di oggi del foglio ${esc(p.foglio)}…`
    : s.errore ? `Non riesco a mostrare le particelle di oggi: ${esc(s.errore)} Puoi disegnare il contorno.`
    : `Tocca le particelle di oggi che hanno preso il suo posto, oppure disegna il contorno.${s.sel.size ? `<em>Scelte: ${[...s.sel].map(esc).join(', ')} · ${ha4(ha)} ha${sg != null ? ` (nel brogliaccio ${ha4(sg)} ha)` : ''}</em>` : ''}`;
  s.bar.innerHTML = `<div class="mb-text"><b>PAC ${s.anno} · Fg. ${esc(p.foglio)} part. ${esc(p.particella)} · ${esc(nomeComune(p))}</b><span>${testo}</span></div>
    <div class="mb-actions">${s.disegno ? '' : `<button type="button" class="btn sm ghost" data-pb="disegna">${ic('pentagon')}Disegna</button>`}<button type="button" class="btn sm" data-pb="annulla">Annulla</button>${s.disegno ? '' : `<button type="button" class="btn sm ok" data-pb="salva"${s.sel.size ? '' : ' disabled'}>Salva</button>`}</div>`;
}
function clicBarra(e) {
  e.stopPropagation();
  const b = e.target.closest('[data-pb]'); if (!b || !scelta) return; const s = scelta;
  if (b.dataset.pb === 'annulla') fineScelta();
  if (b.dataset.pb === 'salva' && s.sel.size) salvaMano(s.p, unisciGeo([...s.sel].map(x => s.per.get(x)).filter(Boolean)), [...s.sel]);
  if (b.dataset.pb === 'disegna') {
    s.disegno = true; mappa.pacDisegno = true; barra();   // map.js salta il suo pm:create (che creerebbe un campo nuovo)
    mappa.getContainer().classList.add('pac-disegno');   // particelle non toccabili: i tocchi vanno ai vertici del disegno
    s.suCrea = ev => {
      const geom = ev.layer.toGeoJSON().geometry; mappa.removeLayer(ev.layer); mappa.pacDisegno = false; mappa.off('pm:create', s.suCrea);
      mappa.getContainer().classList.remove('pac-disegno');
      if (scelta !== s || !s.disegno) return;
      if (!(areaHa(geom) > 0)) { toast('Il contorno non è valido: servono almeno tre punti.', 'err'); s.disegno = false; barra(); return; }
      salvaMano(s.p, geom, []);
    };
    mappa.on('pm:create', s.suCrea);
    mappa.pm.enableDraw('Polygon', { finishOn: null, continueDrawing: false });
  }
}
function fineScelta() {
  if (!scelta) return; const s = scelta; scelta = null;
  if (s.disegno && mappa) { try { mappa.pm.disableDraw(); } catch (e) { } mappa.pacDisegno = false; if (s.suCrea) mappa.off('pm:create', s.suCrea); }
  if (mappa) { mappa.removeLayer(s.gruppo); mappa.getContainer().classList.remove('pac-scegli', 'pac-disegno'); mappa.pacOccupata = false; }
  s.bar.remove();
}
async function salvaMano(p, geom, da) {
  if (!geom) return;
  const v = manoDi(p); const ora = new Date().toISOString();
  const rec = { tipo: 'mano', comune: p.comune, sezione: p.sezione, foglio: p.foglio, cambiato: ora, part: Object.assign({}, v && v.part, { [p.particella]: { geom: arrotonda(geom), da, quando: ora } }) };
  try { await store.put('pac', idMano(p), rec); } catch (e) { toast('Non riesco a salvare la forma: ' + ((e && e.message) || e), 'err'); return; }
  fineScelta(); firma = ''; aggiornaPac();
  toast(`Forma della particella ${p.particella} salvata: vale per tutti gli anni.`);
}
async function togliMano(p) {
  const v = manoDi(p); if (!v || !v.part || !v.part[p.particella]) return;
  const part = Object.assign({}, v.part); delete part[p.particella];
  const { id, ...dati } = v;
  try { if (Object.keys(part).length) await store.put('pac', id, Object.assign(dati, { part, cambiato: new Date().toISOString() })); else await store.remove('pac', id); }
  catch (e) { toast('Non riesco a togliere la forma: ' + ((e && e.message) || e), 'err'); return; }
  firma = ''; aggiornaPac(); toast('Forma indicata a mano tolta.');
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
    const { id, ...dati } = r; await store.put('pac', id, Object.assign(dati, { part: togliNulle(r.part) }));
  }
  letto = null; closeSheet();
  if (prefs) { prefs.pac = true; prefs.prop = false; prefs.pacAnno = anno; salvaPrefs(); document.dispatchEvent(new CustomEvent('ces:livelli')); }   // i proprietari dei terreni si spengono: un livello alla volta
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
/* ---------------- caricamento della domanda PAC (cover crop SRA06) ---------------- */
let domanda = null;
export async function pacDomanda(file) {
  toast('Leggo la domanda PAC…');
  const T = await import('./conti/pdftext.js');
  const pagine = await T.leggiPdf(new Uint8Array(await file.arrayBuffer()));
  domanda = leggiDomandaSra06(pagine.map(T.testoPagina).join('\n'));
  domanda.file = file.name;
  const anno = domanda.anno || new Date().getFullYear();
  const diff = domanda.totale != null && Math.abs(domanda.totale - domanda.somma) > 1e-4;
  openSheet('Cover crop SRA06', `<div class="pac-carica">
    <p>Nella domanda${domanda.idDomanda ? ` n. ${esc(domanda.idDomanda)}` : ''}${domanda.data ? ` del ${new Date(domanda.data).toLocaleDateString('it-IT')}` : ''} ci sono <b>${domanda.righe.length} righe</b> di cover crop per <b>${ha4(domanda.somma)} ha</b>.</p>
    ${diff ? `<p class="pl-avviso">Attenzione: la domanda dice ${ha4(domanda.totale)} ha in tutto, le righe lette fanno ${ha4(domanda.somma)} ha.</p>` : ''}
    <label class="fld"><span class="flabel">Anno della PAC</span><div class="inwrap"><input id="sraAnno" type="number" min="2000" max="2100" value="${anno}" inputmode="numeric"></div></label>
    <p class="muted small" id="sraNota">${notaSra(anno)}</p>
    <p class="muted small">La domanda dice la parcella grafica e gli ettari, non le particelle: l'app le trova nel brogliaccio dello stesso anno, cercando quelle che danno la stessa superficie.</p>
    <button type="button" class="btn ok wide" data-act="pacSraSalva">Salva e mostra sulla mappa</button></div>`);
  const inp = document.getElementById('sraAnno'); if (inp) inp.oninput = () => { const s = document.getElementById('sraNota'); if (s) s.textContent = notaSra(+inp.value); };
}
function notaSra(anno) {
  const d = sraDi(anno);
  return [d ? `Sostituisce la domanda ${anno} caricata il ${new Date(d.caricato).toLocaleDateString('it-IT')}${d.file ? ' (' + esc(d.file) + ')' : ''}.` : '',
    brogliaccio(anno) ? '' : `Manca il brogliaccio ${anno}: caricalo anche lui, altrimenti le cover crop non si vedono sulla mappa.`].filter(Boolean).join(' ');
}
export async function pacSraSalva() {
  if (!domanda) return;
  const anno = +(document.getElementById('sraAnno') || {}).value;
  if (!(anno >= 2000 && anno <= 2100)) { toast('Scrivi l\'anno della PAC (per esempio 2026).', 'err'); return; }
  const { righe, totale, idDomanda, data, file } = domanda;
  await store.put('pac', idSra(anno), { tipo: 'sra06', anno, file: file || '', caricato: new Date().toISOString(), idDomanda, data, totale, righe });
  domanda = null; closeSheet();
  if (prefs) { prefs.pac = true; prefs.pacSra = true; prefs.prop = false; if (brogliaccio(anno)) prefs.pacAnno = anno; salvaPrefs(); document.dispatchEvent(new CustomEvent('ces:livelli')); }
  firma = '';
  toast(brogliaccio(anno) ? `Cover crop ${anno} salvate: le vedi sulla mappa.` : `Cover crop ${anno} salvate. Carica il brogliaccio ${anno} per vederle sulla mappa.`);
  aggiornaPac();
}
export function pacSraElimina(btn) {
  const anno = +btn.dataset.anno; if (!anno) return;
  arm(btn, 'Tocca ancora per eliminare', async () => {
    await store.remove('pac', idSra(anno));
    toast(`Domanda ${anno} (cover crop) eliminata.`); closeSheet(); firma = ''; aggiornaPac();
  });
}

/** Parte del pannello "Livelli mappa": spunta, anno, carica ed elimina. */
export function pannelloPac(sw, solaLettura) {
  const anni = anniPac(); const a = annoPac(); const sraAnni = anniSra();
  return `<h3>Superfici PAC</h3>
    ${anni.length ? `${sw('pac', 'Superfici PAC', 'Particelle dichiarate nel brogliaccio, colorate per coltura')}
    <label class="lp-row"><span>Anno</span><select name="pacAnno">${anni.map(x => `<option value="${x}"${x === a ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
    ${sraAnni.length ? sw('pacSra', 'Solo cover crop SRA06', `Particelle impegnate nella domanda PAC dell'anno (domande caricate: ${sraAnni.join(', ')})`) : ''}` : '<p class="muted small">Nessun brogliaccio caricato. Carica l\'Excel del piano colturale grafico (foglio "Brogliaccio") di un anno.</p>'}
    ${solaLettura ? '' : `<label class="btn wide pac-file">${ic('upload')}Carica il brogliaccio di un anno (Excel)<input type="file" accept=".xlsx" data-act="pacFile" hidden></label>
    ${anni.map(x => { const b = brogliaccio(x); return `<div class="lp-row pac-anno"><span>${x}<small>${nf((b.righe || []).reduce((s, r) => s + r.supUtil, 0), 2)} ha · caricato il ${new Date(b.caricato).toLocaleDateString('it-IT')}</small></span><button type="button" class="btn sm" data-act="pacElimina" data-anno="${x}">Elimina</button></div>`; }).join('')}
    <label class="btn wide pac-file">${ic('upload')}Carica la domanda PAC (PDF) per le cover crop<input type="file" accept=".pdf" data-act="pacDomanda" hidden></label>
    ${sraAnni.map(x => { const d = sraDi(x); return `<div class="lp-row pac-anno"><span>Cover crop ${x}<small>${nf(d.totale != null ? d.totale : (d.righe || []).reduce((s, r) => s + r.ha, 0), 2)} ha · ${(d.righe || []).length} righe${brogliaccio(x) ? '' : ' · manca il brogliaccio ' + x}</small></span><button type="button" class="btn sm" data-act="pacSraElimina" data-anno="${x}">Elimina</button></div>`; }).join('')}`}`;
}
