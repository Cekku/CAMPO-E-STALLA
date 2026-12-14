// Livello "Proprietari" della mappa: le particelle delle visure colorate per proprietario, con l'elenco dei colori e i nomi da vicino.
// Dati e calcoli in js/conti/proprieta.js (raccolta riservata econfig: solo il titolare), pagina con gli elenchi in js/views/proprieta.js.
// Qui si cercano anche i confini nel catasto (un foglio alla volta, solo con la pagina o il livello aperti).
import { S, UI } from './state.js';
import { esc, nf, plural } from './util.js';
import { ic } from './icons.js';
import * as store from './store.js';
import { toast } from './ui.js';
import { arrotonda } from './pac.js';
import { bbox, insidePoint } from './geo.js';
import * as P from './conti/proprieta.js';
import { contiVisibili } from './views/conti.js';

const L = /** @type {any} */ (globalThis).L;   // Leaflet, caricato da index.html prima dei moduli
const ha = v => nf(v, 2) + ' ha';

/* ---------------- filtri, gli stessi per la pagina e per la mappa ---------------- */
export const GRANDEZZE = { a: ['Fino a 0,2 ha', 0, .2], b: ['Da 0,2 a 0,5 ha', .2, .5], c: ['Da 0,5 a 1 ha', .5, 1], d: ['1 ha e oltre', 1, 0], e: ['2 ha e oltre', 2, 0] };
const CHIAVI = ['pr_q', 'pr_com', 'pr_fg', 'pr_tipo', 'pr_col', 'pr_gr', 'pr_chi', 'pr_vic'];
export function filtri(ix) {
  const f = UI.f, po = P.posti(ix, f.pr_com || '');
  if (f.pr_com && !po.comuni.some(c => c[0] === f.pr_com)) f.pr_com = '';   // comune tolto dal file nuovo
  if (f.pr_fg && (!f.pr_com || !po.fogli.includes(f.pr_fg))) f.pr_fg = '';   // foglio di un altro comune
  if (f.pr_col && !ix.terreni.some(t => t.colture.includes(f.pr_col))) f.pr_col = '';
  const g = GRANDEZZE[f.pr_gr];
  return { q: f.pr_q || '', comune: f.pr_com || '', foglio: f.pr_fg || '', tipo: f.pr_tipo || '', coltura: f.pr_col || '', min: g ? g[1] : 0, max: g ? g[2] : 0, chi: f.pr_chi || '', vic: f.pr_vic || '' };
}
export const conFiltri = () => CHIAVI.some(k => UI.f[k]);
export const togliFiltri = () => CHIAVI.forEach(k => { UI.f[k] = ''; });

/* ---------------- livello ---------------- */
let mappa = null, prefs = null, salvaPrefs = () => { };
let gruppo = null, nomi = null, legenda = null, strati = new Map(), visto = null, firma = [], ammessi = [];
let SEL = null;        // { tipo: 'g' gruppo di comproprietari | 'p' persona | 't' terreno toccato, k }
let attesa = null;     // scelta fatta nella pagina, da mostrare appena la mappa è pronta
let aperta = typeof innerWidth === 'undefined' || innerWidth > 600, cercato = '', inVista = false, quanti = 60;

