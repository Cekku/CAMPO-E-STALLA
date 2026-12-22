// Ridisegno della pagina senza perdere quello che si sta scrivendo (1.98.2).
// Prima la sincronizzazione ridisegnava tutta la pagina ogni 90 secondi, anche senza niente di nuovo: il testo scritto nelle
// caselle della pagina (La mia azienda, Regole delle categorie…) spariva e i riquadri aperti si richiudevano.
// I fogli (openSheet) non c'entrano: stanno fuori da #view.

/** Quello che della sincronizzazione cambia davvero le pagine. Stato, modifiche in attesa e ora dell'ultimo giro no:
 *  si aggiornano da soli nella barra in alto, nel menu e nel riquadro di La mia azienda. */
export const firmaSync = s => JSON.stringify([s.mode, s.user && [s.user.id, s.user.email], s.farm, s.perm, s.members, s.found, s.locali, s.error || '', s.conflitti || 0, s.scartate || 0]);

const scritti = new WeakSet();   // caselle in cui chi usa l'app ha scritto e che nessuno ha ancora salvato
const TESTO = /^(INPUT|TEXTAREA|SELECT)$/;
const FUORI = new Set(['file', 'hidden', 'radio', 'checkbox', 'button', 'submit']);
/** Valore con cui la casella è stata disegnata. */
export const dibase = el => {
  if (el.tagName !== 'SELECT') return el.defaultValue;
  const o = [...el.options]; return (o.find(x => x.defaultSelected) || o[0] || { value: '' }).value;
};
// Filtri e ricerche si ridisegnano da soli a ogni lettera, con il valore già dentro: non sono testo da proteggere
const seguita = el => !!el && TESTO.test(el.tagName) && !FUORI.has(el.type) && !(el.dataset && (el.dataset.filter || String(el.dataset.act || '').startsWith('ar-')));

/** Da chiamare a ogni `input` dentro la pagina. */
export function segna(el) { if (seguita(el)) scritti.add(el); }
/** Casella salvata (le caselle con data-act si salvano da sole al `change`). */
export function salvata(el) { scritti.delete(el); }
/** C'è dentro qualcosa di scritto e non salvato? */
export const daSalvare = el => !!el && scritti.has(el) && el.value !== dibase(el);
/** Modulo inviato o pulsante della pagina premuto: quello che c'è scritto lo prende lui, al ridisegno non si rimette.
 *  Restituisce che cosa ha tolto: se l'azione non ridisegna (non riuscita, o non c'entrava) si riprotegge con `ricorda`. */
export function dimentica(root) {
  const tolte = [...root.querySelectorAll('input, textarea, select')].filter(daSalvare), righe = [...root.querySelectorAll('[data-modificata]')];
  tolte.forEach(el => scritti.delete(el)); righe.forEach(r => { delete r.dataset.modificata; });
  return { tolte, righe };
}
export function ricorda({ tolte, righe }) {
  tolte.forEach(el => { if (el.isConnected) scritti.add(el); }); righe.forEach(r => { if (r.isConnected) r.dataset.modificata = '1'; });
}

// Nome di una casella che resta uguale dopo il ridisegno: id, oppure name e data-* più il contenuto salvato della sua riga
// (la posizione da sola non basta: con una riga in più il testo finirebbe sulla riga accanto, per esempio su un altro nome).
// Righe davvero uguali: vale la posizione, ma solo se sono ancora tante quante prima
function rigaDi(el, viste) {
  const tr = el.closest('tr, li, [data-riga]'); if (!tr) return '';
  if (!viste.has(tr)) {
    const n = tr.cells && tr.cells[0] ? tr.cells[0].textContent.trim() : '', testo = tr.textContent.trim();
    viste.set(tr, (/^\d+$/.test(n) ? testo.slice(n.length) : testo) + '|' + [...tr.querySelectorAll('input, textarea, select')].map(x => x.type === 'checkbox' || x.type === 'radio' ? '' : dibase(x)).join('|'));
  }
  return viste.get(tr);
}
function nomi(root) {
  const conta = new Map(), out = new Map(), viste = new Map();
  for (const el of root.querySelectorAll('input, textarea, select')) {
    const k = el.id ? '#' + el.id : [el.tagName, el.name || '', ...Object.entries(el.dataset || {}).map(([a, b]) => a + '=' + b)].join('|');
    const kr = el.id ? k : k + '|' + rigaDi(el, viste), n = conta.get(kr) || 0; conta.set(kr, n + 1); out.set(kr + '~' + n, el);
  }
  out.quante = k => conta.get(k.slice(0, k.lastIndexOf('~'))) || 0;
  return out;
}
const titolo = d => { const s = d.querySelector('summary'); return s ? s.textContent.trim().replace(/\d+/g, '#') : ''; };

/** Prima del ridisegno: caselle scritte e non salvate, casella con il cursore, riquadri aperti. */
export function prendi(root, attivo) {
  const f = { caselle: [], cursore: null, aperti: [] };
  const tutte = [...root.querySelectorAll('input, textarea, select')], n = tutte.includes(attivo) || tutte.some(daSalvare) ? nomi(root) : new Map();
  for (const [k, el] of n) {
    if (daSalvare(el)) f.caselle.push([k, dibase(el), el.value, n.quante(k)]);
    if (el === attivo) { let da = null, a = null; try { da = el.selectionStart; a = el.selectionEnd; } catch (e) { } f.cursore = [k, da, a]; }
  }
  if (!f.cursore && attivo && attivo.id && root.contains(attivo)) f.cursore = ['', null, null, attivo.id];   // pulsante con id
  root.querySelectorAll('details').forEach((d, i) => { if (d.open) f.aperti.push([i, titolo(d)]); });
  return f;
}
/** Dopo il ridisegno della stessa pagina: rimette quello che c'era. Una casella il cui valore salvato nel frattempo è cambiato
 *  (l'ha cambiato un altro dispositivo, o la riga è un'altra) resta con il valore nuovo. */
export function rimetti(root, f) {
  const n = f.caselle.length || f.cursore ? nomi(root) : new Map();
  for (const [k, base, valore, quante] of f.caselle) { const el = n.get(k); if (el && dibase(el) === base && n.quante(k) === quante) { el.value = valore; scritti.add(el); } }
  if (f.aperti.length) { const dd = root.querySelectorAll('details'); for (const [i, t] of f.aperti) if (dd[i] && titolo(dd[i]) === t) dd[i].open = true; }
  if (f.cursore) {
    const [k, da, a, id] = f.cursore, el = id ? root.querySelector('#' + CSS.escape(id)) : n.get(k);
    if (el) { el.focus({ preventScroll: true }); if (da != null) try { el.setSelectionRange(da, a); } catch (e) { } }
  }
}
