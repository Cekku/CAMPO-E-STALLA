// Avviso di calo del vigore (1.97.0, chiesto da Marco il 19/12/2026): le regole, senza rete e senza DOM. Scarichi e giri in auto-vigore.js.
// Regola di fondo: meglio un avviso in meno che uno falso. Il calo deve essere brusco (fra due immagini vicine), confermato da una seconda data,
// non spiegato da un lavoro registrato, fuori dal periodo in cui la coltura matura da sola e più forte di quello dei campi con la stessa coltura.
import { S } from './state.js';
import { okD, addDays, diff, fineDi } from './util.js';
import { colturaAlla } from './domain.js';
import { indice, riassunto } from './ndvi.js';
import { interni, haPunti, macchie, neve, metriPunto } from './zone.js';

export const SOGLIE = {
  verde: .45,        // vigore minimo di partenza: sotto non c'è una coltura da controllare
  calo: .15,         // quanto deve mancare nell'ultima data (media del campo)
  caloZona: .2,      // lo stesso, sul quinto più debole del campo
  salto: .12,        // già nella prima data bassa deve mancare almeno questo: un calo lento è la coltura che matura
  quota: .2,         // almeno un quinto del vigore di partenza
  buco: 25,          // giorni al massimo fra l'ultima data buona e la prima bassa
  finestra: 50,      // giorni al massimo fra l'ultima data buona e l'ultima bassa
  piu: .1,           // quanto deve scendere più dei campi con la stessa coltura
  conferma: 3,       // giorni almeno fra la prima e l'ultima data bassa: una velatura può durare due giorni di fila
  foraggio: 15,      // medica e prati: dopo uno sfalcio non scritto ricrescono, si aspettano questi giorni
  punto: .15,        // un punto del campo è sceso se ha perso questo
  zonaMin: .15,      // quota minima del campo, e sotto gli ettari `zonaHa` non si avvisa
  zonaHa: .15,
  tutto: .7,         // da questa quota si dice «tutto il campo»
  giorni: 30,        // giorni in cui un avviso resta, e in cui non se ne fa un altro sullo stesso campo
};
const FORAGGIO = /medica|prato|trifogli|loiessa|loietto|erba|pascol/i;
// Da quando la coltura matura o si raccoglie (mese-giorno, pianura friulana): da lì a fine anno il vigore scende da solo, niente avvisi
const MATURA = [[/colza/i, '04-01'], [/loiessa|loietto|erbai|miscuglio/i, '04-20'], [/orzo/i, '05-05'], [/frumento|grano(?!turco)|triticale|avena|segale|farro/i, '05-15'],
  [/girasole/i, '07-15'], [/pomodor/i, '07-25'], [/mais|granturco/i, '08-10'], [/sorgo/i, '08-20'], [/soia/i, '08-25'], [/barbabietol/i, '09-01'], [/medica|prato|trifogli|pascol/i, '']];
// Colture seminate in primavera: prima della semina il campo può essere verde per la loiessa, una cover crop o le erbe, e il calo non è loro
const PRIMAVERA = /mais|granturco|soia|sorgo|girasole|pomodor|barbabietol/i;
function inizio(c, e, data) {
  if (!PRIMAVERA.test(e.coltura)) return okD(e.semina) && !e.pluri ? e.semina : '';
  if (okD(e.semina)) return e.semina; if (e.secondo === true) return data.slice(0, 4) + '-07-01';
  const s = S.operazioni.filter(o => o.campoId === c.id && o.tipo === 'Semina' && okD(o.data) && o.data.slice(0, 4) === data.slice(0, 4) && o.data <= data).map(o => fineDi(o)).sort().pop();
  return s || data.slice(0, 4) + '-06-01';
}
const RIPOSO = d => { const m = d.slice(5); return m >= '11-15' || m < '03-01'; };
/** Dal 15 novembre a fine febbraio niente controlli: gelo, neve e riposo abbassano il vigore da soli. */
export const inRiposo = RIPOSO;
/** La coltura di quel giorno (riga dell'annata) sta maturando o è in riposo? Sì anche per una coltura che non è in elenco: non si sa quando cala da sola. */
export function matura(e, data) {
  if (RIPOSO(data)) return true; if (!e || !e.coltura) return true;
  const x = MATURA.find(([re]) => re.test(e.coltura)), da = x && x[1]; if (!x) return true; if (!da) return false;
  return data >= (e.secondo === true ? addDays(data.slice(0, 4) + '-' + da, 25) : data.slice(0, 4) + '-' + da);   // un secondo raccolto è seminato dopo e matura dopo
}

