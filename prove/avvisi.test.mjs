// Prove degli avvisi sul telefono con dati INVENTATI:
//  - coda dei prossimi avvisi calcolata dall'app (js/avvisi.js: vociTutti, vociConti) da campi, mezzi, magazzino e fatture finti;
//  - regole comuni (supabase/functions/_shared/avvisi.js: vociScadenza, daMandare, componi, relativo);
//  - cifratura Web Push e firma VAPID (supabase/functions/_shared/webpush.js), controllate con un ricevitore scritto con node:crypto
//    (createECDH, hkdfSync, aes-128-gcm: strada diversa da quella del codice, così un errore non si ripete uguale nei due).
// I risultati attesi sono fatti a mano (scritti nei commenti). Oggi (orologio fermo di avvio.mjs) è mercoledì 25/11/2026.
// Uso: npm test   oppure   node --import ./prove/avvio.mjs prove/avvisi.test.mjs  (PROVE_TUTTE=1 per vedere anche quelle che passano)
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
import nodeCrypto from 'node:crypto';
const ROOT = new URL('../js', import.meta.url).href;
const SH = new URL('../supabase/functions/_shared', import.meta.url).href;
const { S } = await import(ROOT + '/state.js');
const { derive } = await import(ROOT + '/domain.js');
const AV = await import(ROOT + '/avvisi.js');
const R = await import(SH + '/avvisi.js');
const W = await import(SH + '/webpush.js');

const T = '2026-11-25';
const per = (voci, k) => voci.find(v => v.k === k);
const chiavi = voci => voci.map(v => v.k).sort();

/* ---------------- regole comuni ---------------- */
sezione('relativo');
t('relativo: oggi', R.relativo(T, T) === 'oggi');
t('relativo: domani', R.relativo('2026-11-26', T) === 'domani');
t('relativo: fra 7 giorni con la data', R.relativo('2026-12-02', T) === 'fra 7 giorni (2/12)', R.relativo('2026-12-02', T));
t('relativo: scaduta', R.relativo('2026-11-20', T) === 'scaduta dal 20/11');

sezione('vociScadenza');
// revisione il 10/12 (fra 15 giorni), anticipi 30, 7, 0: il 30 (10/11) è passato → oggi; il 7 il 3/12; lo 0 il 10/12
let v = R.vociScadenza('x', '2026-12-10', [30, 7, 0], T, { t: 'mezzi' });
t('scadenza: tre voci', v.length === 3, v);
t('scadenza: anticipo passato mandato oggi', per(v, 'x:2026-12-10:30') && per(v, 'x:2026-12-10:30').d === T);
t('scadenza: 7 giorni prima', per(v, 'x:2026-12-10:7') && per(v, 'x:2026-12-10:7').d === '2026-12-03');
t('scadenza: il giorno stesso', per(v, 'x:2026-12-10:0') && per(v, 'x:2026-12-10:0').d === '2026-12-10');
t('scadenza: valida fino alla scadenza', v.every(x => x.fino === '2026-12-10' && x.quando === '2026-12-10' && x.t === 'mezzi'));
// fra 2 giorni (27/11): passati il 30 e il 7 → solo il più vicino (7) oggi, più il giorno stesso
v = R.vociScadenza('y', '2026-11-27', [30, 7, 0], T, {});
t('scadenza vicina: solo l\'anticipo passato più vicino', chiavi(v).join() === 'y:2026-11-27:0,y:2026-11-27:7', chiavi(v));
// scaduta: una voce sola da oggi per 30 giorni
v = R.vociScadenza('z', '2026-11-01', [30, 7, 0], T, {});
t('scaduta: una voce', v.length === 1 && v[0].k === 'z:2026-11-01:scaduta' && v[0].d === T && v[0].fino === '2026-12-25', v);
t('data non valida: niente', R.vociScadenza('w', '1/12/2026', [7], T, {}).length === 0);

