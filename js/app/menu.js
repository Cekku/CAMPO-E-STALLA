// Menu: voci per area, cassetto e barra in basso (telefono), menu in alto (computer), elenco delle pagine per la chat.
// Una pagina nuova si aggiunge qui (MENU e, se serve, TOP o BNAV) e in pagine.js
import { S, UI, azienda } from '../state.js';
import { $$, esc, nf, sum } from '../util.js';
import { ic } from '../icons.js';
import { allAlerts, campoHa, capoI } from '../domain.js';
import { sync } from '../store.js';
import { canInstall } from '../install.js';
import { temaAtt, TEMI } from '../views/impostazioni.js';
import { GRUPPI as GRUPPI_CONTI } from '../views/conti.js';
import { contiVisibili } from '../conti/visibili.js';
import { schedaDi } from '../views/guida.js';
import { rigaUtente } from './stato-barra.js';

// Voci del menu: [tab, sub, icona, etichetta]
// Pagine di un'area di tutti ma solo per il titolare: i collaboratori non hanno la voce (i proprietari dei terreni sono dati di altre persone)
const SOLO_TITOLARE = new Set(['proprieta']);
export const permessa = v => !SOLO_TITOLARE.has(v[0]) || contiVisibili();
export const MENU = {
  campagna: [
    ['Principale', [['oggi', null, 'house', 'Dashboard'], ['campi', 'elenco', 'sprout', 'Campi'], ['mappa', null, 'map', 'Mappa'], ['proprieta', null, 'users', 'Proprietari'], ['attivita', null, 'notebook-pen', 'Attività'], ['quaderno', null, 'book-open', 'Quaderno di campagna'], ['carichi', null, 'scale', 'Pesate del raccolto'], ['magazzino', 'prodotti', 'warehouse', 'Magazzino'], ['magazzino', 'movimenti', 'package', 'Carichi e scarichi']]],
    ['Agronomia', [['meteo', null, 'cloud-sun', 'Meteo'], ['campi', 'costi', 'euro', 'Costi e margini'], ['nitrati', null, 'leaf', 'Azoto e nitrati'], ['note', null, 'pencil', 'Note']]],
    ['Gestione', [['mezzi', null, 'tractor', 'Macchinari'], ['fotovoltaico', null, 'sun', 'Fotovoltaico'], ['impostazioni', null, 'building-2', 'La mia azienda'], ['report', null, 'calendar-range', 'Report del mese'], ['automatico', null, 'zap', 'Automatico'], ['guida', null, 'circle-help', 'Guida']]],
  ],
  stalla: [
    ['Principale', [['oggi', null, 'house', 'Dashboard'], ['stalla', 'mandria', 'cow', 'Mandria'], ['stalla', 'stalle', 'layout-grid', 'Stalle e silos'], ['stalla', 'indici', 'gauge', 'Indici e benessere'], ['stalla', 'riproduzione', 'heart-pulse', 'Riproduzione'], ['stalla', 'latte', 'milk', 'Latte'], ['stalla', 'progetto', 'warehouse', 'Progetto stalla 3D']]],
    ['Alimentazione e salute', [['stalla', 'razioni', 'wheat', 'Razioni'], ['stalla', 'tracciabilita', 'clipboard-list', 'Tracciabilità alimenti'],['stalla', 'sanitario', 'syringe', 'Sanitario'], ['meteo', null, 'thermometer', 'Meteo e caldo'], ['magazzino', 'prodotti', 'warehouse', 'Magazzino']]],
    ['Gestione', [['note', null, 'pencil', 'Note'], ['mezzi', null, 'tractor', 'Macchinari'], ['fotovoltaico', null, 'sun', 'Fotovoltaico'], ['impostazioni', null, 'building-2', 'La mia azienda'], ['report', null, 'calendar-range', 'Report del mese'], ['automatico', null, 'zap', 'Automatico'], ['guida', null, 'circle-help', 'Guida']]],
  ],
  // Notizie e mercati (1.72.0): area a parte, per tutti i membri
  notizie: [
    ['Principale', [['notizie', 'panoramica', 'layout-dashboard', 'Panoramica'], ['notizie', 'rassegna', 'newspaper', 'Rassegna del giorno'], ['notizie', 'mercati', 'trending-up', 'Prezzi e grafici'], ['notizie', 'portali', 'rss', 'Portali']]],
    ['Gestione', [['impostazioni', null, 'building-2', 'La mia azienda'], ['guida', null, 'circle-help', 'Guida']]],
  ],
  conti: [
    ['Principale', [['conti', 'panoramica', 'layout-dashboard', 'Panoramica'], ['conti', 'fatture', 'receipt', 'Fatture'], ['conti', 'mancanti', 'scan-search', 'Fatture mancanti'], ['conti', 'importa', 'file-up', 'Carica documenti'], ['conti', 'automatico', 'folder-open', "Dall'archivio del PC"]]],
    ['Acquisti e vendite', [['conti', 'fornitori', 'truck', 'Fornitori'], ['conti', 'clienti', 'handshake', 'Clienti'], ['conti', 'prodotti', 'package', 'Prodotti e prezzi'], ['conti', 'preventivi', 'clipboard-list', 'Preventivi e contratti'], ['conti', 'categorie', 'tags', 'Categorie'], ['conti', 'mensile', 'calendar-range', 'Andamento mensile'], ['conti', 'latte', 'milk', 'Latte venduto']]],
    ['Bilancio', [['conti', 'salute', 'heart-pulse', "Salute dell'azienda"], ['conti', 'grafici', 'chart-column', 'Grafici e confronti'], ['conti', 'ce', 'scale', 'Conto economico'], ['conti', 'rica', 'scale', 'Bilancino e fatture (RICA)'], ['conti', 'sp', 'landmark', 'Stato patrimoniale'], ['conti', 'indici', 'gauge', 'Indici di bilancio'], ['conti', 'centri', 'chart-pie', 'Centri di costo'], ['conti', 'rls', 'gauge', 'Reddito lordo standard'], ['conti', 'analisi', 'cow', 'Analisi della stalla'], ['conti', 'iva', 'percent', 'Dichiarazioni IVA'], ['conti', 'regime', 'scale', 'Regime IVA: ordinario o speciale'], ['conti', 'mutui', 'banknote', 'Mutui e finanziamenti'], ['conti', 'cespiti', 'tractor', 'Beni e ammortamenti'], ['conti', 'terreni', 'landmark', 'Valuta un terreno'], ['conti', 'controlli', 'shield-check', 'Controlli']]],
    ['Personale', [['conti', 'personale', 'users', 'Riepilogo del personale'], ['conti', 'dipendenti', 'id-card', 'Dipendenti'], ['conti', 'cedolini', 'file-text', 'Cedolini e bilancini paghe'], ['conti', 'pagamenti', 'banknote', 'Pagamenti'], ['conti', 'prestiti', 'hand-coins', 'Anticipi e prestiti'], ['conti', 'verifica', 'shield-check', 'Verifica pagamenti']]],
    ['Gestione', [['conti', 'regole', 'list-checks', 'Regole delle categorie'], ['impostazioni', null, 'building-2', 'La mia azienda'], ['report', null, 'calendar-range', 'Report del mese'], ['automatico', null, 'zap', 'Automatico'], ['guida', null, 'circle-help', 'Guida']]],
  ],
  // Archivio documenti: catalogo dei file sul PC, letto dal ponte locale (js/views/archivio.js)
  archivio: [
    ['Principale', [['archivio', 'scaffale', 'book-open', 'Scaffale'], ['archivio', 'raccoglitore', 'box', 'Raccoglitori'], ['archivio', 'cerca', 'search', 'Cerca'], ['archivio', 'scansioni', 'camera', 'Scansioni'], ['archivio', 'nuovi', 'folder-open', 'File nuovi'], ['archivio', 'rivedere', 'list-checks', 'Da rivedere']]],
    ['Gestione', [['archivio', 'ponte', 'smartphone', 'Collegamento al PC'], ['impostazioni', null, 'building-2', 'La mia azienda'], ['automatico', null, 'zap', 'Automatico'], ['sicurezza', null, 'shield', 'Sicurezza'], ['errori', null, 'bug', "Errori dell'app"], ['guida', null, 'circle-help', 'Guida']]],
  ],
};

