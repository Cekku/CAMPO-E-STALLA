// Fotovoltaico: produzione giorno per giorno dall'Excel (js/fotovoltaico.js), energia usata in azienda e immessa in rete
import { S, UI, bus } from '../state.js';
import { esc, nf, fd, plural, MESI, MESI_NOMI, yearOf } from '../util.js';
import { ic } from '../icons.js';
import * as store from '../store.js';
import { openSheet, closeSheet, toast, empty, arm } from '../ui.js';
import { tabella, bottoniExport, kpi, card, nota } from '../conti/tabelle.js';
import { legenda, compatto } from '../conti/grafici.js';
import { leggiProduzione, unisciProduzione, giorniProduzione, giorniMancanti, totali } from '../fotovoltaico.js';

const SERIE = [['c', 'Consumata direttamente', '#D7A33A'], ['r', 'Immessa in rete', '#3D7DC0'], ['s', 'Non ripartita', '#7C9A8A']];
const mwh = v => v >= 1000 ? `${nf(v / 1000, 1)}<small>MWh</small>` : `${nf(v, 0)}<small>kWh</small>`;
const testoEnergia = v => v >= 1000 ? nf(v / 1000, 1) + ' MWh' : nf(v, 0) + ' kWh';
const bottone = (cls = 'action') => store.soloLettura() ? '' : `<label class="btn sm ${cls}">${ic('file-up')}Carica Excel<input type="file" accept=".xlsx" data-act="fvFile" hidden></label>`;

/** Colonne impilate: voci = [{ l, tip, c, r, s, t, vuoto }]. */
function impilate(voci, titolo) {
  const max = Math.max(...voci.map(v => v.t || 0)); if (!max) return '<div class="empty slim">Nessun dato da mostrare.</div>';
  const p = 10 ** Math.floor(Math.log10(max)), mx = [1, 1.2, 1.6, 2, 2.4, 2.8, 3.2, 4, 4.8, 6, 8, 10].find(k => k * p >= max) * p;
  const W = 720, H = 240, L = 50, T = 12, B = 28, ph = H - T - B, bw = (W - L - 8) / voci.length, y = v => T + ph - v / mx * ph;
  let g = '';
  for (let k = 0; k <= 4; k++) { const v = mx * k / 4; g += `<line x1="${L}" x2="${W - 8}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" class="ax">${compatto(v)}</text>`; }
  voci.forEach((v, i) => {
    const x = L + i * bw + bw * 0.14, w = bw * 0.72; let base = 0;
    if (v.vuoto) g += `<rect x="${x}" y="${T + ph - 3}" width="${w}" height="3" class="miss"><title>${esc(v.tip)}: nessun dato</title></rect>`;
    const parti = SERIE.filter(([k]) => v[k]).map(([k, n, col]) => [v[k], n, col]);
    for (const [q, n, col] of parti.length ? parti : v.t ? [[v.t, 'Produzione', SERIE[2][2]]] : []) { g += `<rect x="${x.toFixed(1)}" y="${y(base + q).toFixed(1)}" width="${w.toFixed(1)}" height="${(q / mx * ph).toFixed(1)}" style="fill:${col}"><title>${esc(v.tip)} · ${n}: ${nf(q, 1)} kWh</title></rect>`; base += q; }
    g += `<text x="${x + w / 2}" y="${H - 9}" text-anchor="middle" class="ax lab">${esc(v.l)}</text>`;
  });
  return `<div class="chartbox"><div class="chart-scroll"><svg class="chart cols" viewBox="0 0 ${W} ${H}" style="min-width:560px" role="img" aria-label="${esc(titolo)}">${g}</svg></div></div>`;
}

