// Utilità generali: formattazione, date, escape
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Colore delle scritte sopra un colore pieno (#rrggbb): bianco o inchiostro, quello che si legge meglio (1.98.2). */
export const testoSu = hex => {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex || '')); if (!m) return '#fff';
  const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05, bianco = 1.05 / l, scuro = l / 0.0678;   // contrasti; 0.0678 = luminosità di #1C2530 + 0.05
  return bianco >= 4.5 || bianco >= scuro ? '#fff' : '#1C2530';
};
export const N = v => { if (typeof v === 'number') return Number.isFinite(v) ? v + 0 : 0; if (v === null || v === undefined || v === '') return 0; const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : 0; };
export const has = v => v !== null && v !== undefined && v !== '';
// Preparare il formato dei numeri costa molto più che usarlo: uno per ogni numero di decimali, tenuto pronto (le tabelle dei Conti ne scrivono migliaia)
const FORMATI = new Map();
/** Numero in italiano con i decimali da `min` a `max`; `euro` = come valuta. Stesso testo di toLocaleString. */
export function scriviNumero(v, max, min = 0, euro = false) {
  const k = max + '|' + min + '|' + euro; let f = FORMATI.get(k);
  if (!f) FORMATI.set(k, f = new Intl.NumberFormat('it-IT', Object.assign({ minimumFractionDigits: min, maximumFractionDigits: max }, euro ? { style: 'currency', currency: 'EUR' } : {})));
  return f.format(v);
}
export const nf = (v, d = 1) => scriviNumero(Number(v || 0), d);
export const eur = (v, d = 0) => scriviNumero(Number(v || 0), d, d, true);
export const isoOf = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export const today = () => isoOf(new Date());
export const okD = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const utc = s => { const [y, m, d] = String(s || '').split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const addDays = (s, n) => { const t = utc(String(s || '')) + n * 864e5; return isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null; };
export const diff = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export const fd = s => { if (!okD(s)) return '—'; const [y, m, d] = s.split('-'); return d + '/' + m + '/' + y.slice(2); };
// Attività su più giorni (1.48.0): `dataFine` facoltativa; fineDi = ultimo giorno, fdPeriodo = "12/10–15/10/26"
export const fineDi = o => o && okD(o.dataFine) && o.dataFine > o.data ? o.dataFine : (o ? o.data : null);
export const fdPeriodo = o => { const f = fineDi(o); if (!o || f === o.data) return fd(o && o.data); return (f.slice(0, 4) === o.data.slice(0, 4) ? fd(o.data).slice(0, 5) : fd(o.data)) + '–' + fd(f); };
export const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const GIORNI = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
export const fdLong = s => { if (!okD(s)) return '—'; const [y, m, d] = s.split('-').map(Number); return d + ' ' + MESI[m - 1] + ' ' + y; };
export const fdShort = s => { if (!okD(s)) return '—'; const [, m, d] = s.split('-').map(Number); return d + ' ' + MESI[m - 1]; };
export const weekday = s => GIORNI[new Date(utc(s)).getUTCDay()];
export const yearOf = s => okD(s) ? Number(s.slice(0, 4)) : null;
export const sum = (a, f) => a.reduce((t, x) => t + N(f(x)), 0);
export const byDate = (a, b) => (a.data || '').localeCompare(b.data || '');
export const byName = (a, b) => (a.nome || a.matricola || '').localeCompare(b.nome || b.matricola || '', 'it');
export const eta = s => { if (!okD(s)) return ''; const m = Math.floor(diff(s, today()) / 30.44); return m < 24 ? m + ' mesi' : Math.floor(m / 12) + ' anni'; };
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2));
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const lsGet = (k, d = null) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
export const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
export const plural = (n, s, p) => n + ' ' + (n === 1 ? s : p);

/* ---------- testi: confronti senza accenti, mesi, piccole cose usate in più file (1.98.3, prima copiate in ognuno) ---------- */
const senzaAccenti = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** "Però Sì" → "pero si" */
export const minuscolo = s => senzaAccenti(s).toLowerCase();
/** "Però Sì" → "PERO SI" */
export const maiuscolo = s => senzaAccenti(s).toUpperCase();
/** Solo parole e numeri separati da uno spazio: "Soc. Agr. Però" → "soc agr pero" */
export const soloParole = s => minuscolo(s).replace(/[^a-z0-9]+/g, ' ').trim();
/** Come soloParole, tutto attaccato. */
export const compatto = s => soloParole(s).replace(/ /g, '');
/** Parole maiuscole, anche con cifre e %: "Urea 46%" → ["UREA", "46%"] */
export const paroleMaiuscole = s => maiuscolo(s).split(/[^A-Z0-9%]+/).filter(Boolean);
export const soloCifre = s => String(s || '').replace(/\D/g, '');
/** Numero di registrazione senza zeri davanti ("" se manca). */
export const numeroReg = s => { const d = soloCifre(s); return d ? d.replace(/^0+/, '') || '0' : ''; };
export const MESI_MIN = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
export const MESI_NOMI = MESI_MIN.map(m => m[0].toUpperCase() + m.slice(1));
export const MESI_ABBR = MESI.map(m => m[0].toUpperCase() + m.slice(1));
/** "2026-01" → "2025-12" */
export const mesePrima = m => { const [y, k] = m.split('-').map(Number); return k === 1 ? `${y - 1}-12` : `${y}-${String(k - 1).padStart(2, '0')}`; };
/** "2026-12-22" → "22/12/2026" */
export const dataIntera = d => String(d || '').split('-').reverse().join('/');
/** "2026-12-22T10:54…" → "22/12/26 alle 11:54" */
export const dataOra = iso => { const d = new Date(iso); return isNaN(d) ? '' : fd(iso.slice(0, 10)) + ' alle ' + d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }); };
/** Numero con sempre due decimali ("1.234,50"). */
export const due = v => scriviNumero(v, 2, 2);
/** Come due, con €; "—" se manca. */
export const euroDue = v => (v == null ? '—' : due(Number(v)) + ' €');
/** Impronta breve di un testo (FNV-1a), per gli id: non cambiarla, gli id già salvati ne dipendono. */
export const hash = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
export const copia = c => JSON.parse(JSON.stringify(c));
export const senzaId = r => { const { id, ...d } = r || {}; return d; };
export const base64 = b => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
/** Risposta di IndexedDB come promessa. */
export const attendi = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
export const valoreDi = id => (document.getElementById(id) || {}).value || '';
export const ordineNumeri = new Intl.Collator('it', { numeric: true });
