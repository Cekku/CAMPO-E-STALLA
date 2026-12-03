// Superfici PAC di un anno: lettore del "brogliaccio" del piano colturale grafico (Excel scaricato dal CAA / SIAN)
// e dati salvati nella raccolta `pac`. Solo da vedere: non tocca i campi dell'azienda (raccolta `campi`).
// Record della raccolta `pac`:
//   anno-<anno>  { tipo: 'brogliaccio', anno, file, caricato, dataRif, dataPub, righe: [...] }   (un brogliaccio per anno)
//   geo-<anno>-<comune>-<sezione>-<foglio>  { tipo: 'geo', anno, comune, sezione, foglio, cercato, part: { '21': geometria | null } }
//   (geometrie delle particelle prese dal catasto dell'Agenzia, una riga per foglio così ogni record resta piccolo)
//   mano-<comune>-<sezione>-<foglio>  { tipo: 'mano', comune, sezione, foglio, cambiato, part: { '125': { geom, da: ['430', '431'], quando } } }
//   (forme indicate a mano per le particelle che non ci sono più nel catasto di oggi: valgono per tutti gli anni)
import { S } from './state.js';
import { cropColorName } from './domain.js';
import { particelleDi } from './particelle.js';

const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const num = v => { if (typeof v === 'number') return isFinite(v) ? v : null; const s = String(v ?? '').trim().replace(/\s/g, ''); if (!s) return null; const n = Number(/,/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s); return isFinite(n) ? n : null; };
const testo = v => v == null ? '' : String(v).trim();
const r4 = n => Math.round(n * 1e4) / 1e4;
/** Data dal brogliaccio ("15/05/2024" o numero di Excel) in AAAA-MM-GG. */
export function dataIso(v) {
  if (typeof v === 'number' && v > 0 && v < 2958466) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5).toISOString().slice(0, 10);
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(testo(v)); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const i = /^(\d{4})-(\d{2})-(\d{2})/.exec(testo(v)); return i ? i[0] : '';
}
/** Numero di foglio o di particella senza gli zeri davanti ("00045" → "45", "0123/0002" → "123/2"). */
export const pulisciNum = v => testo(v).toUpperCase().split('/').map(p => /^\d+$/.test(p) ? String(parseInt(p, 10)) : p).join('/');
/** "FAEDIS - A (UD)" → { comune: 'FAEDIS', sezione: 'A', sigla: 'UD' } */
export function leggiComune(t) {
  const m = /^(.*?)(?:\s+-\s+([A-Z]))?\s*(?:\(([A-Z]{2})\))?\s*$/i.exec(testo(t));
  return { comune: (m ? m[1] : testo(t)).trim().toUpperCase(), sezione: m && m[2] ? m[2].toUpperCase() : '', sigla: m && m[3] ? m[3].toUpperCase() : '' };
}
const titolo = s => { const t = String(s || '').toLowerCase().trim(); return t ? t[0].toUpperCase() + t.slice(1) : ''; };
const senzaCodice = s => testo(s).replace(/^\d{3}(?:-\d{3})*\s*-\s*/, '').trim();
// nomi brevi delle colture del brogliaccio (la descrizione completa resta nel fumetto)
const NOMI = [[/MEDICA/, 'Erba medica'], [/GRANTURCO|MAIS/, 'Mais'], [/SORGO/, 'Sorgo'], [/FRUMENTO\)? DURO|GRANO DURO/, 'Frumento duro'], [/FRUMENTO|GRANO/, 'Frumento tenero'],
  [/ORZO/, 'Orzo'], [/TRITICALE/, 'Triticale'], [/AVENA/, 'Avena'], [/SEGALE/, 'Segale'], [/SOIA/, 'Soia'], [/GIRASOLE/, 'Girasole'], [/COLZA/, 'Colza'], [/BARBABIETOLA/, 'Barbabietola'],
  [/RIPOSO|RITIRATE DALLA PRODUZIONE|MAGGESE/, 'Riposo'], [/PRATO POLIFITA.*NON AVVICENDATO|PRATO PERMANENTE|PASCOLO PERMANENTE/, 'Prato permanente'], [/PRATO POLIFITA/, 'Prato polifita'],
  [/LOIESSA|LOIETTO/, 'Loiessa'], [/ERBAIO DI GRAMINACEE/, 'Erbaio di graminacee'], [/ERBAIO DI LEGUMINOSE/, 'Erbaio di leguminose'], [/ERBAIO MISTO/, 'Erbaio misto'], [/ERBAIO/, 'Erbaio'],
  [/TRIFOGLIO/, 'Trifoglio'], [/RADICCHIO/, 'Radicchio'], [/VITE/, 'Vite'], [/ARBOREE|BOSCO/, 'Arboree'], [/ORTIVE|ORTAGG/, 'Ortive']];