export function render() {
  const tutti = giorniProduzione(), Y = UI.anno;
  if (!tutti.length) return { title: 'Fotovoltaico', html: `<section class="card">${empty('sun', 'Nessun dato di produzione', 'Carica l\'Excel con la produzione giorno per giorno dell\'impianto: vedrai quanto produce, quanto usi in azienda e quanto va in rete.', bottone())}</section>` };
  const lista = tutti.filter(g => yearOf(g.data) === Y), anni = [...new Set(tutti.map(g => yearOf(g.data)))];
  const ultimo = tutti[tutti.length - 1];
  const barra = `<div class="toolbar">${bottone()}<span class="muted small">Dati fino al ${fd(ultimo.data)}${ultimo.p ? ' (giornata parziale)' : ''}</span></div>`;
  if (!lista.length) return { title: 'Fotovoltaico', html: barra + `<section class="card">${empty('sun', 'Nessun dato nel ' + Y, 'Ci sono dati per: ' + anni.join(', ') + '. Scegli l\'anno in alto.')}</section>` };

  const t = totali(lista), fine = lista[lista.length - 1].data, diviso = t.r + t.c > 0;
  // anno prima fino allo stesso giorno: un anno a metà non si confronta con uno intero
  const prima = tutti.filter(g => yearOf(g.data) === Y - 1), pari = totali(prima.filter(g => g.data.slice(5) <= fine.slice(5)));
  const interi = lista.filter(g => !g.p), migliore = lista.reduce((a, b) => (b.t > a.t ? b : a));
  const kpis = `<div class="kpis">
    ${kpi('Produzione ' + Y, mwh(t.t), pari.n ? `${Y - 1}, fino al ${fd(fine).slice(0, 5)}: ${testoEnergia(pari.t)}` : plural(t.n, 'giorno con dati', 'giorni con dati'), '', 'sun')}
    ${kpi('Usata in azienda', diviso ? mwh(t.c) : '—', diviso && t.t ? nf(t.c / t.t * 100, 0) + '% della produzione' : 'il file non lo dice', '', 'house')}
    ${kpi('Immessa in rete', diviso ? mwh(t.r) : '—', diviso && t.t ? nf(t.r / t.t * 100, 0) + '% della produzione' : 'il file non lo dice', '', 'zap')}
    ${kpi('Media al giorno', interi.length ? `${nf(totali(interi).t / interi.length, 0)}<small>kWh</small>` : '—', `giorno migliore ${fd(migliore.data)}: ${nf(migliore.t, 0)} kWh`, '', 'calendar-range')}
  </div>`;

  const mesi = MESI.map((l, i) => Object.assign({ m: i + 1, l, tip: MESI_NOMI[i] + ' ' + Y }, totali(lista.filter(g => +g.data.slice(5, 7) === i + 1)), { prima: totali(prima.filter(g => +g.data.slice(5, 7) === i + 1)) }));
  const conDati = mesi.filter(m => m.n), scelto = conDati.find(m => String(m.m) === String(UI.f.fvm)) || conDati[conDati.length - 1];
  const nel = new Map(lista.map(g => [g.data, g])), quanti = new Date(Date.UTC(Y, scelto.m, 0)).getUTCDate();
  const giorni = Array.from({ length: quanti }, (_, i) => { const d = `${Y}-${String(scelto.m).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`, g = nel.get(d); return Object.assign({ l: String(i + 1), tip: fd(d), vuoto: !g && d >= tutti[0].data && d <= ultimo.data }, g); });
  const buchi = giorniMancanti(tutti).filter(d => yearOf(d) === Y);
  const leg = legenda(SERIE.filter(([k]) => t[k] >= 0.05 && (k !== 's' || t.s > t.t / 100)).map(([, name, color]) => ({ name, color })));

  const colonne = [{ k: 't', h: 'Produzione (kWh)', fmt: 'num' }, { k: 'c', h: 'Consumata direttamente (kWh)', fmt: 'num' }, { k: 'r', h: 'Immessa in rete (kWh)', fmt: 'num' }];
  const quota = r => (r.t && (r.c || r.r) ? (r.c || 0) / r.t : null);
  const tMesi = tabella('fv_mesi', {
    title: 'Fotovoltaico per mese ' + Y, sort: false,
    cols: [{ k: 'mese', h: 'Mese' }, ...colonne, { k: 'q', h: '% usata in azienda', fmt: 'pct' }, { k: 'n', h: 'Giorni con dati', fmt: 'int' }, { k: 'prima', h: 'Produzione ' + (Y - 1) + ' (kWh)', fmt: 'num' }],
    rows: conDati.map(m => ({ mese: MESI_NOMI[m.m - 1], t: m.t, c: m.c, r: m.r, q: quota(m), n: m.n, prima: m.prima.n ? m.prima.t : null })),
    tot: { mese: 'Totale', t: t.t, c: t.c, r: t.r, q: quota(t), n: t.n, prima: prima.length ? totali(prima).t : null },
  });
  const giornoPerGiorno = righe => ({
    cols: [{ k: 'data', h: 'Data', fmt: 'date' }, ...colonne.map(c => Object.assign({}, c, { fmt: 'num2' })), ...(t.s ? [{ k: 's', h: 'Non ripartita (kWh)', fmt: 'num2' }] : []), { k: 'nota', h: 'Nota' }],
    rows: [...righe].reverse().map(g => ({ data: g.data, t: g.t, c: g.c ?? null, r: g.r ?? null, s: g.s ?? null, nota: g.p ? 'Giornata parziale' : '' })),
  });
  tabella('fv_giorni', Object.assign({ title: 'Fotovoltaico giorno per giorno ' + Y }, giornoPerGiorno(lista)));   // tutto l'anno: solo per l'esportazione
  const tGiorni = tabella('fv_mese', Object.assign({ title: `Fotovoltaico ${MESI_NOMI[scelto.m - 1]} ${Y}` }, giornoPerGiorno(lista.filter(g => +g.data.slice(5, 7) === scelto.m))));
  const mese = `<select class="inp" data-filter="fvm" aria-label="Mese">${conDati.map(m => `<option value="${m.m}"${m === scelto ? ' selected' : ''}>${MESI_NOMI[m.m - 1]}</option>`).join('')}</select>`;
  const togli = store.soloLettura() ? '' : `<div class="btns pad-x"><button class="btn sm ghost danger" data-act="fv-togli" data-anno="${Y}">${ic('trash-2')}Elimina i dati del ${Y}</button></div>`;
  return { title: 'Fotovoltaico', html: kpis + barra
    + card('Produzione per mese (kWh)', 'chart-column', impilate(mesi, 'Produzione per mese ' + Y) + leg)
    + card(`${MESI_NOMI[scelto.m - 1]} giorno per giorno (kWh)`, 'sun', impilate(giorni, 'Produzione per giorno') + leg + (buchi.length ? nota(`Nel ${Y} ${buchi.length === 1 ? 'manca 1 giorno' : 'mancano ' + buchi.length + ' giorni'}: ${buchi.slice(0, 20).map(d => fd(d).slice(0, 5)).join(', ')}${buchi.length > 20 ? '…' : ''}. Senza dati non vuol dire produzione zero.`) : '') + `<details class="pad-x"><summary>Tabella dei giorni</summary>${tGiorni}</details>`, mese)
    + card('Mesi del ' + Y, 'calendar-range', tMesi + togli, bottoniExport(['fv_mesi', 'fv_giorni'], 'Fotovoltaico ' + Y)) };
}

