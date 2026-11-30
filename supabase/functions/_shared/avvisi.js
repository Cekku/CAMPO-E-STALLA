// Campo e Stalla — avvisi sul telefono (passo 10 del piano 10/10, chiesto da Marco il 30/11/2026).
// JavaScript puro senza import: lo usano l'app (js/avvisi.js, servito da GitHub Pages) e la funzione Supabase "avvisi" (Deno).
//
// L'app calcola la "coda" dei prossimi avvisi con le stesse funzioni dell'agenda e la salva come record:
//   config/avvisi-coda  → carenze, mezzi, magazzino (dati che vedono già tutti i membri)
//   econfig/avvisi-coda → fatture da pagare (raccolta riservata al titolare dalle regole RLS)
// Ogni voce: { k: chiave stabile, t: tipo, d: primo giorno in cui mandarla, fino: ultimo giorno utile, tx: testo, quando?: data a cui si
// riferisce (il testo relativo "fra 7 giorni" lo scrive la funzione il giorno dell'invio), go: pagina da aprire, scaduta?: solo fatture }.
// La funzione, ogni mattina, prende le voci di oggi dei tipi scelti, toglie quelle già mandate e fa UNA notifica per telefono.

export const TIPI = {
  carenza: { nome: 'Fine della carenza dei trattamenti', breve: 'Campagna' },
  mezzi: { nome: 'Scadenze dei mezzi', breve: 'Mezzi' },
  magazzino: { nome: 'Magazzino che sta per finire', breve: 'Magazzino' },
  fatture: { nome: 'Fatture da pagare', breve: 'Conti' },
};
// cosa può ricevere ogni ruolo: i Conti solo il titolare (lo controlla la funzione, non il telefono)
export const PERMESSI = { titolare: ['carenza', 'mezzi', 'magazzino', 'fatture'], membro: ['carenza', 'mezzi', 'magazzino'], lettore: ['carenza', 'mezzi', 'magazzino'] };
export const tipiDi = ruolo => PERMESSI[ruolo] || [];
export const sceltePredefinite = ruolo => { const o = { dettagli: false }; for (const t of tipiDi(ruolo)) o[t] = true; return o; };
// una voce già mandata non si rimanda per 30 giorni (le chiavi dei mezzi e delle fatture contengono la data: non tornano mai)
export const GIORNI_RIPETI = 30;
export const VOCI_MAX = 400;

const utc = s => Date.parse(s + 'T00:00:00Z');
export const piuGiorni = (s, n) => new Date(utc(s) + n * 864e5).toISOString().slice(0, 10);
export const fraGiorni = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
const gm = s => Number(s.slice(8, 10)) + '/' + Number(s.slice(5, 7));
export const giornoSettimana = s => new Date(utc(s)).getUTCDay(); // 0 = domenica, 1 = lunedì

/** "oggi", "domani", "fra 5 giorni (12/12)", "scaduta dal 3/12" */
export function relativo(q, oggi) {
  const n = fraGiorni(oggi, q);
  return n === 0 ? 'oggi' : n === 1 ? 'domani' : n > 1 ? 'fra ' + n + ' giorni (' + gm(q) + ')' : 'scaduta dal ' + gm(q);
}

/**
 * Voci di una scadenza a date fisse: una per ogni anticipo (es. [30, 7, 0] giorni prima) dal giorno del calcolo in poi.
 * L'anticipo più vicino già passato si manda subito (chi attiva gli avvisi a 20 giorni dalla revisione lo sa oggi, non a 7 giorni).
 * Scaduta: una voce sola da oggi, valida 30 giorni.
 */
