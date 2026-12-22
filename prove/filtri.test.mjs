// Prove dei pezzi comuni degli elenchi (js/filtri.js), dati INVENTATI. Uso: npm test
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
const js = new URL('../js/', import.meta.url);
const { UI } = await import(new URL('state.js', js).href), F = await import(new URL('filtri.js', js).href);
const lista = Array.from({ length: 120 }, (_, i) => i);
const valore = h => +(h.match(/data-v="(\d+)">Mostra/) || [])[1];

sezione('1. Elenchi a pezzi');
let p = F.aPezzi(lista, 'prova', 50, 'capi');
t('primi 50, in ordine', p.vista.length === 50 && p.vista[49] === 49);
UI.f.prova = String(valore(p.altri)); p = F.aPezzi(lista, 'prova', 50, 'capi');
t('Mostra altri aggiunge un pezzo', p.vista.length === 100 && p.altri.includes('Mostra altri 20<'));
UI.f.prova = String(valore(p.altri)); p = F.aPezzi(lista, 'prova', 50, 'capi');
t('alla fine ci sono tutti e il pulsante sparisce', p.vista.length === 120 && p.altri === '');
t('elenco corto o vuoto: nessun pulsante', F.aPezzi([1, 2], 'corto', 50, 'capi').altri === '' && F.aPezzi([], 'corto', 50, 'capi').vista.length === 0);
t('il nome del gruppo non rompe la pagina', !F.aPezzi(lista, 'q_"><b>', 50, 'campi').altri.includes('"><b>'));

sezione('2. Pulsante dei filtri');
t('chiuso, senza numero', F.barraFiltri('x') === 'filtri' && F.bottoneFiltri('x').includes('data-v="1" aria-expanded="false"') && !F.bottoneFiltri('x').includes('class="n"'));
UI.f.x = '1';
t('aperto, con il numero dei filtri accesi', F.barraFiltri('x') === 'filtri aperti' && F.bottoneFiltri('x', 2).includes('data-v="" aria-expanded="true"') && F.bottoneFiltri('x', 2).includes('>2</span>'));
fine('filtri ed elenchi a pezzi');
