// Personale, calcolo: quanto è dovuto a ogni dipendente, abbinamento dei pagamenti agli stipendi, prestiti, versamenti e controlli.
// Un file solo perché dati() → calcola() → controlli() → versamenti() si richiamano fra loro e condividono la memoria dei calcoli
import { S } from '../state.js';
import { mesePrima as mesePrec, today, N, diff } from '../util.js';
import { competenzaDaCausale, competenzeDaCausale } from './bonifici-parse.js';
import { scartato } from './scarti.js';
import { r2 } from '../numeri.js';
import { periodo, chiaveDip, periodoOk, nomeChiave, aliasDi, CON_DIP, nomeMese, inCorso, meseSucc, cfgPaghe, meseRif, contaComeStipendio, giorni, pagamentiDistinti, idCoppia, finePeriodo, inizioPeriodo, TIPI_PAG } from './paghe-base.js';

/** Mese di competenza scritto nella causale; se l'anno manca e restano due mesi possibili, quello scelto dall'abbinamento. */
export const compCausale = p => { dati(); return RIS.get(p.id) || competenzaDaCausale(p.causale, p.data) || competenzaDaCausale(p.descrizione, p.data, true); };

// mesi possibili dalla causale (o dalla descrizione dell'estratto): uno se è sicuro, due se manca l'anno ed è ambiguo
const compCand = p => { if (!(p.tipo === 'stipendio' || p.tipo === 'anticipo' || p.tipo === 'rimborso')) return []; const a = competenzeDaCausale(p.causale, p.data); return a.length ? a : competenzeDaCausale(p.descrizione, p.data, true); };
// mese scelto dall'abbinamento per i pagamenti con la causale ambigua (si rifà a ogni calcolo)
let RIS = new Map();
// mese di competenza: quello indicato; altrimenti quello scritto nella causale (se manca l'anno e restano due mesi, quello
// scelto dall'abbinamento); per gli anticipi il mese del pagamento, per le rate tolte dallo stipendio il mese prima
const compRipiego = p => (p.tipo === 'anticipo' ? (p.data || '').slice(0, 7) : p.tipo === 'rimborso' && p.data ? mesePrec(p.data.slice(0, 7)) : '');
const compDi = p => { if (p.comp) return p.comp; const a = compCand(p); return (a.length === 1 ? a[0] : a.length ? RIS.get(p.id) || a[0] : '') || compRipiego(p); };

/* ---------------- memoria dei calcoli ---------------- */
let C = null, CK = [];
function dati() {
  if (C && CK[0] === S.paghe && CK[1] === S.pagamenti && CK[2] === S.econfig) return C;
  CK = [S.paghe, S.pagamenti, S.econfig]; C = calcola(); return C;
}
export const cedolini = () => dati().ced;
export const bilanciniPaghe = () => dati().bil;
export const dipendenti = () => dati().dip;
export const verifica = () => dati().ver;
export const anomalie = () => dati().ano;
export const periodi = () => dati().per;
export const pagamenti = () => dati().pag;
export const prestiti = () => dati().pre;
/** Pagamenti abbinati agli stipendi in modo non sicuro (eccedenza, mese pagato in parte, mese della causale ambiguo). */
export const dubbiAbbinamento = () => dati().dab;

/** Nome di un dipendente dalla chiave, anche se non ha ancora cedolini (dal beneficiario dei bonifici). */
export function nomeDi(k) {
  const d = dipendenti().find(x => x.key === k); if (d) return d.nome;
  const p = S.pagamenti.find(x => x.dip === k && x.beneficiario); if (p) return p.beneficiario;
  return String(k || '').replace(/^N-/, '').replace(/-/g, ' ');
}

