import './errori.js';   // per primo: sente anche gli errori degli altri moduli mentre partono (1.77.0)
// Avvio dell'app. Il resto sta in js/app/: menu, disegno, navigazione, azioni dei pulsanti (elenco in .claude/rules/struttura-app.md)
import { UI } from './state.js';
import { $, today } from './util.js';
import { ic } from './icons.js';
import { extraAlerts } from './domain.js';
import * as store from './store.js';
import { sync, onSync } from './store.js';
import { closeSheet, sheetOpen, toast } from './ui.js';
import { openEdit } from './forms.js';
import { startWizard } from './wizard.js';
import { avviaCentro, dopoDisegno, setNaviga } from './automazioni.js';
import './automazioni-agganci.js';   // automazioni che c'erano già, iscritte al Centro automatico
import './auto-magazzino.js';   // magazzino dalle fatture d'acquisto (1.66.0)
import './auto-latte.js';   // latte dal caseificio (1.66.0)
import './auto-personale.js';        // personale e scadenze (1.66.0)
import './auto-stalla.js';   // Si@lleva dall'archivio del PC e gasolio dei mezzi
import './auto-vigore.js';   // calo del vigore dal satellite (1.97.0)
import './auto-report.js';   // report del mese nel Centro automatico (js/report.js)
import { alTastoIndietro, controllaAggiornamento } from './nativo.js';
import { VERSION } from './version.js';
import { cancello } from './avvio-veloce.js';
import { firmaSync } from './ridisegno.js';
import { initFito } from './fitodb.js';
import { canDictate, dictate } from './nlp.js';
import { avviaBlocco } from './lock.js';
import { setRerender } from './views/conti.js';
import { contiVisibili } from './conti/visibili.js';
import { avviaAvvisi } from './avvisi.js';
import { ultimoResoconto, gravi } from './views/sicurezza.js';
import { nuovi as erroriNuovi } from './views/errori.js';
import { initChiedi } from './chiedi/pannello.js';
import { VIEWS } from './app/pagine.js';
import { pagineChat } from './app/menu.js';
import { syncPill } from './app/stato-barra.js';
import { disegnata, schedule, mostraSync, render } from './app/disegno.js';
import { saveUI, drawer, setTab, goBack } from './app/naviga.js';
import { avviaAggiornamenti } from './app/aggiornamenti.js';
import './app/clic.js';
import './app/caselle.js';
import './app/moduli.js';

// Promemoria della copia di sicurezza (store.copiaDaFare): sta tra gli avvisi della dashboard e porta a La mia azienda → Dati
extraAlerts.push(() => { if (!contiVisibili()) return []; const r = ultimoResoconto(); if (!r || r.stato !== 'rosso') return []; const n = gravi(r) || (r.falle || []).length; return [{ lv: 'bad', area: 'dati', t: 'Sicurezza: ' + n + (n === 1 ? ' problema grave da sistemare' : ' problemi gravi da sistemare'), s: 'Apri la pagina Sicurezza e segui i passi', go: { tab: 'sicurezza' } }]; });
extraAlerts.push(() => { if (!contiVisibili()) return []; const n = erroriNuovi(); return n ? [{ lv: 'warn', area: 'dati', t: n === 1 ? "Un errore nuovo dell'app" : n + " errori nuovi dell'app", s: "Apri Archivio → Errori dell'app per vedere cosa è successo", go: { tab: 'errori' } }] : []; });
extraAlerts.push(() => { const c = store.copiaDaFare(); return c ? [{ lv: 'warn', area: 'dati', t: c.giorni === null ? 'Non hai ancora una copia di sicurezza' : 'Copia di sicurezza di ' + c.giorni + ' giorni fa', s: 'Scarica una copia di tutti i dati e conservala anche fuori da questo dispositivo', go: { tab: 'impostazioni', el: 'datiSez' } }] : []; });

let firma = '';
onSync(() => {
  mostraSync();
  // ogni giro (90 secondi) avvisa due volte: si ridisegna solo se è cambiato qualcosa che si vede (1.98.2). I dati nuovi
  // arrivati da un altro dispositivo li fa ridisegnare store.js. Il Centro automatico va avvisato lo stesso: segue i dati
  // solo a sincronizzazione finita
  // Con la pagina lasciata aperta: giorno nuovo, o mezz'ora dall'ultimo disegno (oggi, scadenze, meteo)
  const f = firmaSync(sync) + today();
  if (f !== firma || Date.now() - disegnata > 18e5) { firma = f; schedule(); } else if (UI.loaded && sync.status !== 'syncing') dopoDisegno();
  if (sync.farm && sync.status === 'ok') import('./allegati.js').then(x => x.inviaInSospeso()).catch(() => { });
});

