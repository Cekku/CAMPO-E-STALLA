// Campagna → Proprietari: di chi sono i terreni attorno ai campi, per titolare o per terreno, con filtri e ordinamento.
// Dati e calcoli in js/conti/proprieta.js (raccolta riservata econfig: solo il titolare), mappa in js/proprietamappa.js.
// Le azioni c-pr… passano da onAct/onChange di views/conti.js (che fanno anche ordinamento ed esportazione delle tabelle).
import { S, UI } from '../state.js';
import { esc, nf, fd, plural } from '../util.js';
import { ic } from '../icons.js';
import { openSheet, closeSheet, toast, arm, empty, tabs } from '../ui.js';
import * as store from '../store.js';
import { sync } from '../store.js';
import { registro, bottoniExport, tabella } from '../conti/tabelle.js';
import { togliNulle } from '../pac.js';
import * as P from '../conti/proprieta.js';
import * as M from '../proprietamappa.js';
import { contiVisibili } from './conti.js';

const RIS = 'Dati personali di terzi presi dalle visure catastali: documento riservato, da non consegnare ad altri.';
const ha = v => nf(v, 2) + ' ha';
const ha4 = v => Number(v || 0).toLocaleString('it-IT', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) + ' ha';
const posto = t => `${t.comune}${t.sezione ? ' sez. ' + t.sezione : ''} · Fg. ${t.foglio} part. ${t.particella}`;
const kpi = (l, v, s, icn) => `<div class="kpi static"><span class="k-l">${ic(icn)}${esc(l)}</span><span class="k-v sm">${v}</span><span class="k-s">${s}</span></div>`;
const nomePosto = k => { const [c, s] = k.split('|'); return c + (s ? ' sez. ' + s : ''); };
const TIPI = { intera: 'Intera', comune: 'Comproprietà', ignota: 'Quota non indicata' };
const CHI = { persona: 'Persone', ditta: 'Ditte ed enti' };
const VIC = Object.assign({ attorno: 'Attorno ai campi (300 m)' }, P.VICINI);
const vicino = t => t.vic === 'mio' ? 'Nel campo ' + t.campi.map(c => c.nome || 'senza nome').join(', ') : t.vic === 'confina' ? 'Confina' : t.vic === 'vicino' ? `A ${nf(t.dist, 0)} m` : t.vic === 'oltre' ? 'Oltre 300 m' : '';
const PASSO = 100;
let quanti = PASSO, firmaFiltri = '';
// ordinamenti proposti; gli stessi dei titoli delle colonne (UI.f.ts_<tabella> = "colonna|verso")
const ORDINI = {
  pr_elenco: [['haTot|desc', 'Più terra'], ['haTot|asc', 'Meno terra'], ['nome|asc', 'Nome A-Z'], ['nome|desc', 'Nome Z-A'], ['n|desc', 'Più terreni'], ['haInt|desc', 'Più terra per intero'], ['haMio|desc', 'Più terra nei tuoi campi'], ['posti|asc', 'Comune']],
  pr_terreni: [['ettari|desc', 'Più grandi'], ['ettari|asc', 'Più piccoli'], ['rif|asc', 'Comune, foglio e particella'], ['tit|asc', 'Titolare A-Z'], ['qual|asc', 'Qualità'], ['dist|asc', 'Più vicini ai campi']],
};

