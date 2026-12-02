// Prove del lettore del brogliaccio PAC (js/pac.js) e dei riferimenti catastali con la sezione (js/catasto.js).
// Il brogliaccio è INVENTATO (comuni veri del Friuli ma fogli, particelle, ettari e date di fantasia), scritto come file
// Excel vero con scriviGriglia e riletto con leggiXlsx, come fa l'app. I risultati attesi sono fatti a mano.
// Uso: npm test   oppure   node --import ./prove/avvio.mjs prove/pac.test.mjs  (PROVE_TUTTE=1 per vedere anche quelle che passano)
import './avvio.mjs';
import { t, sezione, uguale, fine } from './aiuto.mjs';
const ROOT = new URL('../js', import.meta.url).href;
const { S } = await import(ROOT + '/state.js');
const P = await import(ROOT + '/pac.js');
const C = await import(ROOT + '/catasto.js');
const { scriviGriglia, leggiXlsx } = await import(ROOT + '/conti/xlsx.js');

const c = v => v == null ? null : { v };
const riga = (...vals) => ({ cells: vals.map(c) });
const TIT = ['Comune', 'Cod. Naz.', 'Foglio', 'Particella', 'Sup. Gra. (ha)', 'Sup. Cond. (ha)', 'Conduzione', 'Data Inizio Cond.', 'Data Fine Cond.', 'Sup. Util (ha)', 'Uso del Suolo', 'Coltura', 'Tipo di irrigazione', 'Biologico', 'Produzione Integrata'];
const MAIS = '001-011-000-000-000 - CEREALI - GRANTURCO (MAIS) - GRANTURCO (MAIS)';
const MEDICA = '562-002-054-043-000 - FORAGGIO - ERBAIO DI LEGUMINOSE - ERBA MEDICA - DA FORAGGIO (PRATO PASCOLO IN PUREZZA AVVICENDATO  - NON PERMANENTE)';
const RIPOSO = '214-000-048-037-000 - SUPERFICI A RIPOSO - SUPERFICI AGRICOLE RITIRATE DALLA PRODUZIONE - TERRENO COPERTO DA VEGETAZIONE SPONTANEA';
const PRATO_P = '336-002-052-044-000 - FORAGGIO - PRATO POLIFITA - NON AVVICENDATO PER ALMENO 5 ANNI - PERMANENTE';
const PRATO_A = '336-002-051-044-000 - FORAGGIO - PRATO POLIFITA - AVVICENDATO - NON PERMANENTE';
const righe = [
  riga('CUAA:', '00000000000'), riga('DENOMINAZIONE:', 'AZIENDA DI PROVA'), riga('DATA PUBBLICAZIONE PCG:', '01/10/2023'), riga('DATA RIFERIMENTO PUBBLICAZIONE PCG:', '20/05/2023'), { cells: [] },
  riga(...TIT),
  // stessa particella su due righe con due colture
  riga('FAEDIS - A (UD)', 'N562', '12', '00031', 3.5, 3.5, 'AFFITTO 100%', '11/11/2020', '10/11/2026', 2.25, '666-AREE SEMINABILI', MAIS),
  riga('FAEDIS - A (UD)', 'N562', '12', '00031', 3.5, 3.5, 'AFFITTO 100%', '11/11/2020', '10/11/2026', 1.2, '666-AREE SEMINABILI', MEDICA),
  // bosco: senza superficie utilizzata, da scartare
  riga('FAEDIS - A (UD)', 'N562', '12', '00032', 0.8, 0.8, 'AFFITTO 100%', '11/11/2020', '10/11/2026', null, '650-BOSCHI', 'COLTURA NON DETTAGLIATA'),
  riga('POVOLETTO (UD)', 'G949', '7', '00105', 1.1, 1.1, 'PROPRIETA 100%', '05/03/2019', null, '0,95', '666-AREE SEMINABILI', MEDICA),
  riga('POVOLETTO (UD)', 'G949', '7', '00106', 0.5, 0.5, 'PROPRIETA 100%', '05/03/2019', null, 0.4, '666-AREE SEMINABILI', RIPOSO),
  riga('POVOLETTO (UD)', 'G949', '8', '00200', 0.3, 0.3, 'PROPRIETA 100%', '05/03/2019', null, 0.3, '666-AREE SEMINABILI', PRATO_P),
  riga('POVOLETTO (UD)', 'G949', '8', '00201', 0.2, 0.2, 'PROPRIETA 100%', '05/03/2019', null, 0.15, '666-AREE SEMINABILI', PRATO_A),
  // superficie utilizzata zero: scartata
  riga('POVOLETTO (UD)', 'G949', '8', '00202', 0.2, 0.2, 'PROPRIETA 100%', '05/03/2019', null, 0, '666-AREE SEMINABILI', MAIS),
];
const bytes = await scriviGriglia([{ name: 'Brogliaccio', rows: righe, widths: TIT.map(() => 12) }, { name: 'Riepilogo Sup. Util.', rows: [riga('Totale', 5.25)], widths: [20, 10] }]);
const fogli = await leggiXlsx(bytes instanceof Uint8Array ? bytes : new Uint8Array(await bytes.arrayBuffer()));   // scriviGriglia dà un Blob

