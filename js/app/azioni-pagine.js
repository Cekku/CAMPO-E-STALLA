// Azioni del menu, della navigazione, della ricerca e dei fogli.
// Ogni voce: data-act del pulsante → cosa fa, con (pulsante, i suoi data-…). Con await dentro: attesa(…)
import { UI } from '../state.js';
import { $ } from '../util.js';
import { ic } from '../icons.js';
import { closeSheet, sheetOpen, toast } from '../ui.js';
import { openEdit } from '../forms.js';
import { setTema, temaAtt, TEMI } from '../views/impostazioni.js';
import { arAct, vediDoc } from '../views/archivio.js';
import { scaricaManuale } from '../views/guida.js';
import { apri as apriChiedi, alterna as alternaChiedi } from '../chiedi/pannello.js';
import { closeTn } from './menu.js';
import { render } from './disegno.js';
import { saveUI, drawer, setTab, openDetail, goBack } from './naviga.js';
import { quickSheet, quickGo, nlApply } from './registra.js';
import { searchSheet } from './cerca.js';
import { attesa } from './errori-azioni.js';

export const AZIONI_PAGINE = {
  menu: () => drawer(true),
  drawerClose: () => drawer(false),
  tnMenu: b => { const dd = b.parentElement, open = !dd.classList.contains('open'); closeTn(); dd.classList.toggle('open', open); b.setAttribute('aria-expanded', open); },
  nav: (b, d) => setTab(d.tab, d.sub),
  tab: (b, d) => setTab(d.tab, d.sub),
  temaGiro: () => { const n = { light: 'dark', dark: 'auto', auto: 'light' }[temaAtt()]; setTema(n); toast('Aspetto: ' + TEMI[n][1]); const t = $('#drawer [data-act=temaGiro] .ic'); if (t) t.outerHTML = ic(TEMI[n][0]); },
  guApri: (b, d) => { UI.f.guq = ''; UI.sub.guida = 'tutte'; UI.guApri = d.id; setTab('guida'); const el = document.getElementById('gu-' + d.id); if (el) el.scrollIntoView({ block: 'start' }); },
  guVai: (b, d) => { UI.area = d.area; saveUI(); return setTab(d.tab, d.sub); },   // dalla Guida alla pagina, nella sua area
  guManuale: attesa(async () => { toast('Scarico il manuale…'); await scaricaManuale(); }),
  area: (b, d) => { UI.area = d.area; saveUI(); return setTab(d.area === 'conti' ? 'conti' : d.area === 'archivio' ? 'archivio' : d.area === 'notizie' ? 'notizie' : 'oggi'); },
  sub: (b, d) => { if (d.tab && UI.tab !== d.tab) { UI.tab = d.tab; UI.detail = null; UI.hist = []; } UI.sub[d.sec] = d.sub; saveUI(); render(); return window.scrollTo(0, 0); },
  open: (b, d) => { if (sheetOpen()) closeSheet(); return openDetail(d.type, d.id); },
  go: (b, d) => { const g = JSON.parse(d.go); if (g.ar) { if (sheetOpen()) closeSheet(); const tel = vediDoc(g.ar, g.c); setTab('archivio', 'raccoglitore'); if (tel) arAct('ar-doc', b, { id: g.ar }); return; } if (g.tab) { if (g.f) UI.f[g.f] = g.v; setTab(g.tab, g.sub); const el = g.el && document.getElementById(g.el); if (el) el.scrollIntoView(); return; } if (g.form) return openEdit(g.form); if (g.edit) return openEdit(g.edit, g.id); return openDetail(g.type, g.id); },
  back: () => history.state && history.state.d ? history.back() : goBack(),
  quick: () => quickSheet(),
  quickgo: (b, d) => quickGo(d.k),
  nlApply: () => nlApply(),
  search: () => searchSheet(),
  chiedi: () => { drawer(false); return alternaChiedi(); },
  chiediQ: (b, d) => { closeSheet(); return setTimeout(() => apriChiedi(d.q), 230); },
  cmdAz: (b, d) => { if (d.area !== 'tutte' && d.area !== UI.area) { UI.area = d.area; saveUI(); setTab('oggi'); } return quickGo(d.k); },
  cmdPag: (b, d) => { if (UI.area !== d.area) { UI.area = d.area; saveUI(); } closeSheet(); return setTab(d.tab, d.sub); },
  close: () => closeSheet(),
  scrollTo: (b, d) => { const el = document.getElementById(d.target); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  chip: (b, d) => { UI.f[d.f] = d.v; return render(); },
  view: (b, d) => { UI.view = d.v; saveUI(); return render(); },
  collapse: (b, d) => { const k = 'c_' + d.k; UI.f[k] = !UI.f[k]; return render(); },
  copy: attesa(async (b, d) => { try { await navigator.clipboard.writeText(d.txt); toast('Copiato'); } catch (err) { toast(d.txt); } }),
};
