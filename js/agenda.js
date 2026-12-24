// Agenda dei prossimi giorni (campagna e stalla insieme) e controllo del registro dei trattamenti digitale
import { S, UI, get } from './state.js';
import { esc, fd, fdPeriodo, fineDi, weekday, today, addDays, diff, okD, N, nf, yearOf } from './util.js';
import { ic } from './icons.js';
import { capoI, giac, campoInfo, cropOf, nomeCapoLungo } from './domain.js';
import { righeTrattamenti } from './registro.js';
import { isTrattore, compDi, stato } from './trattori.js';
import { vociAgenda } from './archivio-link.js';
import { vociAgenda as vociPreventivi } from './conti/preventivi.js';
import { vociAgenda as vociPersonale } from './conti/personale-auto.js';
import { contiVisibili } from './conti/visibili.js';
import { previsione } from './razauto.js';

// Ogni voce: { data, area: 'campi'|'stalla'|'mezzi'|'magazzino', icn, t, s, go, late }
export function agenda(giorni = 14, area = 'tutte') {
  const T = today(), fine = addDays(T, giorni); const out = [];
  const dentro = d => okD(d) && d >= T && d <= fine;
  const add = (data, ar, icn, t, s, go, late = false) => out.push({ data, area: ar, icn, t, s, go, late });

  // attività pianificate (anche quelle in ritardo)
  S.operazioni.filter(o => o.stato === 'Pianificata' && okD(o.data) && o.data <= fine).forEach(o => {
    const c = get('campi', o.campoId);
    const tardi = fineDi(o) < T; // in ritardo solo dopo l'ultimo giorno previsto
    add(o.data < T ? T : o.data, 'campi', 'notebook-pen', (o.tipo || 'Attività') + (c ? ' · ' + c.nome : ''), tardi ? 'In ritardo: era per il ' + fdPeriodo(o) : (o.dataFine ? 'Fino al ' + fd(o.dataFine) + ' · ' : '') + (c ? cropOf(c, yearOf(o.data)) || 'da fare' : 'da fare'), { edit: 'operazioni', id: o.id }, tardi);
  });
  // fine della carenza: da quando si può raccogliere
  S.campi.forEach(c => { const i = campoInfo(c, yearOf(T)); if (i.carenza && dentro(addDays(i.carenza.fine, 1))) add(addDays(i.carenza.fine, 1), 'campi', 'sprout', 'Raccolta consentita · ' + c.nome, 'Finita la carenza di ' + i.carenza.prodotto, { type: 'campo', id: c.id }); });

  // stalla: parti, asciutte, fine delle sospensioni
  S.capi.forEach(c => {
    const i = capoI(c); if (!i || i.stato === 'Uscita') return;
    const nome = nomeCapoLungo(c);
    if (i.gravida && okD(i.prevParto)) {
      if (dentro(i.prevParto)) add(i.prevParto, 'stalla', 'baby', 'Parto previsto · ' + nome, (c.razza || '') + (i.nLatt ? ' · ' + (i.nLatt + 1) + 'ª lattazione' : ' · primo parto'), { type: 'capo', id: c.id });
      const asc = addDays(i.prevParto, -60);
      if (i.stato === 'In lattazione' && asc <= fine) add(asc < T ? T : asc, 'stalla', 'cow', 'Messa in asciutta · ' + nome, asc < T ? 'Da fare: parto il ' + fd(i.prevParto) : '60 giorni prima del parto (' + fd(i.prevParto) + ')', { type: 'capo', id: c.id }, asc < T);
    }
    const op = c.aia && c.aia.prossima;
    if (op && okD(op.data) && (op.op === 'F' || op.op === 'D') && op.data <= fine && (!i.fec || op.op === 'D')) add(op.data < T ? T : op.data, 'stalla', op.op === 'F' ? 'heart-pulse' : 'scan-search', (op.op === 'F' ? 'Da fecondare · ' : 'Diagnosi di gravidanza · ') + nome, op.data < T ? 'Indicata dall\'AIA per il ' + fd(op.data) : 'Indicata dal controllo funzionale AIA', { type: 'capo', id: c.id }, op.data < T);
    if (i.inSospLatte && okD(i.sospLatte) && dentro(addDays(i.sospLatte, 1))) add(addDays(i.sospLatte, 1), 'stalla', 'milk', 'Latte di nuovo conferibile · ' + nome, 'Finisce la sospensione del farmaco', { type: 'capo', id: c.id });
  });

  // scadenze di mezzi, patentini, prodotti
  S.mezzi.forEach(m => [['scadenzaRevisione', 'Revisione'], ['scadenzaAssicurazione', 'Assicurazione'], ['controlloFunzionale', 'Controllo funzionale']].forEach(([k, l]) => { if (dentro(m[k])) add(m[k], 'mezzi', 'tractor', l + ' · ' + m.nome, 'Scadenza', { type: 'mezzo', id: m.id }); }));
  // libretto dei trattori: altre scadenze del mezzo e pezzi che scadono a data (quelli a ore stanno negli avvisi)
  S.mezzi.forEach(m => (m.scadenze || []).forEach(x => { if (dentro(x.data)) add(x.data, 'mezzi', 'tractor', x.titolo + ' · ' + m.nome, 'Scadenza', { type: 'mezzo', id: m.id }); }));
  S.mezzi.filter(isTrattore).forEach(m => compDi(m).forEach(c => { const st = stato(m, c.id); if (st.prossData && st.prossData <= fine && (st.restOre === null || st.restOre > 0)) add(st.prossData < T ? T : st.prossData, 'mezzi', 'wrench', c.nome + ' · ' + m.nome, st.prossData < T ? 'Scaduto il ' + fd(st.prossData) : 'Manutenzione a calendario', { type: 'mezzo', id: m.id }, st.prossData < T); }));
  S.operatori.forEach(o => { if (dentro(o.scadenzaPatentino)) add(o.scadenzaPatentino, 'campi', 'id-card', 'Patentino · ' + o.nome, 'Scadenza del patentino fitosanitario', { edit: 'operatori', id: o.id }); });
  S.prodotti.forEach(p => { if (dentro(p.scadenza) && giac(p) > 0) add(p.scadenza, 'magazzino', 'package', 'Scade · ' + p.nome, nf(giac(p), 1) + ' ' + (p.unita || '') + ' in magazzino', { type: 'prodotto', id: p.id }); });

  // alimenti delle razioni: giorno in cui finiscono con il consumo di adesso (1.60.0)
  S.prodotti.forEach(p => { const v = previsione(p); if (!v || giac(p) <= 0) return; const d = addDays(T, Math.floor(v.giorni)); if (dentro(d)) add(d, 'magazzino', 'package', 'Finisce · ' + p.nome, 'Con il consumo delle razioni (' + nf(v.cons, v.cons < 10 ? 2 : 0) + ' ' + (p.unita || '') + ' al giorno)', { type: 'prodotto', id: p.id }); });

  // scadenze messe da un documento dell'archivio (solo per il titolare). Con l'apertura veloce arrivano insieme ai Conti
  if (!UI.parziale) vociAgenda(T, fine).forEach(x => out.push(x));
  // contratti di fornitura (disdetta e fine) e preventivi che scadono (Conti → Preventivi e contratti, solo per il titolare)
  if (!UI.parziale && contiVisibili()) vociPreventivi(T, fine).forEach(x => out.push(x));
  if (!UI.parziale && contiVisibili()) vociPersonale(T, fine).forEach(x => out.push(x));

  const STALLA = ['stalla'];
  const f = area === 'stalla' ? x => STALLA.includes(x.area) || x.area === 'magazzino' : area === 'campagna' ? x => !STALLA.includes(x.area) : () => true;
  return out.filter(f).sort((a, b) => a.data.localeCompare(b.data) || (b.late - a.late));
}

