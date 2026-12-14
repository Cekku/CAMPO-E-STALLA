// "Dividi il campo" (1.92.0, chiesto da Marco il 14/12/2026 al posto delle "parcelle" di xFarm): un campo diventa due o più
// campi veri. Qui ci sono solo i calcoli sui dati (il taglio del confine è in taglio.js, le finestre in views/dividi.js).
// Regole:
//  - il pezzo più grande tiene l'id del campo (documenti, valutazioni e import dei confini lo ritrovano), gli altri sono nuovi;
//  - lo storico va a tutti i pezzi: colture degli anni passati uguali, attività e pesate divise in proporzione agli ettari
//    (ettari trattati, quantità, ore, costi, raccolto e scarichi di magazzino), così ogni totale resta identico;
//  - dall'annata scelta ogni pezzo può avere la sua coltura;
//  - in `divisioni` resta tutto com'era prima, per annullare. Quello che è stato aggiunto o cambiato dopo non si perde: torna
//    al campo riunito.
import { N, yearOf } from './util.js';
import { colturaOf, finePluri, campoHa, isFatto } from './domain.js';
import { allinea, annataSemina } from './colture.js';
import { particelleDi, catastoDa, testoUguale } from './particelle.js';
import { pointInGeom } from './geo.js';
import { stabile } from './unione.js';
import { PRE } from './gasolio.js';   // id degli scarichi di gasolio stimati: PRE + id dell'attività

/* ---------- ripartizione ---------- */
const decimali = v => { const s = String(v); if (/e/i.test(s)) return 6; return (s.split('.')[1] || '').length; };
/** Divide v in proporzione ai pesi con un numero tondo di decimali; la somma delle parti è v, sempre (resti più grandi). */
export function ripartisci(v, pesi, minDec = 2) {
  const tot = N(v), s = pesi.reduce((t, p) => t + p, 0); if (!tot || !s) return pesi.map(() => tot ? tot / pesi.length : 0);
  let dec = Math.min(9, Math.max(minDec, decimali(tot))); while (dec < 6 && Math.abs(tot) * 10 ** dec < 1000) dec++;
  const u = 10 ** dec, T = Math.round(Math.abs(tot) * u), q = pesi.map(p => T * p / s), b = q.map(Math.floor);
  let resto = T - b.reduce((t, x) => t + x, 0);
  q.map((x, i) => [x - b[i], i]).sort((a, c) => c[0] - a[0] || a[1] - c[1]).forEach(([, i]) => { if (resto > 0) { b[i]++; resto--; } });
  return b.map(x => Math.sign(tot) * x / u);
}
/** Ettari dei pezzi: la superficie del campo (anche scritta a mano, diversa dal confine) divisa come le aree disegnate */
export const superfici = (c, aree) => ripartisci(campoHa(c), aree, 4);

/* ---------- colture ---------- */
const ordina = l => l.sort((p, q) => q.anno - p.anno);
const stessa = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
/** Campo con un'altra coltura da quell'annata; prima resta tutto uguale. Stessa coltura = la riga non cambia.
 *  Una pluriennale che c'era già finisce a dicembre dell'anno prima. Coltura vuota = annata ancora da decidere. */
export function conColturaDa(c, anno, nome) {
  const Y = +anno, e = colturaOf(c, Y), n = String(nome || '').trim();
  if (stessa(e && e.coltura, n)) return c;
  let l = (Array.isArray(c.colture) ? c.colture : []).slice();
  if (e && e.pluri && e.daAnno) l = l.map(x => (x.pluri && +x.anno === +e.daAnno ? Object.assign({}, x, { estirpo: (Y - 1) + '-12-31' }) : x));
  l = l.filter(x => +x.anno !== Y); if (n) l.push({ anno: Y, coltura: n });
  return allinea(Object.assign({}, c, { colture: ordina(l) }), e || null);
}
/** Annata proposta: da settembre quella dell'anno dopo */
export const annataProposta = oggi => annataSemina(oggi);