/** Nome breve della coltura: "001-011-000-000-000 - CEREALI - GRANTURCO (MAIS) - GRANTURCO (MAIS)" → "Mais". */
export function nomeColtura(coltura, uso = '') {
  const c = testo(coltura).toUpperCase();
  const base = !c || /COLTURA NON DETTAGLIATA|^NON DETTAGLIAT/.test(c) ? senzaCodice(uso).toUpperCase() : c;
  for (const [re, n] of NOMI) if (re.test(base)) return n;
  const parti = senzaCodice(base).split(/\s+-\s+/).filter(Boolean);
  return titolo(parti[1] || parti[0] || 'Non indicata');
}
export const colorePac = nome => cropColorName(nome);

// colonne della tabella, riconosciute dal titolo (l'ordine può cambiare da un anno all'altro)
const COLONNE = { comune: t => t === 'comune', codNaz: t => /^cod\w* naz/.test(t), foglio: t => /^foglio/.test(t), particella: t => /^particella/.test(t), supGra: t => /^sup\w* gra/.test(t),
  supCond: t => /^sup\w* cond/.test(t), conduzione: t => /^conduzione/.test(t), inizio: t => /inizio/.test(t), fine: t => /^data fine|fine cond/.test(t), supUtil: t => /^sup\w* util/.test(t),
  uso: t => /^uso del suolo/.test(t), coltura: t => /^coltura/.test(t), irrigazione: t => /irrigazione/.test(t), bio: t => /^biologic/.test(t), integrata: t => /integrata/.test(t) };
const cellaRe = /^([A-Z]+)(\d+)$/;
function righeDi(celle) {
  const R = new Map();
  for (const [k, v] of Object.entries(celle || {})) { const m = cellaRe.exec(k); if (!m) continue; const r = +m[2]; if (!R.has(r)) R.set(r, {}); R.get(r)[m[1]] = v; }
  return R;
}
/** Trova la tabella del brogliaccio: { R, riga, col } o null. */
function tabella(celle) {
  const R = righeDi(celle);
  for (const r of [...R.keys()].sort((a, b) => a - b).slice(0, 40)) {
    const col = {};
    for (const [l, v] of Object.entries(R.get(r))) { const t = norm(v); for (const [k, f] of Object.entries(COLONNE)) if (!col[k] && f(t)) { col[k] = l; break; } }
    if (col.comune && col.foglio && col.particella && col.supUtil) return { R, riga: r, col };
  }
  return null;
}

/**
 * Legge il brogliaccio (fogli = risultato di leggiXlsx). Ritorna
 * { anno, dataRif, dataPub, righe, scartate, totale, colture: [{ nome, ha, n }] } oppure lancia un errore spiegato.
 * Le righe senza superficie utilizzata (boschi, fabbricati, tare) non servono alla mappa e si scartano.
 */