sezione('daMandare');
const coda = {
  tutti: [
    { k: 'a', t: 'carenza', d: T, fino: T, tx: 'A' },
    { k: 'b', t: 'mezzi', d: '2026-11-20', fino: '2026-11-30', tx: 'B', quando: '2026-11-30' },
    { k: 'c', t: 'magazzino', d: '2026-11-26', fino: '2026-11-30', tx: 'C' },            // domani: non ancora
    { k: 'd', t: 'mezzi', d: '2026-11-01', fino: '2026-11-24', tx: 'D' },                // scaduta ieri: non più
    { k: 'f0', t: 'fatture', d: T, fino: T, tx: 'fattura nella coda sbagliata' },        // fattura in config: mai a un membro
  ],
  conti: [
    { k: 'f1', t: 'fatture', d: T, fino: '2026-11-28', tx: 'Fattura 1 di Ditta, 100 €', quando: '2026-11-28' },
    { k: 'f2', t: 'fatture', scaduta: true, d: T, fino: '2027-01-24', tx: 'Fattura 2', quando: '2026-11-01' },
  ],
};
let m = R.daMandare({ coda, ruolo: 'titolare', scelte: {}, oggi: T, inviati: new Set() });
t('titolare: voci di oggi, scaduta del lunedì fuori di mercoledì', chiavi(m).join() === 'a,b,f0,f1', chiavi(m));
m = R.daMandare({ coda, ruolo: 'membro', scelte: {}, oggi: T, inviati: new Set() });
t('membro: niente fatture, neanche messe nella coda di tutti', chiavi(m).join() === 'a,b', chiavi(m));
m = R.daMandare({ coda, ruolo: 'lettore', scelte: {}, oggi: T, inviati: new Set() });
t('lettore: carenza e mezzi', chiavi(m).join() === 'a,b', chiavi(m));
m = R.daMandare({ coda, ruolo: 'sconosciuto', scelte: {}, oggi: T, inviati: new Set() });
t('ruolo sconosciuto: niente', m.length === 0);
m = R.daMandare({ coda, ruolo: 'titolare', scelte: { mezzi: false, fatture: false }, oggi: T, inviati: new Set() });
t('scelte: tipi spenti fuori', chiavi(m).join() === 'a', chiavi(m));
m = R.daMandare({ coda, ruolo: 'titolare', scelte: {}, oggi: T, inviati: new Set(['a', 'f1']) });
t('già mandate fuori', chiavi(m).join() === 'b,f0', chiavi(m));
// lunedì 30/11: entra la scaduta (chiave del riepilogo ft:scadute:<giorno>) e c (dal 26 al 30); a e f1 non valgono più (fino passato)
m = R.daMandare({ coda, ruolo: 'titolare', scelte: {}, oggi: '2026-11-30', inviati: new Set() });
t('lunedì: riepilogo delle scadute', chiavi(m).join() === 'b,c,f2', chiavi(m));
m = R.daMandare({ coda, ruolo: 'titolare', scelte: {}, oggi: '2026-11-30', inviati: new Set(['ft:scadute:2026-11-30']) });
t('lunedì: riepilogo già mandato', chiavi(m).join() === 'b,c', chiavi(m));
t('coda vuota o rotta', R.daMandare({ coda: { tutti: [null, {}] }, ruolo: 'titolare', oggi: T }).length === 0);

