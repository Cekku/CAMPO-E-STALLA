// Prove del fotovoltaico (js/fotovoltaico.js): lettura dell'Excel, unione senza doppioni, totali e giorni mancanti.
// Valori INVENTATI. L'orologio delle prove è fermo al 25/11/2026.
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
const ROOT = new URL('../js', import.meta.url).href;
const F = await import(ROOT + '/fotovoltaico.js');
const { scriviGriglia, leggiXlsx } = await import(ROOT + '/conti/xlsx.js');

const riga = (...v) => ({ cells: v.map(x => (x == null ? null : { v: x })) });
const TIT = ['Data', 'Immessa in rete (kWh)', 'Consumata direttamente (kWh)', 'Non ripartita (kWh)', 'Produzione totale (kWh)', 'Nota'];
const leggi = async (...fogli) => { const b = await scriviGriglia(fogli.map((rows, i) => ({ name: 'F' + i, rows, widths: TIT.map(() => 12) }))); return F.leggiProduzione(await leggiXlsx(new Uint8Array(await b.arrayBuffer()))); };
const uguale = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const errore = async f => { try { await f(); return ''; } catch (e) { return e.message; } };

sezione('1. Lettura');
const mesi = [riga('Produzione per mese'), riga('Mese', 'Immessa in rete', 'Consumata direttamente'), riga('01/2026', 10, 20)];
const l = await leggi(mesi, [riga(...TIT), riga('30/01/2026', 10.5, 20.25, null, 0), riga('31/01/2026', null, null, null, null, 'Nessun dato sul sito'), riga('01/02/2026', 1, 2, 3, 6, 'Giornata parziale'),
  riga('2026-02-02', '1.234,5', 0), riga('31/02/2026', 5, 5), riga('26/11/2026', 5, 5), riga('03/02/2026', -4, 5), riga('Totale', 99, 99)]);
t('giorni letti dal foglio giusto', uguale([...l.giorni.keys()], ['2026-01-30', '2026-02-01', '2026-02-02']));
t('il totale si rifà dalle parti anche se la formula vale 0', uguale(l.giorni.get('2026-01-30'), { r: 10.5, c: 20.25, t: 30.75 }));
t('giornata parziale', uguale(l.giorni.get('2026-02-01'), { r: 1, c: 2, s: 3, t: 6, p: 1 }));
t('numero all\'italiana scritto come testo', l.giorni.get('2026-02-02').t === 1234.5);
t('giorno senza dati contato, non salvato come zero', l.senza === 1);
t('data impossibile, futura e valore negativo scartati', l.scartate === 3, l.scartate);
const z = await leggi([riga(...TIT), riga('01/03/2026', 0, 0, null, 0)]);
t('uno zero vero resta', z.giorni.get('2026-03-01').t === 0);
const serie = F.leggiProduzione({ X: { A1: 'Data', B1: 'Produzione (kWh)', A2: 46023, B2: 12 } });
t('data di Excel e solo il totale', uguale([...serie.giorni], [['2026-01-01', { t: 12 }]]));
t('MWh rifiutati', /kWh/.test(await errore(() => leggi([riga('Data', 'Produzione (MWh)'), riga('01/03/2026', 1)]))));
t('foglio senza produzione rifiutato', /Data/.test(await errore(() => leggi(mesi))));

const parte = await leggi([riga('Data', 'Prelevata dalla rete (kWh)', 'Consumo totale (kWh)', 'Immessa in rete (kWh)', 'Produzione (kWh)'), riga('01/03/2026', 50, 120, 30, 100)]);
t('energia comprata ignorata, totale scritto rispettato', uguale(parte.giorni.get('2026-03-01'), { r: 30, t: 100, c: 70 }));
t('solo immessa in rete: rifiutato', /Data/.test(await errore(() => leggi([riga('Data', 'Immessa in rete (kWh)'), riga('01/03/2026', 30)]))));
const due = await leggi([riga('Data', 'Produzione (kWh)'), riga('01/03/2025', 5)], [riga('Data', 'Produzione (kWh)'), riga('01/03/2026', 6)]);
t('un foglio per anno: letti tutti e due', due.giorni.size === 2);

sezione('2. Unione senza doppioni');
const u1 = F.unisciProduzione(l.giorni, []);
t('primo carico: un record al mese', uguale([u1.nuovi, u1.mesi.map(m => m.id)], [3, ['fv-2026-01', 'fv-2026-02']]));
const u2 = F.unisciProduzione(l.giorni, u1.mesi);
t('stesso file: niente da scrivere', uguale([u2.nuovi, u2.aggiornati, u2.uguali, u2.mesi.length], [0, 0, 3, 0]));
const u3 = F.unisciProduzione(new Map([['2026-02-01', { r: 5, c: 5, t: 10 }], ['2026-02-02', { r: 1, c: 1, t: 2 }], ['2026-02-04', { t: 7 }]]), u1.mesi);
t('nuovo, aggiornato e lasciato', uguale([u3.nuovi, u3.aggiornati, u3.tenuti], [1, 1, 1]));
const feb = u3.mesi[0].giorni;
t('parziale completato, valore più basso ignorato', uguale([feb['01'], feb['02'].t, feb['04'].t], [{ r: 5, c: 5, t: 10 }, 1234.5, 7]));
t('i record salvati non si toccano', u1.mesi[1].giorni['01'].t === 6 && !u1.mesi[1].giorni['04']);

const u4 = F.unisciProduzione(new Map([['2026-01-30', { t: 30.8 }]]), u1.mesi);
t('un file con il solo totale non cancella la divisione salvata', u4.uguali === 1 && !u4.mesi.length);

sezione('3. Totali e giorni mancanti');
const g = F.giorniProduzione([u3.mesi[0], u1.mesi[0]]);
t('in ordine di data', uguale(g.map(x => x.data), ['2026-01-30', '2026-02-01', '2026-02-02', '2026-02-04']));
t('giorni mancanti', uguale(F.giorniMancanti(g), ['2026-01-31', '2026-02-03']));
t('totali', uguale(F.totali(g), { n: 4, r: 1250, c: 25.25, s: 0, t: 1282.25 }));
fine('fotovoltaico');
