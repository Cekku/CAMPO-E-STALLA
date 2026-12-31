// Conti: mutui e finanziamenti (dalla 1.110.0) — calcolo in js/conti/mutui.js, lettori in js/conti/mutui-doc.js
import { UI } from '../state.js';
import { esc, nf, fd, today, addDays, euroDue as eu } from '../util.js';
import { ic } from '../icons.js';
import { empty, toast } from '../ui.js';
import { tabella, bottoniExport, kpi, nota } from '../conti/tabelle.js';
import * as M from '../conti/mutui.js';

const OGNI = { 1: 'ogni mese', 2: 'ogni 2 mesi', 3: 'ogni 3 mesi', 4: 'ogni 4 mesi', 6: 'ogni 6 mesi', 12: "una volta l'anno" };
const PIEDE = 'Dai piani di ammortamento della banca: per la cifra esatta vale il conteggio della banca.';
const scelto = () => (UI.f.mt_id && M.mutuo(UI.f.mt_id)) || null;
const tasso = m => (m.tasso == null ? '' : m.tasso === 0 ? 'zero' : nf(m.tasso, 2) + '%');

export function vMutui() {
  const m = scelto(); return m ? scheda(m) : elenco();
}

const pulsanti = `<div class="btns"><button class="btn sm primary" data-act="c-mtLeggi">${ic('folder-open')}Leggi dall'archivio del PC</button><button class="btn sm" data-act="c-go" data-sub="importa">${ic('file-up')}Carica un piano</button></div>`;
function elenco() {
  const L = M.mutui(), soli = M.senzaPiano();
  const manca = soli.length ? `<div class="note-box warn">${ic('triangle-alert')}<span>In banca ci sono rate di ${soli.length === 1 ? 'un mutuo senza piano' : soli.length + ' mutui senza piano'} di ammortamento (n. ${soli.map(esc).join(', ')}). Scarica il piano dalla banca e mettilo nell'archivio.</span></div>` : '';
  if (!L.length) return `${manca}<section class="card">${empty('landmark', 'Nessun mutuo letto', "L'app legge da sola i piani di ammortamento di CrediFriuli e Banca 360 dall'archivio del PC, anche scansionati. Oppure carica qui il PDF scaricato dalla banca.", pulsanti)}</section>`;
  const A = L.filter(m => m.aperto), T = today(), anno = M.rateFra(T, addDays(T, 364)), pross = M.rateFra(T, '9999-12-31')[0];
  const s = k => A.reduce((t, m) => t + m[k], 0), residuo = s('residuo');
  const kp = `<div class="kpis">${kpi('Debito residuo', eu(residuo), A.length === 1 ? '1 mutuo aperto' : A.length + ' mutui aperti', '', 'landmark')}${kpi('Prossima rata', pross ? eu(pross.r.totale) : '—', pross ? `${fd(pross.r.data)} · ${esc(pross.m.nome)}` : 'nessuna rata', '', 'calendar')}${kpi('Rate dei prossimi 12 mesi', eu(anno.reduce((t, x) => t + x.r.totale, 0)), anno.length === 1 ? '1 rata' : anno.length + ' rate', '', 'banknote')}${kpi('Interessi ancora da pagare', eu(s('interessiFuturi')), 'con i tassi dei piani letti', '', 'percent')}</div>`;
  const rows = L.map(m => ({ id: m.chiave, nome: m.nome, banca: m.banca, importo: m.erogato, tasso: tasso(m), ogni: OGNI[m.mesi] || '', rata: m.prossima ? m.prossima.totale : null, pross: m.prossima ? m.prossima.data : null, scadenza: m.scadenza, residuo: m.residuo, mancano: m.mancano, stato: m.chiuso ? 'Estinto' : m.aperto ? 'Aperto' : 'Finito' }));
  const t = tabella('mtlista', {
    title: 'Mutui e finanziamenti', sheet: 'Mutui', sub: 'Situazione al ' + fd(T), rows, piede: PIEDE,
    rowAttr: r => `data-act="c-mtApri" data-id="${esc(r.id)}" class="clk"`,
    cols: [{ k: 'nome', h: 'Mutuo', html: r => `<b>${esc(r.nome)}</b>` }, { k: 'banca', h: 'Banca' }, { k: 'importo', h: 'Ricevuto', fmt: 'eur2' }, { k: 'residuo', h: 'Debito residuo', fmt: 'eur2' }, { k: 'rata', h: 'Prossima rata', fmt: 'eur2' }, { k: 'pross', h: 'Il', fmt: 'date' }, { k: 'ogni', h: 'Rate' }, { k: 'mancano', h: 'Rate che mancano', fmt: 'num' }, { k: 'tasso', h: 'Tasso' }, { k: 'scadenza', h: 'Finisce il', fmt: 'date' }, { k: 'stato', h: 'Stato', html: r => `<span class="chip ${r.stato === 'Aperto' ? '' : 'ok'}">${r.stato}</span>` }],
    tot: { nome: 'Totale aperti', residuo, importo: A.reduce((t, m) => t + m.erogato, 0) },
  });
  const anni = tabella('mtanni', {
    title: 'Rate anno per anno', sheet: 'Anno per anno', sort: false, rows: M.perAnno(), piede: PIEDE,
    cols: [{ k: 'anno', h: 'Anno', fmt: 'int' }, { k: 'totale', h: 'Rate', fmt: 'eur2' }, { k: 'capitale', h: 'Capitale', fmt: 'eur2' }, { k: 'interessi', h: 'Interessi', fmt: 'eur2' }, { k: 'residuo', h: 'Debito a fine anno', fmt: 'eur2' }],
  });
  return `${manca}${kp}<section class="card"><div class="card-h"><h2>${ic('landmark')}Mutui e finanziamenti</h2><span class="count">${L.length}</span>${bottoniExport(['mtlista', 'mtanni'], 'mutui')}</div>${t}${nota('Tocca un mutuo per vedere tutte le rate. Il debito residuo toglie le rate con la data passata, anche se il loro addebito non è ancora arrivato con un estratto conto.')}<div class="pad-x" style="padding-bottom:16px">${pulsanti}</div></section>
  ${A.length ? `<section class="card"><div class="card-h"><h2>${ic('calendar-range')}Rate anno per anno</h2></div>${anni}${nota("L'anno in corso conta tutte le sue rate, anche quelle già pagate. Con il tasso variabile gli importi futuri cambiano.")}</section>` : ''}`;
}