/* ---------- dati collegati ---------- */
const senzaId = r => { const { id, ...d } = r; return JSON.parse(JSON.stringify(d)); };
const impronta = d => { const s = stabile(d); let a = 2166136261, b = 5381; for (let i = 0; i < s.length; i++) { const k = s.charCodeAt(i); a = Math.imul(a ^ k, 16777619) >>> 0; b = (Math.imul(b, 33) + k) >>> 0; } return s.length.toString(36) + '-' + a.toString(36) + b.toString(36); };
// la durata dell'irrigazione resta intera su ogni pezzo, come nelle attività registrate su più campi: si divide l'acqua
const PARTI_OP = ['quantita', 'ore', 'costoExtra', 'raccolto', 'volumeIrr'];
const diviso = (r, chiavi, pesi, i, dec = 2) => { const o = {}; chiavi.forEach(k => { if (N(r[k])) o[k] = ripartisci(r[k], pesi, dec)[i]; }); return o; };
// il nome del campo in fondo alla nota dello scarico ("Semina · Pradone") segue il pezzo
const notaPezzo = (t, vecchio, nuovo) => (t && vecchio && String(t).endsWith(vecchio) ? String(t).slice(0, -vecchio.length) + nuovo : t);

/** Attività, pesate, note e analisi del campo: quante ce ne sono (per dirlo prima di salvare) */
export function collegati(S, id, anno) {
  const op = S.operazioni.filter(o => o.campoId === id);
  return { op: op.length, daFare: op.filter(o => !isFatto(o)).length, nuove: op.filter(o => yearOf(o.data) >= +anno).length, carichi: S.carichi.filter(x => x.campoId === id).length, note: S.note.filter(x => x.campoId === id).length, suolo: S.suolo.filter(x => x.campoId === id).length };
}
export function errorePezzi(c, pezzi) {
  if (!c) return 'Il campo non c\'è più.';
  if (pezzi.length < 2) return 'Servono almeno due pezzi.';
  if (pezzi.some(p => !String(p.nome || '').trim())) return 'Scrivi il nome di ogni pezzo.';
  if (new Set(pezzi.map(p => p.nome.trim().toLowerCase())).size < pezzi.length) return 'Due pezzi hanno lo stesso nome: cambiane uno.';
  if (pezzi.some(p => !(N(p.superficie) > 0))) return 'Ogni pezzo deve avere la sua superficie.';
  const tot = campoHa(c), s = pezzi.reduce((t, p) => t + N(p.superficie), 0);
  if (Math.abs(s - tot) > 5e-5) return `I pezzi insieme fanno ${s.toLocaleString('it-IT', { maximumFractionDigits: 4 })} ha, il campo ${tot.toLocaleString('it-IT', { maximumFractionDigits: 4 })} ha: i due numeri devono essere uguali.`;
  return null;
}

/** Tutti i record da scrivere in un colpo solo per dividere il campo.
 *  pezzi: [{ nome, superficie, geom, coltura, particelle: [indici] | null }] (coltura undefined = resta quella che c'è)
 *  → { righe: [{ col, id, data }], ids: [id dei pezzi nell'ordine dato], divId } */
