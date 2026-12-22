// Totali dei Conti confrontati prima e dopo ogni modifica, sull'azienda finta (prove/azienda-finta.mjs).
//   1. quadrature: i conti devono tornare con la somma delle fatture, rifatta qui da capo senza passare dal codice dell'app;
//   2. confronto: tutti i totali di ogni anno devono essere uguali a quelli salvati in prove/totali/conti.json.
// Se il confronto fallisce, una modifica ha cambiato un numero: l'elenco dice quale, quanto era e quanto è ora.
// Se il cambiamento è VOLUTO (regola nuova, calcolo corretto): node prove/totali-conti.test.mjs --aggiorna
// e nel commit si scrive perché i numeri cambiano. Mai aggiornare solo per far passare la prova.
import './avvio.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { t, sezione, fine } from './aiuto.mjs';
import { aziendaFinta } from './azienda-finta.mjs';
const ROOT = new URL('../js', import.meta.url).href;
const { S, D } = await import(ROOT + '/state.js');
const { derive } = await import(ROOT + '/domain.js');
const DT = await import(ROOT + '/conti/dati.js');
const { rls } = await import(ROOT + '/conti/rls.js');
const { confronto, differenze } = await import(ROOT + '/conti/rica.js');
const { centri, FINALI } = await import(ROOT + '/conti/centri.js');
const { sospesi } = await import(ROOT + '/conti/sospesi.js');
const { valuta, salute } = await import(ROOT + '/conti/salute.js');
const { annoRegistro } = await import(ROOT + '/conti/beni.js');
const RG = await import(ROOT + '/conti/regime.js');
const PG = await import(ROOT + '/conti/paghe.js');
const { REGOLE_PREDEFINITE, classifica } = await import(ROOT + '/conti/regole.js');

const righe = aziendaFinta();
for (const r of righe) S[r.col].push(Object.assign({}, r.data, { id: r.id }));
Object.assign(D, derive());
const r2 = v => Math.round(v * 100) / 100, r4 = v => Math.round(v * 1e4) / 1e4;
const anni = DT.anniFatture();

/* ---------------------------------------------------------------- */
sezione('1. Quadrature');
t('azienda finta grande come quella vera', righe.length > 21000 && S.fatture.length === 3461 && anni.length === 7, [righe.length, anni]);
const somma = (tipo, y) => S.fatture.filter(f => f.tipo === tipo && f.data.startsWith(y + '-')).reduce((s, f) => s + f.imponibile, 0);
const pari = (a, b) => Math.abs(a - b) < 0.05;
for (const y of anni) {
  const L = rls(y), X = confronto(y), K = centri(y), ven = somma('Vendita', y), acq = somma('Acquisto', y), man = (DT.bilancio(y) || {}).rls || {};
  t(`${y}: reddito lordo standard, vendite e acquisti tornano con le fatture`, pari(L.plvFatture + L.noVen, ven) && pari(L.sv + L.inv + L.affFatture + L.noAcq, acq), [L.plvFatture + L.noVen, ven, L.sv + L.inv + L.affFatture + L.noAcq, acq]);
  t(`${y}: reddito lordo standard = PLV − spese varie − affitti − salari`, pari(L.rls, ven - L.noVen + (man.corrisp || 0) - L.sv - L.affFatture - (man.affitti || 0) - L.salari), L.rls);
  const cat = tp => X.categorie.filter(c => c.tipo === tp).reduce((s, c) => s + c.importo, 0);
  t(`${y}: RICA, le categorie coprono tutte le fatture`, pari(cat('Vendita'), ven) && pari(cat('Acquisto'), acq), [cat('Vendita'), ven, cat('Acquisto'), acq]);
  const perse = X.categorie.filter(c => c.tipo === 'Vendita' && !c.voce).reduce((s, c) => s + c.importo, 0);
  t(`${y}: RICA, reddito netto delle fatture = vendite − acquisti senza investimenti`, pari(X.totFatt.rn, ven - perse - (acq - X.fuoriInv)), [X.totFatt.rn, ven, perse, acq, X.fuoriInv]);
  if (X.haBil) t(`${y}: RICA, reddito netto del bilancino = utile del conto economico`, pari(X.totBil.rn, DT.calc(y).ce[105]), [X.totBil.rn, DT.calc(y).ce[105]]);
  // centri: i costi delle fatture più quelli dalle altre fonti, tolti quelli fuori, devono finire tutti in un centro
  const altri = tp => FINALI.flatMap(c => K.R[c].voci).filter(v => v.tipo === tp).reduce((s, v) => s + v.importo, 0);
  t(`${y}: centri di costo, le voci danno il totale di ogni centro`, FINALI.every(c => Math.abs(K.R[c].voci.filter(v => v.tipo === 'costo').reduce((s, v) => s + v.importo, 0) - K.R[c].costi) < 0.5) && Math.abs(altri('costo') - K.trasf - K.tot.costi) < 1, K.tot);
  const nomi = new Set(X.categorie.filter(c => c.tipo === 'Acquisto').map(c => c.categoria));
  const daFatt = FINALI.flatMap(c => K.R[c].voci).filter(v => v.tipo === 'costo' && nomi.has(v.voce)).reduce((s, v) => s + v.importo, 0);
  t(`${y}: centri di costo, nessuna spesa delle fatture si perde`, Math.abs(daFatt + K.fuori.inv + K.fuori.no - acq) < 1, [daFatt + K.fuori.inv + K.fuori.no, acq]);
}