function calcola() {
  RIS = new Map();
  // "è la stessa persona": le chiavi unite a mano puntano al dipendente scelto
  const unioni = new Map(S.paghe.filter(x => x.tipo === 'unione').map(x => [x.da, x.a]));
  const mk = k => { let n = 0; while (k && unioni.has(k) && n++ < 10) k = unioni.get(k); return k; };
  const ced = S.paghe.filter(x => x.tipo === 'cedolino').map(c => Object.assign({}, c, { periodo: periodo(c.anno, c.mese), dip: mk(c.dip || chiaveDip(c)), dipOrig: c.dip || chiaveDip(c) })).sort((a, b) => a.periodo.localeCompare(b.periodo) || (a.nome || '').localeCompare(b.nome || ''));
  const scartati = ced.filter(c => !periodoOk(c.periodo)); for (let i = ced.length - 1; i >= 0; i--) if (!periodoOk(ced[i].periodo)) ced.splice(i, 1);
  const bil = S.paghe.filter(x => x.tipo === 'bilancino').map(b => Object.assign({}, b, { periodo: periodo(b.anno, b.mese) })).filter(b => periodoOk(b.periodo)).sort((a, b) => a.periodo.localeCompare(b.periodo));
  const tot = S.paghe.filter(x => x.tipo === 'totali').map(b => Object.assign({}, b, { periodo: periodo(b.anno, b.mese) })).filter(b => periodoOk(b.periodo));
  const extra = new Map(); for (const x of S.paghe.filter(x => x.tipo === 'dipendente')) { const k = mk(x.dip); const o = extra.get(k); extra.set(k, o ? Object.assign({}, o, { alias: [o.alias, x.alias].filter(Boolean).join(', ') }) : x); }
  const per = [...new Set([...ced.map(c => c.periodo), ...bil.map(b => b.periodo)])].sort();
  // anagrafica dall'ultimo cedolino
  const dip = new Map();
  for (const c of ced) {
    const d = dip.get(c.dip) || { key: c.dip, ced: [], primo: c.periodo };
    Object.assign(d, { nome: c.nome, cf: c.cf, matricola: c.matricola, qualifica: c.qualifica, mansione: c.mansione, livello: c.livello, assunzione: c.assunzione, scadTD: c.scadTD, scadPermesso: c.scadPermesso, cessazione: c.cessazione, nascita: c.nascita, ultimo: c.periodo, ferie: c.ferie, permessi: c.permessi });
    d.ced.push(c); dip.set(c.dip, d);
  }
  for (const d of dip.values()) { const e = extra.get(d.key) || {}; d.alias = e.alias || ''; d.nota = e.nota || ''; d.uniti = [...unioni.keys()].filter(k => mk(k) === d.key).map(k => ({ key: k, nome: (ced.find(c => c.dipOrig === k) || {}).nome || (S.pagamenti.find(p => p.dip === k && p.beneficiario) || {}).beneficiario || k.replace(/^N-/, '').replace(/-/g, ' ') })); d.td = /T\.?DET|\bTD\b|OTD|STAGION/i.test(d.qualifica || '') || !!d.scadTD; }
  // pagamenti a dipendenti non ancora nei cedolini (chiave dal nome) o riconoscibili dall'IBAN: si collegano alla scheda giusta
  // nomi uguali (omonimi): si distinguono con il nome da mostrare o con l'anno di nascita
  const perCed = new Map(); for (const d of dip.values()) { d.nomeCed = d.nome; const k = nomeChiave(d.nome); perCed.set(k, [...(perCed.get(k) || []), d]); }
  for (const d of dip.values()) { const e = extra.get(d.key) || {}; d.omonimo = perCed.get(nomeChiave(d.nomeCed)).length > 1; d.etichetta = e.etichetta || ''; d.nome = e.etichetta || (d.omonimo ? `${d.nomeCed} (${d.nascita ? 'nato nel ' + d.nascita.slice(0, 4) : 'matr. ' + (d.matricola || '?')})` : d.nomeCed); }
  const perNome = new Map([...perCed].filter(([, ds]) => ds.length === 1).map(([k, ds]) => [k, ds[0].key]));
  for (const d of dip.values()) for (const a of String(d.alias || '').split(',')) if (a.trim()) perNome.set(nomeChiave(a), d.key);
  // IBAN usato per un solo dipendente (un conto cointestato a due dipendenti non riconosce nessuno)
  const perIban0 = new Map(); for (const p of S.pagamenti) if (p.iban && p.dip && dip.has(p.dip)) perIban0.set(p.iban, (perIban0.get(p.iban) || new Set()).add(p.dip));
  const perIban = new Map([...perIban0].filter(([, ks]) => ks.size === 1).map(([i, ks]) => [i, [...ks][0]]));
  // la tabella dei nomi vince sui pagamenti importati (non su quelli assegnati a mano dalla scheda del pagamento)
  const tok = n => String(n || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  const alias = [...dip.values()].flatMap(d => aliasDi(d).map(a => ({ k: nomeChiave(a), ws: tok(a), key: d.key })));
  const daTabella = p => {
    if (!alias.length || !CON_DIP.has(p.tipo) || p.dipManuale || p.fonte === 'a mano') return null;
    if (p.beneficiario) { const ks = [...new Set(alias.filter(a => a.k === nomeChiave(p.beneficiario)).map(a => a.key))]; if (ks.length === 1) return ks[0]; if (ks.length) return null; }
    const d = ' ' + tok([p.beneficiario, p.descrizione].filter(Boolean).join(' ')).join(' ') + ' ';
    const hit = alias.filter(a => a.ws.length >= 2 && a.ws.every(w => d.includes(' ' + w + ' ')));
    if (!hit.length) return null; const max = Math.max(...hit.map(a => a.ws.length)); const ks = [...new Set(hit.filter(a => a.ws.length === max).map(a => a.key))];
    return ks.length === 1 ? ks[0] : null;
  };
  const pag = [...S.pagamenti].map(p => {
    const t = daTabella(p); if (t && t !== p.dip) return Object.assign({}, p, { dip: t, daTabella: true });
    if (!p.dip) return p;
    const u = mk(p.dip); if (dip.has(u) || !CON_DIP.has(p.tipo)) return u === p.dip ? p : Object.assign({}, p, { dip: u });
    const k = perNome.get(nomeChiave(p.beneficiario || u.replace(/^N-/, ''))) || (p.iban && perIban.get(p.iban));
    return Object.assign({}, p, { dip: k || u });
  }).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
  const dab = []; const ver = abbina(ced, pag, dab);
  const pre = calcolaPrestiti(pag);
  const ano = controlli(ced, bil, tot, pag, ver, dip, per, pre);
  for (const a of S.paghe.filter(x => x.tipo === 'cedolinoAttesa')) ano.unshift({ anno: +String(a.periodo || '').slice(0, 4) || +today().slice(0, 4), liv: 'warn', testo: `Cedolino da controllare: ${(a.cedolino || {}).nome || ''}, ${periodoOk(a.periodo) ? nomeMese(a.periodo) : ''}`, det: a.motivo === 'diverso' ? "Ne è arrivato uno diverso da quello salvato per lo stesso mese: confrontali e scegli in Da controllare." : `Non passa i controlli (${(a.problemi || []).join('; ')}): confermalo o scartalo in Da controllare.`, dip: a.dip, periodo: a.periodo });
  for (const c of scartati) ano.unshift({ anno: +today().slice(0, 4), liv: 'err', testo: `Cedolino senza mese o anno: ${c.nome || 'dipendente non letto'}`, det: `Nel file ${c.file || ''} non ho letto il mese. Eliminalo da Cedolini e ricaricalo, oppure mandami il PDF.`, cid: c.id });
  for (const d of dip.values()) {
    const v = ver.filter(x => x.dip === d.key);
    Object.assign(d, { mesi: d.ced.length, ore: r2(d.ced.reduce((t, c) => t + N(c.ore), 0)), lordo: r2(d.ced.reduce((t, c) => t + N(c.lordo), 0)), netto: r2(d.ced.reduce((t, c) => t + N(c.netto), 0)), irpef: r2(d.ced.reduce((t, c) => t + N(c.irpef), 0)), ritPrev: r2(d.ced.reduce((t, c) => t + N(c.ritPrev), 0)), pagato: r2(v.reduce((t, x) => t + x.pagato, 0)), dovuto: r2(v.reduce((t, x) => t + x.dovuto, 0)) });
    // "da pagare": solo gli stipendi con scadenza nell'anno in corso (gli anni passati non si controllano più)
    d.saldo = r2(v.filter(x => inCorso(x.scadenza)).reduce((t, x) => t + Math.max(0, x.differenza), 0));
    const ps = pre.filter(x => x.dip === d.key); d.prestiti = ps; d.residuoPrestiti = r2(ps.reduce((t, x) => t + x.residuo, 0));
    d.anticipi = pag.filter(x => x.tipo === 'anticipo' && x.dip === d.key);
    d.anomalie = ano.filter(a => a.dip === d.key);
    d.stato = d.cessazione && d.cessazione < today() ? 'Cessato' : d.scadTD && d.scadTD < today() ? 'Termine scaduto' : 'In forza';
  }
  return { ced, bil, tot, per, dip: [...dip.values()].sort((a, b) => (a.nome || '').localeCompare(b.nome || '')), pag, ver, ano, pre, dab };
}

/* ---------------- prestiti ai dipendenti ---------------- */
// Ogni restituzione va al prestito indicato; se non è indicato, al prestito più vecchio ancora aperto dello stesso dipendente.
function calcolaPrestiti(pag) {
  const pre = pag.filter(p => p.tipo === 'prestito' && p.dip).map(p => ({ id: p.id, dip: p.dip, data: p.data, importo: r2(N(p.importo)), modalita: p.modalita, rata: N(p.rata) || null, descrizione: p.descrizione || '', rimborsi: [], restituito: 0 }));
  for (const r of pag.filter(p => p.tipo === 'rimborso' && p.dip)) {
    let x = r.prestito && pre.find(p => p.id === r.prestito);
    if (!x) x = pre.filter(p => p.dip === r.dip && p.data <= (r.data || '9999') && p.restituito < p.importo - 0.005)[0] || pre.filter(p => p.dip === r.dip).pop();
    if (!x) continue;
    x.rimborsi.push({ id: r.id, data: r.data, importo: r2(N(r.importo)), come: r.come }); x.restituito = r2(x.restituito + N(r.importo));
  }
  for (const x of pre) { x.residuo = r2(Math.max(0, x.importo - x.restituito)); x.stato = x.residuo < 0.01 ? 'restituito' : x.restituito ? 'in restituzione' : 'da restituire'; x.ultimo = x.rimborsi.map(y => y.data).sort().pop() || null; }
  return pre;
}

/** Coppie di pagamenti che sembrano lo stesso movimento: stesso tipo e dipendente, stesso importo, date entro 5 giorni, fonti diverse o stessa data. */
export function doppi(pag) {
  const out = []; const ps = pag.filter(p => p.dip && CON_DIP.has(p.tipo) && p.data).sort((a, b) => a.data.localeCompare(b.data));
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const a = ps[i], b = ps[j]; if (giorni(a.data, b.data) > 5) break;
    if (a.tipo !== b.tipo || a.dip !== b.dip || Math.abs(N(a.importo) - N(b.importo)) > 0.01) continue;
    if (a.comp && b.comp && a.comp !== b.comp) continue;
    if (pagamentiDistinti(a, b) || scartato(idCoppia(a, b))) continue; // due pagamenti veri (anche detto da te in Da controllare)
    if (a.data === b.data || (a.fonte || 'a mano') !== (b.fonte || 'a mano') || (a.idBanca && a.idBanca === b.idBanca)) out.push([a, b]);
  }
  return out;
}