export function dividi(S, campoId, pezzi, { anno, oggi, uid }) {
  const c = S.campi.find(x => x.id === campoId), err = errorePezzi(c, pezzi); if (err) throw new Error(err);
  const divId = 'dv-' + uid(), pesi = pezzi.map(p => N(p.superficie)), primo = pesi.indexOf(Math.max(...pesi));
  const ids = pezzi.map((_, i) => (i === primo ? campoId : uid())), righe = [], famiglie = [];
  const scrivi = (col, id, data) => { const d = senzaId(data); righe.push({ col, id, data: d }); return [col, id, impronta(d)]; };
  const origine = { id: campoId, nome: c.nome || '', ha: campoHa(c), data: oggi, div: divId, avi: [campoId, ...((c.origine || {}).avi || [])] };

  // i campi
  const pp = particelleDi(c), tieni = pezzi.map(p => (Array.isArray(p.particelle) ? pp.map((_, k) => p.particelle.includes(k)) : pp.map(() => true)));
  pp.forEach((_, k) => { if (!tieni.some(t => t[k])) tieni.forEach(t => { t[k] = true; }); });   // una particella tolta a tutti resta a tutti
  const salvate = Array.isArray(c.particelle) && c.particelle.length > 0, scelte = tieni.some(t => t.some(x => !x));
  const campi = pezzi.map((p, i) => {
    let d = Object.assign({}, senzaId(c), { nome: p.nome.trim(), superficie: pesi[i], origine });
    if (p.geom) d.geom = p.geom; else delete d.geom;
    if (i !== primo) delete d.xfarmId;
    if (pp.length && (salvate || (scelte && testoUguale(c.catasto, pp)))) {
      d.particelle = pp.map((r, k) => (tieni[i][k] ? Object.assign({}, r, N(r.areaUsata) ? { areaUsata: ripartisci(r.areaUsata, pesi.map((x, j) => (tieni[j][k] ? x : 0)), 4)[i] } : {}) : null)).filter(Boolean);
      if (!salvate || testoUguale(c.catasto, pp)) d.catasto = catastoDa(d.particelle);
    }
    if (p.coltura !== undefined) d = conColturaDa(d, anno, p.coltura);
    return scrivi('campi', ids[i], d);
  });

  // attività con i loro scarichi di magazzino: un blocco (stesso `gruppo`), come quelle registrate insieme su più campi
  const gasCfg = S.config.find(x => x.id === 'gasolio-auto'), fattiNuovi = {}, parti = new Map();   // parti: attività di prima → id delle parti nuove
  for (const o of S.operazioni.filter(x => x.campoId === campoId)) {
    const movs = S.movimenti.filter(m => m.opId === o.id || m.gasOp === o.id), gruppo = o.gruppo || uid(), scritti = [];
    ids.forEach((cid, i) => {
      const oid = i === primo ? o.id : uid();
      const d = Object.assign({}, o, { campoId: cid, gruppo }, diviso(o, PARTI_OP, pesi, i), diviso(o, ['haTrattati'], pesi, i, 4));
      if (Array.isArray(o.altriProdotti)) d.altriProdotti = o.altriProdotti.map(r => (r && N(r.quantita) ? Object.assign({}, r, diviso(r, ['quantita'], pesi, i)) : r));
      scritti.push(scrivi('operazioni', oid, d));
      movs.forEach(m => {
        const gas = !!m.gasOp, mid = i === primo ? m.id : gas ? PRE + oid : uid();
        scritti.push(scrivi('movimenti', mid, Object.assign({}, m, gas ? { gasOp: oid } : { opId: oid }, diviso(m, gas ? ['quantita', 'stima', 'ore'] : ['quantita'], pesi, i), m.note ? { note: notaPezzo(m.note, c.nome, pezzi[i].nome.trim()) } : {})));
      });
      if (i !== primo) parti.set(o.id, [...(parti.get(o.id) || []), oid]);
      if (i !== primo && gasCfg && (gasCfg.fatti || {})[o.id]) fattiNuovi[oid] = gasCfg.fatti[o.id];
    });
    famiglie.push({ col: 'operazioni', prima: [['operazioni', o.id, senzaId(o)], ...movs.map(m => ['movimenti', m.id, senzaId(m)])], scritti });
  }
  // quello che il gasolio automatico sa già di un'attività vale anche per le sue parti (niente scarichi rifatti)
  if (Object.keys(fattiNuovi).length) righe.push({ col: 'config', id: gasCfg.id, data: Object.assign(senzaId(gasCfg), { fatti: Object.assign({}, gasCfg.fatti, fattiNuovi) }) });

  // dubbi del Centro automatico già scartati per un'attività ("qd-q:<id>"): valgono anche per le sue parti
  for (const col of ['config', 'econfig']) {
    const sc = S[col].find(x => x.id === 'ad-scarti'), nuovi = {}; if (!sc || !sc.ids) continue;
    Object.keys(sc.ids).forEach(k => { const z = k.split(':'); (parti.get(z[1]) || []).forEach(n => { nuovi[[z[0], n, ...z.slice(2)].join(':')] = sc.ids[k]; }); });
    if (Object.keys(nuovi).length) righe.push({ col, id: sc.id, data: Object.assign(senzaId(sc), { ids: Object.assign({}, sc.ids, nuovi) }) });
  }

  // pesate: divise come il raccolto, con il loro carico in magazzino
  for (const k of S.carichi.filter(x => x.campoId === campoId)) {
    const movs = S.movimenti.filter(m => m.caricoId === k.id), scritti = [];
    ids.forEach((cid, i) => {
      const kid = i === primo ? k.id : uid();
      const q = diviso(k, ['lordo', 'tara', 'netto'], pesi, i);
      if (N(k.lordo) && N(k.netto) && Math.abs(N(k.lordo) - N(k.tara) - N(k.netto)) < 1e-6) q.lordo = Math.round((q.netto + N(q.tara)) * 1e6) / 1e6;   // lordo − tara = netto anche nelle parti
      scritti.push(scrivi('carichi', kid, Object.assign({}, k, { campoId: cid }, q)));
      movs.forEach(m => scritti.push(scrivi('movimenti', i === primo ? m.id : uid(), Object.assign({}, m, { caricoId: kid }, diviso(m, ['quantita'], pesi, i), m.note ? { note: notaPezzo(m.note, c.nome, pezzi[i].nome.trim()) } : {}))));
    });
    famiglie.push({ col: 'carichi', prima: [['carichi', k.id, senzaId(k)], ...movs.map(m => ['movimenti', m.id, senzaId(m)])], scritti });
  }
  // analisi del suolo: valgono per tutto il terreno, quindi ogni pezzo ne ha una copia (il file allegato resta nell'originale)
  for (const a of S.suolo.filter(x => x.campoId === campoId)) {
    const scritti = ids.map((cid, i) => { if (i === primo) return ['suolo', a.id, impronta(senzaId(a))]; const d = Object.assign({}, a, { campoId: cid }); delete d.allegati; return scrivi('suolo', uid(), d); });
    famiglie.push({ col: 'suolo', prima: [['suolo', a.id, senzaId(a)]], scritti });
  }
  // note: quelle con una posizione vanno nel pezzo dove sono, le altre restano al pezzo più grande
  for (const n of S.note.filter(x => x.campoId === campoId && N(x.lat) && N(x.lon))) {
    const i = pezzi.findIndex(p => p.geom && pointInGeom([+n.lon, +n.lat], p.geom)); if (i < 0 || i === primo) continue;
    famiglie.push({ col: 'note', prima: [['note', n.id, senzaId(n)]], scritti: [scrivi('note', n.id, Object.assign({}, n, { campoId: ids[i] }))] });
  }
  righe.push({ col: 'divisioni', id: divId, data: { ...(c.esempio ? { esempio: c.esempio } : {}), data: oggi, anno: +anno, campoId, nome: c.nome || '', ha: campoHa(c), pezzi: ids, ettari: pesi, nomi: pezzi.map(p => p.nome.trim()), campo: senzaId(c), scritti: campi, famiglie } });
  return { righe, ids, divId };
}

