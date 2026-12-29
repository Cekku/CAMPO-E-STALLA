// Mappa: stato condiviso fra le sue parti (MP) e preferenze salvate sul dispositivo
import { lsGet, lsSet } from '../util.js';

/** Quello che le parti della mappa si dividono: la mappa di Leaflet, gli strati, il modo in uso e il campo scelto. */
export const MP = {
  map: null, fieldsGroup: null, notesGroup: null, base: {}, overlays: {},   // la mappa e i suoi strati
  sotto: null, esriFuori: null,   // copia sfocata dell'ortofoto e satellite Esri fuori regione
  mode: 'view', selected: null, multi: null,   // modo (view, multi, draw, edit, dividi), campo scelto, campi scelti insieme
  vis: new Map(), sopra: null,   // disegno di ogni campo; campo sotto il puntatore
  editLayer: null, editId: null, drawFor: null, taglio: null,   // disegno o modifica del confine, taglio del campo
  gpsMarker: null, gpsCircle: null, clickMarker: null,
  riservaCat: false,   // catasto lento: si mostrano le immagini
  catLayer: null, catPart: null,   // particella evidenziata
};
export const prefs = Object.assign({ base: 'agea', particelle: false, fogli: false, nomi: true, etichette: false, note: true, colorBy: 'coltura', intensita: 30 }, lsGet('ces.map', {}));
if (!prefs.v2) { prefs.v2 = 1; prefs.base = 'sat2'; prefs.lum = 100; prefs.con = 100; prefs.sat = 100; prefs.cal = 0; delete prefs.satFx; try { localStorage.setItem('ces.map', JSON.stringify(prefs)); } catch (e) { } }
// campi meno coprenti (si vede la foto sotto): il vecchio valore predefinito 70 passa a 40
if (!prefs.v3) { prefs.v3 = 1; if (!prefs.intensita || prefs.intensita === 70) prefs.intensita = 40; try { localStorage.setItem('ces.map', JSON.stringify(prefs)); } catch (e) { } }
// 1.13: sfondi solo Ortofoto FVG, Stradale e Rilievo (tolti Satellite, Satellite 2 e Google) e niente più regolazione dei colori a mano
if (!prefs.v4) { prefs.v4 = 1; if (!['fvg', 'osm', 'topo'].includes(prefs.base)) prefs.base = 'fvg'; ['lum', 'con', 'sat', 'cal'].forEach(k => delete prefs[k]); try { localStorage.setItem('ces.map', JSON.stringify(prefs)); } catch (e) { } }
// 1.23: riempimento leggero come su xFarm; chi aveva il vecchio valore predefinito 40 passa a 15, una scelta diversa resta
if (!prefs.v5) { prefs.v5 = 1; if (!prefs.intensita || prefs.intensita === 40) prefs.intensita = 15; try { localStorage.setItem('ces.map', JSON.stringify(prefs)); } catch (e) { } }
// 1.23.1: niente nomi sui campi, come su xFarm (si rimettono da Livelli mappa → Nomi dei campi)
if (!prefs.v6) { prefs.v6 = 1; prefs.etichette = false; try { localStorage.setItem('ces.map', JSON.stringify(prefs)); } catch (e) { } }
// 1.23.2: riempimento 0,30 come il valore vero di xFarm; chi aveva 15 o il vecchio 40 passa a 30, una scelta diversa resta
if (!prefs.v7) { prefs.v7 = 1; if (!prefs.intensita || prefs.intensita === 15 || prefs.intensita === 40) prefs.intensita = 30; try { localStorage.setItem('ces.map', JSON.stringify(prefs)); } catch (e) { } }

// 1.109: sfondo di partenza le foto AGEA 2023; l'ortofoto della Regione (2017-2020, server spesso fermo) resta da scegliere nei livelli
if (!prefs.v8) { prefs.v8 = 1; if (prefs.base === 'fvg') prefs.base = 'agea'; try { localStorage.setItem('ces.map', JSON.stringify(prefs)); } catch (e) { } }

/** Lo sfondo scelto è una foto dall'alto (AGEA o Regione) e non una carta. */
export const conFoto = () => prefs.base === 'agea' || prefs.base === 'fvg';
export const savePrefs = () => lsSet('ces.map', prefs);
