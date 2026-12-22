// Stato condiviso dell'app: dati, interfaccia, valori derivati
import { lsGet } from './util.js';

export const COLS = ['campi', 'operazioni', 'prodotti', 'movimenti', 'mezzi', 'manutenzioni', 'capi', 'eventi', 'latte', 'razioni', 'note', 'operatori', 'strutture', 'silos', 'misure', 'config', 'fatture', 'bilanci', 'econfig', 'paghe', 'pagamenti', 'invii', 'tracciabilita', 'carichi', 'fonti', 'rassegna', 'mercati', 'sicurezza', 'errori', 'pac', 'suolo', 'divisioni', 'satellite', 'fotovoltaico'];
// Raccolte dei Conti e del Personale (le stesse riservate di js/conti/dati.js): con l'apertura veloce si leggono per ultime
export const COLS_DOPO = ['fatture', 'bilanci', 'econfig', 'paghe', 'pagamenti'];
export const S = {};
COLS.forEach(c => (S[c] = []));

const saved = lsGet('ces.ui', {});
export const UI = {
  tab: 'oggi',
  area: ['stalla', 'conti'].includes(saved.area) ? saved.area : 'campagna',
  sub: Object.assign({ campi: 'elenco', stalla: 'mandria', magazzino: 'prodotti', attivita: 'completate', conti: 'panoramica', notizie: 'panoramica' }, saved.sub || {}),
  view: saved.view || 'griglia',
  detail: null,
  hist: [],
  anno: new Date().getFullYear(),
  f: {},
  loaded: false,
  parziale: false,   // true = campagna e stalla lette, Conti non ancora (js/avvio-veloce.js): non si scrive e non si sincronizza
};

export const D = {}; // dati derivati, ricalcolati a ogni render

export const bus = {
  render: () => {},
  mapUpdate: () => {},
};

export const get = (c, id) => S[c].find(x => x.id === id);
export const azienda = () => S.config.find(c => c.id === 'azienda') || {};