const AREA_N = { campi: ['Campagna', 'ok'], stalla: ['Stalla', 'info'], mezzi: ['Mezzi', 'hay'], magazzino: ['Magazzino', 'warn'], archivio: ['Archivio', ''], personale: ['Personale', 'warn'], conti: ['Conti', ''] };
const breve = d => weekday(d).slice(0, 3) + ' ' + Number(d.slice(8));
// gruppi dell'elenco: Oggi, Domani, poi per settimana (la settimana finisce la domenica)
function gruppo(d, T) {
  const n = diff(T, d); if (n <= 0) return 'Oggi'; if (n === 1) return 'Domani';
  const dom = addDays(T, (7 - new Date(Date.parse(T)).getUTCDay()) % 7);
  return d <= dom ? 'Questa settimana' : d <= addDays(dom, 7) ? 'Settimana prossima' : 'Più avanti';
}
const MAX_RIGHE = 10;

// Agenda come elenco di cose da fare: in ritardo in cima, fatte di oggi barrate, una riga sola quando è vuota
export function agendaCard(area, giorni = 14) {
  const T = today();
  const items = agenda(giorni, area);
  // attività di campagna fatte oggi: restano visibili, barrate, fino a sera
  const fatte = area === 'stalla' ? [] : S.operazioni.filter(o => o.stato !== 'Pianificata' && o.data === T).map(o => { const c = get('campi', o.campoId); return { data: T, area: 'campi', icn: 'notebook-pen', t: (o.tipo || 'Attività') + (c ? ' · ' + c.nome : ''), s: 'Fatta oggi', go: { edit: 'operazioni', id: o.id }, fatta: true }; });
  if (!items.length && !fatte.length) {
    if (UI.parziale) return `<section class="card agenda-card"><div class="ag-slim"><span class="spinner"></span><span>Carico le scadenze…</span></div></section>`;
    const btn = area === 'stalla' ? `<button class="btn sm" data-act="new" data-form="eventi">${ic('plus')}Evento</button>` : `<button class="btn sm" data-act="new" data-form="operazioni" data-stato="Pianificata">${ic('plus')}Pianifica</button>`;
    return `<section class="card agenda-card"><div class="ag-slim">${ic('circle-check')}<b>Niente in programma</b><span>nei prossimi ${giorni} giorni</span>${btn}</div></section>`;
  }
  const tutte = [...items.filter(x => x.late), ...items.filter(x => !x.late && x.data <= T), ...fatte, ...items.filter(x => !x.late && x.data > T)];
  const vis = tutte.slice(0, MAX_RIGHE);
  let g0 = '';
  const righe = vis.map(x => {
    const g = gruppo(x.data, T); const head = g !== g0 ? `<div class="ag-g${g === 'Oggi' ? ' today' : ''}"><b>${g}</b>${g === 'Oggi' || g === 'Domani' ? `<span>${esc(weekday(x.data))} ${Number(x.data.slice(8))}</span>` : ''}</div>` : ''; g0 = g;
    const op = x.go && x.go.edit === 'operazioni' && !x.fatta;
    const st = x.fatta ? `<span class="ag-st done" title="Fatta">${ic('check')}</span>` : op ? `<button class="ag-st${x.late ? ' late' : ''}" data-act="done" data-id="${esc(x.go.id)}" title="Segna come fatta" aria-label="Segna come fatta"></button>` : `<span class="ag-st${x.late ? ' late' : ''}"></span>`;
    const [an, ac] = AREA_N[x.area] || ['', ''];
    const quando = g === 'Oggi' || g === 'Domani' ? '' : breve(x.data);
    return head + `<div class="ag-r${x.late ? ' late' : ''}${x.fatta ? ' done' : ''}" data-act="go" data-go='${esc(JSON.stringify(x.go))}' role="button" tabindex="0"><span class="ag-q">${quando ? esc(quando) : ic(x.icn)}</span>${st}<span class="ag-tx"><b>${esc(x.t)}</b><small>${esc(x.s)}</small></span>${area === 'stalla' && x.area === 'stalla' && !x.late ? '' : `<span class="chip ${x.late ? 'bad' : ac}">${x.late ? 'In ritardo' : an}</span>`}</div>`;
  }).join('');
  const resto = tutte.length - vis.length;
  return `<section class="card agenda-card"><div class="card-h"><h2>${ic('calendar-range')}Prossimi ${giorni} giorni</h2><span class="count">${items.length}</span></div>
  <div class="agenda">${righe}${resto > 0 ? `<p class="more">e altre ${resto} cose in programma</p>` : ''}</div></section>`;
}