sezione('componi');
t('niente voci: niente notifica', R.componi([], { oggi: T }) === null);
let n = R.componi([{ k: 'b', t: 'mezzi', tx: 'Revisione · Trattore', quando: '2026-12-02', go: { type: 'mezzo', id: 'm1' } }], { oggi: T });
t('una voce: titolo del tipo, testo con quando, apre il mezzo', n.titolo === 'Mezzi' && n.testo === 'Revisione · Trattore: fra 7 giorni (2/12)' && n.go.type === 'mezzo' && n.tag === 'ces-' + T, n);
const vf = [{ k: 'f1', t: 'fatture', tx: 'Fattura 1 di Ditta Finta, 100 €', quando: T }, { k: 'f2', t: 'fatture', scaduta: true, tx: 'Fattura 2 di Altra Ditta, 50 €', quando: '2026-11-01' }];
n = R.componi(vf, { oggi: '2026-11-30' });
t('fatture senza dettagli: niente fornitori né importi', !/Ditta|€/.test(n.titolo + n.testo), n);
t('fatture senza dettagli: due righe generiche', /Una fattura da pagare in scadenza/.test(n.testo) && /Una fattura scaduta/.test(n.testo), n.testo);
t('fatture: chiavi da segnare (scaduta → riepilogo del giorno)', n.chiavi.join() === 'f1,ft:scadute:2026-11-30', n.chiavi);
n = R.componi([vf[0]], { oggi: T, dettagli: true });
t('fatture con dettagli: fornitore e importo', n.testo === 'Fattura 1 di Ditta Finta, 100 €: oggi' && n.go.sub === 'fatture', n);
n = R.componi([{ k: 'a', t: 'carenza', tx: 'Campo: finita la carenza', go: { type: 'campo' } }, ...vf], { oggi: T });
t('più voci: titolo con il numero, apre la dashboard', n.titolo === 'Campo e Stalla: 3 cose per oggi' && n.go.tab === 'oggi' && n.testo.split('\n').length === 3, n);
t('carenza: senza "quando" in coda', n.testo.startsWith('• Campo: finita la carenza\n'), n.testo);
const molte = Array.from({ length: 9 }, (_, i) => ({ k: 'k' + i, t: 'mezzi', tx: 'Voce ' + i }));
n = R.componi(molte, { oggi: T });
t('più di 6 righe: le altre contate', n.testo.split('\n').length === 7 && n.testo.endsWith('…e altre 3'), n.testo);
t('scelte predefinite del titolare', JSON.stringify(R.sceltePredefinite('titolare')) === '{"dettagli":false,"carenza":true,"mezzi":true,"magazzino":true,"fatture":true}');

/* ---------------- coda calcolata dall'app ---------------- */
sezione('vociTutti');
S.campi = [{ id: 'c1', nome: 'Campo Lungo' }, { id: 'c2', nome: 'Campo Corto' }, { id: 'c3', nome: 'Campo Vecchio' }];
S.prodotti = [
  { id: 'fito', nome: 'Fungicida Finto', unita: 'l', carenza: 20, categoria: 'Fitosanitario' },
  { id: 'fito2', nome: 'Insetticida Finto', unita: 'l', carenza: 3, categoria: 'Fitosanitario' },
  { id: 'mais', nome: 'Farina di mais', unita: 'kg', giacenzaIniziale: 100, categoria: 'Alimento' },
  { id: 'min', nome: 'Minerali', unita: 'kg', giacenzaIniziale: 5, scortaMin: 10, categoria: 'Alimento' },
  { id: 'liq', nome: 'Liquame', unita: 'm³', giacenzaIniziale: 0, scortaMin: 10, categoria: 'Effluente' },
];
S.operazioni = [
  // c1: trattato il 20/11 con 20 giorni di carenza → finisce il 10/12, si raccoglie dall'11/12
  { id: 'o1', campoId: 'c1', prodottoId: 'fito', data: '2026-11-20', tipo: 'Trattamento' },
  // c2: carenza già finita (10/11 + 3 = 13/11) → niente
  { id: 'o2', campoId: 'c2', prodottoId: 'fito2', data: '2026-11-10', tipo: 'Trattamento' },
  // c3: trattamento solo pianificato → niente
  { id: 'o3', campoId: 'c3', prodottoId: 'fito', data: '2026-11-24', tipo: 'Trattamento', stato: 'Pianificata' },
];
S.mezzi = [
  { id: 'm1', nome: 'Rimorchio Finto', tipo: 'Rimorchio', scadenzaRevisione: '2026-12-10', scadenzaAssicurazione: '2026-11-01', controlloFunzionale: '2027-03-01', scadenze: [{ titolo: 'Bollo', data: '2026-11-27' }] },
];
S.movimenti = [];
S.capi = []; S.silos = [];
// mais: 100 kg, razione di 10 capi × 1 kg = 10 kg al giorno → finisce fra 10 giorni (5/12): avviso a 7 giorni il 28/11, a 3 il 2/12
S.razioni = [{ id: 'r1', nome: 'Razione finta', capi: 10, ingredienti: [{ prodottoId: 'mais', kg: 1 }] }];
derive();
const vt = AV.vociTutti(T);
const cr = per(vt, 'cr:c1:2026-12-10');
t('carenza: voce il giorno dopo la fine', cr && cr.t === 'carenza' && cr.d === '2026-12-11' && cr.fino === '2026-12-12' && cr.go.id === 'c1', cr);
t('carenza: testo con campo e prodotto', cr && cr.tx === 'Campo Lungo: finita la carenza di Fungicida Finto, da oggi si può raccogliere', cr && cr.tx);
t('carenza: finita o pianificata fuori', !vt.some(x => /^cr:c[23]/.test(x.k)));
const mz = vt.filter(x => x.t === 'mezzi').map(x => x.k).sort();
t('mezzi: revisione (3), assicurazione scaduta (1), bollo (2), controllo funzionale oltre 60 giorni fuori', mz.join() === [
  'mz:m1:s0:Bollo:2026-11-27:0', 'mz:m1:s0:Bollo:2026-11-27:7',
  'mz:m1:scadenzaAssicurazione:2026-11-01:scaduta',
  'mz:m1:scadenzaRevisione:2026-12-10:0', 'mz:m1:scadenzaRevisione:2026-12-10:30', 'mz:m1:scadenzaRevisione:2026-12-10:7'].join(), mz);
