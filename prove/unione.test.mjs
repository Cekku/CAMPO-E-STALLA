// Prove dell'unione dei dati cambiati da due dispositivi senza rete (js/unione.js, 1.82.0) con dati INVENTATI.
// I risultati attesi sono fatti a mano (scritti nei commenti), non copiati da quello che il codice restituisce.
// Uso: npm test   oppure   node --import ./prove/avvio.mjs prove/unione.test.mjs  (PROVE_TUTTE=1 per vedere anche quelle che passano)
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
const { unisci, decidi, stabile } = await import(new URL('../js/unione.js', import.meta.url).href);
const J = v => JSON.stringify(v);
const ug = (a, b) => stabile(a) === stabile(b);

/* ---------------------------------------------------------------- */
sezione('1. Unione casella per casella');
const base = { nome: 'Vasca A', litri: 100, note: '' };
// A cambia i litri, B le note: tutti e due restano
let u = unisci(base, { nome: 'Vasca A', litri: 120, note: '' }, { nome: 'Vasca A', litri: 100, note: 'pulita' });
t('caselle diverse: si tengono tutte e due', ug(u.data, { nome: 'Vasca A', litri: 120, note: 'pulita' }) && u.conflitti.length === 0, u);
// stessa casella, stesso valore: nessun avviso
u = unisci(base, { ...base, litri: 130 }, { ...base, litri: 130 });
t('stessa casella, stesso valore: niente avviso', ug(u.data, { ...base, litri: 130 }) && u.conflitti.length === 0, u);
// stessa casella, valori diversi: vince questo dispositivo (130), l'altro (140) va nell'avviso
u = unisci(base, { ...base, litri: 130 }, { ...base, litri: 140 });
t('stessa casella, valori diversi: vince il mio', u.data.litri === 130, u);
t('…e l\'altro valore nell\'avviso', u.conflitti.length === 1 && u.conflitti[0].campo === 'litri' && u.conflitti[0].mio === 130 && u.conflitti[0].altro === 140, u.conflitti);
// casella aggiunta dall'altro: resta
u = unisci(base, base, { ...base, colore: 'verde' });
t('casella nuova dell\'altro: resta', u.data.colore === 'verde' && u.conflitti.length === 0, u);
// casella tolta qui (note) mentre l'altro non l'ha toccata: resta tolta
u = unisci(base, { nome: 'Vasca A', litri: 100 }, base);
t('casella tolta qui: resta tolta', !('note' in u.data) && u.conflitti.length === 0, u);
// casella tolta dall'altro (note) mentre qui ho cambiato i litri: note tolta, litri miei
u = unisci(base, { ...base, litri: 90 }, { nome: 'Vasca A', litri: 100 });
t('casella tolta dall\'altro: resta tolta', ug(u.data, { nome: 'Vasca A', litri: 90 }) && u.conflitti.length === 0, u);
// tolta qui, cambiata dall'altro: avviso, vince il mio (tolta)
u = unisci(base, { nome: 'Vasca A', litri: 100 }, { ...base, note: 'rotta' });
t('tolta qui e cambiata dall\'altro: avviso', !('note' in u.data) && u.conflitti.length === 1 && u.conflitti[0].mio === undefined && u.conflitti[0].altro === 'rotta', u);
// elenchi e oggetti si confrontano interi, con le chiavi in qualunque ordine (jsonb le riordina)
const bo = { prodotti: [{ id: 'p1', dose: 2 }], pos: { a: 1, b: 2 } };
u = unisci(bo, { prodotti: [{ id: 'p1', dose: 3 }], pos: { a: 1, b: 2 } }, { pos: { b: 2, a: 1 }, prodotti: [{ dose: 2, id: 'p1' }] });
t('elenco cambiato qui, oggetto con chiavi rimescolate dall\'altro: nessun avviso', u.data.prodotti[0].dose === 3 && u.conflitti.length === 0, u);
u = unisci(bo, { ...bo, prodotti: [{ id: 'p1', dose: 3 }] }, { ...bo, prodotti: [{ id: 'p1', dose: 4 }] });
t('elenco cambiato da tutti e due: un avviso sull\'elenco intero', u.conflitti.length === 1 && u.conflitti[0].campo === 'prodotti' && u.data.prodotti[0].dose === 3, u);
// 0, '' e false non sono "vuoto": cambiare 5 → 0 qui conta come modifica
u = unisci({ q: 5, ok: true }, { q: 0, ok: true }, { q: 5, ok: false });
t('0 e false sono valori veri', u.data.q === 0 && u.data.ok === false && u.conflitti.length === 0, u);
// base mancante (null): tutto vale come cambiato da tutti e due
u = unisci(null, { a: 1, b: 2 }, { a: 1, c: 3 });
t('senza base: unione delle caselle, uguali senza avviso', ug(u.data, { a: 1, b: 2, c: 3 }) && u.conflitti.length === 0, u);