export function render() {
  const title = 'Proprietari';
  if (!contiVisibili()) return { title, html: `<section class="card lock">${ic('shield-check', 'huge')}<h2>Pagina riservata al titolare</h2><p class="muted">I proprietari dei terreni sono dati di altre persone: li vede solo chi ha creato l'azienda.</p></section>` };
  return { title, html: pagina() };
}
function pagina() {
  const ix = P.indice();
  const carica = `<label class="btn sm ${ix.terreni.length ? '' : 'action'} filebtn">${ic('file-up')}Carica proprieta.json<input type="file" accept=".json,application/json" data-act="c-prFile" hidden></label>`;
  if (!ix.terreni.length) return `<section class="card">${empty('landmark', 'Nessun proprietario caricato', 'Carica il file proprieta.json creato dalle visure catastali: vedrai di chi sono i terreni attorno ai tuoi campi, in elenco e sulla mappa.', carica)}</section>
    <p class="muted small pad-x">I nomi e i codici fiscali li vede solo il titolare: i collaboratori non li ricevono.</p>`;
  P.segnaVicini(ix); M.cercaConfini();
  const f = M.filtri(ix), po = P.posti(ix, f.comune), filtro = M.conFiltri(), vista = UI.sub.proprieta === 'terreni' ? 'terreni' : 'titolari', id = vista === 'terreni' ? 'pr_terreni' : 'pr_elenco';
  const ff = JSON.stringify([f, vista]); if (ff !== firmaFiltri) { firmaFiltri = ff; quanti = PASSO; }
  const E = P.elenco(ix, f), T = E.tot, html = tabelle(E, f, vista);
  const op = (v, l, c) => `<option value="${esc(v)}"${v === c ? ' selected' : ''}>${esc(l)}</option>`;
  const sel = (k, l, opts, dis) => `<label class="fl-sel"><span>${l}</span><select class="inp" data-filter="${k}"${dis ? ' disabled' : ''}>${opts}</select></label>`;
  const voci = (k, tutti, o) => op('', tutti, UI.f[k] || '') + o.map(([v, l]) => op(v, l, UI.f[k] || '')).join('');
  const ord = UI.f['ts_' + id], ordini = ORDINI[id], col = ordini.some(o => o[0] === ord) ? null : registro.get(id).cols.find(c => c.k === ord.split('|')[0]);
  const nonTrovate = ix.terreni.filter(t => t.cercata && !t.geom);
  const ult = P.fogliSalvati().map(r => r.aggiornato || '').sort().pop(), tot = registro.get(id).rows.length;
  return `${tabs('proprieta', [['titolari', 'Per titolare', E.righe.length], ['terreni', 'Per terreno', T.n]], vista)}
  <div class="fl-tools pr-filtri"><div class="search">${ic('search')}<input class="inp" id="prq" data-filter="pr_q" placeholder="Cerca nome, comune, foglio o particella" aria-label="Cerca nome, comune, foglio o particella" value="${esc(f.q)}" autocomplete="off"></div>
    <div class="btns"><button class="btn sm action" data-act="c-prTutti">${ic('map')}Vedi sulla mappa</button>${carica}</div></div>
  <div class="fl-tools pr-filtri pr-tend">
    ${sel('pr_com', 'Comune', op('', 'Tutti', f.comune) + po.comuni.map(([k, n]) => op(k, `${nomePosto(k)} (${n})`, f.comune)).join(''))}
    ${sel('pr_fg', 'Foglio', op('', f.comune ? 'Tutti' : 'Scegli il comune', f.foglio) + po.fogli.map(x => op(x, x, f.foglio)).join(''), !f.comune)}
    ${sel('pr_vic', 'Dove', voci('pr_vic', 'Tutti', ['mio', 'confina', 'attorno', 'oltre'].map(k => [k, VIC[k]])))}
    ${sel('pr_gr', 'Grandezza del terreno', voci('pr_gr', 'Tutte', Object.entries(M.GRANDEZZE).map(([k, v]) => [k, v[0]])))}
    ${sel('pr_col', 'Qualità', voci('pr_col', 'Tutte', P.colture(ix).map(([k, n]) => [k, `${k} (${n})`])))}
    ${sel('pr_tipo', 'Proprietà', voci('pr_tipo', 'Tutte', Object.entries(TIPI)))}
    ${sel('pr_chi', 'Titolare', voci('pr_chi', 'Tutti', Object.entries(CHI)))}
    ${sel('ts_' + id, 'Ordina per', ordini.map(([v, l]) => op(v, l, ord)).join('') + (col ? op(ord, `${col.h} (${ord.endsWith('|asc') ? 'crescente' : 'decrescente'})`, ord) : ''))}
    ${filtro ? `<button class="btn sm ghost" data-act="c-prReset">${ic('x')}Togli i filtri</button>` : ''}</div>
  <p class="pr-avviso small" id="prStato" role="status"${M.statoConfini() ? '' : ' hidden'}>${esc(M.statoConfini())}</p>
  <div class="kpis three">${kpi(filtro ? 'Superficie trovata' : 'Superficie totale', ha(T.ha), plural(T.n, 'terreno', 'terreni') + (T.nSenza ? ` · ${nf(T.nSenza, 0)} senza titolari` : ''), 'grid-2x2')}${kpi('Titolari', nf(T.persone, 0), 'persone e ditte', 'users')}${kpi('Proprietà intera', ha(T.haInt), plural(T.nInt, 'terreno', 'terreni') + (T.nIgn ? ` · ${nf(T.nIgn, 0)} con quota non indicata` : ''), 'user')}${kpi('In comproprietà', ha(T.haCom), plural(T.nCom, 'terreno', 'terreni') + ', contati una volta', 'users')}${kpi('Nei tuoi campi', ha(T.haMio), plural(T.nMio, 'terreno', 'terreni'), 'sprout')}${kpi('Confinanti', ha(T.haConf), plural(T.nConf, 'terreno', 'terreni'), 'map')}</div>
  <section class="card"><div class="card-h"><h2>${vista === 'terreni' ? ic('grid-2x2') + 'Terreni' : ic('users') + 'Titolari'}</h2><span class="count">${nf(tot, 0)}</span>${bottoniExport(vista === 'terreni' ? ['pr_terreni', 'pr_elenco'] : ['pr_elenco', 'pr_terreni'], 'Proprietari dei terreni')}</div>
    ${html}
    ${tot > quanti ? `<div class="btns center pr-altri"><button class="btn sm" data-act="c-prAltri">Mostra altri (${nf(tot - quanti, 0)})</button></div>` : ''}
    <p class="muted small pad-x">${vista === 'terreni' ? 'Tocca un terreno per vedere titolari e quote. ' : '«Gli spettano» sono i terreni suoi per intero più la sua quota di quelli in comproprietà. '}Nella superficie totale ogni terreno conta una volta sola.</p></section>
  ${nonTrovate.length ? `<section class="card"><div class="card-h"><h2>${ic('info')}Non trovati sulla mappa</h2><span class="count">${nonTrovate.length}</span><div class="btns"><button class="btn sm" data-act="c-prRiprova">${ic('refresh-cw')}Cerca di nuovo</button></div></div>
    <p class="muted small pad-x">Il catasto di oggi non ha il disegno di queste particelle (forse divise, unite o rinumerate): contano negli elenchi, ma non si vedono sulla mappa e non si sa quanto sono vicine ai campi.</p>
    <div class="list flat">${nonTrovate.slice(0, 60).map(t => `<button class="row" data-act="c-prTer" data-k="${esc(t.k)}"><span class="r-main"><b>${esc(posto(t))}</b><span>${ha4(t.ha)}</span></span></button>`).join('')}</div>${nonTrovate.length > 60 ? `<p class="muted small pad-x">e altre ${nonTrovate.length - 60}.</p>` : ''}</section>` : ''}
  <p class="muted small pad-x pr-fondo">Dati aggiornati il ${fd(String(ult || '').slice(0, 10))}. Li vede solo il titolare. <button class="btn sm ghost danger" data-act="c-prVia">${ic('trash-2')}Elimina tutti i proprietari</button></p>`;
}