/* ---------- annullamento ---------- */
export const divisioneDi = (S, campo) => (campo && campo.origine && S.divisioni.find(d => d.id === campo.origine.div && !d.annullata)) || null;
// attività e movimenti collegati a un record: opId, gasOp o caricoId
const legato = (m, col, ids) => (col === 'carichi' ? ids.has(m.caricoId) : ids.has(m.opId) || ids.has(m.gasOp));
// una registrazione fatta su un pezzo passa al campo intero: valgono gli ettari del pezzo, non tutto il campo
function alCampo(r, col, campoId, ha) {
  const d = Object.assign(senzaId(r), { campoId });
  if (col === 'operazioni') {
    if (!N(d.haTrattati) && ha) d.haTrattati = ha;
    const q = x => (x && N(x.dose) && !N(x.quantita) && x.prodottoId && ha ? Object.assign({}, x, { quantita: Math.round(N(x.dose) * N(d.haTrattati) * 100) / 100 }) : x);
    Object.assign(d, q(d)); if (Array.isArray(d.altriProdotti)) d.altriProdotti = d.altriProdotti.map(q);
  }
  return d;
}
// collegamenti riservati (documenti dell'archivio, valutazioni dei terreni) fatti su un pezzo che non c'è più
function collegamenti(S, via, campoId) {
  const out = [];
  for (const r of S.econfig) {
    if (via.has(r.campoId)) { out.push({ col: 'econfig', id: r.id, data: Object.assign(senzaId(r), { campoId }) }); continue; }
    if (!(r.link || []).some(l => l.col === 'campi' && via.has(l.id))) continue;
    const l = r.link.map(x => (x.col === 'campi' && via.has(x.id) ? Object.assign({}, x, { id: campoId }) : x));
    out.push({ col: 'econfig', id: r.id, data: Object.assign(senzaId(r), { link: l.filter((x, i) => l.findIndex(y => y.col === x.col && y.id === x.id) === i) }) });
  }
  return out;
}
// caselle del campo che la divisione ha cambiato: annullando tornano com'erano; le altre restano come sono adesso
const DEL_CAMPO = ['nome', 'superficie', 'geom', 'particelle', 'catasto', 'colture', 'coltura', 'varieta', 'origine', 'xfarmId'];
/** Cosa succede annullando: { errore } oppure { righe, tornate, spostate, avvisi: [testi] } */
export function annulla(S, divId, oggi) {
  const v = S.divisioni.find(x => x.id === divId && !x.annullata); if (!v) return { errore: 'Non trovo più i dati di questa divisione.' };
  // un pezzo diviso ancora porta il segno dell'ultima divisione (il più grande tiene lo stesso id, quindi l'id da solo non basta)
  const dopo = v.pezzi.map(id => S.campi.find(c => c.id === id)).map(c => c && c.origine && c.origine.div !== divId && S.divisioni.find(x => x.id === c.origine.div && !x.annullata)).find(Boolean);
  if (dopo) return { errore: `«${dopo.nome}» è stato diviso ancora dopo: annulla prima quella divisione.` };
  const pezzi = v.pezzi.map(id => S.campi.find(c => c.id === id)).filter(Boolean), mio = S.campi.find(c => c.id === v.campoId), miei = new Set(v.pezzi);
  const rec = (col, id) => S[col].find(x => x.id === id), righe = [], avvisi = [], visti = new Set(); let tornate = 0, spostate = 0;
  const togli = (col, id) => righe.push({ col, id, via: true });

  // il campo: confine, superficie, nome e colture di prima; le colture scritte dopo restano se sono uguali su tutti i pezzi
  const campo = Object.assign({}, mio ? senzaId(mio) : v.campo); DEL_CAMPO.forEach(k => { if (v.campo[k] === undefined) delete campo[k]; else campo[k] = v.campo[k]; });
  const prima = new Map((v.campo.colture || []).map(x => [+x.anno, x])), anni = [...new Set(pezzi.flatMap(c => (c.colture || []).map(x => +x.anno)))].sort();
  let colture = (v.campo.colture || []).slice(); const perse = [];
  anni.forEach(a => {
    const nn = pezzi.map(c => (c.colture || []).find(x => +x.anno === a)), p = prima.get(a);
    if (nn.every(x => x && p && stabile(x) === stabile(p))) return;
    if (nn.every(x => x && stessa(x.coltura, nn[0].coltura)) && (!p || stessa(p.coltura, nn[0].coltura))) { colture = colture.filter(x => +x.anno !== a).concat([nn[0]]); return; }
    const diverse = pezzi.map((c, i) => (nn[i] && !(p && stessa(p.coltura, nn[i].coltura)) ? `${nn[i].coltura} (${c.nome})` : '')).filter(Boolean);
    if (diverse.length) perse.push(`${a}: ${diverse.join(', ')}`);
  });
  // una pluriennale chiusa dalla divisione torna aperta: vale la riga di prima
  colture = colture.map(x => { const p = prima.get(+x.anno); return p && p.pluri && stessa(p.coltura, x.coltura) && finePluri(x) !== finePluri(p) ? p : x; });
  if (colture.length) campo.colture = ordina(colture);
  if (perse.length) avvisi.push('Colture diverse sui pezzi, che si tolgono: ' + perse.join('; ') + '. Il campo riunito torna alla coltura di prima.');
  righe.push({ col: 'campi', id: v.campoId, data: campo });
  v.pezzi.filter(id => id !== v.campoId && rec('campi', id)).forEach(id => togli('campi', id));

  // attività, pesate, analisi e note divise: se nessuno le ha toccate torna l'originale, altrimenti restano le parti
  for (const f of v.famiglie) {
    const integra = f.scritti.every(([col, id, h]) => { const r = rec(col, id); return r && impronta(senzaId(r)) === h; });
    // uno scarico nato dopo per queste attività (gasolio confermato, prodotto aggiunto) conta come una modifica: le parti restano
    const parti = new Set(f.scritti.filter(([c]) => c === f.col).map(([, id]) => id)), noti = new Set(f.scritti.filter(([c]) => c === 'movimenti').map(([, id]) => id));
    const nuovi = (f.col === 'operazioni' || f.col === 'carichi') && S.movimenti.some(m => legato(m, f.col, parti) && !noti.has(m.id));
    if (!integra || nuovi) {
      // analisi del suolo: le copie rimaste uguali si tolgono, restano l'originale e quelle corrette
      if (f.col === 'suolo') f.scritti.forEach(([col, id, h]) => { const r = rec(col, id); if (id !== f.prima[0][1] && r && impronta(senzaId(r)) === h) { togli(col, id); visti.add(col + '/' + id); } });
      continue;
    }
    const orig = new Set(f.prima.map(([col, id]) => col + '/' + id));
    f.prima.forEach(([col, id, data]) => { righe.push({ col, id, data }); visti.add(col + '/' + id); });
    f.scritti.forEach(([col, id]) => { visti.add(col + '/' + id); if (!orig.has(col + '/' + id)) togli(col, id); });
    tornate++;
  }
  const haDi = new Map(pezzi.map(c => [c.id, campoHa(c)]));
  for (const col of ['operazioni', 'carichi', 'suolo', 'note']) for (const r of S[col]) {
    if (!miei.has(r.campoId) || visti.has(col + '/' + r.id)) continue;
    const d = alCampo(r, col, v.campoId, haDi.get(r.campoId) || 0);
    if (stabile(d) !== stabile(senzaId(r))) { righe.push({ col, id: r.id, data: d }); spostate++; }
  }
  const viaC = new Set(v.pezzi.filter(id => id !== v.campoId)); righe.push(...collegamenti(S, viaC, v.campoId));
  if (spostate) avvisi.push(`${spostate === 1 ? 'Una registrazione aggiunta o cambiata' : spostate + ' registrazioni aggiunte o cambiate'} dopo la divisione ${spostate === 1 ? 'passa' : 'passano'} al campo riunito, con gli ettari del pezzo.`);
  // la divisione resta segnata come annullata, senza le copie di prima: serve a ricomparsi()
  righe.push({ col: 'divisioni', id: divId, data: { ...(v.esempio ? { esempio: v.esempio } : {}), data: v.data, annullata: oggi || v.data, campoId: v.campoId, nome: v.nome, ha: v.ha, pezzi: v.pezzi, ettari: v.ettari || v.pezzi.map(id => haDi.get(id) || 0), tolti: righe.filter(r => r.via).map(r => [r.col, r.id]) } });
  return { righe, tornate, spostate, avvisi, nome: v.nome, ha: v.ha };
}