/* ---------------- abbinamento dei pagamenti agli stipendi ---------------- */
// Da quando uno stipendio si può pagare: dal mese dopo; la tredicesima da dicembre, la quattordicesima da giugno.
export const pagabileDa = p => { const [y, m] = p.split('-').map(Number); if (m === 13) return `${y}-12-01`; if (m === 14) return `${y}-06-01`; return meseSucc(p) + '-01'; };
// 1) I pagamenti con il mese indicato (a mano, dalla causale, anticipi) vanno a quel mese, e si contano per primi.
// 1b) Quelli con il mese nella causale ma senza l'anno, quando restano due mesi possibili (1.63): vale il mese ancora da
//     pagare. Un mese è possibile se ha il cedolino non ancora saldato, oppure se non ha il cedolino ma viene dopo l'ultimo
//     cedolino del dipendente (non è ancora arrivato). Se restano tutti e due, il più vicino alla data, ed è un dubbio.
// 2) Gli altri, in ordine di data, vanno ai mesi già maturati alla data del pagamento e non ancora saldati:
//    prima quello con il residuo uguale all'importo, poi dal più vecchio. Un pagamento non va mai a un mese
//    che alla sua data non era ancora pagabile, salvo che non ci sia nient'altro da saldare (anticipo).
// 3) Quello che avanza va all'ultimo mese saldato con quel pagamento (pagato in più).
// In `dubbi` (1.63) i pagamenti abbinati in modo non sicuro: eccedenza messa su un mese, mese lasciato pagato in parte
// o mese della causale ambiguo; solo per le scadenze dell'anno in corso, e non quelli confermati (`abbOk` = firma).
const scadDi = (periodo, g = cfgPaghe().giornoStipendi) => `${meseSucc(meseRif(periodo))}-${String(Math.min(28, g)).padStart(2, '0')}`;
const firmaAbb = mesi => mesi.map(m => `${m.periodo}:${r2(m.v)}`).join(',');
function abbina(ced, pag, dubbi = []) {
  const nuoveRighe = () => { const righe = []; for (const c of ced) { const o = righe.find(r => r.dip === c.dip && r.periodo === c.periodo); if (o) { o.dovuto = r2(o.dovuto + N(c.netto)); continue; } righe.push({ dip: c.dip, nome: c.nome, periodo: c.periodo, dovuto: r2(N(c.netto)), pagato: 0, pag: [], cid: c.id }); } return righe; };
  const ord = (a, b) => pagabileDa(a.periodo).localeCompare(pagabileDa(b.periodo)) || a.periodo.localeCompare(b.periodo);
  const aperta = r => r.pagato < r.dovuto - 0.005;
  const perData = (a, b) => (a.data || '').localeCompare(b.data || '') || String(a.id).localeCompare(String(b.id));
  const sp = pag.filter(contaComeStipendio);
  const cand = new Map(sp.map(p => [p.id, p.comp ? [p.comp] : compCand(p)]));
  const conMese = sp.filter(p => cand.get(p.id).length === 1 || (!cand.get(p.id).length && compRipiego(p)));
  const ambigui = sp.filter(p => cand.get(p.id).length > 1).sort(perData);
  const auto = sp.filter(p => !cand.get(p.id).length && !compRipiego(p)).sort(perData);
  const ultimoCed = new Map(); for (const c of ced) if (!ultimoCed.has(c.dip) || c.periodo > ultimoCed.get(c.dip)) ultimoCed.set(c.dip, c.periodo);
  // un giro di abbinamento sulle righe date; `scelte` = mese deciso per i pagamenti con il mese ambiguo
  const giro = (righe, lista, scelte) => {
    const extra = [], tracce = [];
    const senza = (p, periodo, v, voce) => { const o = extra.find(e => e.dip === p.dip && e.periodo === periodo); if (o) { o.pagato = r2(o.pagato + v); o.pag.push(voce(v)); } else extra.push({ dip: p.dip, nome: p.beneficiario || '', periodo, dovuto: 0, pagato: v, pag: [voce(v)], senzaCedolino: true }); };
    for (const p of lista) {
      let resto = r2(N(p.importo)); if (resto <= 0) continue;
      const voce = v => ({ id: p.id, data: p.data, importo: v, modalita: p.modalita, tot: N(p.importo), tipo: p.tipo });
      const t = { p, mesi: [], eccedenza: 0 };
      const metti = (r, v) => { r.pagato = r2(r.pagato + v); r.pag.push(voce(v)); resto = r2(resto - v); t.mesi.push({ r, periodo: r.periodo, v }); };
      const cs = cand.get(p.id); let comp = '';
      if (cs.length === 1) comp = cs[0];
      else if (cs.length > 1) { const s = scelte.get(p.id); comp = s.comp; if (!s.sicuro) t.mese = { cand: cs, scelta: comp }; }
      else if (compRipiego(p)) comp = compRipiego(p);
      if (comp) { const r = righe.find(r => r.dip === p.dip && r.periodo === comp); if (r) metti(r, resto); else senza(p, comp, resto, voce); if (t.mese) tracce.push(t); continue; }
      const data = p.data || today();
      const mie = righe.filter(r => r.dip === p.dip).sort(ord);
      const maturate = mie.filter(r => pagabileDa(r.periodo) <= data && aperta(r));
      let lista2;
      if (maturate.length) { const es = maturate.find(r => Math.abs(r2(r.dovuto - r.pagato) - resto) < 0.01); lista2 = es ? [es, ...maturate.filter(r => r !== es)] : maturate; }
      else { const prossima = mie.find(r => aperta(r) && pagabileDa(r.periodo) > data); lista2 = prossima ? [prossima] : []; }
      let ultima = null;
      for (const r of lista2) { if (resto <= 0.005) break; metti(r, Math.min(resto, r2(r.dovuto - r.pagato))); ultima = r; }
      if (resto > 0.005) {
        // nessun mese da saldare: è lo stipendio del mese prima della data (se il suo cedolino non c'è, "senza cedolino")
        const naturale = mesePrec(data.slice(0, 7));
        const dove = ultima || mie.find(r => r.periodo === naturale);
        if (dove) { t.eccedenza = resto; metti(dove, resto); } else senza(p, naturale, resto, voce);
      }
      if (t.mesi.length) tracce.push(t);
    }
    return { extra, tracce };
  };
  // mese ambiguo: prima un giro di prova senza quei pagamenti, per sapere quali mesi restano davvero da pagare;
  // sicuro solo se resta un mese possibile ed è il più vicino alla data (altrimenti è un dubbio)
  const scelte = new Map();
  if (ambigui.length) {
    const prova = nuoveRighe(); giro(prova, [...conMese, ...auto], scelte);
    for (const p of ambigui) {
      const cs = cand.get(p.id); const ultimo = ultimoCed.get(p.dip) || '';
      const poss = cs.filter(P => { const r = prova.find(r => r.dip === p.dip && r.periodo === P); return r ? aperta(r) : P > ultimo; });
      const comp = poss[0] || cs[0]; scelte.set(p.id, { comp, sicuro: poss.length === 1 && comp === cs[0] }); RIS.set(p.id, comp);
    }
  }
  const righe = nuoveRighe();
  const { extra, tracce } = giro(righe, [...conMese, ...ambigui, ...auto], scelte);
  const g = cfgPaghe().giornoStipendi;
  // abbinamenti non sicuri: si guardano alla fine, quando tutti i pagamenti sono al loro posto
  for (const t of tracce) {
    // un mese per riga (l'eccedenza messa sullo stesso mese si somma)
    const mesi = []; for (const m of t.mesi) { const o = mesi.find(x => x.periodo === m.periodo); if (o) o.v = r2(o.v + m.v); else mesi.push({ periodo: m.periodo, v: m.v }); }
    const tipo = t.mese ? 'mese' : t.eccedenza > 0.005 ? 'eccedenza' : t.mesi.some(m => m.r.pagato < m.r.dovuto - 0.005) ? 'parziale' : '';
    if (!tipo) continue;
    const periodoP = t.mese ? t.mese.scelta : t.mesi[t.mesi.length - 1].periodo;
    if (!(t.mese ? t.mese.cand : [periodoP]).some(x => inCorso(scadDi(x, g)))) continue; // mese ambiguo: basta che uno dei due sia dell'anno in corso
    const firma = t.mese ? 'mese:' + t.mese.cand.join('|') : firmaAbb(mesi);
    if (t.p.abbOk && t.p.abbOk === firma) continue;
    const r = t.mesi.find(m => m.periodo === periodoP);
    dubbi.push({ tipo, pid: t.p.id, dip: t.p.dip, data: t.p.data, importo: r2(N(t.p.importo)), mesi, eccedenza: r2(t.eccedenza), firma, periodo: periodoP, residuo: r ? r2(r.r.dovuto - r.r.pagato) : null, ...(t.mese ? { cand: t.mese.cand, scelta: t.mese.scelta } : {}) });
  }
  const out = [...righe, ...extra].map(r => {
    const diffV = r2(r.dovuto - r.pagato);
    const scad = scadDi(r.periodo, g);
    const ultimo = r.pag.map(x => x.data).sort().pop() || null;
    let stato;
    if (r.senzaCedolino || (r.dovuto === 0 && r.pagato > 0)) stato = 'senza cedolino';
    else if (Math.abs(diffV) < 0.01) stato = 'pagato';
    else if (diffV < 0) stato = 'pagato in più';
    else if (r.pagato > 0) stato = 'pagato in parte';
    else stato = today() > scad ? 'non pagato' : 'da pagare';
    return Object.assign(r, { differenza: diffV, scadenza: scad, ultimo, stato, ritardo: ultimo && ultimo > scad ? diff(scad, ultimo) : stato === 'non pagato' ? diff(scad, today()) : 0 });
  });
  return out.sort((a, b) => a.periodo.localeCompare(b.periodo) || (a.nome || '').localeCompare(b.nome || ''));
}