export function leggiBrogliaccio(fogli, nomeFile = '') {
  const nomi = Object.keys(fogli || {});
  const ordine = [...nomi.filter(n => /broglia/i.test(n)), ...nomi.filter(n => !/broglia/i.test(n))];
  let tb = null, foglio = '';
  for (const n of ordine) { tb = tabella(fogli[n]); if (tb) { foglio = n; break; } }
  if (!tb) throw new Error('Non trovo la tabella del brogliaccio (colonne Comune, Foglio, Particella, Sup. Util). È il file giusto?');
  const { R, riga, col } = tb;
  // intestazione sopra la tabella: date del piano colturale
  let dataRif = '', dataPub = '';
  for (const [r, c] of R) {
    if (r >= riga) continue;
    const vals = Object.keys(c).sort().map(l => c[l]); const t = norm(vals[0]); const v = vals[1];
    if (/data riferimento/.test(t)) dataRif = dataIso(v); else if (/data pubblicazione/.test(t)) dataPub = dataIso(v);
  }
  const righe = []; let scartate = 0;
  for (const r of [...R.keys()].filter(r => r > riga).sort((a, b) => a - b)) {
    const c = R.get(r); const v = k => col[k] ? c[col[k]] : undefined;
    const com = testo(v('comune')); if (!com) continue;
    const supUtil = num(v('supUtil'));
    if (!(supUtil > 0)) { scartate++; continue; }
    const { comune, sezione, sigla } = leggiComune(com);
    const colturaDesc = testo(v('coltura')), uso = testo(v('uso'));
    righe.push({
      comune, sezione, sigla, codNaz: testo(v('codNaz')).toUpperCase(), foglio: pulisciNum(v('foglio')), particella: pulisciNum(v('particella')),
      supGra: num(v('supGra')), supUtil: r4(supUtil), conduzione: testo(v('conduzione')), inizio: dataIso(v('inizio')), fine: dataIso(v('fine')),
      uso, colturaDesc, coltura: nomeColtura(colturaDesc, uso), irrigazione: testo(v('irrigazione')), bio: testo(v('bio')), integrata: testo(v('integrata')),
    });
  }
  if (!righe.length) throw new Error(`Nel foglio "${foglio}" non c'è nessuna riga con la superficie utilizzata.`);
  const am = /(20\d{2})/.exec(nomeFile || '');
  const anno = +(dataRif || dataPub).slice(0, 4) || (am ? +am[1] : null);
  return { anno, dataRif, dataPub, righe, scartate, totale: r4(righe.reduce((s, x) => s + x.supUtil, 0)), colture: riepilogo(righe) };
}
/** Ettari per coltura, dalla più grande. */
export function riepilogo(righe) {
  const m = new Map();
  for (const x of righe) { const o = m.get(x.coltura) || { nome: x.coltura, ha: 0, n: 0 }; o.ha += x.supUtil; o.n++; m.set(x.coltura, o); }
  return [...m.values()].map(o => Object.assign(o, { ha: r4(o.ha) })).sort((a, b) => b.ha - a.ha || a.nome.localeCompare(b.nome));
}

/* ---------------- dati salvati ---------------- */
export const idAnno = anno => 'anno-' + anno;
const pezzo = s => norm(s).replace(/ /g, '_') || '_';
export const chiaveFoglio = r => [pezzo(r.comune), r.sezione || '_', pezzo(r.foglio)].join('-');
export const idGeo = (anno, r) => `geo-${anno}-${chiaveFoglio(r)}`;
export const anniPac = () => S.pac.filter(r => r.tipo === 'brogliaccio' && r.anno).map(r => +r.anno).sort((a, b) => b - a);
export const brogliaccio = anno => S.pac.find(r => r.id === idAnno(anno)) || null;
/** Particelle dell'anno raggruppate per foglio: [{ id, comune, sezione, sigla, foglio, particelle: [..] }] */
export function fogliPac(anno) {
  const b = brogliaccio(anno); if (!b) return [];
  const m = new Map();
  for (const r of b.righe || []) {
    const id = idGeo(anno, r); const g = m.get(id) || { id, comune: r.comune, sezione: r.sezione, sigla: r.sigla, foglio: r.foglio, particelle: [] };
    if (!g.particelle.includes(r.particella)) g.particelle.push(r.particella);
    m.set(id, g);
  }
  return [...m.values()];
}
/** Una voce per particella: righe del brogliaccio (anche più colture) e coltura principale (più ettari). */
export function particellePac(anno) {
  const b = brogliaccio(anno); if (!b) return [];
  const m = new Map();
  for (const r of b.righe || []) {
    const k = idGeo(anno, r) + '|' + r.particella; const p = m.get(k) || { geoId: idGeo(anno, r), particella: r.particella, comune: r.comune, sezione: r.sezione, foglio: r.foglio, righe: [] };
    p.righe.push(r); m.set(k, p);
  }
  return [...m.values()].map(p => {
    const per = new Map(); p.righe.forEach(r => per.set(r.coltura, (per.get(r.coltura) || 0) + r.supUtil));
    p.coltura = [...per.entries()].sort((a, b) => b[1] - a[1])[0][0]; p.ha = r4(p.righe.reduce((s, r) => s + r.supUtil, 0));
    return p;
  });
}
/** Arrotonda le coordinate a 6 decimali (circa 10 cm): record più piccoli da sincronizzare. */
export function arrotonda(g) {
  if (!g) return null;
  const f = a => typeof a[0] === 'number' ? [Math.round(a[0] * 1e6) / 1e6, Math.round(a[1] * 1e6) / 1e6] : a.map(f);
  return { type: g.type, coordinates: f(g.coordinates) };
}