/** Dopo un annullamento: un altro dispositivo, che intanto era senza rete, può aver cambiato un pezzo o una parte, e la
 *  sincronizzazione li rimette (unione.js, 'rimesso' e 'tenuto'): il terreno conterebbe due volte. Le parti tolte si tolgono di
 *  nuovo, quello che è stato registrato sui pezzi passa al campo intero. → righe da scrivere */
export function ricomparsi(S) {
  const ann = S.divisioni.filter(x => x.annullata), righe = [], fatti = new Set(), c = id => S.campi.some(x => x.id === id);
  const metti = r => { const k = r.col + '/' + r.id; if (!fatti.has(k)) { fatti.add(k); righe.push(r); } };
  // campo dove sono finiti i pezzi (anche dopo più annullamenti uno dentro l'altro)
  const tolto = id => ann.find(x => x.campoId !== id && x.pezzi.includes(id)), meta = id => { for (let i = 0; i < 20; i++) { const v = tolto(id); if (!v) break; id = v.campoId; } return id; };
  for (const v of ann) {
    const dove = meta(v.campoId); if (!c(dove)) continue;
    const tolti = new Set((v.tolti || []).map(([col, id]) => col + '/' + id)), di = col => new Set((v.tolti || []).filter(x => x[0] === col).map(x => x[1])), op = di('operazioni'), ca = di('carichi');
    for (const col of ['campi', 'operazioni', 'carichi', 'suolo', 'movimenti']) for (const r of S[col]) if (tolti.has(col + '/' + r.id) || (col === 'movimenti' && (legato(r, 'operazioni', op) || legato(r, 'carichi', ca)))) metti({ col, id: r.id, via: true });
    const via = new Set(v.pezzi.filter(id => id !== v.campoId));
    for (const col of ['operazioni', 'carichi', 'suolo', 'note']) for (const r of S[col]) if (via.has(r.campoId) && !fatti.has(col + '/' + r.id)) metti({ col, id: r.id, data: alCampo(r, col, dove, (v.ettari || [])[v.pezzi.indexOf(r.campoId)] || 0) });
    collegamenti(S, via, dove).forEach(metti);
  }
  return righe;
}
