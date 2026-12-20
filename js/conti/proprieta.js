// Proprietari dei terreni attorno ai campi: lettura di proprieta.json (visure catastali lette dallo script del PC), archivio e
// calcoli (pagina Campagna → Proprietari, js/views/proprieta.js; livello della mappa, js/proprietamappa.js).
// DATI PERSONALI DI TERZI (nomi, codici fiscali): solo nella raccolta riservata `econfig`, che le regole RLS danno al solo
// titolare. Mai in altre raccolte, nei registri degli errori o nel repository.
//   pr-<codice><sezione o _>-<foglio>  { tipo: 'proprieta', codice, sezione, foglio, comune, file, aggiornato, part: { <particella>: { mq, qualita, titolari, fonte } } }
//   prg-<stesso>                       { tipo: 'proprieta-geo', codice, sezione, foglio, cercato, part: { <particella>: geometria o null se non trovata } }
// Un record per foglio di mappa (non per particella): qualche migliaio di terreni sta in poche decine di record.
import { S } from '../state.js';
import { areaHa, bbox, insidePoint, pointInGeom } from '../geo.js';

export const PRE = 'pr-', PRE_GEO = 'prg-';
const testo = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const normPart = p => { const s = testo(p, 20).toUpperCase(); return /^\d+$/.test(s) ? String(parseInt(s, 10)) : s; };
export const codiceFoglio = r => `${r.codice}${r.sezione || '_'}-${r.foglio}`;
export const idFoglio = r => PRE + codiceFoglio(r);
export const idGeoFoglio = r => PRE_GEO + codiceFoglio(r);
export const chiave = r => `${r.codice}${r.sezione || '_'}|${r.foglio}|${r.particella}`;
const maiusc = t => testo(t, 80).toLowerCase().replace(/(^|[\s'(-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/ (Di|Del|Della|Dei|Degli|Delle|In|Al|Sul|E) /g, m => m.toLowerCase());
/** "Proprieta'" delle visure → "Proprietà" */
export const bellaVoce = t => testo(t, 80).replace(/a'(?=\s|$)/gi, m => (m[0] === 'A' ? 'À' : 'à'));

/* ---------------- lettura del file ---------------- */
/** Testo del file → { terreni: [...], scartati, doppi }. Gli errori non riportano mai un pezzo del file: finirebbero nel registro degli errori. */
export function leggiFile(txt) {
  let o; try { o = JSON.parse(String(txt).replace(/^﻿/, '')); } catch (e) { throw new Error('Il file non si legge: scegli proprieta.json così come lo crea lo script delle visure.'); }
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('Questo non è il file delle proprietà: scegli proprieta.json.');
  const m = new Map(); let scartati = 0, doppi = 0;
  for (const [k, v] of Object.entries(o)) {
    const t = leggiVoce(k, v); if (!t) { scartati++; continue; }
    if (m.has(t.k)) doppi++;
    m.set(t.k, t);
  }
  if (!m.size) throw new Error('Nel file non ci sono terreni con comune, foglio e particella: scegli proprieta.json.');
  return { terreni: [...m.values()], scartati, doppi };
}
function leggiVoce(k, v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const km = /^([A-Z]\d{3})([A-Z_])?\|([^|]+)\|([^|]+)$/i.exec(k.trim()) || [];
  // "codice" può essere "D455" con la sezione a parte: la sezione "_" o vuota vuol dire nessuna
  const codice = testo(v.codice || km[1], 4).toUpperCase(); if (!/^[A-Z]\d{3}$/.test(codice)) return null;
  const sezione = testo(v.sezione ?? km[2], 1).toUpperCase().replace(/[^A-Z]/g, '');
  const foglio = normPart(v.foglio || km[3]), particella = normPart(v.particella || km[4]);
  if (!/^\d+[A-Z_]*$/.test(foglio) || !/^[\w/.-]+$/.test(particella)) return null;
  const mq = Number(v.mq), tutti = [];
  for (const t of Array.isArray(v.titolari) ? v.titolari : []) {
    if (!t || typeof t !== 'object') continue;
    const nome = testo(t.nome), cf = testo(t.cf, 16).toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!nome && !cf) continue;
    const r = { nome: nome || cf, cf, diritto: bellaVoce(t.diritto), quota: testo(t.quota, 30) || '?' };
    tutti.push(r);
  }
  // righe identiche: possono essere due quote vere (due successioni) o la stessa riga scritta due volte. Si toglie il doppione solo se con quello si supera l'intero
  const visti = new Set(), unici = tutti.filter(x => { const f = JSON.stringify(x); if (visti.has(f)) return false; visti.add(f); return true; });
  const somma = tutti.reduce((s, x) => s + (haProprieta(x.diritto) ? quotaNum(x.quota) ?? 1 : 0), 0), titolari = somma > 1.001 ? unici : tutti;
  const r = { codice, sezione, foglio, particella, comune: maiusc(v.comune) || codice, mq: mq > 0 ? Math.round(mq) : 0, qualita: (Array.isArray(v.qualita) ? v.qualita : [v.qualita]).map(q => testo(q, 60)).filter(Boolean), titolari, fonte: testo(v.fonte, 120) };
  return Object.assign(r, { k: chiave(r) });
}
const voce = t => ({ mq: t.mq, qualita: t.qualita, titolari: t.titolari, fonte: t.fonte });
const uguali = (a, b) => !!a && JSON.stringify([a.mq, a.qualita, (a.titolari || []).map(t => [t.nome, t.cf, t.diritto, t.quota]), a.fonte || '']) === JSON.stringify([b.mq, b.qualita, b.titolari.map(t => [t.nome, t.cf, t.diritto, t.quota]), b.fonte || '']);

export const fogliSalvati = () => S.econfig.filter(r => r.tipo === 'proprieta');
export const geoSalvate = () => S.econfig.filter(r => r.tipo === 'proprieta-geo');

/** Confronto del file con i terreni già salvati: cosa cambia e i record da scrivere (solo i fogli che cambiano).
 *  `togli`: elimina anche i terreni salvati che nel file non ci sono. */
export function confronta(terreni, { togli = false, file = '', ora = new Date().toISOString() } = {}) {
  const salvati = new Map(fogliSalvati().map(r => [r.id, r])); const per = new Map();
  for (const t of terreni) { const id = idFoglio(t); if (!per.has(id)) per.set(id, []); per.get(id).push(t); }
  let nuovi = 0, cambiati = 0, invariati = 0, mancanti = 0; const scrivi = [], elimina = [];
  for (const [id, ts] of per) {
    const r = salvati.get(id), part = Object.assign({}, r && r.part), nel = new Set(); let tocca = !r || r.comune !== ts[0].comune;
    for (const t of ts) {
      nel.add(t.particella); const v = part[t.particella];
      if (!v) nuovi++; else if (uguali(v, t)) { invariati++; continue; } else cambiati++;
      part[t.particella] = voce(t); tocca = true;
    }
    for (const p of Object.keys(part)) if (!nel.has(p)) { mancanti++; if (togli) { delete part[p]; tocca = true; } }
    if (tocca) scrivi.push({ col: 'econfig', id, data: { tipo: 'proprieta', codice: ts[0].codice, sezione: ts[0].sezione, foglio: ts[0].foglio, comune: ts[0].comune, file: testo(file, 120), aggiornato: ora, part } });
  }
  for (const [id, r] of salvati) if (!per.has(id)) { mancanti += Object.keys(r.part || {}).length; if (togli) elimina.push(id, PRE_GEO + id.slice(PRE.length)); }
  return { nuovi, cambiati, invariati, mancanti, scrivi, elimina };
}

/* ---------------- diritti, quote e superfici ---------------- */
// Chi ha solo l'uso (usufrutto, abitazione, servitù…) non è proprietario: si vede fra i titolari ma i suoi ettari non contano.
const SOLO_USO = /usufrutt|abitaz|^uso\b|servit|livell|enfiteu|superficie|superficiar|oneri/i;
export const haProprieta = d => /propriet/i.test(d || '') && !/superficiar|per l'area|per area/i.test(d) ? true : !d ? true : !SOLO_USO.test(d);
/** "1/6" → 0,1667 · "1000/1000" → 1 · "?" → null */
export function quotaNum(q) {
  const m = /^(\d+(?:[.,]\d+)?)\s*(?:\/\s*(\d+(?:[.,]\d+)?))?$/.exec(String(q ?? '').trim()); if (!m) return null;
  const n = parseFloat(m[1].replace(',', '.')), d = m[2] ? parseFloat(m[2].replace(',', '.')) : 1; if (!(d > 0) || !(n > 0)) return null;
  const v = n / d; return v <= 1.0001 ? Math.min(1, v) : null;
}
export const testoQuota = q => { const v = quotaNum(q); return v === null ? 'quota non indicata' : v > .9999 ? 'per intero' : String(q); };
const r4 = v => Math.round(v * 1e4) / 1e4;
/** Superficie del terreno: quella della visura; quella del disegno del catasto se manca o se differisce molto (oltre il 25% e 200 m²). */
export function superficie(mq, haGeo) {
  const v = (mq || 0) / 1e4;
  if (!haGeo) return { ha: r4(v), da: v ? 'visura' : '' };
  if (!v || (Math.abs(v - haGeo) > haGeo * .25 && Math.abs(v - haGeo) > .02)) return { ha: r4(haGeo), da: 'disegno' };
  return { ha: r4(v), da: 'visura' };
}
const normNome = t => testo(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
/** Stessa persona = stesso codice fiscale (o partita IVA); senza codice, lo stesso nome. */
export const chiavePersona = t => t.cf ? 'c:' + t.cf : 'n:' + normNome(t.nome);

// tavolozza: i primi gruppi (più terra) hanno colori ben diversi, gli altri girano sulla ruota dei colori
const TAV = ['#E0452C', '#2F7FD6', '#2FA84F', '#F2B01E', '#9B4FD0', '#12B5B0', '#F0721D', '#E0569B', '#7C9B1C', '#5B5FE0', '#B5713A', '#4FC3F7'];
export const SENZA = '#8E938C';
export const coloreN = i => i < TAV.length ? TAV[i] : `hsl(${Math.round(i * 137.508) % 360}, ${[70, 55, 85][i % 3]}%, ${[48, 62, 38][i % 3]}%)`;

const AREE = new WeakMap();   // superficie delle geometrie: si calcola una volta per oggetto
const areaDi = g => { if (!g) return 0; let a = AREE.get(g); if (a === undefined) { a = areaHa(g); AREE.set(g, a); } return a; };

let mem = null;
/** Tutti i terreni e i proprietari: { terreni: [...], per: Map(chiave), persone: Map, gruppi }. Rifatto solo se cambiano i record delle proprietà. */
export function indice() {
  const fonti = S.econfig.filter(r => r.tipo === 'proprieta' || r.tipo === 'proprieta-geo');
  if (mem && mem.fonti.length === fonti.length && mem.fonti.every((r, i) => r === fonti[i])) return mem.v;
  const geo = new Map(fonti.filter(r => r.tipo === 'proprieta-geo').map(r => [r.id.slice(PRE_GEO.length), r.part || {}]));
  const terreni = [], persone = new Map(), gruppi = new Map();
  for (const r of fonti) {
    if (r.tipo !== 'proprieta') continue;
    const g = geo.get(r.id.slice(PRE.length)) || {};
    for (const [particella, v] of Object.entries(r.part || {})) {
      if (!v) continue;
      const geom = g[particella] || null, s = superficie(v.mq, areaDi(geom));
      const t = { k: chiave({ codice: r.codice, sezione: r.sezione, foglio: r.foglio, particella }), idF: r.id, codice: r.codice, sezione: r.sezione || '', comune: r.comune, foglio: r.foglio, particella, mq: v.mq, qualita: v.qualita || [], fonte: v.fonte || '', titolari: v.titolari || [], ha: s.ha, haDa: s.da, geom, cercata: particella in g };
      t.colture = [...new Set(t.qualita.map(nomeQualita))];
      legami(t, persone); terreni.push(t);
      const gk = t.quote.map(q => q.p).sort().join('+') || '-';
      let gr = gruppi.get(gk); if (!gr) gruppi.set(gk, gr = { k: gk, persone: t.quote.map(q => q.p), ha: 0, n: 0 });
      gr.ha += t.ha; gr.n++; t.gruppo = gr;
    }
  }
  const ord = [...gruppi.values()].sort((a, b) => b.ha - a.ha || a.k.localeCompare(b.k));
  colora(terreni, persone, ord);
  terreni.sort(perPosto);
  const v = { terreni, per: new Map(terreni.map(t => [t.k, t])), persone, gruppi: ord };
  mem = { fonti, v }; return v;
}
/** Un colore per persona, non per combinazione di comproprietari: i terreni in comune prendono il colore del capofila, cioè del
 *  comproprietario con più terra (interi + quote; una quota non nota vale in parti uguali), così stanno con quelli solo suoi.
 *  Chi non è mai capofila ha il colore con cui si vede il suo terreno più grande. g.persone comincia dal capofila. */
function colora(terreni, persone, gruppi) {
  for (const p of persone.values()) { p.peso = 0; p.colore = ''; }
  for (const t of terreni) { const n = t.quote.filter(q => q.prop).length; for (const q of t.quote) if (q.prop) persone.get(q.p).peso += t.ha * (q.q === null ? 1 / n : q.q); }
  const prima = (a, b) => persone.get(b).peso - persone.get(a).peso || a.localeCompare(b), capi = new Set();
  for (const g of gruppi) {
    // chi ha solo l'usufrutto non fa da capofila se c'è un proprietario: basta che lo sia in un terreno del gruppo
    const pr = new Set(); if (g.persone.length > 1) for (const t of terreni) if (t.gruppo === g) t.quote.forEach(q => { if (q.prop) pr.add(q.p); });
    g.persone.sort((a, b) => Number(pr.has(b)) - Number(pr.has(a)) || prima(a, b)); if (g.persone.length) capi.add(g.persone[0]);
  }
  [...capi].sort(prima).forEach((k, i) => { persone.get(k).colore = coloreN(i); });
  for (const g of gruppi) g.colore = g.persone.length ? persone.get(g.persone[0]).colore : SENZA;
  for (const t of [...terreni].sort((a, b) => b.ha - a.ha)) for (const q of t.quote) { const p = persone.get(q.p); if (!p.colore) p.colore = t.gruppo.colore; }
}
/** Il terreno è solo di questa persona (per intero, o unico proprietario con la quota non letta); altrimenti è in comune o in usufrutto. */
export const soloSuo = (t, k) => t.quote.some(q => q.p === k && (q.intera || (q.prop && t.stato === 'ignota')));

const num = new Intl.Collator('it', { numeric: true });
const perPosto = (a, b) => num.compare(a.comune, b.comune) || num.compare(a.sezione, b.sezione) || num.compare(a.foglio, b.foglio) || num.compare(a.particella, b.particella);

/** Collega il terreno ai suoi titolari: t.quote = [{ p, prop, q, intera }] (una voce per persona, anche se nella visura ha più righe). */
function legami(t, persone) {
  const per = new Map();
  for (const x of t.titolari) {
    const k = chiavePersona(x); let o = per.get(k); if (!o) per.set(k, o = { p: k, prop: false, q: 0, ignota: false, intera: false });
    let pr = persone.get(k); if (!pr) persone.set(k, pr = { k, nome: x.nome, cf: x.cf });
    if (x.nome.length > pr.nome.length) pr.nome = x.nome;
    if (!haProprieta(x.diritto)) continue;
    o.prop = true; const q = quotaNum(x.quota); if (q === null) o.ignota = true; else o.q += q;
  }
  const l = [...per.values()], somma = l.reduce((s, o) => s + o.q, 0);
  // quote che insieme superano l'intero (visura con righe ripetute o sbagliata): si riducono in proporzione, così gli ettari non si contano due volte
  t.quoteStrane = somma > 1.001; if (t.quoteStrane) l.forEach(o => { o.q /= somma; });
  l.forEach(o => { if (o.ignota && !o.q) o.q = null; o.intera = o.prop && o.q !== null && o.q > .999; });
  t.quote = l; t.intera = l.some(o => o.intera);
  const prop = l.filter(o => o.prop);
  t.quoteMancanti = prop.length > 0 && !l.some(o => o.ignota) && somma < .999;
  // 'ignota': un solo proprietario con la quota non letta, o nessun proprietario (solo usufrutto): non si può dire se è intera
  t.stato = !l.length ? '' : t.intera ? 'intera' : !prop.length || (prop.length === 1 && prop[0].q === null) ? 'ignota' : 'comune';
}

/** Qualità del catasto senza la classe e con il nome intero: "SEMIN IRRIG U" → "Seminativo irriguo" */
export function nomeQualita(q) {
  const s = testo(q, 60).toUpperCase().replace(/\s+(\d+|U)$/, '');
  return { SEMIN: 'Seminativo', 'SEMIN IRRIG': 'Seminativo irriguo', 'SEMIN ARBOR': 'Seminativo arborato', 'SEM IRR ARB': 'Seminativo irriguo arborato', 'INCOLT PROD': 'Incolto produttivo', INCOLT: 'Incolto', 'INCOLT STER': 'Incolto sterile', 'CAST FRUTTO': 'Castagneto da frutto', 'PRATO IRRIG': 'Prato irriguo', 'PRATO ARBOR': 'Prato arborato' }[s] || (s ? s.charAt(0) + s.slice(1).toLowerCase() : '');
}
/** Persona fisica o ditta/ente, dal codice fiscale (16 caratteri o 11 cifre). '' se non si sa. */
export const tipoPersona = cf => /^\d{11}$/.test(cf || '') ? 'ditta' : (cf || '').length === 16 ? 'persona' : '';

/* ---------------- quanto sono vicini ai campi dell'azienda ---------------- */
export const VICINI = { mio: 'Nei tuoi campi', confina: 'Confinanti', vicino: 'Entro 300 metri', oltre: 'Più lontani' };
export const ORD_VIC = { mio: 0, confina: 1, vicino: 2, oltre: 3, '': 4 };
const M_LAT = 110574, M_LON = 111320 * Math.cos(46.1 * Math.PI / 180);   // metri per grado in Friuli: basta per qualche centinaio di metri
const anelli = g => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []).flat().map(a => a.map(([x, y]) => [x * M_LON, y * M_LAT]));
const distSeg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy; const u = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy); };
function distAnelli(A, B, meglio) {   // fra i bordi: dai vertici di uno ai lati dell'altro e viceversa
  for (const [X, Y] of [[A, B], [B, A]]) for (const ax of X) for (const p of ax) for (const ay of Y) for (let i = 1; i < ay.length; i++) { const d = distSeg(p, ay[i - 1], ay[i]); if (d < meglio) meglio = d; }
  return meglio;
}
/** Parte del terreno dentro al campo (0-1), contata su una griglia di punti. */
function parteDentro(t, b, campo) {
  let n = 0, m = 0; const N = 10;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const p = [b[0] + (b[2] - b[0]) * (i + .5) / N, b[1] + (b[3] - b[1]) * (j + .5) / N]; if (!pointInGeom(p, t)) continue; n++; if (pointInGeom(p, campo)) m++; }
  if (n < 8) return pointInGeom(insidePoint(t), campo) ? 1 : 0;   // terreno stretto e lungo: pochi punti, vale quello interno
  return m / n;
}
let memVic = null;
/** Scrive su ogni terreno t.vic ('mio' | 'confina' | 'vicino' | 'oltre' | '' senza confini), t.dist (metri), t.campi (campi in cui sta) e t.parte (0-1, quanto ne sta nei campi).
 *  Nei campi = almeno il 15% del terreno è dentro, o il campo sta tutto nel terreno; confinante = a meno di 15 metri (c'è di mezzo un fosso o una strada di campagna). */