const punti = l => `<span class="pr-punti">${l.slice(0, 3).map(c => `<i style="background:${c}"></i>`).join('')}</span>`;
/** Prepara le due tabelle (anche per l'esportazione, con gli stessi filtri e ordine) e dà l'HTML di quella aperta: tabella sul computer, righe sul telefono. */
function tabelle(E, f, vista) {
  const gr = M.GRANDEZZE[UI.f.pr_gr];
  const sub = [f.q && `Ricerca: ${f.q}`, f.comune && nomePosto(f.comune), f.foglio && 'Foglio ' + f.foglio, f.vic && VIC[f.vic], gr && gr[0], f.coltura, f.tipo && 'Proprietà: ' + TIPI[f.tipo].toLowerCase(), f.chi && CHI[f.chi]].filter(Boolean).join(' · ');
  const T = E.tot;
  const tit = E.righe.map(r => Object.assign({}, r, { posti: r.comuni.join(', '), dove: P.VICINI[r.vic] || '', ordVic: r.vic ? P.ORD_VIC[r.vic] : null, _cls: 'click' }));
  const ter = E.terreni.map(t => ({ t, k: t.k, _cls: 'click', rif: posto(t), comune: t.comune + (t.sezione ? ' sez. ' + t.sezione : ''), foglio: t.foglio, particella: t.particella, ettari: t.ha, qual: t.colture.join(', '), tipo: TIPI[t.stato] || 'Non indicata', tit: P.testoTitolari(t), nomi: t.titolari.map(x => x.nome).filter((x, i, l) => l.indexOf(x) === i), dist: t.vic === 'mio' ? 0 : t.vic === 'oltre' ? 9999 : t.dist, dove: vicino(t) }));
  const D = {
    pr_elenco: { title: 'Proprietari dei terreni', sheet: 'Titolari', sub, piede: RIS, sempre: true, freeze: 1, rows: tit, rowAttr: r => `data-act="c-prPers" data-k="${esc(r.k)}"`,
      cols: [{ k: 'nome', h: 'Titolare', asc: true, xw: 38, html: r => `<span class="pr-cella">${punti([r.colore])}<button type="button" class="lnk" data-act="c-prPers" data-k="${esc(r.k)}">${esc(r.nome)}</button></span>` }, { k: 'haTot', h: 'Gli spettano (ha)', fmt: 'num2' }, { k: 'n', h: 'Terreni', fmt: 'num' }, { k: 'haInt', h: 'Per intero (ha)', fmt: 'num2' }, { k: 'haCom', h: 'In comproprietà (ha)', fmt: 'num2' }, { k: 'haQuota', h: 'Sua quota (ha)', fmt: 'num2' }, { k: 'haMio', h: 'Nei tuoi campi (ha)', fmt: 'num2' }, { k: 'ordVic', h: 'Più vicino', asc: true, cls: 'nw', html: r => esc(r.dove), x: r => r.dove || '' }, { k: 'posti', h: 'Comuni', asc: true, xw: 26 }, { k: 'cf', h: 'Codice fiscale', asc: true, xw: 19 }, { k: 'ignote', h: 'Quote non indicate', fmt: 'num' }],
      tot: { nome: 'Totale (ogni terreno una volta)', n: T.n, haInt: T.haInt, haCom: T.haCom, haMio: T.haMio },
      note: ['Un terreno in comproprietà compare nella riga di ogni comproprietario: nel totale conta una volta sola.', 'Chi ha solo usufrutto o uso compare nell\'elenco ma senza ettari.'] },
    pr_terreni: { title: 'Terreni', sheet: 'Terreni', sub, piede: RIS, sempre: true, freeze: 0, rows: ter, rowAttr: r => `data-act="c-prTer" data-k="${esc(r.k)}"`,
      cols: [{ k: 'rif', h: 'Terreno', asc: true, export: false, html: r => `<span class="pr-cella">${punti([r.t.gruppo.colore])}<button type="button" class="lnk" data-act="c-prTer" data-k="${esc(r.k)}">Fg. ${esc(r.foglio)} part. ${esc(r.particella)}</button></span><span class="sub">${esc(r.comune)}</span>` }, { k: 'comune', h: 'Comune', xw: 20, cls: 'pr-solox' }, { k: 'foglio', h: 'Foglio', cls: 'pr-solox' }, { k: 'particella', h: 'Particella', cls: 'pr-solox' },
        { k: 'ettari', h: 'Superficie (ha)', fmt: 'qta', html: r => esc(ha4(r.ettari).replace(' ha', '')) }, { k: 'tit', h: 'Titolari', asc: true, xw: 80, html: r => r.nomi.length ? `${esc(r.nomi.slice(0, 3).join(', '))}${r.nomi.length > 3 ? ` e altri ${r.nomi.length - 3}` : ''}` : '<span class="muted">Non indicati</span>' }, { k: 'tipo', h: 'Proprietà', asc: true, xw: 15 }, { k: 'qual', h: 'Qualità', asc: true, xw: 24 }, { k: 'dist', h: 'Vicino ai campi', asc: true, x: r => r.dove || '', html: r => esc(r.dove), xw: 22 }],
      tot: { comune: 'Totale', rif: 'Totale', ettari: T.ha },
      note: E.terreni.some(t => t.haDa === 'disegno') ? ['Dove la superficie della visura manca o è molto diversa dal disegno del catasto, vale quella del disegno.'] : [] },
  };
  let out = '';
  for (const id of ['pr_elenco', 'pr_terreni']) {
    if (!/^\w+\|(asc|desc)$/.test(UI.f['ts_' + id] || '')) UI.f['ts_' + id] = ORDINI[id][0][0];
    const righe = ordinate(D[id].rows, UI.f['ts_' + id], id === 'pr_elenco' ? 'nome' : 'rif');
    if (id === (vista === 'terreni' ? 'pr_terreni' : 'pr_elenco')) {
      out = !righe.length ? '<p class="muted pad-x">Nessun terreno con questi filtri.</p>' : innerWidth >= 900 ? tabella(id, Object.assign({}, D[id], { rows: righe.slice(0, quanti) }))
        : `<div class="list flat pr-lista">${righe.slice(0, quanti).map(id === 'pr_elenco' ? rigaTit : rigaTer).join('')}</div>`;
    }
    registro.set(id, Object.assign({}, D[id], { rows: righe }));   // l'esportazione prende tutte le righe, non solo quelle mostrate
  }
  return out;
}
const num = new Intl.Collator('it', { numeric: true });
/** Righe nell'ordine scelto ("colonna|asc"); chi non ha il dato va in fondo, a parità conta il campo `poi`. */
export function ordinate(righe, ord, poi) {
  const [k, verso] = ord.split('|'), m = verso === 'desc' ? -1 : 1, vuoto = v => v == null || v === '';
  return [...righe].sort((a, b) => {
    const x = a[k], y = b[k]; if (vuoto(x) !== vuoto(y)) return vuoto(x) ? 1 : -1;
    return (vuoto(x) ? 0 : (typeof x === 'number' && typeof y === 'number' ? x - y : num.compare(String(x), String(y))) * m) || num.compare(a[poi], b[poi]);
  });
}
function rigaTit(r) {
  const det = [r.nInt ? `${nf(r.nInt, 0)} per intero: ${ha(r.haInt)}` : '', r.nCom ? `${nf(r.nCom, 0)} in comproprietà: ${ha(r.haCom)}, quota ${ha(r.haQuota)}${r.ignote > r.nIgn ? ` (${r.ignote - r.nIgn} senza quota)` : ''}` : '', r.nIgn ? `${nf(r.nIgn, 0)} con quota non indicata: ${ha(r.haIgn)}` : '', r.nUso ? `${nf(r.nUso, 0)} solo in uso o usufrutto` : '', r.nMio ? `${nf(r.nMio, 0)} nei tuoi campi: ${ha(r.haMio)}` : ''].filter(Boolean).join(' · ');
  return `<button class="row pr-riga" data-act="c-prPers" data-k="${esc(r.k)}">${punti([r.colore])}<span class="r-main"><b>${esc(r.nome)}</b><span>${plural(r.n, 'terreno', 'terreni')} · ${esc(r.comuni.slice(0, 3).join(', '))}${r.comuni.length > 3 ? '…' : ''}</span><span>${det}</span></span><span class="r-end"><b>${ha(r.haTot)}</b></span></button>`;
}
const rigaTer = r => `<button class="row pr-riga" data-act="c-prTer" data-k="${esc(r.k)}">${punti([r.t.gruppo.colore])}<span class="r-main"><b>Fg. ${esc(r.foglio)} part. ${esc(r.particella)}</b><span>${esc(r.comune)}${r.qual ? ' · ' + esc(r.qual) : ''}${r.dove ? ' · ' + esc(r.dove) : ''}</span><span>${esc(r.nomi.slice(0, 2).join(', ') || 'Titolari non indicati')}${r.nomi.length > 2 ? ` e altri ${r.nomi.length - 2}` : ''}</span></span><span class="r-end"><b>${ha4(r.ettari)}</b></span></button>`;