/* ---------------- controlli e irregolarità ---------------- */
function controlli(ced, bil, tot, pag, ver, dip, per, pre) {
  const A = []; const add = (liv, testo, det, o = {}) => A.push(Object.assign({ liv, testo, det }, o));
  const nomeDi = k => (dip.get(k) || {}).nome || (S.pagamenti.find(x => x.dip === k && x.beneficiario) || {}).beneficiario || String(k || '').replace(/^N-/, '').replace(/-/g, ' ');
  const t = today(); const eu = v => Number(v).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  // cedolini: controlli interni
  for (const c of ced) {
    for (const k of (c.controlli || []).filter(k => k.esito !== 'OK')) add('warn', `Cedolino di ${(dip.get(c.dip) || c).nome}, ${nomeMese(c.periodo)}: ${k.d.toLowerCase()}`, k.esito, { dip: c.dip, periodo: c.periodo });
    if (N(c.netto) <= 0) add('err', `Netto a zero o negativo per ${(dip.get(c.dip) || c).nome} a ${nomeMese(c.periodo)}`, 'Controlla il cedolino con il consulente del lavoro.', { dip: c.dip, periodo: c.periodo });
    const fine = finePeriodo(c.periodo), ini = inizioPeriodo(c.periodo);
    if (c.scadTD && c.scadTD < ini && !c.cessazione) add('err', `Contratto a termine scaduto: ${(dip.get(c.dip) || c).nome}`, `Il termine era il ${c.scadTD.split('-').reverse().join('/')}, ma c'è il cedolino di ${nomeMese(c.periodo)}. Serve una proroga o una trasformazione a tempo indeterminato.`, { dip: c.dip, periodo: c.periodo });
    if (c.scadPermesso && c.scadPermesso < fine) add('warn', `Permesso di soggiorno scaduto: ${(dip.get(c.dip) || c).nome}`, `Scadenza indicata sul cedolino di ${nomeMese(c.periodo)}: ${c.scadPermesso.split('-').reverse().join('/')}. Verifica di avere la ricevuta della domanda di rinnovo e fai aggiornare la data al consulente.`, { dip: c.dip, periodo: c.periodo });
  }
  // contratti e permessi in scadenza: dalla 1.66.0 li segnala lo scadenziario (conti/personale-auto.js), con le date
  // prese anche da UNILAV, contratti e permessi e le scelte fatte nel Centro; qui restano solo i mesi mancanti
  for (const d of dip.values()) {
    if (d.cessazione && d.cessazione < t) continue;
    // mesi mancanti: dipendente presente prima e dopo, ma non in un mese caricato
    const suoi = new Set(d.ced.map(c => c.periodo));
    const mesiNorm = per.filter(p => +p.slice(5) <= 12 && p >= d.primo && p <= d.ultimo);
    for (const p of mesiNorm) if (!suoi.has(p) && ced.some(c => c.periodo === p)) add('warn', `Manca il cedolino di ${d.nome} per ${nomeMese(p)}`, 'Il dipendente ha cedolini prima e dopo questo mese. Se era in aspettativa o non ha lavorato, ignora l\'avviso.', { dip: d.key, periodo: p });
  }
  // pagamenti degli stipendi
  for (const v of ver) {
    const nome = (dip.get(v.dip) || {}).nome || v.nome || nomeDi(v.dip);
    const ora = inCorso(v.scadenza); // anni passati: non si controlla più cosa manca da pagare
    if (v.stato === 'non pagato' && ora) add('err', `Stipendio non pagato: ${nome}, ${nomeMese(v.periodo)}`, `Netto ${eu(v.dovuto)}, scadenza ${v.scadenza.split('-').reverse().join('/')}.`, { dip: v.dip, periodo: v.periodo, ver: true });
    if (v.stato === 'pagato in parte' && ora) add('warn', `Stipendio pagato in parte: ${nome}, ${nomeMese(v.periodo)}`, `Netto ${eu(v.dovuto)}, pagato ${eu(v.pagato)}: mancano ${eu(v.differenza)}.`, { dip: v.dip, periodo: v.periodo, ver: true });
    if (v.stato === 'pagato in più') add('warn', `Pagato più del netto: ${nome}, ${nomeMese(v.periodo)}`, `Netto ${eu(v.dovuto)}, pagato ${eu(v.pagato)} (${eu(-v.differenza)} in più). Se era un anticipo del mese dopo, indica il mese sul pagamento.`, { dip: v.dip, periodo: v.periodo, ver: true });
    if (v.stato === 'senza cedolino') add('warn', `Pagamento senza cedolino: ${nome}, ${nomeMese(v.periodo)}`, `${eu(v.pagato)} pagati, ma non c'è un cedolino per quel mese.`, { dip: v.dip, periodo: v.periodo, ver: true });
    if (v.ultimo && v.ritardo > 0 && v.stato !== 'non pagato') add('info', `Stipendio pagato in ritardo: ${nome}, ${nomeMese(v.periodo)}`, `Pagato il ${v.ultimo.split('-').reverse().join('/')}, ${v.ritardo} giorni dopo il giorno ${cfgPaghe().giornoStipendi} del mese successivo.`, { dip: v.dip, periodo: v.periodo });
  }
  for (const p of pag) {
    if (p.tipo === 'anticipo' && p.modalita === 'contanti') add('err', `Anticipo sullo stipendio in contanti: ${(dip.get(p.dip) || {}).nome || nomeDi(p.dip)} il ${(p.data || '').split('-').reverse().join('/')}`, 'Anche gli anticipi della retribuzione vanno pagati con mezzi tracciabili (legge 205/2017).', { dip: p.dip, pid: p.id });
    if (p.tipo === 'prestito' && p.modalita === 'contanti' && N(p.importo) >= 5000) add('err', `Prestito in contanti oltre il limite: ${(dip.get(p.dip) || {}).nome || nomeDi(p.dip)}`, `${eu(N(p.importo))} in contanti: il limite per i pagamenti in contanti è 4.999,99 €. Fai un bonifico o un assegno non trasferibile.`, { dip: p.dip, pid: p.id });
    if (CON_DIP.has(p.tipo) && p.tipo !== 'stipendio' && !p.dip) add('warn', `${TIPI_PAG[p.tipo]} senza dipendente`, `${eu(N(p.importo))} del ${(p.data || '').split('-').reverse().join('/')}: indica a chi è andato.`, { pid: p.id });
    if (p.tipo === 'anticipo' && p.recupero === 'busta' && p.dip) { const comp = compDi(p); const c = ced.find(c => c.dip === p.dip && c.periodo === comp); if (c && !(c.voci || []).some(v => v.trattenuta && /accont|anticip|prestit/i.test(v.descrizione || '')) && !N(c.acconti)) add('warn', `Anticipo non trattenuto in busta: ${c.nome}, ${nomeMese(comp)}`, `Hai dato ${eu(N(p.importo))} il ${(p.data || '').split('-').reverse().join('/')}, ma nel cedolino di ${nomeMese(comp)} non c'è una trattenuta per acconti o anticipi. Avvisa il consulente, oppure segna che lo togli tu dal bonifico.`, { dip: p.dip, pid: p.id }); }
    if (p.tipo === 'stipendio' && p.modalita === 'contanti') add('err', `Stipendio pagato in contanti: ${(dip.get(p.dip) || {}).nome || ''} il ${(p.data || '').split('-').reverse().join('/')}`, 'Dal 1° luglio 2018 retribuzioni e anticipi si pagano solo con mezzi tracciabili (bonifico, assegno, pagamento elettronico): legge 205/2017, sanzione da 1.000 a 5.000 €.', { dip: p.dip, pid: p.id });
    if (p.tipo === 'stipendio' && !p.dip) add('warn', 'Pagamento di stipendio senza dipendente', `${eu(N(p.importo))} del ${(p.data || '').split('-').reverse().join('/')}: indica a chi è andato.`, { pid: p.id });
  }
  for (const x of pre) { const d = dip.get(x.dip); if (x.residuo > 0.005 && d && d.cessazione && d.cessazione < t) add('warn', `Prestito non restituito: ${d.nome}`, `Il rapporto è cessato il ${d.cessazione.split('-').reverse().join('/')} e restano ${eu(x.residuo)} del prestito del ${(x.data || '').split('-').reverse().join('/')}.`, { dip: x.dip, pid: x.id }); }
  // doppioni: stesso dipendente, stesso importo, date a pochi giorni (es. la contabile del bonifico e poi l'estratto conto)
  for (const [a, b] of doppi(pag)) add('err', `Stesso pagamento registrato due volte: ${(dip.get(a.dip) || {}).nome || nomeDi(a.dip) || ''}`.trim(), `${eu(N(a.importo))} il ${(a.data || '').split('-').reverse().join('/')} (${a.fonte || 'a mano'}) e il ${(b.data || '').split('-').reverse().join('/')} (${b.fonte || 'a mano'}). Se è lo stesso bonifico eliminane uno da Pagamenti, altrimenti ignora l'avviso.`, { pid: b.id, dip: a.dip });
  // bilancino contro cedolini
  for (const b of bil) {
    const cs = ced.filter(c => c.periodo === b.periodo);
    if (!cs.length) { add('warn', `Bilancino paghe di ${nomeMese(b.periodo)} senza cedolini`, 'Carica il PDF dei cedolini del mese per avere il dettaglio per dipendente e controllare i pagamenti.', { periodo: b.periodo }); continue; }
    const sL = r2(cs.reduce((t, c) => t + N(c.lordo), 0)), sN = r2(cs.reduce((t, c) => t + N(c.netto), 0));
    if (Math.abs(sL - N(b.lordo)) > 0.05) add('warn', `${nomeMese(b.periodo)}: i lordi dei cedolini non tornano con il bilancino`, `Cedolini ${eu(sL)}, bilancino ${eu(N(b.lordo))}. Forse manca un cedolino.`, { periodo: b.periodo });
    if (Math.abs(sN - N(b.netto)) > 0.05) add('warn', `${nomeMese(b.periodo)}: i netti dei cedolini non tornano con il bilancino`, `Cedolini ${eu(sN)}, netto pagato nel bilancino ${eu(N(b.netto))}.`, { periodo: b.periodo });
    for (const k of (b.controlli || []).filter(k => k.esito !== 'OK')) add('warn', `Bilancino paghe di ${nomeMese(b.periodo)}: ${k.d.toLowerCase()}`, k.esito, { periodo: b.periodo });
  }
  for (const p of [...new Set(ced.map(c => c.periodo))]) if (+p.slice(5) <= 12 && !bil.some(b => b.periodo === p)) add('info', `Manca il bilancino paghe di ${nomeMese(p)}`, 'Senza bilancino non si conoscono i contributi a carico dell\'azienda e il costo totale del mese.', { periodo: p });
  for (const tt of tot) { const cs = ced.filter(c => c.periodo === tt.periodo); const sN = r2(cs.reduce((t, c) => t + N(c.netto), 0)); if (tt.netto != null && Math.abs(sN - tt.netto) > 0.05) add('warn', `${nomeMese(tt.periodo)}: mancano cedolini rispetto ai totali generali`, `Somma dei netti ${eu(sN)}, totale generale ${eu(tt.netto)}${tt.dipendenti ? ` (${tt.dipendenti} dipendenti)` : ''}.`, { periodo: tt.periodo }); }
  // versamenti: F24 delle ritenute entro il 16 del mese dopo, contributi agricoli per trimestre
  for (const v of versamenti(bil, pag)) {
    if ((v.stato === 'non pagato' || v.stato === 'pagato in parte') && !inCorso(v.scadenza)) continue;
    if (v.stato === 'non pagato') add('err', `${v.tipoNome} di ${v.nome} non registrato`, `Dovuti ${eu(v.dovuto)} entro il ${v.scadenza.split('-').reverse().join('/')}. Se l'hai pagato, registra il pagamento.`, { periodo: v.periodo, vers: true });
    else if (v.stato === 'pagato in parte') add('warn', `${v.tipoNome} di ${v.nome} pagato in parte`, `Dovuti ${eu(v.dovuto)}, registrati ${eu(v.pagato)}.`, { periodo: v.periodo, vers: true });
    else if (v.ritardo > 0) add('info', `${v.tipoNome} di ${v.nome} pagato in ritardo`, `Pagato il ${v.ultimo.split('-').reverse().join('/')}, scadenza ${v.scadenza.split('-').reverse().join('/')}: verifica il ravvedimento.`, { periodo: v.periodo });
  }
  // anno di ogni avviso: dal mese del cedolino, dalla data del pagamento, altrimenti l'anno in corso
  const annoOggi = +t.slice(0, 4);
  for (const a of A) { const pd = a.pid && (pag.find(p => p.id === a.pid) || {}).data; a.anno = a.periodo ? +String(a.periodo).slice(0, 4) : pd ? +pd.slice(0, 4) : annoOggi; }
  const ord = { err: 0, warn: 1, info: 2 };
  return A.sort((a, b) => b.anno - a.anno || ord[a.liv] - ord[b.liv] || String(b.periodo || '').localeCompare(String(a.periodo || '')));
}