setRerender(() => render());
import('./tracciabilita.js').then(x => x.setRender(() => render())).catch(err => console.warn(err));
import('./magfatture.js').then(x => x.setRender(() => render())).catch(err => console.warn(err));

/* ---------- avvio ---------- */
(function boot() {
  avviaBlocco();
  initChiedi({ conti: contiVisibili, pagine: pagineChat, dettatura: canDictate() ? dictate : null });
  $('#mapControls').innerHTML = `
    <div class="mapsearch">${ic('search')}<input id="mapSearch" placeholder="Cerca comune, località o coordinate" autocomplete="off" enterkeyhint="search"><div id="mapResults" class="map-results" hidden></div></div>
    <div id="mapWeather" class="map-weather" hidden></div>
    <div class="map-tools"><button class="mtool" data-act="mapDraw" aria-label="Disegna un campo" title="Disegna un campo">${ic('pentagon')}</button><button class="mtool" data-act="mapMulti" aria-label="Seleziona più campi" title="Seleziona più campi (anche Ctrl + clic)">${ic('square-check')}</button><button class="mtool" data-act="mapLayers" aria-label="Livelli mappa" title="Livelli mappa">${ic('layers')}</button><button class="mtool" id="propBtn" data-act="c-prLiv" aria-label="Proprietari dei terreni" title="Proprietari dei terreni" aria-pressed="false" hidden>${ic('users')}</button><button class="mtool" data-act="catSearch" aria-label="Cerca particella catastale" title="Cerca particella (foglio e mappale)">${ic('grid-2x2')}</button><button class="mtool" data-act="mapLocate" aria-label="La mia posizione" title="La mia posizione">${ic('navigation')}</button><button class="mtool" data-act="mapFit" aria-label="Mostra tutti i campi" title="Mostra tutti i campi">${ic('scan-search')}</button><label class="mtool" aria-label="Importa KML o GeoJSON" title="Importa confini da KML, GeoJSON o shapefile">${ic('file-up')}<input type="file" accept=".kml,.geojson,.json,.zip,.shp,application/vnd.google-earth.kml+xml,application/geo+json,application/zip" data-act="mapImport" hidden></label></div>
    <div id="catHint" class="cat-hint" hidden>${ic('grid-2x2')}Avvicinati per vedere le particelle</div>
    <button class="legend-btn" data-act="mapLegend">Legenda ${ic('chevron-left', 'rot')}</button>
    <div id="mapLegend" class="map-legend" hidden></div>
    <button class="map-plus" data-act="mapPlus" aria-label="Aggiungi">${ic('plus')}</button>
    <div id="mapBar" class="map-bar" hidden></div>
    <div id="ndviBar" class="ndvi-bar" hidden></div>
    
    <div id="catCard" class="cat-card" hidden></div>
    <div id="mapCard" class="map-card" hidden></div>`;
  const h = (location.hash || '').slice(1); if (VIEWS[h] || h === 'mappa') UI.tab = h;
  if (UI.area === 'conti' && UI.tab === 'oggi') UI.tab = 'conti';
  const q = new URLSearchParams(location.search).get('azione');
  render();
  initFito();
  cancello(store.tutto, toast);
  store.initStore().then(() => { if (q === 'operazione') startWizard(); else if (q === 'latte') openEdit('latte'); else if (q === 'evento') openEdit('eventi'); avviaCentro(); avviaAvvisi(); });
  window.addEventListener('online', () => { syncPill(); schedule(); });
  window.addEventListener('offline', () => { syncPill(); schedule(); });
  alTastoIndietro(puoTornare => {
    if (sheetOpen()) { closeSheet(); return true; }
    if (document.body.classList.contains('drawer-open')) { drawer(false); return true; }
    if (UI.detail) { if (puoTornare) history.back(); else goBack(); return true; }
    return false;
  });
  controllaAggiornamento(VERSION);
  avviaAggiornamenti();
})();
// Centro automatico (automazioni.js): da un dubbio "Apri" porta alla sua pagina, nella sua area
setNaviga(({ area, tab, sub, el }) => { if (sheetOpen()) closeSheet(); if (area) { UI.area = area; saveUI(); } setTab(tab, sub); const e = el && document.getElementById(el); if (e) e.scrollIntoView(); });