/* ---------------------------------------------------------------- */
sezione('1. Lettura del brogliaccio');
const b = P.leggiBrogliaccio(fogli, 'brogliaccio prova.xlsx');
t('anno dalla data di riferimento: 2023', b.anno === 2023, b.anno);
t('date in AAAA-MM-GG', b.dataRif === '2023-05-20' && b.dataPub === '2023-10-01', [b.dataRif, b.dataPub]);
t('6 righe utili, 2 scartate (bosco e zero)', b.righe.length === 6 && b.scartate === 2, [b.righe.length, b.scartate]);
// 2,25 + 1,2 + 0,95 + 0,4 + 0,3 + 0,15 = 5,25
t('totale 5,25 ha', uguale(b.totale, 5.25, 1e-9), b.totale);
const r0 = b.righe[0];
t('comune e sezione separati', r0.comune === 'FAEDIS' && r0.sezione === 'A' && r0.sigla === 'UD' && r0.codNaz === 'N562', r0);
t('particella senza zeri davanti', r0.particella === '31' && r0.foglio === '12');
t('date della conduzione', r0.inizio === '2020-11-11' && r0.fine === '2026-11-10');
t('numero scritto con la virgola (0,95)', uguale(b.righe[2].supUtil, 0.95, 1e-9), b.righe[2].supUtil);
t('nomi brevi delle colture', b.righe.map(r => r.coltura).join('|') === 'Mais|Erba medica|Erba medica|Riposo|Prato permanente|Prato polifita', b.righe.map(r => r.coltura));
// medica 1,2 + 0,95 = 2,15 (prima di mais 2,25? no: mais 2,25 è più grande)
t('riepilogo per coltura dalla più grande', b.colture[0].nome === 'Mais' && uguale(b.colture[0].ha, 2.25, 1e-9) && b.colture[1].nome === 'Erba medica' && uguale(b.colture[1].ha, 2.15, 1e-9), b.colture);
t('anno dal nome del file se mancano le date', (() => { const f2 = JSON.parse(JSON.stringify(fogli)); delete f2.Brogliaccio.B3; delete f2.Brogliaccio.B4; return P.leggiBrogliaccio(f2, 'pcg 2022.xlsx').anno === 2022; })());
t('file senza tabella → errore spiegato', (() => { try { P.leggiBrogliaccio({ Foglio1: { A1: 'ciao' } }); return false; } catch (e) { return /tabella del brogliaccio/.test(e.message); } })());
t('colonne in un altro ordine', (() => {
  const f = { Brogliaccio: { A1: 'Particella', B1: 'Comune', C1: 'Sup. Util (ha)', D1: 'Foglio', E1: 'Coltura', A2: '7', B2: 'BUTTRIO (UD)', C2: 4, D2: '3', E2: '870-011-000-000-000 - CEREALI - ORZO - ORZO' } };
  const x = P.leggiBrogliaccio(f, '2021'); return x.righe.length === 1 && x.righe[0].comune === 'BUTTRIO' && x.righe[0].particella === '7' && x.righe[0].coltura === 'Orzo';
})());