export function isCur(tab, sub) { if (UI.tab !== tab) return false; if (!sub) return true; return UI.sub[tab] === sub; }
const isVoce = (t, s) => isCur(t, s) && !(t === 'magazzino' && !s);
export function drawerHTML() {
  const a = azienda(), ha = sum(S.campi, campoHa), g = UI.tab === 'guida' ? null : schedaDi(UI.tab, UI.sub[UI.tab], UI.area);
  const nAl = allAlerts().filter(x => UI.area === 'stalla' ? ['stalla', 'latte', 'magazzino'].includes(x.area) : x.area !== 'stalla' && x.area !== 'latte').length;
  const aree = [['campagna', 'sprout', 'Campagna'], ['stalla', 'cow', 'Stalla'], ...(contiVisibili() ? [['conti', 'wallet', 'Conti'], ['archivio', 'book-open', 'Archivio']] : []), ['notizie', 'newspaper', 'Notizie']];
  const sottotitolo = UI.area === 'stalla' ? S.capi.filter(c => capoI(c).stato !== 'Uscita').length + ' capi · Stalla' : UI.area === 'conti' ? (UI.parziale ? '' : S.fatture.length + ' fatture · ') + 'Conti' : UI.area === 'archivio' ? 'Documenti sul PC · Archivio' : UI.area === 'notizie' ? 'Rassegna e prezzi · Notizie' : nf(ha, 2) + ' ha · Campagna';
  return `<div class="dr-head"><img src="icons/icon-192.png" alt="" width="44" height="44"><div><b>${esc(a.nome || (sync.farm && sync.farm.name) || 'La tua azienda')}</b><span>${sottotitolo}</span></div></div>
  <button class="dr-user" data-act="nav" data-tab="impostazioni">${rigaUtente()}</button>
  <div class="dr-tiles"><button data-act="syncTile">${ic('refresh-cw')}<span>Sincronizza</span></button><button data-act="nav" data-tab="oggi">${ic('triangle-alert')}<span>Avvisi</span>${nAl ? `<i class="badge">${nAl}</i>` : ''}</button><button data-act="exportSheet">${ic('download')}<span>Esporta</span></button></div>
  ${''/* sul telefono questi pulsanti non stanno nella barra in alto: lasciavano 26 punti al titolo (1.98.2) */}<div class="dr-tiles dr-altri"><button data-act="chiedi">${ic('sparkles')}<span>Chiedi</span></button><button data-act="temaGiro">${ic(TEMI[temaAtt()][0])}<span>Aspetto</span></button><button data-act="${g ? 'guApri' : 'nav'}"${g ? ` data-id="${g.id}"` : ' data-tab="guida"'}>${ic('circle-help')}<span>Guida</span></button></div>
  <nav class="dr-nav">${MENU[UI.area].map(([sec, items]) => `<div class="dr-sec">${esc(sec)}</div>` + items.filter(permessa).map(([t, s, i, l]) => `<button class="dr-i" data-act="nav" data-tab="${t}"${s ? ` data-sub="${s}"` : ''} aria-current="${isVoce(t, s) ? 'page' : 'false'}">${ic(i)}<span>${esc(l)}</span></button>`).join('')).join('')}
  ${canInstall() ? `<button class="dr-i" data-act="install">${ic('smartphone')}<span>Installa l'app</span></button>` : ''}</nav>
  <nav class="dr-areas" aria-label="Area">${aree.map(([k, i, l]) => `<button data-act="area" data-area="${k}" aria-current="${UI.area === k}">${ic(i)}<span>${l}</span></button>`).join('')}</nav>`;
}

// Barra in basso sul telefono, con il pulsante Registra al centro
const BNAV = {
  campagna: [['oggi', null, 'house', 'Home'], ['mappa', null, 'map', 'Mappa'], null, ['attivita', null, 'notebook-pen', 'Attività'], ['campi', 'elenco', 'sprout', 'Campi']],
  stalla: [['oggi', null, 'house', 'Home'], ['stalla', 'mandria', 'cow', 'Mandria'], null, ['stalla', 'latte', 'milk', 'Latte'], ['stalla', 'stalle', 'layout-grid', 'Stalle']],
  notizie: [['notizie', 'panoramica', 'layout-dashboard', 'Home'], ['notizie', 'rassegna', 'newspaper', 'Rassegna'], null, ['notizie', 'mercati', 'trending-up', 'Prezzi'], ['notizie', 'portali', 'rss', 'Portali']],
  conti: [['conti', 'panoramica', 'layout-dashboard', 'Home'], ['conti', 'fatture', 'receipt', 'Fatture'], null, ['conti', 'ce', 'scale', 'Bilancio'], ['conti', 'analisi', 'gauge', 'Analisi']],
  archivio: [['archivio', 'scaffale', 'book-open', 'Scaffale'], ['archivio', 'cerca', 'search', 'Cerca'], null, ['archivio', 'rivedere', 'list-checks', 'Rivedere'], ['archivio', 'scansioni', 'camera', 'Scansioni']],
};
// "Bilancio" resta acceso in tutte le sue pagine, tranne Analisi che ha la sua voce
const bilancioAperto = sub => sub === 'ce' && UI.tab === 'conti' && UI.sub.conti !== 'analisi' && GRUPPI_CONTI[1].includes(UI.sub.conti);
export function bnavHTML() {
  return BNAV[UI.area].map(x => x ? `<button data-act="nav" data-tab="${x[0]}"${x[1] ? ` data-sub="${x[1]}"` : ''} aria-current="${!UI.detail && (isCur(x[0], x[1]) || bilancioAperto(x[1])) ? 'page' : 'false'}">${ic(x[2])}<span>${x[3]}</span></button>` : `<button class="bn-plus" data-act="quick" aria-label="Registra"><span>${ic('plus')}</span></button>`).join('');
}
// Menu in alto sul computer (dalla 1.32.0): una voce per pagina o per gruppo di pagine, sempre su una riga sola.
// Le pagine di un gruppo sono le schede sotto il titolo (tabs() nelle viste), così nessuna voce compare due volte:
// [tab, sub, etichetta]; sub vuoto = l'ultima scheda aperta di quella pagina; sub numero = gruppo di pagine dei Conti (GRUPPI_CONTI).
// Le voci meno usate restano nella tendina dell'ultima sezione di MENU ("Gestione").
const TOP = {
  campagna: [['oggi', null, 'Dashboard'], ['campi', null, 'Campi'], ['mappa', null, 'Mappa'], ['proprieta', null, 'Proprietari'], ['attivita', null, 'Attività'], ['quaderno', null, 'Quaderno'], ['magazzino', null, 'Magazzino'], ['meteo', null, 'Meteo'], ['note', null, 'Note']],
  stalla: [['oggi', null, 'Dashboard'], ['stalla', null, 'Mandria e latte'], ['meteo', null, 'Meteo e caldo'], ['magazzino', null, 'Magazzino']],
  notizie: [['notizie', 'panoramica', 'Panoramica'], ['notizie', 'rassegna', 'Rassegna del giorno'], ['notizie', 'mercati', 'Prezzi e grafici'], ['notizie', 'portali', 'Portali']],
  conti: [['conti', 'panoramica', 'Panoramica'], ['conti', 0, 'Fatture'], ['conti', 1, 'Bilancio'], ['conti', 2, 'Personale'], ['conti', 'importa', 'Carica documenti']],
  archivio: [['archivio', 'scaffale', 'Scaffale'], ['archivio', 'raccoglitore', 'Raccoglitori'], ['archivio', 'cerca', 'Cerca'], ['archivio', 'scansioni', 'Scansioni'], ['archivio', 'nuovi', 'File nuovi'], ['archivio', 'rivedere', 'Da rivedere']],
};
const ultimaConti = {};   // ultima pagina aperta di ogni gruppo dei Conti: la voce del gruppo riporta lì
export function topnavHTML() {
  const aree = [['campagna', 'Campagna'], ['stalla', 'Stalla'], ...(contiVisibili() ? [['conti', 'Conti'], ['archivio', 'Archivio']] : []), ['notizie', 'Notizie']];
  const voce = ([t, s, l]) => {
    let qui = isCur(t, s), sub = s;
    if (typeof s === 'number') { const g = GRUPPI_CONTI[s]; qui = UI.tab === 'conti' && g.includes(UI.sub.conti); if (qui) ultimaConti[s] = UI.sub.conti; sub = ultimaConti[s] || g[0]; }
    return `<button class="tn-i" data-act="nav" data-tab="${t}"${sub ? ` data-sub="${sub}"` : ''} aria-current="${qui ? 'page' : 'false'}">${esc(l)}</button>`;
  };
  const [sec, items] = MENU[UI.area][MENU[UI.area].length - 1];
  return `<div class="tn-areas" role="group" aria-label="Area">${aree.map(([k, l]) => `<button data-act="area" data-area="${k}" aria-pressed="${UI.area === k}">${l}</button>`).join('')}</div>
  ${TOP[UI.area].filter(permessa).map(voce).join('')}
  <div class="tn-dd"><button class="tn-i" data-act="tnMenu" aria-expanded="false" aria-current="${items.some(v => isVoce(v[0], v[1])) ? 'page' : 'false'}">${esc(sec)}${ic('chevron-down')}</button><div class="tn-menu">${items.map(([t, s, i, l]) => `<button class="tn-mi" data-act="nav" data-tab="${t}"${s ? ` data-sub="${s}"` : ''} aria-current="${isVoce(t, s) ? 'page' : 'false'}">${ic(i)}<span>${esc(l)}</span></button>`).join('')}</div></div>
  <span class="sp"></span>
  ${canInstall() ? `<button class="tn-i tn-x" data-act="install" title="Installa l'app">${ic('smartphone')}<span>Installa</span></button>` : ''}
  <button class="tn-i tn-x" data-act="exportSheet" title="Esporta documenti">${ic('download')}<span>Esporta</span></button>`;
}
export const closeTn = () => $$('.tn-dd.open').forEach(x => { x.classList.remove('open'); x.firstElementChild.setAttribute('aria-expanded', 'false'); });

// pagine dell'app per i collegamenti nelle risposte della chat (area/tab/sub)
export function pagineChat() {
  const out = []; const seen = new Set();
  Object.entries(MENU).forEach(([area, secs]) => { if ((area === 'conti' || area === 'archivio') && !contiVisibili()) return; secs.forEach(([, items]) => items.filter(permessa).forEach(([t, sb, , l]) => { const k = area + '/' + t + (sb ? '/' + sb : ''); if (!seen.has(k)) { seen.add(k); out.push(k + ' = ' + l); } })); });
  return out.join('; ');
}