export function vociScadenza(base, quando, anticipi, T, extra) {
  if (!quando || !/^\d{4}-\d{2}-\d{2}$/.test(quando)) return [];
  const out = [];
  if (quando < T) return [Object.assign({ k: base + ':' + quando + ':scaduta', d: T, fino: piuGiorni(T, 30), quando }, extra)];
  const giorni = [...new Set(anticipi)].sort((a, b) => b - a).map(a => ({ a, d: piuGiorni(quando, -a) }));
  const passati = giorni.filter(x => x.d < T), futuri = giorni.filter(x => x.d >= T);
  if (passati.length) { const x = passati[passati.length - 1]; out.push(Object.assign({ k: base + ':' + quando + ':' + x.a, d: T, fino: quando, quando }, extra)); }
  futuri.forEach(x => out.push(Object.assign({ k: base + ':' + quando + ':' + x.a, d: x.d, fino: quando, quando }, extra)));
  return out;
}

/** Voci da mandare oggi a un utente. coda = { tutti: [...], conti: [...] }; inviati = Set delle chiavi mandate negli ultimi 30 giorni. */
export function daMandare({ coda, ruolo, scelte, oggi, inviati }) {
  const ammessi = tipiDi(ruolo).filter(t => !scelte || scelte[t] !== false);
  const voci = [...((coda && coda.tutti) || []), ...(ruolo === 'titolare' ? ((coda && coda.conti) || []) : [])];
  const lunedi = giornoSettimana(oggi) === 1;
  const out = [], viste = new Set();
  for (const v of voci) {
    if (!v || !ammessi.includes(v.t) || viste.has(v.k)) continue;
    if (!(v.d <= oggi && oggi <= v.fino)) continue;
    if (v.scaduta && !lunedi) continue;               // fatture scadute: solo nel riepilogo del lunedì
    const k = v.scaduta ? 'ft:scadute:' + oggi : v.k;
    if (inviati && inviati.has(k)) continue;
    viste.add(v.k); out.push(v);
  }
  return out;
}

const riga = (v, oggi) => v.quando && v.t !== 'carenza' ? v.tx + ': ' + relativo(v.quando, oggi) : v.tx;
const VAI_FATTURE = { tab: 'conti', sub: 'fatture', f: 'cf_stato', v: 'nonpagate' };

/**
 * Una sola notifica con le voci di oggi. Le fatture, senza "dettagli", diventano una riga generica (niente fornitori né importi sullo
 * schermo bloccato). Restituisce { titolo, testo, go, tag, chiavi } — chiavi = da segnare come mandate.
 */
export function componi(voci, { oggi, dettagli = false } = {}) {
  if (!voci.length) return null;
  const chiavi = voci.map(v => v.scaduta ? 'ft:scadute:' + oggi : v.k).filter((k, i, a) => a.indexOf(k) === i);
  let righe = [], gos = [];
  const fatt = voci.filter(v => v.t === 'fatture'), altre = voci.filter(v => v.t !== 'fatture');
  altre.forEach(v => { righe.push(riga(v, oggi)); gos.push(v.go); });
  if (fatt.length) {
    if (dettagli) fatt.forEach(v => { righe.push(riga(v, oggi)); gos.push(VAI_FATTURE); });
    else {
      const sc = fatt.filter(v => v.scaduta).length, pr = fatt.length - sc;
      if (pr) righe.push(pr === 1 ? 'Una fattura da pagare in scadenza' : pr + ' fatture da pagare in scadenza');
      if (sc) righe.push(sc === 1 ? 'Una fattura scaduta da pagare' : sc + ' fatture scadute da pagare');
      gos.push(VAI_FATTURE);
    }
  }
  const tag = 'ces-' + oggi;
  if (righe.length === 1) {
    const v = voci[0], tipo = TIPI[v.t] ? TIPI[v.t].breve : 'Campo e Stalla';
    return { titolo: tipo, testo: righe[0], go: gos[0] || { tab: 'oggi' }, tag, chiavi };
  }
  const MAX = 6, vis = righe.slice(0, MAX), resto = righe.length - vis.length;
  return {
    titolo: 'Campo e Stalla: ' + righe.length + ' cose per oggi',
    testo: vis.map(r => '• ' + r).join('\n') + (resto > 0 ? '\n…e altre ' + resto : ''),
    go: { tab: 'oggi' }, tag, chiavi,
  };
}