/** Chiamata da map.js quando crea la mappa. */
export function propAggancia(m, p, salva) {
  mappa = m; prefs = p; salvaPrefs = salva;
  m.createPane('prop').style.zIndex = 405;   // sopra ai campi (400): il tocco apre il fumetto del terreno. SVG e non canvas: dove non ci sono terreni il tocco arriva ai campi
  const c = m.createPane('propCampi'); c.style.zIndex = 412; c.style.pointerEvents = 'none';
  const n = m.createPane('propNomi'); n.style.zIndex = 640; n.style.pointerEvents = 'none';
  let eraVicino = null;
  m.on('zoomend', () => { const v = m.getZoom() >= 15; if (gruppo && v !== eraVicino) colora(); eraVicino = v; });
  m.on('moveend', () => { if (!gruppo) return; scriviNomi(); if (inVista) righeLegenda(); });
  m.on('click', () => { if (gruppo && SEL) scegli(null); });
}
const acceso = () => !!(prefs && prefs.prop && contiVisibili() && P.fogliSalvati().length);
/** Ridisegna se serve (spunta, filtri, terreni o campi cambiati). Chiamata da mapUpdate e dal pannello dei livelli. */
export function aggiornaProp() {
  const b = document.getElementById('propBtn'); if (b) { b.hidden = !contiVisibili() || !P.fogliSalvati().length; b.setAttribute('aria-pressed', String(acceso())); }
  if (!mappa) return;
  if (!acceso()) { togli(); attesa = null; return; }
  const ix = P.segnaVicini(P.indice()), f = filtri(ix);
  const fi = [ix, JSON.stringify(f), ...S.campi.flatMap(c => [c.id, c.nome, c.geom])];   // i confini si confrontano come oggetti: un campo ridisegnato ne ha uno nuovo
  if (!gruppo || fi.length !== firma.length || fi.some((x, i) => x !== firma[i])) { disegna(ix, f); firma = fi; } else { righeLegenda(); scriviStato(); }
  if (attesa) { const a = attesa; attesa = null; setTimeout(() => { if (gruppo && UI.tab === 'mappa') { mappa.invalidateSize({ animate: false }); vaiA(a.sel); } }, 120); }
  cercaConfini();
}
function togli() {
  SEL = null; firma = []; visto = null; ammessi = []; strati = new Map();
  if (gruppo) { mappa.removeLayer(gruppo); gruppo = null; } if (nomi) { mappa.removeLayer(nomi); nomi = null; }
  if (legenda) { mappa.removeControl(legenda); legenda = null; }
}
function disegna(ix, f) {
  // togliere il gruppo chiude il fumetto aperto (popupclose): la scelta si mette da parte e si ritrova dopo, se il terreno c'è ancora
  const prima = SEL, aperto = prima && prima.tipo === 't' && strati.get(prima.k) && strati.get(prima.k).isPopupOpen() ? prima.k : null;
  SEL = null; strati = new Map(); if (gruppo) mappa.removeLayer(gruppo);
  gruppo = L.featureGroup(); visto = ix; SEL = prima;
  if (!nomi) nomi = L.layerGroup().addTo(mappa);
  ammessi = P.elenco(ix, f).terreni;
  if (SEL && !bersagli(SEL).length) SEL = null;
  const svg = L.svg({ pane: 'prop', padding: .3 }), acc = accesi();
  for (const t of ammessi) {
    if (!t.geom) continue;
    const l = L.polygon(L.GeoJSON.coordsToLatLngs(t.geom.coordinates, t.geom.type === 'Polygon' ? 1 : 2), Object.assign({ pane: 'prop', renderer: svg, pmIgnore: true, bubblingMouseEvents: false }, stile(t, acc)));
    l.bindPopup(() => fumetto(t), { maxWidth: Math.min(300, innerWidth - 110), maxHeight: 320, className: 'pr-pop', autoPanPaddingTopLeft: L.point(16, 70), autoPanPaddingBottomRight: L.point(72, 60) });
    l.on('popupopen', () => scegli({ tipo: 't', k: t.k }));
    l.on('popupclose', () => { if (SEL && SEL.tipo === 't' && SEL.k === t.k) scegli(null); });
    l.addTo(gruppo); strati.set(t.k, l);
  }
  // i campi dell'azienda restano riconoscibili: contorno giallo tratteggiato sopra ai colori, senza tocco
  const r = L.svg({ pane: 'propCampi', padding: .3 });
  for (const c of S.campi) {
    if (!c.geom) continue; const o = { pane: 'propCampi', renderer: r, interactive: false, pmIgnore: true };
    L.geoJSON(c.geom, Object.assign({ style: { color: '#14201A', weight: 5, opacity: .5, fill: false } }, o)).addTo(gruppo);
    L.geoJSON(c.geom, Object.assign({ style: { color: '#FFE34D', weight: 2.5, opacity: 1, fill: false, dashArray: '7 5' } }, o)).addTo(gruppo);
  }
  gruppo.addTo(mappa); colora(); scriviNomi(); disegnaLegenda();
  if (aperto && strati.has(aperto)) { const l = strati.get(aperto), p = l.getPopup(); p.options.autoPan = false; l.openPopup(); p.options.autoPan = true; }
}
/** Terreni (fra quelli mostrati) di una scelta: gruppo, persona, o tutti quelli dei proprietari del terreno toccato. */
function bersagli(s) {
  if (!s) return [];
  if (s.tipo === 'g') return ammessi.filter(t => t.gruppo.k === s.k);
  if (s.tipo === 'p') return ammessi.filter(t => t.quote.some(q => q.p === s.k));
  const t = visto && visto.per.get(s.k); if (!t) return [];
  const ps = new Set(t.quote.map(q => q.p)); return ammessi.filter(x => x.k === t.k || x.quote.some(q => ps.has(q.p)));
}
const accesi = () => SEL ? new Set(bersagli(SEL).map(t => t.k)) : null;
function stile(t, acc) {   // da lontano bordi sottili: con quelli normali i terreni piccoli sembravano tutti bianchi
  const c = t.gruppo.colore, vicino = mappa.getZoom() >= 15, base = { color: '#14201A', weight: vicino ? 1 : .5, opacity: .8, fillColor: c, fillOpacity: .55 };
  if (SEL && SEL.tipo === 't' && SEL.k === t.k) return { color: '#FFFFFF', weight: 4, opacity: 1, fillColor: c, fillOpacity: .8 };
  if (acc) return acc.has(t.k) ? { color: '#FFFFFF', weight: vicino ? 2 : 1, opacity: 1, fillColor: c, fillOpacity: .8 } : Object.assign(base, { opacity: .35, fillOpacity: .13 });
  return base;
}
function colora() {
  const acc = accesi(), su = [];
  for (const [k, l] of strati) { l.setStyle(stile(visto.per.get(k), acc)); if (acc && acc.has(k)) su.push(l); }
  if (su.length < 400) su.forEach(l => l.bringToFront());   // il bordo bianco non resta sotto alle particelle vicine
  if (SEL && SEL.tipo === 't' && strati.has(SEL.k)) strati.get(SEL.k).bringToFront();
}
const INTERNI = new WeakMap();
const interno = g => { let p = INTERNI.get(g); if (!p) { p = insidePoint(g); INTERNI.set(g, p); } return p; };
/** Da vicino, il nome del proprietario scritto sulle particelle abbastanza grandi da contenerlo. */
function scriviNomi() {
  nomi.clearLayers(); if (mappa.getZoom() < 16) return;
  const vista = mappa.getBounds(); let n = 0;
  for (const [k, l] of strati) {
    const b = l.getBounds(); if (!vista.intersects(b)) continue;
    const a = mappa.latLngToLayerPoint(b.getNorthWest()), z = mappa.latLngToLayerPoint(b.getSouthEast()); if (z.x - a.x < 70 || z.y - a.y < 26) continue;
    const t = visto.per.get(k), p = interno(t.geom); if (!p || !vista.contains([p[1], p[0]])) continue;
    L.tooltip({ permanent: true, direction: 'center', className: 'pr-nome', pane: 'propNomi', interactive: false }).setLatLng([p[1], p[0]]).setContent(esc(P.nomeGruppo(visto, t.gruppo.persone))).addTo(nomi);
    if (++n >= 120) break;
  }
}