/* ---------- registro dei trattamenti: dati obbligatori ---------- */
// Campi richiesti per ogni trattamento nel registro elettronico (Reg. UE 2023/564)
const RICHIESTI = [
  ['prodotto', 'prodotto', r => !!r.p.nome],
  ['nreg', 'n. registrazione', r => !!r.p.nReg],
  ['dose', 'dose', r => N(r.o.dose) > 0 || N(r.o.quantita) > 0],
  ['coltura', 'coltura', r => !!r.coltura],
  ['superficie', 'superficie', r => r.ha > 0],
  ['fase', 'fase (BBCH)', r => !!(r.o.bbch || r.o.fase)],
  ['avversita', 'avversità', r => !!r.o.avversita],
  ['operatore', 'operatore', r => !!r.o.operatore],
];
export function statoRegistro(y) {
  const righe = righeTrattamenti(y);
  // un trattamento con più prodotti ha più righe (1.68.0): si conta una volta, con i dati mancanti di tutte le sue righe
  const per = new Map();
  for (const r of righe) { const manca = RICHIESTI.filter(([, , ok]) => !ok(r)).map(([, l]) => l); const x = per.get(r.o.id); if (x) manca.forEach(l => { if (!x.manca.includes(l)) x.manca.push(l); }); else per.set(r.o.id, { r, manca }); }
  const rows = [...per.values()];
  const inc = rows.filter(x => x.manca.length);
  return { tot: rows.length, ok: rows.length - inc.length, inc };
}