/* ---------------- cover crop SRA06 dalla domanda PAC (1.90.0) ---------------- */
// La domanda PAC (o di modifica) in PDF ha una sezione "SRA06 - ACA06 Cover crops - Azione 6.1 Colture di copertura" con
// una riga per pezzo impegnato: comune (codice nazionale, "G949-0-"), parcella grafica ("IT24FVG025CD456E/12…"),
// coltura, due SI/NO e la superficie impegnata. Nel testo del PDF le colonne di una riga escono in ordine misto, ma
// ognuna ha uno e un solo comune, una parcella e una coppia di superfici: si prendono in ordine e si mettono insieme.
// Foglio e particella non ci sono: si trovano nel brogliaccio dello stesso anno (abbinaSra06).
export const idSra = anno => 'sra06-' + anno;
export const sraDi = anno => S.pac.find(r => r.id === idSra(anno)) || null;
export const anniSra = () => S.pac.filter(r => r.tipo === 'sra06' && r.anno).map(r => +r.anno).sort((a, b) => b - a);
const FINE_SRA = /^(?:Totale\s+\d|Non conformit|Adempimento|Condizionalit|SR[A-Z]\d)/m;
/**
 * Testo della domanda (righe di pdf.js unite con "\n") → { anno, idDomanda, data, totale, righe: [{ comune, parcella, ha }] }
 * oppure lancia un errore spiegato. totale = quello scritto nella domanda (null se manca), le righe sommate sono in `somma`.
 */
