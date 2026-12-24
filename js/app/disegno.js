// Disegno della pagina: quando si ridisegna (schedule) e come (render). Non sa niente dei pulsanti
import { S, UI, bus } from '../state.js';
import { $, yearOf } from '../util.js';
import { derive } from '../domain.js';
import { tabelleAdatte } from '../tabelle-adatte.js';
import { dopoDisegno } from '../automazioni.js';
import * as MAP from '../map.js';
import { mostrabile } from '../avvio-veloce.js';
import { daSalvare, prendi, rimetti } from '../ridisegno.js';
import { render as vOggi } from '../views/oggi.js';
import { temaBtn, statoSync } from '../views/impostazioni.js';
import { contiVisibili } from '../conti/visibili.js';
import { schedaDi } from '../views/guida.js';
import { VIEWS, TITLES, YEARLY } from './pagine.js';
import { drawerHTML, bnavHTML, topnavHTML } from './menu.js';
import { autoPill, syncPill, rigaUtente } from './stato-barra.js';

let rq = 0;
// Ridisegno chiesto dai dati (salvataggi, altri dispositivi, automazioni): aspetta se si sta scrivendo in una casella della pagina
// (riparte quando si esce dalla casella) o se il dito o il mouse è premuto (sennò il pulsante sparisce prima del clic)
let rimandato = false, premuto = 0;
export let disegnata = 0;   // quando è stata disegnata la pagina
const PREMUTO_MAX = 3000;   // se il rilascio non arriva mai (puntatore uscito dalla finestra) non si resta fermi
const scrive = () => { const a = document.activeElement; return (!!a && $('#view').contains(a) && daSalvare(a)) || !!$('#view [data-modificata]'); };   // data-modificata: righe aggiunte o tolte a mano, non ancora salvate
export const schedule = () => {
  if (rq) return;
  rq = requestAnimationFrame(() => {
    rq = 0;
    const attesa = premuto ? PREMUTO_MAX - (Date.now() - premuto) : 0;
    if (attesa > 0) { rimandato = true; setTimeout(riprendi, attesa); return; }
    if (scrive()) { rimandato = true; if (UI.loaded) { derive(); dopoDisegno(); } return; }
    render();
  });
};
const riprendi = () => { if (rimandato) { rimandato = false; schedule(); } };
document.addEventListener('pointerdown', () => { premuto = Date.now(); }, true);
for (const e of ['pointerup', 'pointercancel']) document.addEventListener(e, () => setTimeout(() => { premuto = 0; if (syncVecchio) mostraSync(); riprendi(); }, 60), true);   // 60 ms: prima passa il clic
document.addEventListener('focusout', () => setTimeout(riprendi, 0));
export let chieste = 0;   // ridisegni chiesti dalle azioni: dice se un pulsante ha salvato qualcosa
bus.render = () => { chieste++; schedule(); };

let syncVecchio = false;
export function mostraSync() {
  syncPill();
  const u = $('#drawer .dr-user'); if (u) u.innerHTML = rigaUtente();
  const b = $('#view #syncStato'); syncVecchio = !!(b && premuto); if (b && !premuto) b.outerHTML = statoSync();
}

// l'altezza del menu (va a capo sugli schermi stretti) sposta la mappa a tutto schermo
if (window.ResizeObserver) new ResizeObserver(([e]) => document.documentElement.style.setProperty('--tn-h', e.target.offsetHeight + 'px')).observe($('#topnav'));

