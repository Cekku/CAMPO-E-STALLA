// Prove dei proprietari dei terreni (js/conti/proprieta.js). Persone, codici, fogli, particelle e superfici INVENTATI
// (il comune Z999 non esiste). I risultati attesi sono fatti a mano.
// Uso: npm test   oppure   node --import ./prove/avvio.mjs prove/proprieta.test.mjs  (PROVE_TUTTE=1 per vedere anche quelle che passano)
import './avvio.mjs';
import { readFileSync } from 'node:fs';
import { t, sezione, uguale, fine } from './aiuto.mjs';
const ROOT = new URL('../js', import.meta.url).href;
const { S } = await import(ROOT + '/state.js');
const P = await import(ROOT + '/conti/proprieta.js');
const { RISERVATE } = await import(ROOT + '/conti/dati.js');

const PA = { nome: 'PROVA ALFA', cf: 'AAAAAA00A00A000A' }, PB = { nome: 'PROVA BETA', cf: 'BBBBBB00B00B000B' }, PC = { nome: 'PRÒVA GAMMA', cf: '' };
const tit = (p, quota, diritto = "Proprieta'") => ({ ...p, diritto, quota });
const ter = (foglio, particella, mq, titolari, o = {}) => ({ mq, qualita: ['SEMINATIVO 2'], titolari, comune: 'COMUNE DI PROVA', codice: 'Z999', sezione: '_', foglio, particella, fonte: 'prova.pdf', ...o });
const base = () => ({
  'Z999_|1|10': ter('1', '10', 10000, [tit(PA, '1000/1000')]),
  'Z999_|1|11': ter('1', '11', 6000, [tit(PA, '1/2'), tit(PB, '1/2')]),
  'Z999_|2|5': ter('2', '5', 3000, [tit(PA, '1/6'), tit(PB, '1/6'), tit(PC, '4/6')]),
  'Z999_|2|6': ter('2', '6', 2000, [tit(PB, '?')]),
  'Z999_|2|7': ter('2', '7', 0, []),
  'Z999A|3|8': ter('3', '8', 5000, [tit(PB, '1/1', "Nuda proprieta'"), tit(PC, '1/1', 'Usufrutto')], { sezione: 'A' }),
});
const salva = c => { const m = new Map(S.econfig.map(r => [r.id, r])); c.scrivi.forEach(r => m.set(r.id, { ...r.data, id: r.id })); c.elimina.forEach(i => m.delete(i)); S.econfig = [...m.values()]; };
const carica = (o, opz) => { const c = P.confronta(P.leggiFile(JSON.stringify(o)).terreni, opz); salva(c); return c; };
const errore = f => { try { f(); return ''; } catch (e) { return e.message; } };

sezione('1. Lettura del file');
t('file rovinato: errore senza pezzi del file dentro', (m => m && !m.includes('PROVA') && !m.includes('ALFA'))(errore(() => P.leggiFile('{"x": PROVA ALFA}'))));
t('un elenco non va bene', !!errore(() => P.leggiFile('[]')) && !!errore(() => P.leggiFile('null')));
t('nessun terreno leggibile', !!errore(() => P.leggiFile('{"a": 1}')));
let l = P.leggiFile('﻿' + JSON.stringify({ ...base(), rotto: { mq: 3 }, 'Z999_|01|0010': ter('01', '0010', 9000, []) }));
t('righe senza riferimenti scartate, zeri davanti = stessa particella', l.scartati === 1 && l.doppi === 1 && l.terreni.length === 6, l);
l = P.leggiFile(JSON.stringify({ 'Z999B|4|9': { mq: 10, titolari: [tit(PA, '1/1'), tit(PA, '1/1')] } })).terreni[0];
t('riferimenti presi dalla chiave se mancano nei dati; riga ripetuta una volta sola', l.k === 'Z999B|4|9' && l.titolari.length === 1 && l.titolari[0].diritto === 'Proprietà', l);

l = P.leggiFile(JSON.stringify({ 'Z999B|4|9': { mq: 10, titolari: [tit(PA, '1/6'), tit(PA, '1/6'), tit(PB, '4/6')] } })).terreni[0];
t('due righe uguali che stanno nell\'intero sono due quote vere', l.titolari.length === 3, l);

sezione('2. Quote, diritti e superfici');
t('quote', uguale(P.quotaNum('1/6'), 1 / 6, 1e-9) && P.quotaNum('1000/1000') === 1 && P.quotaNum('?') === null && P.quotaNum('3/0') === null && P.quotaNum('5/2') === null);
t('proprietà, nuda proprietà sì; usufrutto, superficiaria no', P.haProprieta('Proprietà') && P.haProprieta('Nuda proprietà') && !P.haProprieta('Usufrutto') && !P.haProprieta('Proprietà superficiaria'));
t('superficie vicina al disegno: vale la visura', P.superficie(10000, 1.05).ha === 1);
t('superficie molto diversa: vale il disegno', P.superficie(1000, 1).ha === 1 && P.superficie(1000, 1).da === 'disegno');
t('particella piccolissima: 100 m² di differenza non contano', P.superficie(100, 0.02).ha === 0.01);
t('senza visura vale il disegno, senza disegno la visura', P.superficie(0, 2).ha === 2 && P.superficie(5000, 0).ha === 0.5);

