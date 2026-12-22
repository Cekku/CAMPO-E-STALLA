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
export const N = v => { if (v === null || v === undefined || v === '') return 0; const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : 0; };
export const has = v => v !== null && v !== undefined && v !== '';
export const nf = (v, d = 1) => Number(v || 0).toLocaleString('it-IT', { maximumFractionDigits: d });
export const eur = (v, d = 0) => Number(v || 0).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: d, minimumFractionDigits: d });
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
const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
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