export function segnaVicini(ix, campi = S.campi) {
  const cs = campi.filter(c => c.geom), f = cs.flatMap(c => [c.geom, c.nome]);
  if (memVic && memVic.ix === ix && memVic.f.length === f.length && memVic.f.every((g, i) => g === f[i])) return ix;
  const C = cs.map(c => ({ c, b: bbox([c.geom]), a: null })), gx = 300 / M_LON, gy = 300 / M_LAT;
  for (const t of ix.terreni) {
    t.vic = ''; t.dist = null; t.campi = []; t.parte = 0; if (!t.geom || !C.length) continue;
    const b = bbox([t.geom]); let a = null, d = 301;
    for (const x of C) {
      if (x.b[0] > b[2] + gx || x.b[2] < b[0] - gx || x.b[1] > b[3] + gy || x.b[3] < b[1] - gy) continue;
      let q = parteDentro(t.geom, b, x.c.geom);
      // campo piccolo dentro a una particella grande: la griglia del terreno lo prende male, si guarda dal campo
      if (q < .15 && pointInGeom(insidePoint(x.c.geom), t.geom)) { const c = parteDentro(x.c.geom, x.b, t.geom); if (c >= .5) { q = Math.max(q, c * areaDi(x.c.geom) / (areaDi(t.geom) || 1)); t.campi.push(x.c); t.parte += q; d = 0; continue; } }
      if (q >= .15) { t.campi.push(x.c); t.parte += q; d = 0; continue; }
      if (d > 0) { x.a = x.a || anelli(x.c.geom); a = a || anelli(t.geom); d = distAnelli(a, x.a, d); }
    }
    t.parte = Math.min(1, t.parte);
    t.vic = t.campi.length ? 'mio' : d <= 15 ? 'confina' : d <= 300 ? 'vicino' : 'oltre'; t.dist = d <= 300 ? Math.round(d) : null;
  }
  memVic = { ix, f }; return ix;
}