t('mezzi: testo e pagina', per(vt, 'mz:m1:scadenzaRevisione:2026-12-10:7').tx === 'Revisione · Rimorchio Finto' && per(vt, 'mz:m1:scadenzaRevisione:2026-12-10:7').go.type === 'mezzo');
const g7 = per(vt, 'mg:mais:x:7'), g3 = per(vt, 'mg:mais:x:3');
t('magazzino: 7 giorni prima della fine', g7 && g7.d === '2026-11-28' && g7.quando === '2026-12-05' && g7.tx === 'Farina di mais finisce', g7);
t('magazzino: 3 giorni prima', g3 && g3.d === '2026-12-02' && g3.fino === '2026-12-05', g3);
const gm = per(vt, 'mg:min:x:min');
t('magazzino: sotto la scorta minima oggi', gm && gm.d === T && /sotto la scorta minima \(5 kg\)/.test(gm.tx), gm);
t('magazzino: effluenti fuori', !vt.some(x => x.k.startsWith('mg:liq')));
t('magazzino: niente fatture nella coda di tutti', !vt.some(x => x.t === 'fatture'));
t('coda in ordine di giorno', vt.every((x, i) => !i || vt[i - 1].d <= x.d));
// mais quasi finito (20 kg, fra 2 giorni): UNA voce sola oggi (prima della revisione ne uscivano due uguali)
S.movimenti = [{ id: 'mv1', prodottoId: 'mais', tipo: 'Scarico', quantita: 80, data: '2026-11-20' }]; derive();
let vt2 = AV.vociTutti(T);
const mais2 = vt2.filter(x => x.k.startsWith('mg:mais:'));
t('magazzino quasi finito: una voce sola, oggi', mais2.length === 1 && mais2[0].k === 'mg:mais:x:3' && mais2[0].d === T && mais2[0].quando === '2026-11-27', mais2);
// minerali sotto la scorta e anche in razione (5 kg, 1 kg al giorno → finisce il 30/11, avvisi oggi e il 27/11): solo "finisce", non anche "sotto la scorta"
S.razioni = [...S.razioni, { id: 'r2', nome: 'Minerali', capi: 1, ingredienti: [{ prodottoId: 'min', kg: 1 }] }]; derive();
vt2 = AV.vociTutti(T);
t('magazzino: finisce e sotto la scorta → niente voce della scorta', vt2.filter(x => x.k.startsWith('mg:min:')).map(x => x.k).join() === 'mg:min:x:7,mg:min:x:3', vt2.filter(x => x.k.startsWith('mg:min:')).map(x => x.k));
// ricomprato il 24/11 (+100 kg): chiave nuova, così un nuovo "sta per finire" non resta bloccato dal mese di attesa
S.razioni = S.razioni.filter(r => r.id !== 'r2');
S.movimenti = [{ id: 'mv1', prodottoId: 'mais', tipo: 'Scarico', quantita: 80, data: '2026-11-20' }, { id: 'mv2', prodottoId: 'mais', tipo: 'Carico', quantita: 30, data: '2026-11-24' }, { id: 'mv3', prodottoId: 'mais', tipo: 'Carico', quantita: 10, data: '2026-11-02' }]; derive();
vt2 = AV.vociTutti(T);
t('magazzino ricomprato: chiave con l\'ultimo carico', vt2.some(x => x.k === 'mg:mais:2026-11-24:3'), vt2.filter(x => x.k.startsWith('mg:mais')).map(x => x.k));
S.movimenti = []; derive();
// carenza con un prodotto senza nome: niente "undefined" nel testo
S.prodotti.push({ id: 'fito3', unita: 'l', carenza: 30, categoria: 'Fitosanitario' });
S.operazioni.push({ id: 'o4', campoId: 'c2', prodottoId: 'fito3', data: '2026-11-24', tipo: 'Trattamento' }); derive();
const cr2 = AV.vociTutti(T).find(x => x.k.startsWith('cr:c2:'));
t('carenza senza nome del prodotto', cr2 && cr2.tx === 'Campo Corto: finita la carenza, da oggi si può raccogliere', cr2 && cr2.tx);
S.prodotti = S.prodotti.filter(p => p.id !== 'fito3'); S.operazioni = S.operazioni.filter(o => o.id !== 'o4'); derive();

