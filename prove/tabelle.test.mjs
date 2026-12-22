// Prove delle tabelle che si adattano allo schermo (js/tabelle-adatte.js): quali colonne restano in vista. Uso: npm test
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
if (!globalThis.document) globalThis.document = {}; if (!document.addEventListener) document.addEventListener = () => { };
const { colonnaTitolo, ordineChiusura, griglia } = await import(new URL('../js/tabelle-adatte.js', import.meta.url).href);
const col = (nomi, altro = {}) => nomi.split('|').map(h => ({ h, vuota: false, comandi: false, periodo: false, ...altro[h] }));
const chiuse = (c, n) => ordineChiusura(c).slice(0, n).map(i => c[i].h).join('|');

sezione('1. Nome della riga');
const fatt = col('Data|Tipo|Controparte|Numero|Doc.|Imponibile|IVA|Totale|In banca|Righe|Controllo|Pagamento|Scadenza|File');
t('fatture: la ditta', colonnaTitolo(fatt) === 2);
t('cedolini: il dipendente, non il mese', colonnaTitolo(col('Mese|Dipendente|Ore|Netto')) === 1);
t('riepilogo per mese: il mese, non il numero dei dipendenti', colonnaTitolo(col('Mese|Dipendenti|Ore lavorate')) === 0);
t('prodotti: il prodotto, non il fornitore', colonnaTitolo(col('Prodotto|Codice|Fornitore|Importo')) === 0);

sezione('2. Quali colonne si chiudono prima');
t('fatture: documento, banca e righe prima di tutto', chiuse(fatt, 3) === 'Doc.|In banca|Righe', chiuse(fatt, 3));
t('fatture: data, tipo e totale per ultime', ordineChiusura(fatt).slice(-3).map(i => fatt[i].h).sort().join() === 'Data,Tipo,Totale');
t('il nome della riga non si chiude mai', !ordineChiusura(fatt).includes(2));
const c = col('Descrizione|Categoria|UM|Importo|', { Categoria: { comandi: true } });
t('caselle e pulsanti restano in vista', !ordineChiusura(c).some(i => i === 1 || i === 4));
t('una colonna vuota si chiude per prima', chiuse(col('Mese|Doc.|Costo', { Costo: { vuota: true } }), 1) === 'Costo');
t('una colonna già tolta dalla pagina non si conta', (n => colonnaTitolo(n) === 1 && !ordineChiusura(n).includes(0))(col('Campo|Descrizione|Importo', { Campo: { nascosta: true } })));

sezione('3. Celle unite');
const g = griglia([[{ r: 2 }, {}, {}], [{}, {}], [{ c: 2 }, {}]]);
t('ogni cella trova la sua colonna', JSON.stringify(g) === '[[0,1,2],[1,2],[0,2]]', JSON.stringify(g));
fine('tabelle adatte allo schermo');