/* ---------------- schede di un titolare e di un terreno ---------------- */
const rigaTerreno = (t, colore = '', con = '') => `<button class="row" data-act="c-prTer" data-k="${esc(t.k)}">${punti([colore || t.gruppo.colore])}<span class="r-main"><b>Fg. ${esc(t.foglio)} part. ${esc(t.particella)}</b><span>${esc(t.comune)}${t.sezione ? ' sez. ' + esc(t.sezione) : ''}${t.geom ? (vicino(t) ? ' · ' + esc(vicino(t)) : '') : ' · non sulla mappa'}</span>${con ? `<span>${esc(con)}</span>` : ''}</span><span class="r-end">${ha4(t.ha)}</span></button>`;
const lista = (l, riga = t => rigaTerreno(t)) => l.slice(0, 100).map(riga).join('') + (l.length > 100 ? `<p class="muted small">e altri ${l.length - 100}: li trovi tutti nell'esportazione.</p>` : '');
const pulsMappa = (tipo, k) => `<div class="btns"><button class="btn sm action" data-act="c-prMap" data-tipo="${tipo}" data-k="${esc(k)}">${ic('map')}Vedi sulla mappa</button></div>`;
function schedaTerreno(ix, t) {
  const ps = new Set(t.quote.map(q => q.p)), altri = ix.terreni.filter(x => x.k !== t.k && x.quote.some(q => ps.has(q.p)));
  return `<div class="pr-foglio">${t.geom ? pulsMappa('t', t.k) : ''}
  <dl class="pr-dati"><div><dt>Superficie</dt><dd>${t.ha ? ha4(t.ha) : 'non indicata'}</dd></div><div><dt>Qualità</dt><dd>${esc(t.qualita.join(', ') || 'non indicata')}</dd></div>${vicino(t) ? `<div><dt>Rispetto ai campi</dt><dd>${esc(vicino(t))}</dd></div>` : ''}</dl>
  ${t.haDa === 'disegno' ? `<p class="muted small">Superficie presa dal disegno del catasto${t.mq ? `: la visura dice ${ha4(t.mq / 1e4)}` : ', la visura non la riporta'}.</p>` : ''}
  <h3>${{ intera: 'Proprietà intera', comune: 'Comproprietà', ignota: 'Quota non indicata' }[t.stato] || 'Titolari'}</h3>
  ${t.titolari.length ? `<div class="list flat">${t.titolari.map(x => `<button class="row" data-act="c-prPers" data-k="${esc(P.chiavePersona(x))}"><span class="r-main"><b>${esc(x.nome)}</b><span>${esc(x.diritto || 'Titolare')} · ${esc(P.testoQuota(x.quota))}</span>${x.cf ? `<span class="pr-cf">${esc(x.cf)}</span>` : ''}</span>${ic('chevron-right', 'chev')}</button>`).join('')}</div>` : '<p class="muted small">Il file non riporta i titolari di questa particella.</p>'}
  ${t.quoteStrane ? '<p class="muted small">Le quote della visura superano l\'intero: gli ettari sono divisi in proporzione. Da ricontrollare.</p>' : ''}
  ${t.quoteMancanti ? '<p class="muted small">Le quote della visura non arrivano all\'intero: forse manca un proprietario. Da ricontrollare.</p>' : ''}
  ${t.titolari.length ? `<h3>Altri terreni degli stessi titolari</h3>${altri.length ? `<p class="muted small">${plural(altri.length, 'terreno', 'terreni')}, ${ha(altri.reduce((s, x) => s + x.ha, 0))}.</p><div class="list flat">${lista(altri)}</div>` : '<p class="muted small">Nessun altro terreno nel file.</p>'}` : ''}
  ${t.fonte ? `<p class="muted small">Fonte: ${esc(t.fonte)}</p>` : ''}</div>`;
}
function schedaPersona(ix, p) {
  const e = P.elenco({ terreni: ix.terreni.filter(t => t.quote.some(q => q.p === p.k)), persone: ix.persone }); const r = e.righe.find(x => x.k === p.k);
  const di = f => r.terreni.filter(t => f(t.quote.find(q => q.p === p.k))); const int = di(q => q.intera), ign = r.terreni.filter(t => t.stato === 'ignota' && t.quote.find(q => q.p === p.k).prop), com = di(q => q.prop && !q.intera).filter(t => t.stato !== 'ignota'), uso = di(q => !q.prop);
  const con = t => { const n = t.gruppo.persone.filter(k => k !== p.k).map(k => ix.persone.get(k).nome); return n.length ? `Con ${n.slice(0, 2).join(', ')}${n.length > 2 ? ` e altri ${n.length - 2}` : ''}` : ''; };
  const blocco = (t, l, s) => l.length ? `<h3>${t}</h3><p class="muted small">${plural(l.length, 'terreno', 'terreni')}, ${s}</p><div class="list flat">${lista([...l].sort((a, b) => b.ha - a.ha), x => rigaTerreno(x, p.colore, con(x)))}</div>` : '';
  return `<div class="pr-foglio">${r.terreni.some(t => t.geom) ? pulsMappa('p', p.k) : ''}
  <dl class="pr-dati"><div><dt>Terreni</dt><dd>${nf(r.n, 0)}</dd></div><div><dt>Terra che gli spetta</dt><dd>${ha(r.haTot)}</dd></div><div><dt>Nei tuoi campi</dt><dd>${r.nMio ? `${ha(r.haMio)} (${plural(r.nMio, 'terreno', 'terreni')})` : 'nessuno'}</dd></div></dl>
  ${blocco('Proprietà intera', int, ha(r.haInt))}${blocco('In comproprietà', com, `${ha(r.haCom)} in tutto, la sua quota è ${ha(r.haQuota)}${r.ignote > r.nIgn ? ` (${r.ignote - r.nIgn} senza quota indicata)` : ''}`)}${blocco('Quota non indicata', ign, `${ha(r.haIgn)}, non contati nella terra che gli spetta`)}${blocco('Solo usufrutto o uso', uso, 'non contati nella sua terra')}</div>`;
}