sezione('vociConti');
S.fatture = [
  { id: 'f1', tipo: 'Acquisto', numero: '12', controparte: 'Ditta Finta', totale: 1000, scadenza: '2026-11-27' },           // fra 2 giorni
  { id: 'f2', tipo: 'Acquisto', numero: '7', controparte: 'Altra Ditta', totale: 200, scadenza: '2026-11-10' },            // scaduta
  { id: 'f3', tipo: 'Acquisto', numero: '9', controparte: 'Pagata Srl', totale: 300, scadenza: '2026-11-30', pagamentiBanca: [{ importo: 300 }] },
  { id: 'f4', tipo: 'Vendita', numero: '1', controparte: 'Cliente', totale: 500, scadenza: '2026-11-30' },                  // da incassare: fuori
  { id: 'f5', tipo: 'Acquisto', numero: '3', controparte: 'In Parte', totale: 400, scadenza: '2026-12-20', pagamentiBanca: [{ importo: 150 }] },
  { id: 'f6', tipo: 'Acquisto', numero: '4', controparte: 'Senza Data', totale: 100 },
  { id: 'f7', tipo: 'Acquisto', numero: '5', controparte: 'Lontana', totale: 100, scadenza: '2027-03-01' },                // oltre 60 giorni
];
const vc = AV.vociConti(T);
t('fatture: chiavi', chiavi(vc).join() === ['ft:f1:2026-11-27:0', 'ft:f1:2026-11-27:3', 'ft:f2:scaduta', 'ft:f5:2026-12-20:0', 'ft:f5:2026-12-20:3'].join(), chiavi(vc));
t('fatture: 3 giorni prima passato → oggi', per(vc, 'ft:f1:2026-11-27:3').d === T);
t('fatture: scaduta segnata per il lunedì', per(vc, 'ft:f2:scaduta').scaduta === true);
t('fatture: residuo di quella pagata in parte (250)', /^Fattura 3 di In Parte, 250 €$/.test(per(vc, 'ft:f5:2026-12-20:0').tx), per(vc, 'ft:f5:2026-12-20:0').tx);
t('fatture: aprono le fatture non pagate', vc.every(x => x.go.sub === 'fatture' && x.go.v === 'nonpagate'));
// percorso completo: dalla coda dell'app alla notifica di oggi del titolare e di un membro
m = R.daMandare({ coda: { tutti: vt, conti: vc }, ruolo: 'titolare', scelte: R.sceltePredefinite('titolare'), oggi: T, inviati: new Set() });
t('oggi al titolare: revisione 30 gg, assicurazione, bollo 7 gg, minerali, fattura f1', chiavi(m).join() === ['ft:f1:2026-11-27:3', 'mg:min:x:min', 'mz:m1:s0:Bollo:2026-11-27:7', 'mz:m1:scadenzaAssicurazione:2026-11-01:scaduta', 'mz:m1:scadenzaRevisione:2026-12-10:30'].join(), chiavi(m));
n = R.componi(m, { oggi: T });
t('notifica del titolare: 5 righe, fattura generica', n.titolo === 'Campo e Stalla: 5 cose per oggi' && !/Ditta Finta/.test(n.testo) && /Una fattura da pagare/.test(n.testo), n.testo);
t('notifica: la revisione dice fra quanto', /Revisione · Rimorchio Finto: fra 15 giorni \(10\/12\)/.test(n.testo), n.testo);
t('notifica: l\'assicurazione dice scaduta', /Assicurazione · Rimorchio Finto: scaduta dal 1\/11/.test(n.testo), n.testo);
t('messaggio sotto i 3000 caratteri', JSON.stringify(n).length < 3000);
m = R.daMandare({ coda: { tutti: vt, conti: vc }, ruolo: 'membro', scelte: {}, oggi: T, inviati: new Set() });
t('oggi al membro: senza la fattura', m.length === 4 && !m.some(x => x.t === 'fatture'));