/* ---------------------------------------------------------------- */
sezione('2. Nomi delle colture e comuni');
t('frumento tenero', P.nomeColtura('587-011-000-000-000 - CEREALI - GRANO (FRUMENTO) TENERO - GRANO (FRUMENTO) TENERO') === 'Frumento tenero');
t('frumento duro', P.nomeColtura('XXX - CEREALI - GRANO (FRUMENTO) DURO - GRANO (FRUMENTO) DURO') === 'Frumento duro');
t('sorgo', P.nomeColtura('693-011-000-000-000 - CEREALI - SORGO - SORGO DA GRANELLA') === 'Sorgo');
t('erbaio di graminacee', P.nomeColtura('FORAGGIO - ERBAIO DI GRAMINACEE - ERBAIO DI GRAMINACEE - ANNUALE NON PERMANENTE') === 'Erbaio di graminacee');
t('coltura non dettagliata → dall\'uso del suolo', P.nomeColtura('COLTURA NON DETTAGLIATA', '410-VITE') === 'Vite');
t('sconosciuta → nome della specie', P.nomeColtura('999-000-000-000-000 - ORTIVE - ZUCCHINO - ZUCCHINO') === 'Ortive' || P.nomeColtura('999-000-000-000-000 - LEGUMI - CECE - CECE') === 'Cece', P.nomeColtura('999-000-000-000-000 - LEGUMI - CECE - CECE'));
t('comune senza sezione', JSON.stringify(P.leggiComune('POVOLETTO (UD)')) === JSON.stringify({ comune: 'POVOLETTO', sezione: '', sigla: 'UD' }));
t('particella con barra', P.pulisciNum('0123/0002') === '123/2');

/* ---------------------------------------------------------------- */
sezione('3. Particelle e fogli dei dati salvati');
S.pac = [{ id: P.idAnno(2023), tipo: 'brogliaccio', anno: 2023, righe: b.righe, caricato: '2026-11-25T10:00:00Z' }, { id: 'anno-2021', tipo: 'brogliaccio', anno: 2021, righe: [] }];
t('anni caricati dal più recente', P.anniPac().join(',') === '2023,2021');
const fs = P.fogliPac(2023);
t('3 fogli da cercare nel catasto', fs.length === 3, fs.map(f => f.id));
t('id del foglio con la sezione', fs[0].id === 'geo-2023-faedis-A-12' && fs[0].particelle.join() === '31', fs[0]);
const ps = P.particellePac(2023);
t('5 particelle (la 31 una volta sola)', ps.length === 5, ps.length);
const p31 = ps.find(p => p.particella === '31');
// mais 2,25 > medica 1,2: colore del mais; usati 3,45
t('particella con due colture: principale la più grande', p31.coltura === 'Mais' && p31.righe.length === 2 && uguale(p31.ha, 3.45, 1e-9), p31);
t('coordinate arrotondate a 6 decimali', JSON.stringify(P.arrotonda({ type: 'Polygon', coordinates: [[[13.1234567, 46.7654321], [13.1, 46.1], [13.2, 46.2]]] }).coordinates[0][0]) === '[13.123457,46.765432]');

/* ---------------------------------------------------------------- */
sezione('4. Riferimenti catastali con la sezione');
// nel catasto la sezione sta al posto del "_": "G949_002400" senza sezione, "D455A001200" Faedis sezione A
t('foglio senza sezione', C.rifFoglio('G949', '24') === 'G949_002400');
t('foglio con sezione', C.rifFoglio('D455', '12', 'A') === 'D455A001200');
t('foglio con allegato', C.rifFoglio('D455', '22A', 'A') === 'D455A0022A0');
const rs = C.leggiRif('D455A001200.31');
t('particella con sezione letta', rs && rs.codice === 'D455' && rs.sezione === 'A' && rs.foglio === '12' && rs.particella === '31' && rs.foglioRef === 'D455A001200', rs);
const rn = C.leggiRif('G949_002400.428');
t('particella senza sezione letta', rn && rn.sezione === '' && rn.foglio === '24' && rn.particella === '428' && rn.foglioRef === 'G949_002400', rn);