/** Versamenti dovuti (F24 mensile delle ritenute, contributi agricoli per trimestre, TFR al fondo) e pagamenti registrati. */
export function versamenti(bil = bilanciniPaghe(), pag = pagamenti()) {
  const out = []; const g = cfgPaghe().giornoF24; const t = today();
  // F24: ritenute IRPEF e addizionali del mese, entro il 16 del mese successivo
  for (const b of bil) if (N(b.irpef) > 0) out.push({ tipo: 'f24', tipoNome: 'F24 ritenute', periodo: b.periodo, nome: nomeMese(b.periodo), dovuto: r2(N(b.irpef)), scadenza: `${meseSucc(meseRif(b.periodo))}-${String(g).padStart(2, '0')}` });
  // contributi agricoli (operai): l'INPS li chiede per trimestre; scadenze 16/9, 16/12, 16/3, 16/6
  const trim = new Map();
  for (const b of bil) { const [y, m] = meseRif(b.periodo).split('-').map(Number); const q = Math.ceil(m / 3); const k = `${y}-T${q}`; const o = trim.get(k) || { tipo: 'contributi', tipoNome: 'Contributi INPS agricoli', periodo: k, nome: `${q}° trimestre ${y}`, dovuto: 0, mesi: [] }; o.dovuto = r2(o.dovuto + N(b.contribDebito)); o.mesi.push(b.periodo); trim.set(k, o); }
  const SC = { 1: [0, '09-16'], 2: [0, '12-16'], 3: [1, '03-16'], 4: [1, '06-16'] };
  for (const o of trim.values()) { if (!o.dovuto) continue; const [y, q] = [+o.periodo.slice(0, 4), +o.periodo.slice(-1)]; o.scadenza = `${y + SC[q][0]}-${SC[q][1]}`; out.push(o); }
  // TFR al fondo pensione: per trimestre
  const fondo = new Map();
  for (const b of bil) { if (!N(b.tfrFpc)) continue; const [y, m] = meseRif(b.periodo).split('-').map(Number); const q = Math.ceil(m / 3); const k = `${y}-T${q}`; const o = fondo.get(k) || { tipo: 'fondo', tipoNome: 'TFR al fondo pensione', periodo: k, nome: `${q}° trimestre ${y}`, dovuto: 0 }; o.dovuto = r2(o.dovuto + N(b.tfrFpc)); fondo.set(k, o); }
  for (const o of fondo.values()) { const [y, q] = [+o.periodo.slice(0, 4), +o.periodo.slice(-1)]; o.scadenza = q === 4 ? `${y + 1}-01-20` : `${y}-${String(q * 3 + 1).padStart(2, '0')}-20`; out.push(o); }
  // abbinamento: pagamento con periodo indicato, altrimenti il più vecchio aperto dello stesso tipo
  for (const o of out) Object.assign(o, { pagato: 0, pag: [] });
  // da quando si può versare: F24 dal mese dopo; contributi e fondo dalla fine del trimestre
  for (const o of out) { if (o.tipo === 'f24') o.da = meseSucc(meseRif(o.periodo)) + '-01'; else { const [y, q] = [+o.periodo.slice(0, 4), +o.periodo.slice(-1)]; o.da = q === 4 ? `${y + 1}-01-01` : `${y}-${String(q * 3 + 1).padStart(2, '0')}-01`; } }
  // 1.66.0: un movimento collegato a una quietanza (avviso del consulente o modello F24 letti dall'archivio) si divide
  // come dice il documento (ritenute del mese e contributi del trimestre). Gli altri F24 dello stesso giorno sono altri
  // tributi (IVA, IMU…), e un F24 con il codice fiscale di una persona non è delle paghe dell'azienda: non si contano.
  const vp = []; const giorniQ = pag.filter(p => p.quietanza && Array.isArray(p.ripartito) && p.ripartito.some(x => x.tipo === 'f24') && p.data).map(p => p.data);
  for (const p of pag.filter(p => ['f24', 'contributi', 'fondo'].includes(p.tipo))) {
    if (Array.isArray(p.ripartito) && p.ripartito.length) { for (const x of p.ripartito) vp.push(Object.assign({}, p, { tipo: x.tipo, comp: x.periodo, importo: x.importo, confermato: true, saldo: !!x.saldo })); continue; }
    if (p.tipo === 'f24' && !p.comp && (/Cod\.?\s*Fiscale\s*:?\s*[A-Z]{6}[0-9L-V]{2}[A-Z][0-9L-V]{2}[A-Z][0-9L-V]{3}[A-Z]\b/i.test(p.descrizione || '') || giorniQ.some(d => Math.abs(diff(d, p.data || d)) <= 3))) continue;
    vp.push(p);
  }
  for (const p of [...vp.filter(p => p.comp), ...vp.filter(p => !p.comp).sort((a, b) => (a.data || '').localeCompare(b.data || ''))]) {
    let resto = r2(N(p.importo)); const metti = (o, v) => { o.pagato = r2(o.pagato + v); o.pag.push({ id: p.id, data: p.data, importo: v, ...(p.confermato ? { confermato: true, quietanza: p.quietanza, ...(p.saldo ? { saldo: true } : {}) } : {}) }); resto = r2(resto - v); };
    const stessi = out.filter(o => o.tipo === p.tipo).sort((a, b) => a.scadenza.localeCompare(b.scadenza)); if (!stessi.length) continue;
    if (p.comp) { const o = stessi.find(o => o.periodo === p.comp); if (o) { metti(o, resto); continue; } }
    const data = p.data || today(); const aperte = stessi.filter(o => o.pagato < o.dovuto - 0.005);
    // un F24 senza mese vale per le scadenze degli ultimi due mesi: quelle di anni fa sono di F24 che non sono fra i movimenti
    const maturi = aperte.filter(o => o.da <= data && (p.tipo !== 'f24' || diff(o.scadenza, data) <= 62));
    const es = maturi.find(o => Math.abs(r2(o.dovuto - o.pagato) - resto) < 0.01);
    const lista = maturi.length ? (es ? [es, ...maturi.filter(o => o !== es)] : maturi) : p.tipo === 'f24' ? [] : aperte.slice(0, 1);
    let ultima = null; for (const o of lista) { if (resto <= 0.005) break; metti(o, Math.min(resto, r2(o.dovuto - o.pagato))); ultima = o; }
    if (resto > 0.005 && (ultima || p.tipo !== 'f24')) metti(ultima || stessi.filter(o => o.da <= data).pop() || stessi[0], resto);
  }
  for (const o of out) {
    // importo accettato da Marco (es. i contributi agricoli calcolati dall'INPS, diversi dalla stima dei bilancini): vale quello versato
    if (o.pag.length && o.pag.every(x => x.confermato) && o.pag.some(x => x.saldo)) { o.calcolato = o.dovuto; o.dovuto = o.pagato; }
    o.differenza = r2(o.dovuto - o.pagato); o.ultimo = o.pag.map(x => x.data).sort().pop() || null;
    // il dovuto F24 è solo la parte stipendi: se si paga di più (altri tributi nello stesso F24) va bene
    o.stato = o.pagato >= o.dovuto - 0.01 ? (o.tipo !== 'f24' && o.pagato > o.dovuto + 0.01 ? 'pagato in più' : 'pagato') : o.pagato > 0 ? 'pagato in parte' : t > o.scadenza ? 'non pagato' : 'da pagare';
    o.ritardo = o.ultimo && o.ultimo > o.scadenza ? diff(o.scadenza, o.ultimo) : 0;
    // pagato e confermato: tutto il dovuto viene da movimenti collegati a un documento letto
    o.confermato = o.stato === 'pagato' && o.pag.length > 0 && o.pag.every(x => x.confermato);
  }
  return out.sort((a, b) => a.scadenza.localeCompare(b.scadenza));
}

/* ---------------- costi per il conto economico ---------------- */
/** Costi del personale di un anno dalle paghe: { salari, oneri, tfr, mesi, fonte } o null. */
export function costiAnno(y) {
  const bs = bilanciniPaghe().filter(b => b.anno === y);
  if (bs.length) return { salari: r2(bs.reduce((t, b) => t + N(b.lordo), 0)), oneri: r2(bs.reduce((t, b) => t + N(b.contribDitta), 0)), tfr: r2(bs.reduce((t, b) => t + N(b.tfrFpc), 0)), costo: r2(bs.reduce((t, b) => t + N(b.costo), 0)), mesi: new Set(bs.map(b => Math.min(12, b.mese))).size, fonte: 'bilancini paghe' };
  const cs = cedolini().filter(c => c.anno === y);
  if (cs.length) return { salari: r2(cs.reduce((t, c) => t + N(c.lordo), 0)), oneri: null, tfr: r2(cs.reduce((t, c) => t + N(c.tfrFondo), 0)), costo: null, mesi: new Set(cs.map(c => Math.min(12, c.mese))).size, fonte: 'cedolini' };
  return null;
}