export function leggiDomandaSra06(t) {
  t = String(t || '');
  if (!/Domanda|OPR|PAC/i.test(t)) throw new Error('Non sembra una domanda PAC.');
  // la sezione con le righe: il titolo senza "… ha" dopo (quello con gli ettari è il riepilogo della prima pagina)
  const re = /SRA0?6\s*-\s*ACA0?6\s+Cover crops\s*-\s*Azione 6\.1 Colture di copertura[ \t]*(?:\n|$)/gi;
  const righe = []; let m;
  while ((m = re.exec(t))) {
    const corpo = t.slice(m.index + m[0].length); const f = FINE_SRA.exec(corpo);
    const pezzo = f ? corpo.slice(0, f.index) : corpo;
    const comuni = [...pezzo.matchAll(/\b([A-Z]\d{3})-\d+-/g)].map(x => x[1]);
    const parcelle = [...pezzo.matchAll(/\b(IT\d{2}[A-Z]{3}\d{3}[A-Z]{2}\d{3}[A-Z])/g)].map(x => x[1]);
    const sup = [...pezzo.matchAll(/\b(?:SI|NO)\s+(?:SI|NO)\s+(\d+,\d+)\s+\d+,\d+/g)].map(x => num(x[1]));
    if (comuni.length !== sup.length || parcelle.length !== sup.length) throw new Error(`Nella sezione delle cover crop non riesco a leggere bene le righe (${sup.length} superfici, ${comuni.length} comuni, ${parcelle.length} parcelle).`);
    sup.forEach((ha, i) => righe.push({ comune: comuni[i], parcella: parcelle[i], ha: r4(ha) }));
  }
  if (!righe.length) throw new Error(/SRA0?6/.test(t) ? 'Trovo la SRA06 ma non le righe con le superfici impegnate.' : 'In questa domanda non c\'è la SRA06 (cover crop).');
  const tot = /SRA0?6\s*-\s*ACA0?6\s+Cover crops\s*-\s*Azione 6\.1 Colture di copertura\s+(\d+,\d+)\s*ha/i.exec(t) || /\nTotale\s+(\d+,\d+)/.exec(t.slice(t.search(re)));
  const id = /ID domanda:?\s*(\d+)\s+Data:\s*(\d{2}\/\d{2}\/\d{4})/i.exec(t);
  const an = /^Anno\s+(20\d{2})\s*$/m.exec(t);
  return { anno: an ? +an[1] : id ? +id[2].slice(6) : null, idDomanda: id ? id[1] : '', data: id ? dataIso(id[2]) : '', totale: tot ? num(tot[1]) : null,
    righe, somma: r4(righe.reduce((s, r) => s + r.ha, 0)) };
}
/** "IT24FVG025CD456E" → "CD456E" (la parte che cambia da parcella a parcella). */
export const parcellaBreve = p => String(p || '').replace(/^IT\d{2}[A-Z]{3}\d{3}/, '');
/**
 * Abbina le righe della SRA06 alle righe del brogliaccio dello stesso anno: stesso comune (codice nazionale), stesso foglio,
 * una o più particelle (fino a 4) la cui superficie utilizzata somma la superficie impegnata (scarto 0,0001 ha per particella,
 * gli arrotondamenti della domanda). Prima tutte le righe che si chiudono con una particella sola, poi con due, e così via;
 * una riga del brogliaccio vale per una sola riga della SRA06. Solo aree seminabili: le cover crop si fanno lì, e così
 * boschetti o prati permanenti non danno per caso la stessa somma.
 * Fra più combinazioni possibili vince quella più esatta, poi quella nei fogli dove la stessa parcella è già stata trovata.
 * `incerto` = la somma non torna esatta (scarto degli arrotondamenti) o c'era un'altra combinazione buona quanto quella scelta.
 * Ritorna { abbinate: [{ riga, usate: [righe del brogliaccio], incerto }], mancanti: [righe SRA06], fogli: Map(comune|parcella → Set "sez foglio") }.
 */
const seminabile = r => !r.uso || /SEMINABIL/i.test(r.uso);
// foglio con la sezione: lo stesso codice di comune può avere più sezioni (Faedis A, B…), con fogli dallo stesso numero
export const fsez = r => (r.sezione ? r.sezione + ' ' : '') + r.foglio;
const MAX_SOLUZIONI = 40;
export function abbinaSra06(sra, righeB) {
  const libere = (righeB || []).map((r, i) => ({ r, i })).filter(x => x.r.codNaz && x.r.supUtil > 0 && seminabile(x.r));
  const presa = new Set(); const fatto = new Map(); const fogli = new Map();
  const chiave = riga => riga.comune + '|' + riga.parcella;
  const cerca = (riga, k) => {
    const tol = 1e-4 * k + 1e-9; const gia = fogli.get(chiave(riga));
    const cand = libere.filter(x => !presa.has(x.i) && x.r.codNaz === riga.comune && x.r.supUtil <= riga.ha + tol);
    const perFoglio = new Map(); cand.forEach(x => { const f = fsez(x.r); const l = perFoglio.get(f) || []; l.push(x); perFoglio.set(f, l); });
    const sol = [];
    for (const [foglio, l] of perFoglio) {
      if (l.length < k) continue;
      l.sort((a, b) => b.r.supUtil - a.r.supUtil);   // dalle più grandi: la ricerca si ferma appena la somma supera l'impegnato
      const scelta = [];
      const giro = (da, resto) => {
        if (sol.length >= MAX_SOLUZIONI) return;
        if (scelta.length === k) { if (Math.abs(resto) <= tol) sol.push({ usate: [...scelta], scarto: Math.round(Math.abs(resto) * 1e6), vicino: gia && gia.has(foglio) ? 0 : 1 }); return; }
        if (resto < -tol) return;
        for (let j = da; j < l.length; j++) {
          if (l.length - j < k - scelta.length) break;
          let max = 0; for (let q = j; q < j + k - scelta.length; q++) max += l[q].r.supUtil;   // le più grandi da qui in poi
          if (max < resto - tol) break;   // neanche con le più grandi si arriva
          scelta.push(l[j]); giro(j + 1, resto - l[j].r.supUtil); scelta.pop();
        }
      };
      giro(0, riga.ha);
    }
    if (!sol.length) return null;
    sol.sort((a, b) => a.scarto - b.scarto || a.vicino - b.vicino);
    const [s, altra] = sol;
    // un'altra riga dello stesso comune con la stessa superficie (un'altra parcella): non si sa quale delle due sia
    const gemella = sra.some(o => o !== riga && o.comune === riga.comune && o.parcella !== riga.parcella && Math.abs(o.ha - riga.ha) <= tol);
    return { usate: s.usate, incerto: s.scarto > 0 || gemella || !!(altra && altra.scarto === s.scarto && altra.vicino === s.vicino) };
  };
  for (let k = 1; k <= 4; k++) {
    sra.forEach((riga, n) => {
      if (fatto.has(n)) return;
      const s = cerca(riga, k); if (!s) return;
      s.usate.forEach(x => presa.add(x.i)); fatto.set(n, s);
      const f = fogli.get(chiave(riga)) || new Set(); s.usate.forEach(x => f.add(fsez(x.r))); fogli.set(chiave(riga), f);
    });
  }
  return { abbinate: [...fatto.entries()].sort((a, b) => a[0] - b[0]).map(([n, s]) => ({ riga: sra[n], usate: s.usate.map(x => x.r), incerto: s.incerto })),
    mancanti: sra.filter((_, n) => !fatto.has(n)), fogli };
}