function scheda(m) {
  const r = m.prossima, avv = [];
  if (m.senzaProva) avv.push(['info', `${m.senzaProva === 1 ? "L'ultima rata passata non ha" : `Le ultime ${m.senzaProva} rate passate non hanno`} ancora un addebito letto${m.provataFino ? ` (l'ultimo è del ${fd(m.provataFino)})` : ''}: carica gli estratti conto più recenti per averne la prova.`]);
  if (m.stimate) avv.push(['triangle-alert', `${m.stimate === 1 ? 'Una rata è ricostruita' : m.stimate + ' rate sono ricostruite'} dalle righe vicine, perché la scansione del piano non si legge bene lì. Sono segnate con "circa": un piano scaricato in PDF dalla banca le rende esatte.`]);
  if (m.nonTorna) avv.push(['triangle-alert', 'Le somme del piano non tornano: controlla il documento.']);
  if (m.daErogare) avv.push(['info', `Il mutuo è stato concesso per ${eu(m.importo)}: nel piano letto ne risultano ricevuti ${eu(m.erogato)}. Quando arriva il resto serve il piano nuovo.`]);
  const cert = m.certificati.map(c => `<p>${ic(c.torna ? 'circle-check' : 'triangle-alert')} La banca certifica un debito di <b>${eu(c.residuo)}</b> al ${fd(c.al)}: ${c.torna ? 'torna con il piano' : `il piano dice ${eu(c.piano)}`}.${c.interessi ? ` Interessi pagati nell'anno: ${eu(c.interessi)}.` : ''} <button class="btn sm ghost" data-act="c-orig" data-imp="${esc(c.impronta)}" data-file="${esc(c.nomeFile)}">Apri</button></p>`).join('');
  const rows = m.rate.map(x => ({ n: x.n, data: x.data, totale: x.totale, capitale: x.capitale, interessi: x.interessi, spese: x.spese, residuo: x.residuo, stato: x.prova === 'banca' ? 'Vista in banca' : x.prova === 'piano' ? 'Pagata' : x.fatta ? (x.totale ? 'Data passata' : '') : r && x.data === r.data ? 'Prossima' : '', nota: x.stimata ? 'circa' : '', _cls: r && x.data === r.data ? 'grp' : '' }));
  const t = tabella('mtrate', {
    title: 'Piano di ammortamento · ' + m.nome, sheet: 'Rate', rows, piede: PIEDE,
    cols: [{ k: 'n', h: 'N.', fmt: 'int' }, { k: 'data', h: 'Scadenza', fmt: 'date' }, { k: 'totale', h: 'Rata', fmt: 'eur2' }, { k: 'capitale', h: 'Capitale', fmt: 'eur2' }, { k: 'interessi', h: 'Interessi', fmt: 'eur2' }, { k: 'spese', h: 'Spese', fmt: 'eur2' }, { k: 'residuo', h: 'Debito residuo', fmt: 'eur2' }, { k: 'stato', h: 'Stato' }, { k: 'nota', h: 'Nota' }],
  });
  return `<div class="btns" style="margin-bottom:12px"><button class="btn sm ghost" data-act="c-mtLista">${ic('chevron-left')}Tutti i mutui</button></div>
  <div class="kpis">${kpi('Debito residuo', eu(m.residuo), `su ${eu(m.erogato)} ricevuti`, '', 'landmark')}${kpi('Prossima rata', r ? eu(r.totale) : '—', r ? fd(r.data) + ' · ' + (OGNI[m.mesi] || '') : m.chiuso ? 'mutuo estinto' : 'nessuna rata', '', 'calendar')}${kpi('Rate che mancano', nf(m.mancano, 0), 'fino al ' + fd(m.scadenza), '', 'banknote')}${kpi('Interessi ancora da pagare', eu(m.interessiFuturi), m.tasso ? 'tasso del piano ' + tasso(m) : m.tasso === 0 ? 'tasso zero' : '', '', 'percent')}</div>
  <section class="card"><div class="card-h"><h2>${ic('landmark')}${esc(m.nome)}</h2></div><div class="pad-x">
    <p>${esc(m.banca)}, mutuo n. ${esc(m.numero)}${m.stipula ? `, firmato il ${fd(m.stipula)}` : ''}. <button class="btn sm ghost" data-act="c-orig" data-imp="${esc(m.piano.impronta)}" data-file="${esc(m.piano.nomeFile)}">${ic('file-text')}Apri il piano</button></p>
    ${avv.map(([i, x]) => `<div class="note-box${i === 'info' ? '' : ' warn'}">${ic(i)}<span>${x}</span></div>`).join('')}${cert}
    <div class="btns"><label class="fld-inline"><span>Nome del mutuo</span><input class="cell-in" data-act="c-mtNota" data-k="nome" value="${esc(m.note.nome || '')}" placeholder="es. terreni, stalla nuova" style="width:220px"></label><label class="fld-inline"><span>Estinto prima della fine il</span><input class="cell-in" type="date" data-act="c-mtNota" data-k="estinto" value="${esc(m.estinto || '')}" style="max-width:160px"></label></div></div></section>
  <section class="card"><div class="card-h"><h2>${ic('list')}Tutte le rate</h2><span class="count">${m.rate.length}</span>${bottoniExport(['mtrate'], 'rate-' + m.nome)}</div>${t}</section>`;
}

export async function mutuiAct(a, b, d, rerender) {
  switch (a) {
    case 'c-mtApri': UI.f.mt_id = d.id; rerender(); return window.scrollTo(0, 0);
    case 'c-mtLista': UI.f.mt_id = ''; rerender(); return window.scrollTo(0, 0);
    case 'c-mtLeggi': {
      toast('Lettura dei documenti in corso…');
      const { avvia } = await import('../automazioni.js'), g = await avvia('mutui'), e = g.esiti && g.esiti[0] && g.esiti[0][1];
      toast(g.occupato ? 'Le automazioni stanno già lavorando: riprova fra poco' : e ? e.errore || e.note || 'Nessun documento nuovo' : 'Lettura non partita'); return rerender();
    }
  }
}
export async function mutuiChange(t, rerender) {
  const m = scelto(); if (!m || t.dataset.act !== 'c-mtNota') return;
  await M.salvaNote(m.chiave, { [t.dataset.k]: String(t.value || '').trim() }); toast('Salvato'); return rerender();
}