/* ---------------- caricamento ---------------- */
let letto = null;
async function caricaFile(f) {
  letto = null; const r = P.leggiFile(await f.text()); letto = { terreni: r.terreni, file: f.name };
  const c = P.confronta(r.terreni), comuni = new Map(); r.terreni.forEach(t => comuni.set(t.comune, (comuni.get(t.comune) || 0) + 1));
  const v = (n, l) => `<div class="pr-conf"><b>${nf(n, 0)}</b><span>${l}</span></div>`;
  openSheet('Proprietari dei terreni', `<p>Nel file ci sono <b>${plural(r.terreni.length, 'terreno', 'terreni')}</b>: ${[...comuni].sort((a, b) => b[1] - a[1]).map(([n, q]) => `${esc(n)} (${q})`).join(', ')}.</p>
    <div class="pr-confronto">${v(c.nuovi, 'nuovi')}${v(c.cambiati, 'aggiornati')}${v(c.invariati, 'uguali a prima')}</div>
    ${r.scartati ? `<p class="muted small">${plural(r.scartati, 'riga senza', 'righe senza')} comune, foglio o particella: non si caricano.</p>` : ''}${r.doppi ? `<p class="muted small">${plural(r.doppi, 'terreno scritto', 'terreni scritti')} due volte nel file: vale l'ultimo.</p>` : ''}
    ${c.mancanti ? `<label class="pr-togli"><input type="checkbox" id="prTogli"><span>Togli anche ${c.mancanti === 1 ? 'il terreno salvato che non è' : `i ${nf(c.mancanti, 0)} terreni salvati che non sono`} in questo file</span></label>` : ''}
    <p class="muted small">Sono dati personali di altre persone: li vede solo il titolare, i collaboratori non li ricevono. I confini si prendono dal catasto dell'Agenzia delle Entrate: la prima volta ci vuole qualche minuto.</p>
    <div class="factions"><button class="btn" data-act="close">Annulla</button><span class="sp"></span><button class="btn action" data-act="c-prSalva">${ic('check')}Salva</button></div>`);
}
/** Con l'azienda collegata si salva solo se il database ha le regole che danno `econfig` al solo titolare (schema dalla 3 in poi). */
async function protetto() {
  if (!sync.farm) return;
  const senza = 'Per salvare serve internet: l\'app controlla che i dati restino riservati e che siano aggiornati. Collegati, accedi e riprova.';
  if (!navigator.onLine) throw new Error(senza);
  // schemaVersion dà 1 anche per un errore di rete: non si può dire che il database è vecchio, si chiede di riprovare
  const v = await store.schemaVersion(); if (!(v >= 3)) throw new Error('Non riesco a controllare che i dati restino riservati. Controlla internet e l\'accesso, poi riprova.');
  // prima si ricevono i terreni caricati da altri dispositivi: i fogli si scrivono interi, da una copia vecchia se ne perderebbero
  const fine = Date.now() + 60000; await store.syncNow();
  while (sync.status === 'syncing' && Date.now() < fine) await new Promise(r => setTimeout(r, 200));
  if (sync.status !== 'ok') throw new Error('La sincronizzazione non è riuscita: riprova fra poco.');
}
async function salva(b) {
  if (!letto) return; b.disabled = true;
  try {
    await protetto();
    const togli = !!document.querySelector('#prTogli:checked'); const c = P.confronta(letto.terreni, { togli, file: letto.file });
    if (c.scrivi.length) await store.bulkPut(c.scrivi);
    for (const id of c.elimina) if (S.econfig.some(x => x.id === id)) await store.remove('econfig', id);
    letto = null; closeSheet(); M.riprovaConfini(); M.cercaConfini();
    toast(c.nuovi || c.cambiati || (togli && c.mancanti) ? `Proprietari salvati: ${nf(c.nuovi, 0)} nuovi, ${nf(c.cambiati, 0)} aggiornati${togli && c.mancanti ? `, ${nf(c.mancanti, 0)} tolti` : ''}` : 'Era già tutto aggiornato');
  } catch (e) { b.disabled = false; toast(e.message || 'Salvataggio non riuscito', 'err'); }
}

const vai = tab => document.dispatchEvent(new CustomEvent('ces:vai', { detail: { tab } }));   // lo fa app.js: area Campagna, indirizzo e modalità della mappa
async function apriMappa(sel) {
  const MAP = await import('../map.js'); M.mostra(sel); MAP.accendiProprietari();
  closeSheet(); vai('mappa');
}
export async function proprietaAct(a, b, d, rerender) {
  if (!contiVisibili()) return;
  const ix = P.segnaVicini(P.indice());
  switch (a) {
    case 'c-prReset': M.togliFiltri(); return rerender();
    case 'c-prAltri': quanti += PASSO * 2; return rerender();
    case 'c-prTer': { const t = ix.per.get(d.k); if (t) openSheet(`Foglio ${t.foglio} · Particella ${t.particella}`, schedaTerreno(ix, t), { sub: t.comune + (t.sezione ? ' sez. ' + t.sezione : '') }); return; }
    case 'c-prPers': { const p = ix.persone.get(d.k); if (p) openSheet(p.nome, schedaPersona(ix, p), { sub: p.cf || 'Codice fiscale non indicato' }); return; }
    case 'c-prMap': M.togliFiltri(); return apriMappa({ tipo: d.tipo, k: d.k });   // senza filtri: si devono vedere tutti i suoi terreni
    case 'c-prSu': return M.mostraPersona(d.k);
    case 'c-prTutti': return apriMappa(null);
    case 'c-prLiv': return M.accendi();
    case 'c-prPagina': return vai('proprieta');
    case 'c-prSalva': return salva(b);
    case 'c-prRiprova': { b.disabled = true; M.riprovaConfini(); for (const r of P.geoSalvate()) if (Object.values(r.part || {}).some(v => !v)) { const { id, ...x } = r; await store.put('econfig', id, Object.assign(x, { part: togliNulle(r.part) })); } return; }
    case 'c-prVia': return arm(b, 'Tocca ancora per eliminare', async () => {
      for (const r of [...P.fogliSalvati(), ...P.geoSalvate()]) await store.remove('econfig', r.id);
      toast('Proprietari eliminati'); rerender();
    });
  }
}
export async function proprietaChange(t) {
  if (t.dataset.act !== 'c-prFile' || !t.files.length) return;
  const f = t.files[0]; t.value = '';
  try { await caricaFile(f); } catch (e) { toast(e.message || 'Il file non si legge.', 'err'); }
}