function scegli(s) { SEL = s; colora(); righeLegenda(); }
function vaiA(s) {
  mappa.closePopup(); scegli(s);
  if (mappa.getSize().x <= 600 && aperta) { aperta = false; disegnaLegenda(); }   // sul telefono l'elenco coprirebbe i terreni
  const g = (s && s.tipo === 't' ? [visto.per.get(s.k)].filter(t => t && strati.has(t.k)) : s ? bersagli(s) : ammessi).map(t => t.geom).filter(Boolean);
  if (!g.length) { toast('Questi terreni non si vedono sulla mappa: il catasto di oggi non ha il loro disegno, oppure i confini non sono ancora arrivati.'); return; }
  const b = bbox(g), sin = aperta && mappa.getSize().x > 700 ? 290 : 30;
  if (s && s.tipo === 't') mappa.once('moveend', () => { const l = strati.get(s.k); if (l) l.openPopup(); });
  mappa.fitBounds([[b[1], b[0]], [b[3], b[2]]], { animate: false, maxZoom: 17.5, paddingTopLeft: [sin, 70], paddingBottomRight: [70, 40] });
}
/** Dalla pagina: la mappa si apre con il livello acceso e questa scelta in evidenza (null = tutti i terreni filtrati). */
export function mostra(sel) { attesa = { sel }; }

