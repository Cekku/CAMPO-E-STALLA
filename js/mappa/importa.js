// Mappa: importazione dei confini da file e inquadratura di tutti i campi
import { S, azienda } from '../state.js';
import { N } from '../util.js';
import { bbox, areaHa, centroid, parseGeoFile } from '../geo.js';
import { toast, closeSheet } from '../ui.js';
import * as store from '../store.js';
import { isPCG, pcgImport } from '../pcg.js';
import { MP } from './stato.js';

export function fitAll(silent) {
  const gs = S.campi.filter(c => c.geom).map(c => c.geom); const b = bbox(gs);
  if (b) MP.map.fitBounds([[b[1], b[0]], [b[3], b[2]]], { padding: [50, 50], maxZoom: 17 });
  else { const a = azienda(); if (a.lat && a.lon) MP.map.setView([+a.lat, +a.lon], 15); else if (!silent) toast('Nessun campo disegnato: cerca il comune o usa la tua posizione.'); else MP.map.setView([42.5, 12.5], 6); }
}

/* ---------- importazione file ---------- */
// Due confini sono lo stesso campo se hanno la stessa superficie (±1%) e il centro a meno di 3 m
function stessoConfine(g1, g2) {
  const a1 = areaHa(g1), a2 = areaHa(g2); if (!a1 || !a2 || Math.abs(a1 - a2) > Math.max(a1, a2) * 0.01) return false;
  const c1 = centroid(g1), c2 = centroid(g2); if (!c1 || !c2) return false;
  const dy = (c1[1] - c2[1]) * 111320, dx = (c1[0] - c2[0]) * 111320 * Math.cos(c1[1] * Math.PI / 180);
  return Math.hypot(dx, dy) < 3;
}
function loadScript(src) { return new Promise((res, rej) => { const el = document.createElement('script'); el.src = src; el.onload = res; el.onerror = () => rej(new Error('Lettore shapefile non disponibile offline')); document.head.appendChild(el); }); }
// Coltura letta da un file di confini: si aggiunge solo se per quell'annata il campo non ne ha già una
function colturaDaFile(c, p) {
  const coltura = String(p.coltura || p.COLTURA || p.crop || '').trim(); if (!coltura) return {};
  const y = new Date().getFullYear(); const anno = +p.anno || +p.ANNO || y; const st = Array.isArray(c.colture) ? c.colture : [];
  if (st.some(e => +e.anno === anno) || (anno === y && c.coltura)) return {};
  const varieta = String(p.varieta || p.VARIETA || '').trim();
  return Object.assign({ colture: [...st, { anno, coltura, varieta }].sort((a, b) => b.anno - a.anno) }, anno === y ? { coltura, varieta } : {});
}
export async function importFile(file) {
  try {
    let items;
    if (/\.(zip|shp)$/i.test(file.name)) {
      if (!window.shp) await loadScript('vendor/shpjs/shp.min.js');
      const buf = await file.arrayBuffer();
      let gj = /\.shp$/i.test(file.name) ? { type: 'FeatureCollection', features: window.shp.parseShp(buf).map(g => ({ type: 'Feature', geometry: g, properties: {} })) } : await window.shp(buf);
      if (Array.isArray(gj)) gj = { type: 'FeatureCollection', features: gj.flatMap(x => x.features || []) };
      items = parseGeoFile(JSON.stringify(gj), file.name);
    } else items = parseGeoFile(await file.text(), file.name);
    if (!items.length) { toast('Nel file non ci sono poligoni.', 'err'); return; }
    const first = items[0].geom.type === 'Polygon' ? items[0].geom.coordinates[0][0] : items[0].geom.coordinates[0][0][0];
    if (Math.abs(first[0]) > 180 || Math.abs(first[1]) > 90) { toast('Il file usa coordinate in metri senza indicare il sistema: nello zip dello shapefile includi anche il file .prj.', 'err'); return; }
    if (items.some(it => isPCG(it.props))) { pcgImport(items); return; }
    let n = 0, nuovi = 0, conf = 0, gia = 0, colt = 0;
    for (const it of items) {
      n++; const nome = it.nome || ('Campo importato ' + n);
      const p = it.props || {}; const extId = String(p.xfarm_id || p.xfarmId || '').trim();
      const comune = String(p.comune || p.COMUNE || '').trim(), gruppo = String(p.gruppo || p.GRUPPO || '').trim(), catasto = p.catasto || p.particella || p.PARTICELLA || '';
      // Già presente: stesso codice xFarm o stesso confine (anche con un altro nome). Non si duplica: si completano solo i dati mancanti.
      const doppio = S.campi.find(c => (extId && c.xfarmId === extId) || (c.geom && stessoConfine(c.geom, it.geom)))
        // campo diviso nell'app: il file ha ancora il confine intero, che resta al pezzo più grande (niente campo doppio sopra i pezzi)
        || (dv => dv && S.campi.find(c => dv.pezzi.includes(c.id)))(S.divisioni.find(d => !d.annullata && d.campo && d.campo.geom && stessoConfine(d.campo.geom, it.geom)));
      if (doppio) {
        const agg = {}; if (!doppio.comune && comune) agg.comune = comune; if (!doppio.catasto && catasto) agg.catasto = catasto; if (!doppio.gruppo && gruppo) agg.gruppo = gruppo; if (!doppio.xfarmId && extId) agg.xfarmId = extId;
        const nuovaColt = colturaDaFile(doppio, p); if (nuovaColt.colture) { Object.assign(agg, nuovaColt); colt++; }
        if (Object.keys(agg).length) await store.put('campi', doppio.id, Object.assign({}, doppio, agg));
        gia++; continue;
      }
      const senza = S.campi.find(c => !c.geom && (c.nome || '').toLowerCase() === nome.toLowerCase());
      if (senza) { await store.put('campi', senza.id, Object.assign({}, senza, { geom: it.geom, superficie: N(senza.superficie) || Math.round(areaHa(it.geom) * 10000) / 10000, comune: senza.comune || comune, gruppo: senza.gruppo || gruppo, catasto: senza.catasto || catasto }, colturaDaFile(senza, p), extId ? { xfarmId: extId } : {})); conf++; continue; }
      await store.put('campi', null, Object.assign({ nome, geom: it.geom, superficie: Math.round(areaHa(it.geom) * 10000) / 10000, coltura: '', irriguo: 'No', conduzione: /affitt/i.test(p.conduzione || p.CONDUZIONE || '') ? 'Affitto' : /comodat/i.test(p.conduzione || p.CONDUZIONE || '') ? 'Comodato' : 'Proprietà', comune, gruppo, catasto }, colturaDaFile({}, p), extId ? { xfarmId: extId } : {}));
      nuovi++;
    }
    toast([`Importati ${nuovi} campi`, conf && `${conf} confini aggiunti a campi esistenti`, gia && `${gia} già presenti, non duplicati`, colt && `${colt} colture aggiunte`].filter(Boolean).join(', '));
    closeSheet(); setTimeout(() => { if (MP.map) fitAll(); }, 150);
  } catch (e) { console.warn(e); toast(e.message || 'File non leggibile', 'err'); }
}