/** Filtro: `q` parole da trovare tutte (nome, codice fiscale, comune, oppure numero esatto di foglio o particella), comune, foglio,
 *  `tipo` 'intera' | 'comune' | 'ignota' (t.stato), `coltura` (nomeQualita), `min` e `max` ettari del terreno, `chi` 'persona' | 'ditta',
 *  `vic` (VICINI, dopo segnaVicini; 'attorno' = confinanti ed entro 300 metri). → { righe: [per proprietario], terreni: [...], tot } */
export function elenco(ix, { q = '', comune = '', foglio = '', tipo = '', coltura = '', min = 0, max = 0, chi = '', vic = '', ordine = 'ha' } = {}) {
  const parole = normNome(q).split(' ').filter(Boolean); const righe = new Map(), dentro = [];
  for (const t of ix.terreni) {
    if (comune && t.comune + (t.sezione ? '|' + t.sezione : '') !== comune) continue;
    if (foglio && t.foglio !== foglio) continue;
    if (tipo && t.stato !== tipo) continue;
    if (coltura && !t.colture.includes(coltura)) continue;
    if ((min && t.ha < min) || (max && t.ha >= max)) continue;
    if (vic && !(vic === 'attorno' ? t.vic === 'confina' || t.vic === 'vicino' : t.vic === vic)) continue;
    const cerca = p => { if (chi && (!p || tipoPersona(p.cf) !== chi)) return false; if (!parole.length) return true; const di = (p ? normNome(p.nome) + ' ' + p.cf + ' ' : '') + normNome(t.comune); return parole.every(w => /^\d{1,5}[A-Z]?$/.test(w) ? w === t.foglio || w === t.particella : di.includes(w)); };
    let preso = false;
    for (const o of t.quote) {
      const p = ix.persone.get(o.p); if (!cerca(p)) continue;
      preso = true; let r = righe.get(o.p); if (!r) righe.set(o.p, r = { k: o.p, nome: p.nome, cf: p.cf, n: 0, nInt: 0, haInt: 0, nCom: 0, haCom: 0, haQuota: 0, haTot: 0, nUso: 0, nIgn: 0, haIgn: 0, ignote: 0, nMio: 0, haMio: 0, vic: '', comuni: new Map(), colore: p.colore, terreni: [] });
      r.n++; r.terreni.push(t); r.comuni.set(t.comune, (r.comuni.get(t.comune) || 0) + 1);
      if (t.vic === 'mio') { r.nMio++; r.haMio += t.ha * t.parte; }
      if (t.vic && ORD_VIC[t.vic] < ORD_VIC[r.vic]) r.vic = t.vic;
      if (!o.prop) r.nUso++;
      else if (o.intera) { r.nInt++; r.haInt += t.ha; }
      else if (t.stato === 'ignota') { r.nIgn++; r.haIgn += t.ha; r.ignote++; }
      else { r.nCom++; r.haCom += t.ha; if (o.q === null) r.ignote++; else r.haQuota += t.ha * o.q; }
    }
    if (!t.quote.length && cerca(null)) preso = true;
    if (preso) dentro.push(t);
  }
  const out = [...righe.values()];
  for (const r of out) { for (const k of ['haInt', 'haCom', 'haQuota', 'haIgn', 'haMio']) r[k] = r4(r[k]); r.haTot = r4(r.haInt + r.haQuota); r.comuni = [...r.comuni].sort((a, b) => b[1] - a[1]).map(x => x[0]); }
  const nome = (a, b) => a.nome.localeCompare(b.nome, 'it');
  out.sort(ordine === 'nome' ? nome : ordine === 'n' ? (a, b) => b.n - a.n || nome(a, b) : (a, b) => b.haTot - a.haTot || b.haCom - a.haCom || nome(a, b));
  // totali generali sui terreni, non sulle persone: un terreno di sei fratelli conta una volta sola
  const tot = { n: dentro.length, ha: 0, nInt: 0, haInt: 0, nCom: 0, haCom: 0, nIgn: 0, haIgn: 0, nSenza: 0, nMio: 0, haMio: 0, nConf: 0, haConf: 0, persone: out.length };
  for (const t of dentro) { tot.ha += t.ha; if (t.vic === 'mio') { tot.nMio++; tot.haMio += t.ha * t.parte; } else if (t.vic === 'confina') { tot.nConf++; tot.haConf += t.ha; } if (t.stato === 'intera') { tot.nInt++; tot.haInt += t.ha; } else if (t.stato === 'comune') { tot.nCom++; tot.haCom += t.ha; } else if (t.stato) { tot.nIgn++; tot.haIgn += t.ha; } else tot.nSenza++; }
  for (const k of ['ha', 'haInt', 'haCom', 'haIgn', 'haMio', 'haConf']) tot[k] = r4(tot[k]);
  return { righe: out, terreni: dentro, tot };
}