/* ---------------------------------------------------------------- */
sezione('5. Particelle che non ci sono più nel catasto di oggi');
const qua = (x, y) => ({ type: 'Polygon', coordinates: [[[x, y], [x + .001, y], [x + .001, y + .001], [x, y + .001], [x, y]]] });
const u = P.unisciGeo([qua(13, 46), null, { type: 'MultiPolygon', coordinates: [qua(13.01, 46).coordinates, qua(13.02, 46).coordinates] }]);
t('unione di tre forme in un MultiPolygon', u.type === 'MultiPolygon' && u.coordinates.length === 3, u);
t('unione di una forma sola resta Polygon', P.unisciGeo([qua(13, 46)]).type === 'Polygon');
t('unione di niente = null', P.unisciGeo([null]) === null);
t('toglie solo le non trovate', JSON.stringify(P.togliNulle({ 1: null, 2: qua(13, 46), 3: null })) === JSON.stringify({ 2: qua(13, 46) }));
// campi inventati: il primo ha la 105 del foglio 7 (comune scritto in un altro modo), il secondo la 105 di un altro comune,
// il terzo la ha solo nel vecchio testo del catasto, il quarto non ha confine
const campi = [
  { id: 'a', nome: 'Prato grande', comune: 'Povoletto', geom: qua(13, 46), particelle: [{ comune: '', foglio: '07', particella: '105', sub: '' }] },
  { id: 'b', nome: 'Altrove', comune: 'Faedis', geom: qua(13.1, 46), particelle: [{ comune: 'Faedis', foglio: '7', particella: '105', sub: '' }] },
  { id: 'c', nome: 'Dal testo', comune: 'Povoletto (UD)', geom: qua(13.2, 46), catasto: 'Fg. 7 mapp. 105, 106' },
  { id: 'd', nome: 'Senza confine', comune: 'Povoletto', particelle: [{ comune: 'Povoletto', foglio: '7', particella: '105' }] },
];
const p105 = ps.find(p => p.particella === '105');
const cs = P.campiDi(p105, campi);
t('campi con la particella: stesso comune, anche dal vecchio testo, solo con confine', cs.map(c => c.id).join() === 'a,c', cs.map(c => c.id));
const geoTrovata = { part: { 105: qua(14, 46) } }, geoNulla = { part: { 105: null } };
t('forma dal catasto prima di tutto', P.formaPac(p105, geoTrovata, { part: { 105: { geom: qua(15, 46), da: ['300'] } } }, campi).fonte === 'catasto');
const fm = P.formaPac(p105, geoNulla, { part: { 105: { geom: qua(15, 46), da: ['300', '301'] } } }, campi);
t('non trovata: vince la forma indicata a mano', fm.fonte === 'mano' && fm.da.join() === '300,301', fm);
const fc = P.formaPac(p105, geoNulla, null, campi);
t('non trovata e non indicata: confine dei campi che la contengono', fc.fonte === 'campo' && fc.geom.type === 'MultiPolygon' && fc.campi.join() === 'Prato grande,Dal testo', fc);
t('non ancora cercata nel catasto: niente forma dai campi', P.formaPac(p105, { part: {} }, null, campi) === null);
t('non trovata e in nessun campo: niente', P.formaPac(p105, geoNulla, null, [campi[1]]) === null);
S.pac.push({ id: P.idMano(p105), tipo: 'mano', part: {} });
t('forma a mano: id per foglio, senza anno', P.idMano(p105) === 'mano-povoletto-_-7' && P.manoDi(p105) === S.pac[S.pac.length - 1]);

fine('Superfici PAC');