/* ---------------------------------------------------------------- */
sezione('2. Confronto con i totali salvati');
const piatto = (o, pre = '', out = {}) => {
  for (const [k, v] of Object.entries(o || {})) {
    const n = pre ? pre + ' › ' + k : k;
    if (v && typeof v === 'object') piatto(v, n, out);
    else if (v !== undefined) out[n] = typeof v === 'number' ? (Number.isFinite(v) ? r4(v) + 0 : String(v)) : v;
  }
  return out;
};
const prendi = (o, ks) => Object.fromEntries(ks.map(k => [k, o[k]]));
function totali() {
  const out = {};
  for (const y of anni) {
    const L = rls(y), X = confronto(y), K = centri(y), C = DT.calc(y), V = salute(y), I = RG.anno(y), A = annoRegistro(y), P = DT.personaleDaPaghe(y);
    out[y] = piatto({
      'Reddito lordo standard': { ...prendi(L, ['plvFatture', 'corrisp', 'plv', 'sv', 'inv', 'affitti', 'salari', 'salariFonte', 'pac', 'rls', 'rlsPac', 'incSv', 'incRls', 'roi', 'anniRientro', 'noVen', 'noAcq', 'daClass']), categorie: Object.fromEntries(L.cats.map(c => [`${c.tipo} ${c.categoria}`, r2(c.importo)])) },
      RICA: { bilancino: X.totBil, fatture: X.totFatt, investimenti: X.fuoriInv, voci: Object.fromEntries(X.voci.map(v => [v.k, `${v.bil} | ${v.fatt}`])), proposte: Object.fromEntries(differenze(X).filter(d => d.proposta).map(d => [d.voce, d.proposta.chiave])) },
      'Centri di costo': { ...Object.fromEntries(FINALI.map(c => [c, prendi(K.R[c], ['costi', 'ricavi', 'margine'])])), totale: K.tot, quote: K.q, fuori: K.fuori, unita: K.unita, comuni: K.comuniTot },
      'Conto economico': Object.fromEntries(Object.entries(C.ce).filter(([, v]) => v)), 'Stato patrimoniale': Object.fromEntries(Object.entries(C.sp).filter(([, v]) => v)),
      Indici: DT.ind(y), Parametri: DT.parametri(y), 'Dati tecnici': DT.datiTecnici(y).val,
      Salute: { voto: V.voto, parziale: V.votoParziale, affidabilita: V.aff, aree: Object.fromEntries(V.aree.map(a => [a.k, a.voto])), indici: Object.fromEntries(V.indici.map(i => [i.k, `${i.stato} ${i.voto == null ? '' : r2(i.voto)}`])) },
      IVA: prendi(I, ['ivaVen', 'ivaAcq', 'ivaInv', 'impInv', 'comp', 'ord', 'spec', 'vantaggioSpec']), Ammortamenti: { tot: A.tot, ce: A.ce }, Personale: P || {},
    });
  }
  const ver = PG.verifica();
  out['Tutti gli anni'] = piatto({
    'In sospeso': Object.fromEntries(sospesi().flatMap(g => g.voci.map((v, i) => [`${g.id} ${i + 1}`, `${v.liv} ${v.n} ${v.t}`]))),
    Stipendi: { dovuto: r2(ver.reduce((s, v) => s + v.dovuto, 0)), pagato: r2(ver.reduce((s, v) => s + v.pagato, 0)), righe: ver.length, avvisi: PG.anomalie().length },
    'Cambio di regime IVA': Object.fromEntries(RG.scenari(4).S.map(x => [x.Y, prendi(x, ['vantaggio3', 'rettifica', 'netto', 'libero'])])),
  });
  // ogni parola delle regole, classificata da sola: si vede subito se una regola nuova o spostata ne copre un'altra
  out['Regole delle categorie'] = piatto(Object.fromEntries(REGOLE_PREDEFINITE.map(([kw, forn, , tipo]) => [`${tipo} ${kw}${forn ? ' da ' + forn : ''}`, classifica(kw.replace(/"/g, ''), forn, REGOLE_PREDEFINITE, tipo)])));
  return out;
}
const ora = JSON.parse(JSON.stringify(totali())), FILE = new URL('./totali/conti.json', import.meta.url);
if (process.argv.includes('--aggiorna')) { mkdirSync(new URL('./totali/', import.meta.url), { recursive: true }); writeFileSync(FILE, JSON.stringify(ora, null, 1) + '\n'); console.log('Totali salvati in prove/totali/conti.json: controlla con git diff che cosa cambia.'); }
const prima = JSON.parse(readFileSync(FILE, 'utf8'));
const diversi = []; let confrontati = 0;
for (const y of new Set([...Object.keys(prima), ...Object.keys(ora)])) for (const k of new Set([...Object.keys(prima[y] || {}), ...Object.keys(ora[y] || {})])) {
  const a = (prima[y] || {})[k], b = (ora[y] || {})[k]; confrontati++;
  if (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) > (Math.abs(a) < 10 ? 0.00011 : 0.0051) : a !== b) diversi.push(`${y} › ${k}: era ${a === undefined ? '(non c\'era)' : a}, ora ${b === undefined ? '(sparito)' : b}`);
}
t(`${confrontati} totali uguali a quelli salvati`, confrontati > 2000 && diversi.length === 0, `${diversi.length} diversi su ${confrontati}`);
diversi.slice(0, 40).forEach(d => console.log('      ' + d));
if (diversi.length > 40) console.log(`      … e altri ${diversi.length - 40}`);
if (diversi.length) console.log('      Se il cambiamento è voluto: node prove/totali-conti.test.mjs --aggiorna (e scrivere il perché nel commit).');
fine('totali-conti');