/* ---------------- Web Push ---------------- */
sezione('webpush');
// telefono finto: chiavi del browser (p256dh) e segreto (auth)
const ua = nodeCrypto.createECDH('prime256v1'); ua.generateKeys();
const authSeg = nodeCrypto.randomBytes(16);
const iscr = { endpoint: 'https://push.esempio.test/abc', p256dh: W.b64u(ua.getPublicKey()), auth: W.b64u(authSeg) };
const testo = JSON.stringify({ titolo: 'Campo e Stalla', testo: 'Prova di cifratura con lettere accentate: àèìòù €' });
const corpo = await W.cifra(testo, iscr);
// ricevitore indipendente (RFC 8291 §3.4 e RFC 8188 §2.1) con node:crypto
function decifra(body) {
  const b = Buffer.from(body);
  const sale = b.subarray(0, 16), rs = b.readUInt32BE(16), idlen = b[20], asPub = b.subarray(21, 21 + idlen), ct = b.subarray(21 + idlen);
  const ecdh = ua.computeSecret(asPub);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPub]);
  const ikm = Buffer.from(nodeCrypto.hkdfSync('sha256', ecdh, authSeg, info, 32));
  const cek = Buffer.from(nodeCrypto.hkdfSync('sha256', ikm, sale, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(nodeCrypto.hkdfSync('sha256', ikm, sale, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = nodeCrypto.createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const chiaro = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  return { rs, idlen, ultimo: chiaro[chiaro.length - 1], testo: chiaro.subarray(0, chiaro.length - 1).toString('utf8') };
}
let dec = null; try { dec = decifra(corpo); } catch (e) { dec = { errore: String(e.message) }; }
t('webpush: il telefono decifra il messaggio', dec && dec.testo === testo, dec);
t('webpush: intestazione (rs 4096, chiave di 65 byte, delimitatore 0x02)', dec && dec.rs === 4096 && dec.idlen === 65 && dec.ultimo === 2, dec);
const corpo2 = await W.cifra(testo, iscr);
t('webpush: sale e chiave del server nuovi a ogni invio', Buffer.compare(Buffer.from(corpo.slice(0, 86)), Buffer.from(corpo2.slice(0, 86))) !== 0);
let rotto = false; try { const c = Uint8Array.from(corpo); c[c.length - 1] ^= 1; decifra(c); } catch (e) { rotto = true; }
t('webpush: un byte cambiato non si decifra', rotto);
let lungo = false; try { await W.cifra('x'.repeat(5000), iscr); } catch (e) { lungo = /troppo lungo/.test(e.message); }
t('webpush: messaggio troppo lungo rifiutato', lungo);
let nonValida = false; try { await W.cifra('x', { p256dh: 'abc', auth: 'abc' }); } catch (e) { nonValida = /non valida/.test(e.message); }
t('webpush: iscrizione rotta rifiutata', nonValida);

t('servizi ammessi: Chrome, Firefox, Safari, Edge', ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-par02p.notify.windows.com/w/?token=x'].every(W.servizioAmmesso));
t('servizi non ammessi', !['http://fcm.googleapis.com/x', 'https://esempio.test/x', 'https://fcm.googleapis.com.esempio.test/x', 'https://push.apple.com.cattivo.test/x', ''].some(W.servizioAmmesso));
const rifiuto = await W.manda(iscr, 'x', { pubblica: 'a', privata: 'b', soggetto: 'c' });
t('manda: indirizzo non ammesso rifiutato senza richiesta', rifiuto.ok === false && rifiuto.via === true && rifiuto.stato === 0, rifiuto);

sezione('vapid');
const ch = await W.nuoveChiavi();
t('vapid: chiavi di 65 e 32 byte', W.daB64u(ch.pubblica).length === 65 && W.daB64u(ch.privata).length === 32);
const ora = 1795000000;
const h = await W.vapid('https://fcm.googleapis.com/fcm/send/xyz', { ...ch, soggetto: 'https://esempio.test/' }, ora);
const mm = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h);
t('vapid: forma "vapid t=…, k=…"', !!mm && mm[4] === ch.pubblica, h);
if (mm) {
  const claims = JSON.parse(Buffer.from(W.daB64u(mm[2])).toString());
  const testa = JSON.parse(Buffer.from(W.daB64u(mm[1])).toString());
  t('vapid: aud = origine del servizio, scade fra 12 ore, soggetto', claims.aud === 'https://fcm.googleapis.com' && claims.exp === ora + 43200 && claims.sub === 'https://esempio.test/', claims);
  t('vapid: ES256', testa.alg === 'ES256' && testa.typ === 'JWT');
  const pub = await crypto.subtle.importKey('raw', W.daB64u(ch.pubblica), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, W.daB64u(mm[3]), new TextEncoder().encode(mm[1] + '.' + mm[2]));
  t('vapid: firma valida con la chiave pubblica', ok);
  // firma controllata anche con node:crypto (formato ieee-p1363 = r||s di 64 byte, quello che vogliono i servizi push)
  const kObj = nodeCrypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: W.b64u(W.daB64u(ch.pubblica).slice(1, 33)), y: W.b64u(W.daB64u(ch.pubblica).slice(33)) }, format: 'jwk' });
  t('vapid: firma di 64 byte valida anche per node:crypto', W.daB64u(mm[3]).length === 64 && nodeCrypto.verify('sha256', Buffer.from(mm[1] + '.' + mm[2]), { key: kObj, dsaEncoding: 'ieee-p1363' }, Buffer.from(W.daB64u(mm[3]))));
}
let sbagliata = false; try { await W.vapid('https://x.test/', { pubblica: 'abc', privata: ch.privata, soggetto: 's' }); } catch (e) { sbagliata = true; }
t('vapid: chiave pubblica rotta rifiutata', sbagliata);

fine('avvisi');