sezione('3. Carico e ricarico senza doppioni');
S.econfig = [];
let c = carica(base());
t('primo carico: 6 nuovi in 3 fogli', c.nuovi === 6 && S.econfig.length === 3, c);
c = P.confronta(P.leggiFile(JSON.stringify(base())).terreni);
t('stesso file: niente da scrivere', c.invariati === 6 && !c.nuovi && !c.cambiati && !c.scrivi.length, c);
const due = base(); due['Z999_|1|11'].titolari = [tit(PB, '1/1')]; delete due['Z999_|2|5']; delete due['Z999A|3|8']; due['Z999_|1|12'] = ter('1', '12', 100, [tit(PC, '1/1')]);
c = P.confronta(P.leggiFile(JSON.stringify(due)).terreni);
t('file nuovo: 1 nuovo, 1 cambiato, 3 uguali, 2 che non ci sono più (restano)', c.nuovi === 1 && c.cambiati === 1 && c.invariati === 3 && c.mancanti === 2 && c.scrivi.length === 1 && !c.elimina.length, c);
const prima = S.econfig; c = carica(due, { togli: true });
t('con "togli": restano i 5 del file', P.indice().terreni.length === 5 && c.elimina.includes('pr-Z999A-3') && c.elimina.includes('prg-Z999A-3'), c);
S.econfig = prima;

sezione('4. Proprietari ed ettari');
let ix = P.indice(), e = P.elenco(ix); const di = (n, x = e) => x.righe.find(r => r.nome === n);
t('6 terreni, 3 persone, il totale conta ogni terreno una volta (2,60 ha)', e.tot.n === 6 && e.tot.persone === 3 && uguale(e.tot.ha, 2.6, 1e-6), e.tot);
t('interi 1,50 ha (Alfa 10 e la nuda proprietà di Beta), comproprietà 0,90, uno con quota non indicata, uno senza titolari', uguale(e.tot.haInt, 1.5, 1e-6) && uguale(e.tot.haCom, .9, 1e-6) && e.tot.nIgn === 1 && uguale(e.tot.haIgn, .2, 1e-6) && e.tot.nSenza === 1, e.tot);
let r = di('PROVA ALFA');   // 1,00 intero; quota 0,60 × 1/2 + 0,30 × 1/6 = 0,35
t('Alfa: 1 ha intero, 0,90 in comproprietà, quota 0,35, totale 1,35', r.haInt === 1 && uguale(r.haCom, .9, 1e-6) && uguale(r.haQuota, .35, 1e-6) && uguale(r.haTot, 1.35, 1e-6), r);
r = di('PROVA BETA');
t('Beta: quota non indicata contata a parte', r.ignote === 1 && r.nIgn === 1 && r.nInt === 1 && r.nCom === 2 && uguale(r.haQuota, .35, 1e-6), r);
r = di('PRÒVA GAMMA');   // 0,30 × 4/6 = 0,20; usufrutto senza ettari
t('Gamma: quota 0,20 e un usufrutto senza ettari', uguale(r.haTot, .2, 1e-6) && r.nUso === 1, r);
const col = k => ix.per.get(k).gruppo.colore, pers = n => [...ix.persone.values()].find(p => p.nome === n);   // pesi: Alfa 1,35, Beta 1,05 (0,20 con quota non letta), Gamma 0,20
t('un colore per persona: i terreni in comune hanno quello di chi ha più terra', col('Z999_|1|10') === col('Z999_|1|11') && col('Z999_|1|10') === col('Z999_|2|5') && col('Z999_|2|6') === col('Z999A|3|8') && col('Z999_|1|10') !== col('Z999_|2|6') && col('Z999_|2|7') === P.SENZA, ix.gruppi);
t('colore della persona, anche nell\'elenco; chi non è mai capofila ha quello del suo terreno più grande (usufrutto di Beta)', pers('PROVA ALFA').colore === col('Z999_|1|10') && di('PROVA BETA').colore === col('Z999_|2|6') && pers('PRÒVA GAMMA').colore === col('Z999A|3|8'));
t('capofila per primo, l\'usufruttuario mai davanti al proprietario', ix.per.get('Z999_|2|5').gruppo.persone[0] === 'c:' + PA.cf && ix.per.get('Z999A|3|8').gruppo.persone[0] === 'c:' + PB.cf);
t('solo suo: intero, nuda proprietà, unico con quota non letta; no in comune e usufrutto', ['Z999_|1|10|A|1', 'Z999_|1|11|A|0', 'Z999A|3|8|B|1', 'Z999_|2|6|B|1', 'Z999A|3|8|C|0'].every(x => { const p = x.split('|'), k = p.slice(0, 3).join('|'); return P.soloSuo(ix.per.get(k), p[3] === 'A' ? 'c:' + PA.cf : p[3] === 'B' ? 'c:' + PB.cf : 'n:PROVA GAMMA') === (p[4] === '1'); }));
t("l'indice non si rifà se cambia un altro dato dei Conti", (S.econfig = [...S.econfig, { id: 'cfg' }], P.indice() === ix));