/* ---------- valori di una data ---------- */
/** Dai dati di una data a { m: media, b: media del quinto più debole }, solo punti interni; null se il campo è sotto le nuvole, la neve o troppo piccolo. */
export function valoreData(d) {
  if (!d || !d.bande || d.copre < .95 || d.nuvole > .05 || neve(d) > .02) return null;
  const punti = interni(d.g, d.dentro, 10), r = haPunti(d.g, punti.length) >= .2 && indice(d, 'ndvi'); if (!r) return null;
  const v = punti.map(i => r.val[i]).filter(x => !isNaN(x)).sort((a, b) => a - b); if (v.length < punti.length * .9) return null;
  const q = v.slice(0, Math.max(1, Math.round(v.length / 5))), med = a => a.reduce((s, x) => s + x, 0) / a.length; return { m: +med(v).toFixed(3), b: +med(q).toFixed(3) };
}

/* ---------- calo in una serie ---------- */
/** serie: [{ d, m, b }], qualsiasi ordine. Dà { dal, primo, al, v0, v1, zona } o null: dal = ultima data buona, primo e al = prima e ultima data bassa. */
export function caloDi(serie, foraggio = false) {
  const L = [...serie].sort((a, b) => b.d.localeCompare(a.d)), s = SOGLIE;
  for (const [k, soglia] of [['m', s.calo], ['b', s.caloZona]]) for (let i = 2; i < L.length; i++) {
    const basse = L.slice(0, i), v0 = L[i][k], v1 = L[0][k], alta = Math.max(...basse.map(x => x[k])), minima = Math.min(...basse.map(x => x[k]));
    if (diff(L[i].d, L[0].d) > s.finestra) break;
    if (v0 - alta < s.salto) continue;
    if (v0 < s.verde || v0 - v1 < soglia || v0 - v1 < s.quota * v0 || diff(L[i].d, L[i - 1].d) > s.buco) break;
    if (v1 > minima + .06) break;   // sta già ricrescendo
    if (diff(L[i - 1].d, L[0].d) < (foraggio ? s.foraggio : s.conferma)) break;
    return { dal: L[i].d, primo: L[i - 1].d, al: L[0].d, v0, v1, zona: k === 'b' };
  }
  return null;
}

/* ---------- spiegazioni ---------- */
const TIPI = { Raccolta: 10, Sfalcio: 10, 'Lavorazione terreno': 10, Semina: 10, Diserbo: 25 };   // giorni prima dell'ultima data buona in cui il lavoro conta ancora
const PAROLE = /trinci|sovesc|falci|sfalc|erpic|aratur|pascol|disseccant|liquam|letam|digestat/i;
/** Il calo fra due date ha una spiegazione nei dati scritti nell'app? (anche un lavoro pianificato per quei giorni) */
export function spiegato(c, dal, al) {
  const tra = (d, prima) => okD(d) && d <= al && d >= addDays(dal, -prima);
  for (const o of S.operazioni) {
    if (o.campoId !== c.id) continue; const g = TIPI[o.tipo] || (PAROLE.test([o.sottotipo, o.metodoConc].join(' ')) ? 10 : 0);
    if (g && okD(o.data) && o.data <= al && (fineDi(o) || o.data) >= addDays(dal, -g)) return true;
  }
  if ((S.carichi || []).some(x => x.campoId === c.id && tra(x.data, 5))) return true;
  for (const e of c.colture || []) if (e && [e.semina, e.estirpo, e.secondo && e.secondo.semina].some(d => tra(d, 10))) return true;
  const a = colturaAlla(c, dal), b = colturaAlla(c, al); return ((a && a.coltura) || '') !== ((b && b.coltura) || '');
}
const mediana = v => { const a = [...v].sort((x, y) => x - y), n = a.length; return n ? (a[(n - 1) >> 1] + a[n >> 1]) / 2 : 0; };
const vicina = (serie, data) => { let m = null; for (const x of serie) { const g = Math.abs(diff(x.d, data)); if (g <= 6 && (!m || g < m.g)) m = { x, g }; } return m && m.x; };
/**
 * Cali da controllare. serie = Map id del campo → [{ d, m, b }]. Dà [{ campo, coltura, ...caloDi, altri }], prima di guardare i punti del campo.
 */
