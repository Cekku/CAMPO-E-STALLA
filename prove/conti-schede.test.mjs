// Prove dei gruppi del Bilancio e del pulsante dei filtri (js/views/conti.js, conti-fatture.js), dati INVENTATI. Uso: npm test
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
const js = new URL('../js/', import.meta.url);
const { S, UI } = await import(new URL('state.js', js).href), C = await import(new URL('views/conti.js', js).href);

sezione('1. Gruppi del Bilancio');
const pagine = C.BILANCIO.flatMap(g => g.pagine);
t('quattro gruppi', C.BILANCIO.map(g => g.nome).join() === 'Risultati,Patrimonio,IVA,Controlli');
t('le 15 pagine ci sono tutte, una volta sola', [...pagine].sort().join() === 'analisi,ce,centri,cespiti,controlli,grafici,indici,iva,mutui,regime,rica,rls,salute,sp,terreni', pagine.join());
t('ogni pagina ha il suo titolo', pagine.every(k => C.SUBS[k]));
t('il menu usa le stesse pagine', C.GRUPPI[1].join() === pagine.join());

const apri = sub => { UI.sub.conti = sub; return C.render().html; };
const acceso = h => (h.match(/data-sub="(\w+)" aria-pressed="true"/) || [])[1];
let h = apri('cespiti');
t('pagina di Patrimonio: gruppo acceso', acceso(h) === 'cespiti');
h = apri('iva');
t('il gruppo riporta all\'ultima pagina vista', /data-sub="cespiti" aria-pressed="false">Patrimonio/.test(h));
t('fuori dal Bilancio niente gruppi', !apri('personale').includes('class="gruppi"'));

sezione('2. Filtri dietro il pulsante');
S.fatture = [{ id: 'f1', tipo: 'Acquisto', data: `${UI.anno}-03-10`, anno: UI.anno, mese: 3, numero: '1', controparte: 'DITTA DI PROVA', imponibile: 10, iva: 1, totale: 11, controllo: 'OK', righe: [{ descrizione: 'MANGIME', categoria: 'Mangimi', importo: 10 }] }];
h = apri('fatture');
t('chiuso e senza numero se non ci sono filtri', /data-f="cf_aperti" data-v="1" aria-expanded="false"/.test(h) && !/Filtri<span/.test(h));
Object.assign(UI.f, { cf_mese: '3', cf_stato: 'verifica', cf_aperti: '1' }); h = apri('fatture');
t('"Togli i filtri" anche con il solo stato', (UI.f.cf_mese = '', apri('fatture').includes('c-cfreset')));
t('dice quanti filtri sono accesi e resta aperto', /Filtri<span class="n">2</.test(h) && h.includes('filtri aperti'));
fine('schede dei Conti');