sezione('5. Ricerca e filtri');
t('nome senza accenti', P.elenco(ix, { q: 'prova gam' }).righe.length === 1);
t('numero = foglio o particella esatti', P.elenco(ix, { q: '10' }).terreni.length === 1 && P.elenco(ix, { q: 'alfa 2' }).terreni.length === 1);
t('comune con la sezione e foglio', P.elenco(ix, { comune: 'Comune di Prova|A' }).terreni.length === 1 && P.elenco(ix, { comune: 'Comune di Prova', foglio: '2' }).terreni.length === 3);
t('intera e comproprietà', P.elenco(ix, { tipo: 'intera' }).tot.n === 2 && P.elenco(ix, { tipo: 'comune' }).tot.n === 2 && P.elenco(ix, { tipo: 'ignota' }).tot.n === 1);
t('ordine per nome', P.elenco(ix, { ordine: 'nome' }).righe.map(x => x.nome).join() === 'PROVA ALFA,PROVA BETA,PRÒVA GAMMA');
t('quote oltre l\'intero ridotte in proporzione', (() => { const v = S.econfig; S.econfig = []; carica({ a: ter('9', '1', 10000, [tit(PA, '1/1'), tit(PB, '1/1')]) }); const x = P.elenco(P.indice()); S.econfig = v; return uguale(x.righe.reduce((s, y) => s + y.haTot, 0), 1, 1e-6) && x.tot.nCom === 1; })());

t('quote sotto l\'intero segnalate', (() => { const v = S.econfig; S.econfig = []; carica({ a: ter('9', '1', 10000, [tit(PA, '1/2')]) }); const x = P.indice().terreni[0]; S.econfig = v; return x.quoteMancanti && x.stato === 'comune'; })());

sezione('6. Confini e quantità');
const quad = lato => ({ type: 'Polygon', coordinates: [[[13.3, 46.1], [13.3 + lato, 46.1], [13.3 + lato, 46.1 + lato], [13.3, 46.1 + lato], [13.3, 46.1]]] });
t('tutti i fogli sono da cercare', P.daCercare().length === 3);
S.econfig = [...S.econfig, { id: 'prg-Z999_-1', tipo: 'proprieta-geo', part: { 10: quad(.001), 11: null } }];
ix = P.indice();
t('confine trovato, confine non trovato, fogli che restano', !!ix.per.get('Z999_|1|10').geom && ix.per.get('Z999_|1|11').cercata && P.daCercare().length === 2);
{ const o = {}; for (let i = 1; i <= 5000; i++) o['Z999_|' + (i % 40 + 1) + '|' + i] = ter(String(i % 40 + 1), String(i), 1000, [0, 1, 2, 3].map(j => tit({ nome: 'PERSONA ' + (i % 900 + j), cf: '' }, '1/4')));
  S.econfig = []; carica(o); const t0 = performance.now(); const x = P.elenco(P.indice()); const ms = performance.now() - t0;
  t('5.000 terreni: 500 ha e meno di un secondo', uguale(x.tot.ha, 500, 1e-3) && ms < 1000, Math.round(ms) + ' ms'); }

