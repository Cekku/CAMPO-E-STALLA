// Ricerca e comandi rapidi (Ctrl+K o "/")
import { S, UI } from '../state.js';
import { $, esc, nf, fd, minuscolo as norm } from '../util.js';
import { ic } from '../icons.js';
import { campoHa, cropOf } from '../domain.js';
import { openSheet } from '../ui.js';
import { contiVisibili } from '../conti/visibili.js';
import { MENU, permessa } from './menu.js';

const AZIONI = [
  ['att', 'notebook-pen', 'Nuova attività', 'campagna'], ['plan', 'calendar', 'Pianifica attività', 'campagna'], ['campo', 'pentagon', 'Nuovo campo', 'campagna'],
  ['carico', 'download', 'Carico magazzino', 'tutte'], ['nota', 'pencil', 'Nuova nota', 'tutte'], ['man', 'wrench', 'Manutenzione', 'campagna'],
  ['chiedi', 'sparkles', "Chiedi all'assistente", 'tutte'], ['ev', 'cow', 'Evento di stalla', 'stalla'], ['tr', 'syringe', 'Trattamento sanitario', 'stalla'], ['latte', 'milk', 'Latte del giorno', 'stalla'], ['capo', 'baby', 'Nuovo capo', 'stalla'],
];
function comandi() {
  const pag = []; const seen = new Set();
  Object.entries(MENU).forEach(([area, secs]) => { if ((area === 'conti' || area === 'archivio') && !contiVisibili()) return; secs.forEach(([, items]) => items.filter(permessa).forEach(([t, sb, i, l]) => { const k = area + t + sb; if (seen.has(k)) return; seen.add(k); pag.push({ kind: 'pag', area, t, sb, i, l }); })); });
  return [...AZIONI.map(([k, i, l, area]) => ({ kind: 'az', k, i, l, area })), ...pag];
}
const AREA_L = { campagna: 'Campagna', stalla: 'Stalla', conti: 'Conti', tutte: '' };
function cmdRow(c) {
  if (c.kind === 'az') return `<button class="row cmd" data-act="cmdAz" data-k="${c.k}" data-area="${c.area}"><span class="r-icon act">${ic(c.i)}</span><span class="r-main"><b>${esc(c.l)}</b><span>${c.k === 'chiedi' ? "Domande sui dati dell'azienda" : 'Registra' + (AREA_L[c.area] ? ' · ' + AREA_L[c.area] : '')}</span></span>${ic(c.k === 'chiedi' ? 'chevron-right' : 'plus', 'chev')}</button>`;
  return `<button class="row cmd" data-act="cmdPag" data-area="${c.area}" data-tab="${c.t}"${c.sb ? ` data-sub="${c.sb}"` : ''}><span class="r-icon">${ic(c.i)}</span><span class="r-main"><b>${esc(c.l)}</b><span>Vai a · ${AREA_L[c.area]}</span></span>${ic('chevron-right', 'chev')}</button>`;
}
export function searchSheet() {
  openSheet('Cerca', `<div class="search big">${ic('search')}<input class="inp" id="gq" placeholder="Campi, capi, prodotti… oppure un comando" autocomplete="off" enterkeyhint="search"></div><div id="gres" class="list flat"></div><p class="kbd-tip muted small">${ic('keyboard')}<span><kbd>Ctrl</kbd>+<kbd>K</kbd> o <kbd>/</kbd> cerca · <kbd>N</kbd> registra · <kbd>Invio</kbd> apre il primo risultato</span></p>`);
  searchRun('');
  setTimeout(() => { const i = $('#gq'); if (i) i.focus(); }, 80);
}
export function searchRun(q) {
  const out = $('#gres'); if (!out) return;
  const qn = norm(q.trim());
  if (qn.length < 2) {
    const az = comandi().filter(c => c.kind === 'az' && (c.area === UI.area || c.area === 'tutte')).slice(0, 6);
    out.innerHTML = `<div class="dr-sec left">Azioni rapide</div>${az.map(cmdRow).join('')}`; return;
  }
  const hit = (s) => norm(s).includes(qn);
  const cmd = comandi().filter(c => hit(c.l)).sort((a, b) => (b.area === UI.area) - (a.area === UI.area)).slice(0, 6);
  const rows = [
    ...S.campi.filter(c => hit(c.nome) || hit(cropOf(c)) || hit(c.catasto)).map(c => ['campo', c.id, 'sprout', c.nome, cropOf(c) + ' · ' + nf(campoHa(c), 2) + ' ha']),
    ...S.capi.filter(c => hit(c.nome) || hit(c.matricola)).map(c => ['capo', c.id, 'cow', c.nome || c.matricola, c.matricola]),
    ...S.prodotti.filter(p => hit(p.nome) || hit(p.nReg)).map(p => ['prodotto', p.id, 'package', p.nome, p.categoria]),
    ...S.mezzi.filter(m => hit(m.nome) || hit(m.targa)).map(m => ['mezzo', m.id, 'tractor', m.nome, m.tipo]),
    ...S.note.filter(n => hit(n.titolo) || hit(n.testo)).map(n => ['nota', n.id, 'pencil', n.titolo, (n.testo || '').slice(0, 60)]),
    ...(contiVisibili() ? S.fatture.filter(f => hit(f.controparte) || hit(f.numero)).slice(0, 15).map(f => ['fattura', f.id, 'receipt', f.controparte + ' n. ' + f.numero, fd(f.data) + ' · ' + (f.tipo === 'Vendita' ? 'vendita' : 'acquisto')]) : []),
  ].slice(0, 40);
  const dati = rows.map(([t, id, i, l, s]) => `<button class="row" data-act="${t === 'nota' ? 'edit' : t === 'fattura' ? 'c-fatt' : 'open'}" ${t === 'nota' ? `data-form="note" data-id="${id}"` : `data-type="${t}" data-id="${id}"`}><span class="r-icon">${ic(i)}</span><span class="r-main"><b>${esc(l)}</b><span>${esc(s || '')}</span></span>${ic('chevron-right', 'chev')}</button>`).join('');
  const domanda = qn.length >= 8 && /\s/.test(q.trim()) ? `<div class="dr-sec left">Assistente</div><button class="row cmd" data-act="chiediQ" data-q="${esc(q.trim())}"><span class="r-icon act">${ic('sparkles')}</span><span class="r-main"><b>Chiedi: «${esc(q.trim())}»</b><span>Risponde guardando i dati dell'azienda</span></span>${ic('chevron-right', 'chev')}</button>` : '';
  out.innerHTML = ((rows.length ? `<div class="dr-sec left">Dati</div>${dati}` : '') + (cmd.length ? `<div class="dr-sec left">Comandi</div>${cmd.map(cmdRow).join('')}` : '') + domanda) || '<div class="empty slim">Nessun risultato.</div>';
}