function fumetto(t) {
  const altri = bersagli({ tipo: 't', k: t.k }).filter(x => x.k !== t.k), d = document.createElement('div');
  const et = Number(t.ha || 0).toLocaleString('it-IT', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  d.innerHTML = `<b>Fg. ${esc(t.foglio)} part. ${esc(t.particella)} · ${t.ha ? et + ' ha' : 'superficie non indicata'}</b><div class="pr-sub">${esc(t.comune)}${t.sezione ? ' sez. ' + esc(t.sezione) : ''}${t.colture.length ? ' · ' + esc(t.colture.join(', ')) : ''}</div>
    ${t.campi.map(c => `<button type="button" class="pr-pt" data-act="open" data-type="campo" data-id="${esc(c.id)}"><span>Nel tuo campo <b>${esc(c.nome || '')}</b></span>${ic('chevron-right')}</button>`).join('')}
    ${t.titolari.map(x => `<button type="button" class="pr-pt" data-act="c-prPers" data-k="${esc(P.chiavePersona(x))}"><i style="background:${t.gruppo.colore}"></i><span><b>${esc(x.nome)}</b><small>${esc(x.diritto || 'Titolare')} · ${esc(P.testoQuota(x.quota))}</small></span>${ic('chevron-right')}</button>`).join('') || '<div class="pr-sub">La visura non riporta i titolari.</div>'}
    ${altri.length ? `<div class="pr-sub">Altri ${plural(altri.length, 'terreno', 'terreni')} degli stessi proprietari, ${ha(altri.reduce((s, x) => s + x.ha, 0))}: bordo bianco sulla mappa.</div>` : ''}
    <button type="button" class="btn sm" data-act="c-prTer" data-k="${esc(t.k)}">Scheda del terreno</button>`;
  return d;
}

/* ---------------- elenco dei colori sulla mappa ---------------- */
function disegnaLegenda() {
  if (!legenda) {
    legenda = L.control({ position: 'bottomleft' });
    legenda.onAdd = () => {
      const d = L.DomUtil.create('div', 'pac-leg prop-leg'); L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d); d.addEventListener('click', clic);
      d.innerHTML = `<button type="button" class="pl-tit" data-pp="apri">${ic('users')}<b>Proprietari</b><span></span>${ic('chevron-down', 'pl-giu')}</button>
        <div class="pl-corpo"><div class="pp-testa"></div><input type="search" placeholder="Cerca un nome" aria-label="Cerca un proprietario nell'elenco della mappa" autocomplete="off">
        <div class="pp-vista" role="group" aria-label="Quali proprietari"><button type="button" data-pp="tutti">Tutti</button><button type="button" data-pp="vista">Solo in vista</button></div><div class="pp-righe"></div>
        <div class="pl-stato" hidden></div><button type="button" class="pl-vai" data-act="c-prPagina">${ic('clipboard-list')}Elenco completo e filtri</button><button type="button" class="pl-vai" data-pp="spegni">${ic('x')}Togli dalla mappa</button></div>`;
      const i = d.querySelector('input'); i.value = cercato; i.addEventListener('input', () => { cercato = i.value; quanti = 60; righeLegenda(); });
      return d;
    };
    legenda.addTo(mappa);
  }
  const el = legenda.getContainer(); el.classList.toggle('chiusa', !aperta); el.querySelector('.pl-tit').setAttribute('aria-expanded', String(aperta));
  righeLegenda(); scriviStato();
}
const piatto = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
function righeLegenda() {
  if (!legenda || !visto) return; const el = legenda.getContainer(), vista = inVista ? mappa.getBounds() : null, per = new Map();
  for (const t of ammessi) {
    const l = strati.get(t.k); if (!l || (vista && !vista.intersects(l.getBounds()))) continue;
    let g = per.get(t.gruppo.k); if (!g) per.set(t.gruppo.k, g = { g: t.gruppo, ha: 0 }); g.ha += t.ha;
  }
  const parole = piatto(cercato).split(/\s+/).filter(Boolean), tutti = x => x.g.persone.map(k => (visto.persone.get(k) || {}).nome || '').join(', ');
  const righe = [...per.values()].filter(x => { const n = piatto(tutti(x)); return parole.every(w => n.includes(w)); }).sort((a, b) => b.ha - a.ha);
  // cercando un comproprietario si legge il suo nome, non quello del primo intestatario
  const primo = x => { const k = parole.length && x.g.persone.find(p => { const n = piatto((visto.persone.get(p) || {}).nome || ''); return parole.every(w => n.includes(w)); }); return k ? [k, ...x.g.persone.filter(p => p !== k)] : x.g.persone; };
  const scelta = x => !!SEL && (SEL.tipo === 'g' ? SEL.k === x.g.k : SEL.tipo === 'p' && x.g.persone.includes(SEL.k));
  el.querySelector('.pl-tit span').textContent = String(righe.length);
  el.querySelector('.pp-testa').innerHTML = conFiltri() ? `<div class="pp-f">Vedi solo i terreni filtrati (${nf(ammessi.length, 0)})<button type="button" data-act="c-prReset">Togli i filtri</button></div>` : '';
  el.querySelectorAll('.pp-vista button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.pp === 'vista') === inVista)));
  const box = el.querySelector('.pp-righe'), su = box.scrollTop;
  box.innerHTML = righe.length ? righe.slice(0, quanti).map(x => `<button type="button" class="pp-r" data-pp="gruppo" data-k="${esc(x.g.k)}" aria-pressed="${scelta(x)}" title="${esc(tutti(x))}"><i style="background:${x.g.colore}"></i><span>${esc(P.nomeGruppo(visto, primo(x)))}</span><b>${nf(x.ha, 2)}</b></button>`).join('')
    + (righe.length > quanti ? `<button type="button" class="pl-vai" data-pp="altri">Mostra altri (${righe.length - quanti})</button>` : '') : `<p>${inVista ? 'Nessun proprietario in questa zona.' : 'Nessun proprietario trovato sulla mappa.'}</p>`;
  box.scrollTop = su;
}
function clic(e) {
  const b = e.target.closest('[data-pp]'); if (!b) return; const a = b.dataset.pp;
  e.stopPropagation();   // l'elenco si riscrive e il pulsante toccato esce dalla pagina: Leaflet lo prenderebbe per un tocco sulla mappa, che toglie la scelta
  if (a === 'apri') { aperta = !aperta; disegnaLegenda(); }
  if (a === 'tutti' || a === 'vista') { inVista = a === 'vista'; quanti = 60; righeLegenda(); }
  if (a === 'altri') { quanti += 100; righeLegenda(); }
  if (a === 'spegni') accendi(false);
  if (a === 'gruppo') {
    if (b.getAttribute('aria-pressed') === 'true') { mappa.closePopup(); scegli(null); return; }
    vaiA({ tipo: 'g', k: b.dataset.k });
  }
}
/** Accende o spegne il livello (pulsante della mappa). Le superfici PAC si spengono: i colori si coprirebbero. */
export function accendi(si = !acceso()) { if (!prefs) return; prefs.prop = si; if (si) prefs.pac = false; salvaPrefs(); document.dispatchEvent(new CustomEvent('ces:livelli')); }
/** Sezione del pannello "Livelli mappa". */
export const pannelloProp = sw => contiVisibili() && P.fogliSalvati().length ? `<h3>Proprietari dei terreni</h3>${sw('prop', 'Proprietari', 'Particelle delle visure colorate per proprietario, con l\'elenco. Le vedi solo tu')}` : '';

/* ---------------- confini dal catasto ---------------- */
let corsa = null, stato = '', senzaCollegamento = false; const falliti = new Map(); const RIPROVA_MS = 5 * 60000;
const serve = () => UI.tab === 'proprieta' || (UI.tab === 'mappa' && !!gruppo);
function scriviStato() {
  for (const el of [document.getElementById('prStato'), legenda && legenda.getContainer().querySelector('.pl-stato')]) if (el) { el.textContent = stato; el.hidden = !stato; }
}
export const statoConfini = () => stato;
export const riprovaConfini = () => falliti.clear();
export async function cercaConfini() {
  if (corsa || store.soloLettura() || !contiVisibili()) return;
  for (const [k, x] of falliti) if (Date.now() - x > RIPROVA_MS) falliti.delete(k);
  const da = P.daCercare().filter(x => !falliti.has(x.id)); if (!da.length) return;
  corsa = (async () => {
    const C = await import('./catasto.js'); senzaCollegamento = !C.collegamento();
    if (senzaCollegamento) { stato = 'Per disegnare le particelle serve il collegamento al catasto (La mia azienda → Catasto).'; return; }
    let i = 0;
    for (const x of da) {
      i++; if (!serve()) return;   // pagina lasciata: si riprende quando si torna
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
    stato = senzaCollegamento ? stato : falliti.size ? `Il catasto non ha risposto per ${plural(falliti.size, 'foglio', 'fogli')}: riprovo fra qualche minuto.` : '';
    scriviStato();
  });
}
if (typeof window !== 'undefined') window.addEventListener('online', () => { falliti.clear(); if (serve()) cercaConfini(); });