/* ---------------------------------------------------------------- */
sezione('2. Cosa inviare (decidi)');
const loc = (data, b, deleted = false) => ({ data, base: b, deleted });
// niente base (record nuovo o copia caricata): si invia com'è, anche se nel cloud c'è altro
let d = decidi(loc({ x: 1 }, undefined), { data: { x: 2 }, deleted: false });
t('senza base: come prima, vince il mio intero', ug(d.data, { x: 1 }) && !d.deleted && !d.avviso, d);
// niente nel cloud: si invia com'è
d = decidi(loc({ x: 1 }, { x: 0 }), null);
t('niente nel cloud: si invia com\'è', ug(d.data, { x: 1 }) && !d.avviso, d);
// cloud uguale alla base (nessuno l'ha toccato): si invia com'è
d = decidi(loc({ x: 1, y: 'a' }, { x: 0, y: 'a' }), { data: { y: 'a', x: 0 }, deleted: false });
t('cloud fermo alla base: si invia com\'è', ug(d.data, { x: 1, y: 'a' }) && !d.avviso, d);
// cloud cambiato in un'altra casella: unione senza avviso
d = decidi(loc({ x: 1, y: 'a' }, { x: 0, y: 'a' }), { data: { x: 0, y: 'b' }, deleted: false });
t('cloud cambiato altrove: unione', ug(d.data, { x: 1, y: 'b' }) && !d.deleted && !d.avviso, d);
// cloud cambiato nella stessa casella: unione con avviso 'campi'
d = decidi(loc({ x: 1, y: 'a' }, { x: 0, y: 'a' }), { data: { x: 7, y: 'a' }, deleted: false });
t('stessa casella: avviso campi', d.data.x === 1 && d.avviso && d.avviso.tipo === 'campi' && d.avviso.conflitti[0].altro === 7, d);
// cancellato qui, nel cloud fermo alla base: si cancella
d = decidi(loc({}, { x: 0 }, true), { data: { x: 0 }, deleted: false });
t('cancellato qui, nessuno l\'ha toccato: si cancella', d.deleted === true && !d.avviso, d);
// cancellato qui, ma l'altro l'aveva cambiato: resta con i suoi dati, avviso 'tenuto'
d = decidi(loc({}, { x: 0 }, true), { data: { x: 5 }, deleted: false });
t('cancellato qui, cambiato dall\'altro: tenuto', d.deleted === false && ug(d.data, { x: 5 }) && d.avviso.tipo === 'tenuto', d);
// cancellato da tutti e due
d = decidi(loc({}, { x: 0 }, true), { data: { x: 0 }, deleted: true });
t('cancellato da tutti e due: cancellato, niente avviso', d.deleted === true && !d.avviso, d);
// l'altro l'ha cancellato, qui cambiato: torna con i miei dati, avviso 'rimesso'
d = decidi(loc({ x: 2 }, { x: 0 }), { data: { x: 0 }, deleted: true });
t('cancellato dall\'altro, cambiato qui: rimesso', d.deleted === false && ug(d.data, { x: 2 }) && d.avviso.tipo === 'rimesso', d);
// base null (qui era cancellato, l'ho rifatto) e nel cloud l'altro l'ha rifatto anche lui: unione delle caselle
d = decidi(loc({ x: 2, a: 1 }, null), { data: { x: 3, b: 1 }, deleted: false });
t('rifatto da tutti e due: unione e avviso sulla casella diversa', ug(d.data, { x: 2, a: 1, b: 1 }) && d.avviso.tipo === 'campi' && d.avviso.conflitti.length === 1, d);
// base null e nel cloud ancora cancellato: si invia com'è, senza avviso
d = decidi(loc({ x: 2 }, null), { data: {}, deleted: true });
t('rifatto qui, nel cloud ancora cancellato: niente avviso', ug(d.data, { x: 2 }) && !d.deleted && !d.avviso, d);

/* ---------------------------------------------------------------- */
sezione('3. Due telefoni, giro completo');
// Una scheda di un capo: il telefono A (stalla) segna il peso, il telefono B (ufficio) corregge il nome.
// Tutti e due partono dalla stessa versione; B invia per primo, poi A.
const v0 = { numero: 'IT000', nome: 'Stella', peso: 600 };
const B = { ...v0, nome: 'Stellina' };
let cloud = decidi(loc(B, v0), { data: v0, deleted: false });          // B: cloud fermo → B intero
t('B invia per primo: nel cloud la sua versione', ug(cloud.data, B) && !cloud.avviso, cloud);
const A = { ...v0, peso: 640 };
const fin = decidi(loc(A, v0), { data: cloud.data, deleted: false });  // A: unione con quello di B
// a mano: numero IT000, nome Stellina (di B), peso 640 (di A), nessun avviso
t('A invia dopo: tiene nome di B e peso di A', ug(fin.data, { numero: 'IT000', nome: 'Stellina', peso: 640 }) && !fin.avviso, fin);
// prima (vinceva l'ultimo intero) il nome di B si sarebbe perso: lo ricontrolla la prova sopra (nome = Stellina)
t('il nome di B non si perde', fin.data.nome === 'Stellina', fin.data);

fine('Unione dei dati fra dispositivi');
