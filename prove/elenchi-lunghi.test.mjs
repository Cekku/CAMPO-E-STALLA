// Elenchi lunghi (js/conti/tabelle.js): prime 100 righe e "Mostra altre"; totali, ordine ed esportazione su tutte.
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
const ROOT = new URL('../js', import.meta.url).href;
const { UI } = await import(ROOT + '/state.js');
const { tabella, mostraAltre, primeRighe, registro, ordina } = await import(ROOT + '/conti/tabelle.js');

UI.area = 'conti'; UI.tab = 'conti'; UI.sub.conti = 'prodotti'; UI.anno = 2025;
const righe = n => Array.from({ length: n }, (_, i) => ({ nome: 'R' + (i + 1), v: i + 1 }));
const def = (n, altro = {}) => ({ title: 'P', cols: [{ k: 'nome', h: 'Nome' }, { k: 'v', h: 'Valore', fmt: 'n' }], rows: righe(n), tot: { nome: 'Totale', v: n * (n + 1) / 2 }, ...altro });
const quante = html => (html.split('<tbody>')[1].split('</tbody>')[0].match(/<tr/g) || []).length;

sezione('1. Quante righe si disegnano');
t('120 righe: tutte, senza pulsante', quante(tabella('a', def(120))) === 120 && !tabella('a', def(120)).includes('c-tAltre'));
let h = tabella('a', def(121));
t('121 righe: 100 e solo "Mostra tutte" (ne restano 21)', quante(h) === 100 && h.includes('Mostra tutte') && !h.includes('Mostra altre'));
h = tabella('a', def(500));
t('500 righe: 100, "Mostra altre" e quante sono', quante(h) === 100 && h.includes('Mostra altre 100') && h.includes('Prime 100 righe su 500'));
t('il totale è di tutte le righe (125.250)', h.split('<tfoot>')[1].includes('125.250'));
t("l'esportazione ha tutte le righe", registro.get('a').rows.length === 500);

sezione('2. Mostra altre, mostra tutte, cambio di pagina');
mostraAltre('a'); t('dopo un tocco: 200', quante(tabella('a', def(500))) === 200);
t('le altre tabelle della pagina restano a 100', quante(tabella('b', def(500))) === 100);
mostraAltre('a', true); t('mostra tutte: 500', quante(tabella('a', def(500))) === 500);
UI.sub.conti = 'fornitori'; tabella('b', def(500)); UI.sub.conti = 'prodotti';
t('tornando sulla pagina si riparte da 100', quante(tabella('a', def(500))) === 100);
mostraAltre('a'); UI.anno = 2024; t('altro anno: si riparte da 100', quante(tabella('a', def(500))) === 100);

sezione('3. Ordine e casi da mostrare interi');
ordina('a', 'v'); h = tabella('a', def(500));
t('ordinata dal più grande: la prima è la riga 500', h.split('<tbody>')[1].startsWith('<tr><td class="t">R500<'), h.split('<tbody>')[1].slice(0, 60));
t('con le caselle da spuntare: tutte', quante(tabella('c', def(500, { cols: [{ k: 'sel', h: 'Scegli', html: () => 'x' }, { k: 'nome', h: 'Nome' }] }))) === 500);
t('con tutte: true: tutte', quante(tabella('d', def(500, { tutte: true }))) === 500);
t('primeRighe non cambia l\'elenco che riceve', (() => { const r = righe(300); primeRighe('e', r); return r.length === 300; })());
fine('elenchi-lunghi');