let attesa = null;   // file letto, in attesa della conferma
export async function fvFile(file) {
  if (store.soloLettura()) throw new Error('Hai il permesso di sola lettura: non puoi caricare dati.');
  const { leggiXlsx } = await import('../conti/xlsx.js');
  const letto = leggiProduzione(await leggiXlsx(new Uint8Array(await file.arrayBuffer()))), u = unisciProduzione(letto.giorni);
  const date = [...letto.giorni.keys()].sort(), tot = totali([...letto.giorni.values()]);
  attesa = { giorni: letto.giorni, file: file.name };
  const riga = (n, uno, tanti, spiega = '') => n ? `<li><b>${nf(n, 0)}</b> ${n === 1 ? uno : tanti}${spiega}</li>` : '';
  openSheet('Carica la produzione', `<p>${esc(file.name)}: dal ${fd(date[0])} al ${fd(date[date.length - 1])}, ${testoEnergia(tot.t)} in tutto.</p>
    <ul>${riga(u.nuovi, 'giorno nuovo', 'giorni nuovi')}${riga(u.aggiornati, 'giorno da aggiornare', 'giorni da aggiornare')}${riga(u.uguali, 'giorno già caricato, uguale', 'giorni già caricati, uguali')}${riga(u.tenuti, 'giorno lasciato com\'è', 'giorni lasciati come sono', ': il file ha un valore più basso di quello salvato')}${riga(letto.senza, 'giorno senza dati nel file', 'giorni senza dati nel file')}${riga(letto.scartate, 'riga non leggibile, saltata', 'righe non leggibili, saltate')}</ul>
    <div class="btns">${u.mesi.length ? `<button class="btn primary" data-act="fv-salva">${ic('check')}Salva</button>` : '<p class="muted">Non c\'è niente di nuovo da salvare.</p>'}<button class="btn ghost" data-act="close">${u.mesi.length ? 'Annulla' : 'Chiudi'}</button></div>`);
}

export async function fvAct(a, b, d) {
  if (a === 'fv-salva') {
    if (!attesa) return;
    b.disabled = true;
    const u = unisciProduzione(attesa.giorni), quando = new Date().toISOString();   // rifatto adesso: intanto può essere arrivato altro da un altro dispositivo
    try { for (const { id, ...m } of u.mesi) await store.put('fotovoltaico', id, Object.assign(m, { file: attesa.file, caricato: quando })); }
    catch (e) { b.disabled = false; throw e; }
    const ultima = [...attesa.giorni.keys()].sort().pop(); attesa = null;
    UI.anno = yearOf(ultima); delete UI.f.fvm;
    closeSheet(); toast('Produzione salvata: ' + [u.nuovi && plural(u.nuovi, 'giorno nuovo', 'giorni nuovi'), u.aggiornati && plural(u.aggiornati, 'giorno aggiornato', 'giorni aggiornati')].filter(Boolean).join(', '));
    bus.render();
    return;
  }
  if (a === 'fv-togli') return arm(b, 'Conferma: elimina il ' + d.anno, async () => { for (const m of S.fotovoltaico.filter(x => +x.anno === +d.anno)) await store.remove('fotovoltaico', m.id); toast('Dati del ' + d.anno + ' eliminati'); });
}