export function cali(campi, serie) {
  const out = [];
  for (const c of campi) {
    const L = serie.get(c.id); if (!L || L.length < 3) continue;
    const ult = L.reduce((a, x) => (x.d > a ? x.d : a), ''), e = colturaAlla(c, ult); if (!e || matura(e, ult)) continue;
    const k = caloDi(L, FORAGGIO.test(e.coltura)); if (!k || k.dal < inizio(c, e, k.al) || spiegato(c, k.dal, k.al)) continue;
    const ch = k.zona ? 'b' : 'm', altri = [];
    for (const a of campi) {
      if (a.id === c.id || !serie.has(a.id)) continue; const x = colturaAlla(a, k.al); if (!x || x.coltura !== e.coltura || !!x.secondo !== !!e.secondo || spiegato(a, k.dal, k.al)) continue;
      const p = vicina(serie.get(a.id), k.dal), q = vicina(serie.get(a.id), k.al); if (p && q && p.d < q.d) altri.push(p[ch] - q[ch]);
    }
    if (altri.length >= 2 && k.v0 - k.v1 - mediana(altri) < SOGLIE.piu) continue;   // scendono tutti: è la stagione
    out.push(Object.assign({ campo: c, coltura: e.coltura, altri: altri.length }, k));
  }
  return out;
}

/* ---------- dove è sceso ---------- */
const VENTI = ['est', 'nord-est', 'nord', 'nord-ovest', 'ovest', 'sud-ovest', 'sud', 'sud-est'];
/** d0 = data buona, d1 e d2 = le due date basse. Dà { quota, ha, tutto, dove } o null se i punti scesi sono pochi o sparsi. */
export function doveSceso(d0, d1, d2) {
  const a = indice(d0, 'ndvi'), b = indice(d1, 'ndvi'), c = indice(d2, 'ndvi'); if (!a || !b || !c) return null;
  const g = d0.g, punti = interni(g, d0.dentro, 10).filter(i => !isNaN(a.val[i]) && !isNaN(b.val[i]) && !isNaN(c.val[i])); if (!punti.length) return null;
  const grandi = macchie(g, punti, i => a.val[i] - Math.max(b.val[i], c.val[i]) >= SOGLIE.punto).filter(m => haPunti(g, m.length) >= .05).flat();
  const quota = grandi.length / punti.length, ha = haPunti(g, grandi.length); if (quota < SOGLIE.zonaMin || ha < SOGLIE.zonaHa) return null;
  const centro = v => [v.reduce((s, i) => s + i % g.w, 0) / v.length, v.reduce((s, i) => s + (i / g.w | 0), 0) / v.length], [x0, y0] = centro(punti), [x1, y1] = centro(grandi), dx = x1 - x0, dy = y0 - y1;
  const lontano = Math.hypot(dx, dy) * metriPunto(g) > .08 * Math.sqrt(haPunti(g, punti.length) * 1e4);
  return { quota: +quota.toFixed(2), ha: +ha.toFixed(2), tutto: quota >= SOGLIE.tutto, dove: quota < SOGLIE.tutto && lontano ? VENTI[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8] : '' };
}

/* ---------- avviso salvato ---------- */
/** L'avviso salvato si mostra ancora? Sparisce da solo se si registra il lavoro che lo spiega, se il campo si è ripreso o dopo 30 giorni. */
export function avvisoVivo(c, r, oggi) {
  const a = r && r.avviso; if (!c || !a || diff(a.al, oggi) > SOGLIE.giorni || spiegato(c, a.dal, a.al)) return false;
  const k = a.zona ? 'b' : 'm'; return !(r.serie || []).some(x => x.d > a.al && x[k] >= a.v0 - .08);
}