let pagina = '';   // pagina disegnata l'ultima volta
export function render() {
  derive();
  dopoDisegno();   // Centro automatico: riparte da solo con i dati cambiati (magazzino dalle fatture, fitofarmaci, razioni)
  if (UI.area === 'conti' && (!contiVisibili() || !['conti', 'impostazioni', 'guida', 'automatico', 'report'].includes(UI.tab))) { if (!contiVisibili()) UI.area = 'campagna'; else UI.tab = 'conti'; }
  if (UI.area === 'archivio' && (!contiVisibili() || !['archivio', 'sicurezza', 'errori', 'impostazioni', 'guida', 'automatico', 'report'].includes(UI.tab))) { if (!contiVisibili()) UI.area = 'campagna'; else UI.tab = 'archivio'; }
  if (UI.area !== 'conti' && UI.tab === 'conti') UI.area = 'conti';
  if (UI.area !== 'archivio' && (UI.tab === 'archivio' || UI.tab === 'sicurezza' || UI.tab === 'errori')) UI.area = 'archivio';
  if (UI.area === 'notizie' && !['notizie', 'impostazioni', 'guida'].includes(UI.tab)) UI.tab = 'notizie';
  if (UI.area !== 'notizie' && UI.tab === 'notizie') UI.area = 'notizie';
  document.body.dataset.area = UI.area;
  $('#drawer').innerHTML = drawerHTML();
  $('#bnav').innerHTML = bnavHTML();
  $('#topnav').innerHTML = topnavHTML();
  syncPill(); autoPill(); temaBtn();
  { const h = $('#helpBtn'), g = schedaDi(UI.tab, UI.sub[UI.tab], UI.area); h.hidden = UI.tab === 'guida' || !g; if (g) h.dataset.id = g.id; }   // ? in alto: la scheda della Guida di questa pagina
  const years = new Set([new Date().getFullYear(), new Date().getFullYear() + 1, UI.anno]); S.campi.forEach(c => (c.colture || []).forEach(e => { if (e && +e.anno > 1990) years.add(+e.anno); }));   /* l'anno prossimo e le annate delle colture (anche le pluriennali da pianificare) */ S.operazioni.forEach(o => { const y = yearOf(o.data); if (y) years.add(y); }); S.eventi.forEach(o => { const y = yearOf(o.data); if (y) years.add(y); }); S.carichi.forEach(o => { const y = yearOf(o.data); if (y) years.add(y); }); if (UI.tab === 'fotovoltaico') S.fotovoltaico.forEach(m => { if (+m.anno) years.add(+m.anno); }); if (UI.tab === 'conti' || (UI.tab === 'stalla' && UI.sub.stalla === 'tracciabilita')) { S.fatture.forEach(o => { const y = yearOf(o.data); if (y) years.add(y); }); S.bilanci.forEach(b => { if (+b.id) years.add(+b.id); }); S.paghe.forEach(p => { if (+p.anno) years.add(+p.anno); }); const cy = new Date().getFullYear(); for (let y = Math.min(cy - 4, ...years); y <= cy; y++) years.add(y); }
  $('#yearSel').innerHTML = [...years].sort((a, b) => b - a).map(y => `<option value="${y}"${y === UI.anno ? ' selected' : ''}>${y}</option>`).join('');
  const isMap = UI.tab === 'mappa';
  document.body.classList.toggle('on-map', isMap);
  $('#mapView').hidden = !isMap; $('#view').hidden = isMap;
  $('#menuBtn').hidden = !!UI.detail; $('#backBtn').hidden = !UI.detail;
  $('#yearSel').hidden = !!UI.detail || !YEARLY.has(UI.tab);
  if (isMap) { $('#abTitle').textContent = 'Mappa'; document.title = 'Mappa · Cecutti Hub'; MAP.showMap(); MAP.mapUpdate(); return; }
  const foto = prendi($('#view'), document.activeElement), pag = JSON.stringify([UI.area, UI.tab, UI.sub[UI.tab], UI.detail, UI.anno]), stessa = pag === pagina;
  pagina = pag; rimandato = false; disegnata = Date.now();
  let r;
  if (!mostrabile()) r = { title: '', html: '<div class="loading"><span class="spinner"></span>Carico i dati…</div>' };
  else r = (VIEWS[UI.tab] || vOggi)();
  const t = UI.detail || UI.tab === 'conti' || UI.tab === 'archivio' || UI.tab === 'notizie' ? r.title : (UI.tab === 'oggi' && UI.area === 'stalla' ? 'Stalla' : TITLES[UI.tab] || r.title);
  $('#abTitle').textContent = t;
  document.title = (t ? t + ' · ' : '') + 'Cecutti Hub';
  // Le tabelle con scorrimento proprio restano dov'erano (1.64.3): prima dopo ogni casella salvata tornavano tutte a sinistra
  const scorr = [...$('#view').querySelectorAll('.tablewrap, .ch-tab')].map(w => [w.scrollLeft, w.scrollTop]);
  const alta = stessa ? window.scrollY : null;
  $('#view').innerHTML = r.html;
  tabelleLarghe();   // subito, non 80 ms dopo: per un attimo le tabelle lunghe si aprivano a tutta altezza e la pagina lampeggiava
  if (scorr.some(s => s[0] || s[1])) { const ws = $('#view').querySelectorAll('.tablewrap, .ch-tab'); if (ws.length === scorr.length) ws.forEach((w, i) => { w.scrollLeft = scorr[i][0]; w.scrollTop = scorr[i][1]; }); }
  // sul telefono le schede sono più alte della tabella appena scritta: per un attimo la pagina è più corta e il telefono risalirebbe
  if (alta !== null && Math.abs(window.scrollY - alta) > 1) window.scrollTo(0, alta);
  if (stessa) rimetti($('#view'), foto);   // testo non ancora salvato, cursore e riquadri aperti (1.98.2)
  barre();
}
// Schede e filtri che non stanno in una riga: la voce scelta resta in vista (prima a ogni ridisegno la barra tornava all'inizio),
// una sfumatura ai lati dice che ce ne sono altre (.piu-s / .piu-d) e sul computer la rotella del mouse li fa scorrere.
function barre() {
  for (const b of $('#view').querySelectorAll('.tabs, .chipbar, .mini-tabs')) {
    if (b.scrollWidth <= b.clientWidth + 2) continue;
    const s = b.querySelector('[aria-selected="true"], [aria-pressed="true"]');
    if (s) { const rs = s.getBoundingClientRect(), rb = b.getBoundingClientRect(); b.scrollLeft = Math.max(0, rs.left - rb.left + b.scrollLeft - (b.clientWidth - rs.width) / 2); }
    const segna = () => { b.classList.toggle('piu-s', b.scrollLeft > 4); b.classList.toggle('piu-d', b.scrollLeft + b.clientWidth < b.scrollWidth - 4); };
    segna();
    b.addEventListener('scroll', segna, { passive: true });
    b.addEventListener('wheel', e => { if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; const prima = b.scrollLeft; b.scrollLeft += e.deltaY; if (b.scrollLeft !== prima) e.preventDefault(); }, { passive: false });
  }
}

// Tabelle più larghe del riquadro: ci pensa js/tabelle-adatte.js (colonne che si chiudono, schede sul telefono).
// Si ricontrolla a ogni cambio del contenuto (anche nei fogli) e quando cambia la larghezza.
let twT = 0;
const tabelleLarghe = () => tabelleAdatte(twDopo);
const twDopo = () => { clearTimeout(twT); twT = setTimeout(tabelleLarghe, 80); };
new MutationObserver(twDopo).observe(document.body, { childList: true, subtree: true });
window.addEventListener('resize', twDopo, { passive: true });