export function registroCard(y) {
  const st = statoRegistro(y); if (!st.tot) return '';
  const pct = Math.round(st.ok / st.tot * 100);
  return `<section class="card reg-card"><div class="card-h"><h2>${ic('shield-check')}Registro trattamenti ${y}</h2><button class="btn sm ghost" data-act="exportSheet">Esporta</button></div>
  <div class="reg-sum"><div class="reg-pct ${pct === 100 ? 'ok' : pct >= 70 ? 'warn' : 'bad'}"><b>${pct}%</b><span>completo</span></div><div><p><b>${st.ok} su ${st.tot}</b> trattamenti hanno tutti i dati richiesti dal registro digitale.</p><span class="reg-bar"><i style="width:${pct}%"></i></span><p class="muted small">${pct === 100 ? 'Pronto per il registro digitale, obbligatorio dal 1° gennaio 2027.' : 'Il registro dei trattamenti diventa interamente digitale dal 1° gennaio 2027: completa ora i dati mancanti.'}</p></div></div>
  ${st.inc.length ? `<div class="list">${st.inc.slice(0, 5).map(({ r, manca }) => `<button class="row" data-act="edit" data-form="operazioni" data-id="${r.o.id}"><span class="r-icon">${ic('syringe')}</span><span class="r-main"><b>${esc(r.c.nome || 'Campo')} · ${fd(r.o.data)}</b><span>${esc(r.p.nome || r.o.tipo || '')}</span><span class="reg-miss">${manca.map(m => `<i>${esc(m)}</i>`).join('')}</span></span>${ic('chevron-right', 'chev')}</button>`).join('')}${st.inc.length > 5 ? `<p class="more">e altri ${st.inc.length - 5} da completare</p>` : ''}</div>` : ''}</section>`;
}
