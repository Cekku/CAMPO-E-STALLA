// Tabelle che stanno nello schermo senza scorrere di lato (1.99.1, chiesto da Marco il 22/12/2026).
// Vale per ogni .tablewrap / .ch-tab, anche nelle finestre, e solo se la tabella è più larga del suo riquadro:
//   1. si stringe: intestazioni e testi a capo, meno margini (.tw-stretta), intestazione ferma in alto;
//   2. sul computer, se non basta, le colonne meno importanti si chiudono: la freccia sulla riga le apre sotto;
//   3. sul telefono ogni riga diventa una scheda con i dati principali (.tw-schede), la freccia apre gli altri.
// "Mostra tutte le colonne" / "Vedi come tabella" tornano alla tabella intera, che scorre (.tw-largo, prima colonna ferma).
// Non cambia il testo delle celle (ridisegno.js riconosce le righe dal testo) e non tocca esportazioni e stampa.
import { ic } from './icons.js';

const STRETTO = 560;      // riquadro più stretto di così: schede
const MAX_SCHEDA = 6;     // dati in vista in ogni scheda, oltre al titolo
const MESE = /^(20\d\d|(gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic)[a-z]*\.?)( ?'?\d{2,4})?$/i;
// Chi dà il nome alla riga (titolo della scheda), in ordine
const TITOLI = [/^controparte$/, /^dipendente( o .*)?$/, /^appezzamento$/, /^campo$/, /^descrizione$/, /^prodotto( .*)?$/, /^fornitore( e riga| o cliente)?$/, /^cliente$/, /^fattura e nome/, /^bene$/, /^vacca$/, /^indice$/, /^parametro$/, /^a chi/];
// Colonne che si chiudono per prime, in ordine
const SECONDARIE = [/^doc\.?$/, /^matr/, /^in banca$/, /^righe$/, /^copie$/, /^inserito da$/, /^sconto$/, /^codice$/, /^u\.?m\.?$/, /^unità$/, /^n\. reg/, /^ddt$/, /^% iva$/, /^min$/, /^max$/, /^volte$/, /^cedolini$/, /^mansione$/, /^qualifica$/, /^targa$/, /^trasportatore$/, /^fonte$/, /^di cui/, /^… di cui/, /^scorta minima$/, /^differenza inventario$/, /^p₂o₅/, /^k₂o/, /^tara/, /^lordo kg$/, /^iva$/, /^n\. fatture$/, /^file$/, /^tfr/, /^giorni$/, /^scadenza$/, /^permesso/, /^termine/, /^prezzo netto$/, /^bbch/, /^operatore$/, /^peso/];
// Da chiudere solo se non c'è altro
const IMPORTANTI = /^(data|descrizione|importo|totale|netto|netto dovuto|stato|esito|margine|pagato|differenza|giacenza.*|quantità.*|categoria|mese|anno|tipo)$/;
const pulito = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Colonna che dà il nome alla riga. cols: [{ h, vuota, comandi, periodo }] */
export function colonnaTitolo(cols) {
  for (const re of TITOLI) { const i = cols.findIndex(c => !c.nascosta && !c.vuota && !c.comandi && re.test(pulito(c.h))); if (i >= 0) return i; }
  return Math.max(0, cols.findIndex(c => pulito(c.h) && !c.vuota && !c.nascosta));
}
/** Colonne che si possono chiudere, dalla meno importante. Mai il titolo né quelle con caselle o pulsanti senza nome. */
export function ordineChiusura(cols, titolo = colonnaTitolo(cols)) {
  const peso = (c, i) => {
    if (c.vuota) return -1;
    const h = pulito(c.h), s = SECONDARIE.findIndex(re => re.test(h)); if (s >= 0) return s;
    return (IMPORTANTI.test(h) ? 2000 : c.periodo ? 1500 : 1000) - i;   // a parità, prima quelle a destra
  };
  return cols.map((c, i) => ({ i, c })).filter(({ i, c }) => i !== titolo && !c.comandi && !c.nascosta && (c.vuota || pulito(c.h))).map(x => ({ i: x.i, p: peso(x.c, x.i) })).sort((a, b) => a.p - b.p).map(x => x.i);
}
/** Colonna di ogni cella, contando celle unite (rowspan, colspan). righe: [[{ r, c }]] → [[colonna]] */
export function griglia(righe) {
  const occ = [];
  return righe.map((celle, y) => {
    let x = 0; const out = []; occ[y] = occ[y] || [];
    for (const { r = 1, c = 1 } of celle) {
      while (occ[y][x]) x++;
      out.push(x);
      for (let dy = 0; dy < r && y + dy < righe.length; dy++) { occ[y + dy] = occ[y + dy] || []; for (let dx = 0; dx < c; dx++) occ[y + dy][x + dx] = 1; }
      x += c;
    }
    return out;
  });
}

const stato = new WeakMap();   // riquadro → { w, t, n, chiuse }
const CHIAVE = 'ces.tabelle';
const intere = () => { try { return new Set(JSON.parse(localStorage.getItem(CHIAVE) || '[]')); } catch (e) { return new Set(); } };
const larga = w => w.scrollWidth > w.clientWidth + 2;
const nomeCol = th => (th.textContent || '').replace(/\s+/g, ' ').trim();

function leggi(t) {
  const testa = t.tHead && t.tHead.rows[t.tHead.rows.length - 1]; if (!testa || [...testa.cells].some(c => c.colSpan > 1 || c.rowSpan > 1)) return null;
  const cols = [...testa.cells].map(th => ({ th, h: nomeCol(th), celle: [], vuota: true, comandi: false, lungo: 0, nascosta: getComputedStyle(th).display === 'none' }));   // nascosta: tolta dalla pagina (Proprietari), non da noi
  const righe = [];
  for (const b of [...t.tBodies, ...(t.tFoot ? [t.tFoot] : [])]) {
    const trs = [...b.rows], g = griglia(trs.map(tr => [...tr.cells].map(c => ({ r: c.rowSpan, c: c.colSpan }))));
    trs.forEach((tr, y) => {
      const unica = tr.cells.length === 1 && tr.cells[0].colSpan > 1 && b !== t.tFoot; righe.push({ tr, unica, celle: [] });
      [...tr.cells].forEach((td, k) => {
        const c = cols[g[y][k]]; if (!c) return;
        righe[righe.length - 1].celle.push({ td, i: g[y][k] });
        if (unica || td.colSpan > 1) return;
        c.celle.push(td);
        const testo = td.textContent.trim(), controllo = td.querySelector('input, select, textarea');
        if (controllo || (!c.h && td.querySelector('button, a'))) c.comandi = true;
        if (b !== t.tFoot && ((testo && testo !== '–' && testo !== '—') || controllo || td.querySelector('button, a, svg'))) c.vuota = false;
        if (td.classList.contains('t') || td.classList.contains('h') || !/^[-+\d]/.test(testo)) c.lungo = Math.max(c.lungo, testo.length);
      });
    });
  }
  if (!righe.length) return null;
  const niente = !cols.some(c => c.celle.length);   // solo "Nessun dato": le colonne non sono da chiudere
  cols.forEach(c => { c.periodo = MESE.test(c.h); if (niente) c.vuota = false; });
  righe.forEach(r => { if (!r.unica) r.celle.forEach(c => { if (cols[c.i].nascosta) c.td.classList.add('tw-via'); }); });
  return { cols, righe, unite: righe.some(r => r.celle.some(x => x.td.rowSpan > 1)) };
}

function pulisci(w, t) {
  w.classList.remove('tw-stretta', 'tw-fitta', 'tw-schede', 'tw-largo', 'tw-ferma', 'tw-periodi');
  w.querySelectorAll('.tw-det').forEach(tr => chiudi(tr.previousElementSibling, tr));
  w.querySelectorAll('.tw-piu, .tw-bar').forEach(x => x.remove());
  if (t) t.querySelectorAll('[data-cs]').forEach(td => { td.colSpan = +td.dataset.cs; delete td.dataset.cs; });
  if (t) t.querySelectorAll('.tw-no, .tw-lungo, .tw-corto, .tw-tit, .tw-vuota, .tw-via, .tw-posto, .tw-aperta').forEach(x => x.classList.remove('tw-no', 'tw-lungo', 'tw-corto', 'tw-tit', 'tw-vuota', 'tw-via', 'tw-posto', 'tw-aperta'));
}

function barra(w, t, chiuse, cols, schede, intera) {
  const nomi = chiuse.filter(i => !cols[i].vuota).map(i => cols[i].h), vuote = chiuse.filter(i => cols[i].vuota && cols[i].h).map(i => cols[i].h), ordinabili = schede ? [...t.tHead.querySelectorAll('.th-s')] : [];
  if (!schede && !nomi.length && !vuote.length && !intera) return;
  const b = document.createElement('div'); b.className = 'tw-bar';
  if (ordinabili.length) {
    const l = document.createElement('label'), s = document.createElement('select'); l.append('Ordina per ', s);
    s.setAttribute('aria-label', 'Ordina per'); s.add(new Option('ordine normale', ''));
    ordinabili.forEach((x, i) => { const on = x.classList.contains('on'); s.add(new Option(nomeCol(x) + (on ? (x.querySelector('.srt.asc') ? ' ↑' : ' ↓') : ''), String(i), on, on)); });
    s.addEventListener('input', e => e.stopPropagation());
    s.addEventListener('change', e => { e.stopPropagation(); if (s.value !== '') ordinabili[+s.value].click(); });
    b.append(l);
    const on = ordinabili.find(x => x.classList.contains('on'));
    if (on) { const g = document.createElement('button'); g.type = 'button'; g.className = 'tw-link'; g.textContent = 'Inverti'; g.addEventListener('click', e => { e.stopPropagation(); on.click(); }); b.append(g); }
  }
  const testo = [!schede && nomi.length ? 'Con la freccia sulla riga: ' + nomi.join(', ') + '.' : '', vuote.length ? 'Colonne vuote: ' + vuote.join(', ') + '.' : ''].filter(Boolean).join(' ');
  const k = document.createElement('button'); k.type = 'button'; k.className = 'tw-link tw-tutte';
  k.textContent = intera ? (w.clientWidth < STRETTO ? 'Vedi a schede' : 'Mostra solo le colonne principali') : schede ? 'Vedi come tabella' : 'Mostra tutte le colonne';
  b.append(k);
  if (testo) { const s = document.createElement('span'); s.className = 'tw-nomi'; s.textContent = testo; if (schede) b.append(s); else b.prepend(s); }
  w.prepend(b);
}

function piu(r, titolo, chiuse, schede) {
  if (r.unica) return;
  const nascoste = r.celle.filter(x => chiuse.has(x.i) && !x.td.classList.contains('tw-vuota')); if (!nascoste.length) return;
  const buona = x => x.td.rowSpan === 1 && !chiuse.has(x.i) && !/tw-(vuota|via)/.test(x.td.className), dove = r.celle.find(x => x.i === titolo && buona(x)) || r.celle.find(buona); if (!dove) return;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'tw-piu'; b.setAttribute('aria-expanded', 'false');
  const n = schede ? 'Altri dati della riga' : 'Vedi le altre colonne'; b.setAttribute('aria-label', n); b.title = n; b.innerHTML = ic('chevron-down');
  dove.td.prepend(b);
}

// Riga con le colonne chiuse, sotto alla sua. Se la riga sta in un blocco di celle unite, il blocco si allunga di uno.
function apri(tr, st) {
  const d = tr.ownerDocument.createElement('tr'), td = d.insertCell(), dl = document.createElement('dl'); d.className = 'tw-det';
  const r = st.righe.find(x => x.tr === tr);
  const unite = st.righe.filter(x => x.tr.parentNode === tr.parentNode).flatMap(x => x.celle.filter(c => c.td.rowSpan > 1 && x.tr.rowIndex <= tr.rowIndex && x.tr.rowIndex + c.td.rowSpan > tr.rowIndex));
  for (const i of st.chiuse) {
    const c = (r.celle.find(x => x.i === i) || unite.find(x => x.i === i) || {}).td; if (!c || c.classList.contains('tw-vuota')) continue;
    const v = document.createElement('div'), a = document.createElement('dt'), e = document.createElement('dd');
    a.textContent = st.cols[i].h; e.innerHTML = c.innerHTML; e.querySelectorAll('[id]').forEach(x => x.removeAttribute('id')); v.append(a, e); dl.append(v);
  }
  td.className = 't'; td.colSpan = Math.max(1, st.cols.length - st.chiuse.length - unite.filter(x => !st.chiuse.includes(x.i)).length); td.append(dl);
  unite.forEach(x => { x.td.rowSpan++; }); d._unite = unite; tr.after(d);
}
function chiudi(tr, d) { (d._unite || []).forEach(x => { x.td.rowSpan--; }); d.remove(); }

function adatta(w, st) {
  const t = st.t; pulisci(w, t); st.chiuse = [];
  if (!larga(w)) return;
  const x = leggi(t), stretto = w.clientWidth < STRETTO;
  w.classList.add('tw-stretta');
  const scorre = () => { if (larga(w)) w.classList.add('tw-fitta'); if (larga(w)) w.classList.add('tw-largo'); };   // ultimo tentativo, poi scorre
  if (!x) { scorre(); return; }
  Object.assign(st, x);
  for (const c of x.cols) { if (c.lungo > 26 && !c.comandi) c.celle.forEach(td => td.classList.add('tw-lungo')); c.th.classList.toggle('tw-lungo', c.lungo > 26 && !c.comandi); }
  if (x.cols[0].lungo <= 16) x.cols[0].celle.forEach(td => td.classList.add('tw-corto'));   // mesi e date su una riga
  if (!larga(w) && !x.cols.some(c => c.vuota && c.h && !c.nascosta)) return;
  st.firma = x.cols.map(c => c.periodo ? '#' : c.h).join('|').slice(0, 200);
  if (intere().has(st.firma)) { w.classList.add('tw-largo'); if (!x.unite) w.classList.add('tw-ferma'); barra(w, t, [], x.cols, false, true); return; }
  const titolo = colonnaTitolo(x.cols), ordine = ordineChiusura(x.cols, titolo);
  const larghe = x.righe.flatMap(r => r.celle.filter(c => c.td.colSpan > 1).map(c => ({ td: c.td, da: c.i, a: c.i + c.td.colSpan })));   // totali e titoli di sezione
  const metti = i => {
    if (!stretto && !x.cols[i].vuota) x.cols[titolo].celle.forEach(td => td.classList.add('tw-posto'));   // posto per la freccia, prima di misurare
    st.chiuse.push(i); x.cols[i].th.classList.add('tw-no'); x.righe.forEach(r => r.celle.forEach(c => { if (c.i === i && c.td.colSpan === 1 && !c.td.dataset.cs) c.td.classList.add('tw-no'); }));
    // le celle larghe coprono solo le colonne aperte: sennò resta lo spazio di quelle chiuse
    if (!stretto) for (const c of larghe) if (i >= c.da && i < c.a && c.td.colSpan > 1) { c.td.dataset.cs = c.td.dataset.cs || c.td.colSpan; c.td.colSpan--; }
  };
  x.righe.forEach(r => r.celle.forEach(({ td }) => { if (!td.textContent.trim() && !td.querySelector('input, select, textarea, button, a, svg')) td.classList.add('tw-vuota'); }));
  if (stretto) {
    const periodi = x.cols.filter(c => c.periodo).length; let vis = x.cols.filter((c, i) => i !== titolo && !c.periodo && !c.comandi && !c.nascosta).length;
    for (const i of ordine) { if (x.cols[i].vuota) { metti(i); if (!x.cols[i].periodo) vis--; continue; } if (vis <= MAX_SCHEDA || x.cols[i].periodo) continue; metti(i); vis--; }
    w.classList.add('tw-schede'); if (periodi > 3) w.classList.add('tw-periodi');
    x.righe.forEach(r => { r.celle.forEach(({ td, i }) => { if (td.colSpan === 1) td.dataset.l = x.cols[i].h; }); const piene = r.celle.filter(c => !/tw-(vuota|via|no)/.test(c.td.className)), q = piene.find(c => c.i === titolo) || piene.find(c => c.td.classList.contains('tw-lungo')) || piene[0]; if (q && !r.unica) q.td.classList.add('tw-tit'); });
  } else {
    for (const i of ordine) { if (!x.cols[i].vuota && !larga(w)) break; metti(i); }   // le vuote sempre: lasciano spazio alle altre
    scorre();
  }
  st.chiuse.sort((a, b) => a - b); const chiuse = new Set(st.chiuse);
  if (chiuse.size) x.righe.forEach(r => piu(r, titolo, chiuse, stretto));
  barra(w, t, st.chiuse, x.cols, stretto, false);
  scorre();   // qualcosa che non va a capo, o lo spazio preso dalle frecce
}

const righeDi = t => t.querySelectorAll('tr:not(.tw-det)').length;
let oss = null;
/** Sistema tutte le tabelle della pagina. Si può chiamare spesso: rifà i conti solo se cambia la larghezza o la tabella. */
export function tabelleAdatte(dopo) {
  if (!oss && typeof ResizeObserver !== 'undefined') oss = new ResizeObserver(dopo);   // finestra allargata, menu, scheda che si apre
  for (const w of document.querySelectorAll('.tablewrap, .ch-tab')) {
    const t = w.querySelector('table'); if (!t || !w.clientWidth) continue;   // riquadro chiuso: quando si apre lo dice il ResizeObserver
    let st = stato.get(w); const n = righeDi(t);
    // 24 px: la barra di scorrimento che compare o sparisce non deve far rifare la tabella all'infinito
    if (st && st.t === t && st.n === n && Math.abs(st.w - w.clientWidth) < 24 && (st.giri > 2 || !larga(w) || w.classList.contains('tw-largo'))) continue;
    if (!st) { st = {}; stato.set(w, st); if (oss) oss.observe(w); }
    // stessa tabella ancora larga (caratteri arrivati dopo): si riprova due volte e poi basta, sennò il giro non finisce più
    const uguale = st.t === t && st.n === n && Math.abs(st.w - w.clientWidth) < 24;
    Object.assign(st, { t, n, w: w.clientWidth, giri: uguale ? st.giri + 1 : 0 }); adatta(w, st);
  }
}

// Prima dell'app (capture): la freccia e i pulsanti della barra non devono far partire l'azione della riga
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('.tw-piu, .tw-tutte'); if (!b) return;
  e.stopPropagation(); e.preventDefault();
  const w = b.closest('.tablewrap, .ch-tab'), st = stato.get(w); if (!st) return;
  if (b.classList.contains('tw-tutte')) {
    const s = intere(); if (s.has(st.firma)) s.delete(st.firma); else s.add(st.firma);
    try { localStorage.setItem(CHIAVE, JSON.stringify([...s])); } catch (x) { }
    adatta(w, st); return;
  }
  const tr = b.closest('tr'), aperta = tr.classList.toggle('tw-aperta'); b.setAttribute('aria-expanded', String(aperta));
  if (w.classList.contains('tw-schede')) return;
  if (aperta) apri(tr, st); else if (tr.nextElementSibling && tr.nextElementSibling.classList.contains('tw-det')) chiudi(tr, tr.nextElementSibling);
}, true);