/** Comuni (con la sezione) e fogli presenti, per le tendine dei filtri. */
export function posti(ix, comune = '') {
  const c = new Map(), f = new Set();
  for (const t of ix.terreni) { const k = t.comune + (t.sezione ? '|' + t.sezione : ''); c.set(k, (c.get(k) || 0) + 1); if (k === comune) f.add(t.foglio); }
  return { comuni: [...c].sort((a, b) => num.compare(a[0], b[0])), fogli: [...f].sort(num.compare) };
}
/** Qualità presenti con il numero di terreni, per la tendina. */
export const colture = ix => [...ix.terreni.reduce((m, t) => { t.colture.forEach(c => m.set(c, (m.get(c) || 0) + 1)); return m; }, new Map())].sort((a, b) => a[0].localeCompare(b[0], 'it'));
export const testoTitolari = t => t.titolari.map(x => `${x.nome}${x.cf ? ' (' + x.cf + ')' : ''}: ${x.diritto || 'titolare'} ${testoQuota(x.quota)}`).join('; ');

/** Nome breve dei proprietari di un terreno o di un gruppo: "Rossi Mario +2" */
export function nomeGruppo(ix, persone) {
  const n = persone.map(k => (ix.persone.get(k) || {}).nome || '').filter(Boolean);
  return n.length ? n[0] + (n.length > 1 ? ` +${n.length - 1}` : '') : 'Titolari non indicati';
}
/** Fogli con particelle ancora da cercare nel catasto. */
export function daCercare() {
  const geo = new Map(geoSalvate().map(r => [r.id, r]));
  return fogliSalvati().map(r => { const id = PRE_GEO + r.id.slice(PRE.length), g = geo.get(id); return { id, r, g, mancano: Object.keys(r.part || {}).filter(p => !g || !(p in (g.part || {}))) }; }).filter(x => x.mancano.length);
}