sezione('6b. Vicinanza ai campi, filtri nuovi e ordine (1.94.0)');
{ const v = S.econfig, cv = S.campi;
  // 0,001° = circa 77 m in longitudine e 111 m in latitudine
  const ret = (x, y, l = .001, h = .001) => ({ type: 'Polygon', coordinates: [[[13.3 + x, 46.1 + y], [13.3 + x + l, 46.1 + y], [13.3 + x + l, 46.1 + y + h], [13.3 + x, 46.1 + y + h], [13.3 + x, 46.1 + y]]] });
  const DITTA = { nome: 'SOCIETA DI PROVA', cf: '01234567890' };
  S.campi = [{ id: 'c1', nome: 'Prova', geom: ret(0, 0) }]; S.econfig = [];
  carica({ a: ter('5', '1', 8500, [tit(PA, '1/1')], { qualita: ['SEMIN IRRIG U'] }), b: ter('5', '2', 8500, [tit(PB, '1/1')], { qualita: ['PRATO 2', 'SEMINATIVO 02'] }), c: ter('5', '3', 8500, [tit(DITTA, '1/1')]), d: ter('5', '4', 8500, [tit(PC, '1/1')]), e: ter('5', '5', 1500, [tit(PA, '1/2'), tit(DITTA, '1/2')]), f: ter('5', '6', 100, [tit(PA, '1/1')]) });
  // 1 dentro per metà; 2 confina (1 m circa); 3 a ~77 m; 4 a più di 300 m; 5 sovrapposto del 10%: confina; 6 senza confini
  S.econfig = [...S.econfig, { id: 'prg-Z999_-5', tipo: 'proprieta-geo', part: { 1: ret(.0005, 0), 2: ret(.00101, 0), 3: ret(.002, 0), 4: ret(.02, 0), 5: ret(-.0009, 0, .001, .00018), 6: null } }];
  const X = P.segnaVicini(P.indice()), w = n => X.per.get('Z999_|5|' + n), n = o => P.elenco(X, o).terreni.map(x => x.particella).join();
  t('nel campo, confinante, vicino, lontano, quasi solo fuori, senza confini', [1, 2, 3, 4, 5, 6].map(i => w(i).vic).join() === 'mio,confina,vicino,oltre,confina,', [1, 2, 3, 4, 5, 6].map(i => [w(i).vic, w(i).dist]));
  t('distanza in metri e campo in cui sta', Math.abs(w(3).dist - 77) <= 1 && w(1).campi[0].nome === 'Prova' && w(4).dist === null, w(3).dist);
  t('filtro per posizione', n({ vic: 'mio' }) === '1' && n({ vic: 'confina' }) === '2,5' && n({ vic: 'attorno' }) === '2,3,5' && n({ vic: 'oltre' }) === '4');
  t('totali nei campi e confinanti', uguale(P.elenco(X).tot.haMio, .425, 1e-6) && uguale(P.elenco(X).tot.haConf, 1, 1e-6) && P.elenco(X).righe.find(r => r.nome === 'PROVA ALFA').nMio === 1);
  t('qualità senza classe, terreno con due qualità', P.nomeQualita('SEMINATIVO 02') === 'Seminativo' && P.nomeQualita('SEMIN IRRIG U') === 'Seminativo irriguo' && P.nomeQualita('BOSCO CEDUO 1') === 'Bosco ceduo' && n({ coltura: 'Prato' }) === '2' && P.colture(X).some(c => c[0] === 'Seminativo'));
  t('grandezza del terreno', n({ max: .2 }) === '5,6' && n({ min: .5, max: 1 }) === '1,2,3,4');
  t('solo ditte: anche il terreno in società, ma senza la persona', n({ chi: 'ditta' }) === '3,5' && P.elenco(X, { chi: 'ditta' }).righe.length === 1 && P.tipoPersona('') === '');
  S.campi = [{ id: 'c2', nome: 'Piccolo', geom: ret(.0204, .0004, .0002, .0002) }]; P.segnaVicini(X); t('campo piccolo dentro a un terreno grande: nei campi, solo la sua parte (4%)', w(4).vic === 'mio' && uguale(w(4).parte, .04, .005), [w(4).vic, w(4).parte]);
  S.campi = []; P.segnaVicini(X); t('senza campi nessuna distanza (si rifà il conto)', w(1).vic === '');
  S.econfig = v; S.campi = cv; }
{ const { ordinate } = await import(ROOT + '/views/proprieta.js'); const l = [{ n: 'b', v: 2 }, { n: 'a', v: 2 }, { n: 'c', v: 10 }, { n: 'd', v: null }], o = x => ordinate(l, x, 'n').map(r => r.n).join('');
  t('ordine per numero nei due versi, a parità per nome, senza dato in fondo', o('v|desc') === 'cabd' && o('v|asc') === 'abcd' && o('n|desc') === 'dcba', [o('v|desc'), o('v|asc')]); }

sezione('7. Riservatezza');
t('i record vanno solo nella raccolta riservata econfig', c.scrivi.every(x => x.col === 'econfig') && RISERVATE.includes('econfig'));
for (const f of ['schema.sql', 'aggiornamento-conti.sql']) {
  const sql = readFileSync(new URL('../supabase/' + f, import.meta.url), 'utf8');
  const regole = ['select', 'insert', 'update'].map(a => (new RegExp(`create policy records_${a} [^;]+;`).exec(sql) || [''])[0]);
  t(f + ': leggere, scrivere e cambiare econfig solo al titolare', regole.every(x => /col not in \([^)]*'econfig'[^)]*\) or is_owner\(farm_id\)/.test(x)), regole);
}
fine('Proprietari dei terreni');