/* ---------------- particelle che non ci sono più nel catasto di oggi (1.89.0) ---------------- */
export const idMano = r => 'mano-' + chiaveFoglio(r);
export const manoDi = r => S.pac.find(x => x.id === idMano(r)) || null;
/** Toglie le particelle segnate come non trovate (null): così si cercano di nuovo nel catasto. */
export const togliNulle = part => Object.fromEntries(Object.entries(part || {}).filter(([, v]) => v));
/** Mette insieme più geometrie (Polygon o MultiPolygon) in una sola. */
export function unisciGeo(gs) {
  const pol = [];
  for (const g of gs || []) { if (!g) continue; if (g.type === 'Polygon') pol.push(g.coordinates); else if (g.type === 'MultiPolygon') pol.push(...g.coordinates); }
  return !pol.length ? null : pol.length === 1 ? { type: 'Polygon', coordinates: pol[0] } : { type: 'MultiPolygon', coordinates: pol };
}
// "Povoletto (UD)", "FAEDIS - A" → "povoletto", "faedis"
const nomeC = s => norm(String(s ?? '').replace(/\(.*?\)/g, '').replace(/\s+-\s+[a-z]\s*$/i, ''));
/** Campi dell'azienda (con confine) che fra le loro particelle hanno questa particella del brogliaccio. */
export function campiDi(p, campi = S.campi) {
  return (campi || []).filter(c => c && c.geom && particelleDi(c).some(r => {
    if (pulisciNum(r.particella) !== p.particella || pulisciNum(r.foglio) !== p.foglio) return false;
    const com = r.comune || c.comune; return !com || nomeC(com) === nomeC(p.comune);
  }));
}
/** Forma da disegnare per una particella del brogliaccio: dal catasto di oggi, se no quella indicata a mano,
 *  se no il confine dei campi che la contengono (solo dopo che il catasto non l'ha trovata). null = niente da disegnare. */
export function formaPac(p, geo, mano, campi = S.campi) {
  const g = geo && geo.part ? geo.part[p.particella] : null;
  if (g) return { geom: g, fonte: 'catasto' };
  const m = mano && mano.part ? mano.part[p.particella] : null;
  if (m && m.geom) return { geom: m.geom, fonte: 'mano', da: m.da || [] };
  if (!(geo && geo.part && p.particella in geo.part)) return null;   // non ancora cercata
  const cs = campiDi(p, campi);
  return cs.length ? { geom: unisciGeo(cs.map(c => c.geom)), fonte: 'campo', campi: cs.map(c => c.nome || 'senza nome') } : null;
}
