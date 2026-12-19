// Dati del satellite sulla mappa, solo dentro i campi scelti: un'immagine per campo ritagliata sul confine e la barra con indice, data, valore,
// legenda e confronto fra due date. map.js dice quali campi (quello toccato o la selezione di più campi) e chiama aggiornaNdvi a ogni cambio.
import { $, esc, fd, isoOf } from './util.js';
import { ic } from './icons.js';
import { campoHa } from './domain.js';
import { scene, valoriCampo, indice, differenza, INDICI, indiceDi, DIFF, gradiente, disegnaValori, disegnaCoperto, disegnaFoto, ndviColor, togliVecchi, perQuanti } from './ndvi.js';

let cx = null, giro = 0, firma = '', strati = new Map(), st = null;
// scelte della barra: data vuota = l'ultima serena sul campo; anno vuoto = ultimi mesi; cfr = data di confronto; elencoCfr = date di confronto possibili
const sc = { data: null, anno: null, cfr: null, aperte: false, elencoCfr: null };
const d2 = v => v.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const segno = v => (v > 0 ? '+' : '') + d2(v), pc = v => Math.round(v * 100) + '%';
const tipo = () => indiceDi(cx.prefs.ndviTipo);

export function avviaNdvi(contesto) { cx = contesto; firma = ''; togliVecchi(); }
const togli = id => { const s = strati.get(id); if (s) { cx.map.removeLayer(s.l); strati.delete(id); } };

/** Rifà immagini e barra solo se sono cambiati i campi scelti, i loro confini o l'accensione. */
export function aggiornaNdvi() {
  if (!cx) return;
  const el = $('#ndviBar'), on = !!cx.prefs.ndvi, campi = on ? cx.scelti() : [];
  $('#mapView').classList.toggle('con-ndvi', on);
  if (el) el.hidden = !on;   // mentre si disegna o si taglia un campo la nasconde il CSS (has-bar)
  const f = on + '|' + campi.map(c => c.id + JSON.stringify(c.geom)).join('|');
  if (f === firma) return; firma = f;
  const ids = new Set(campi.map(c => c.id)); [...strati.keys()].forEach(id => { if (!ids.has(id)) togli(id); });
  carica(campi);
}

// Con la data libera si prende l'ultima senza nuvole sopra i campi (le nuvole dell'elenco sono di tutta l'immagine, larga 100 km)
async function ultimaSerena(list, campi, vale) {
  const prova = campi.slice(0, 3); let meglio = null, errore = null;
  for (const s of list.slice(0, 8)) {
    let dd; try { dd = await Promise.all(prova.map(c => valoriCampo(c, s, vale))); } catch (e) { errore = e; }   // una data guasta si salta
    if (!vale()) return null; if (!dd) continue;
    const buono = dd.reduce((a, d) => a + (d ? d.copre * (1 - d.nuvole) : 0), 0) / prova.length;
    if (buono > .85) return s; if (!meglio || buono > meglio.buono) meglio = { s, buono };
  }
  if (!meglio && errore) throw errore; return meglio ? meglio.s : null;
}
async function carica(campi) {
  const mio = ++giro, vale = () => mio === giro, prima = st;
  st = { campi, scene: null, dati: new Map(), dati0: new Map(), s: null, s0: null, errore: '', falliti: 0, attesa: campi.length > 0 };
  if (prima && prima.scene && campi.length) { st.scene = prima.scene; st.s = prima.s; }   // la barra non si svuota mentre si cambia data o campo
  perQuanti(campi.length); barra(); if (!campi.length) return;
  const gg = campi.map(c => c.geom);
  try {
    const list = await scene(gg, sc.anno ? { dal: sc.anno + '-01-01', al: sc.anno + '-12-31' } : {}); if (!vale()) return; st.scene = list; barra();
    const s = list.find(x => x.data === sc.data) || (list.length ? await ultimaSerena(list, campi, vale) : null); if (!vale()) return;
    st.s = s;
    if (!s) { st.attesa = false; campi.forEach(c => togli(c.id)); barra(); return; }
    if (sc.cfr === s.data) sc.cfr = null;   // confrontare una data con se stessa non dice niente
    if (sc.cfr) { const el = await anniDiConfronto(gg); if (!vale()) return; sc.elencoCfr = el; st.s0 = el.find(x => x.data === sc.cfr) || null; if (!st.s0) sc.cfr = null; }
    barra();
    await Promise.all(campi.map(async c => {
      try {
        const [d, d0] = await Promise.all([valoriCampo(c, s, vale), st.s0 ? valoriCampo(c, st.s0, vale) : null]); if (!vale() || !d) return;
        st.dati.set(c.id, d); if (d0) st.dati0.set(c.id, d0); mostra(c); titolo();
      } catch (e) { if (vale()) { st.errore = e.message; st.falliti++; togli(c.id); } }
    }));
  } catch (e) { if (vale()) { st.errore = e.message; campi.forEach(c => togli(c.id)); } }
  if (!vale()) return;
  st.attesa = false; barra(); if (sc.aperte) cercaCfr();
}
const anniDiConfronto = gg => scene(gg, { dal: new Date().getFullYear() - 3 + '-01-01', al: isoOf(new Date()) });

// quello che si vede di un campo adesso: indice, differenza fra due date o foto; null = niente da vedere
const confronto = () => !!st.s0 && tipo().id !== 'foto';
function valori(c) {
  const d = st.dati.get(c.id), t = tipo(); if (!d || !d.copre) return null;
  if (t.id === 'foto') return { foto: true };
  if (!confronto()) return indice(d, t.id);
  const d0 = st.dati0.get(c.id); if (!d0) return null; return st.s0.data < st.s.data ? differenza(d, d0, t.id) : differenza(d0, d, t.id);   // sempre dalla data vecchia alla nuova
}
const conDiff = () => !!cx.prefs.ndviDiff && !confronto() && !!tipo().colori;
// con «Differenze nel campo» la scala va dal punto più debole al più forte di ogni campo (almeno 0,1 di ampiezza: un campo uniforme resta uniforme)
function scalaDi(r) {
  if (confronto()) return { da: -.3, a: .3, colori: DIFF };
  const t = tipo(); if (!conDiff()) return t;
  const m = (r.basso + r.alto) / 2, a = Math.max(.05, (r.alto - r.basso) / 2); return { da: m - a, a: m + a, colori: t.colori };
}
function mostra(c) {
  const r = valori(c), d = st.dati.get(c.id), t = tipo(); if (!r) { togli(c.id); return; }
  const k = [st.s.data, st.s0 && st.s0.data, t.id, conDiff(), JSON.stringify(c.geom)].join('|'), gia = strati.get(c.id); if (gia && gia.k === k) return;
  const { tela, angoli } = r.foto ? disegnaFoto(c, d) : t.id === 'verde' && !confronto() ? disegnaCoperto(c, d.g, r.val) : disegnaValori(c, d.g, r.val, scalaDi(r));
  togli(c.id);
  strati.set(c.id, { k, l: L.imageOverlay(tela.toDataURL(), angoli, { pane: 'ndvi', interactive: false, opacity: t.id === 'foto' ? 1 : .95, className: 'ndvi-campo', attribution: 'Sentinel-2 © Copernicus' }).addTo(cx.map) });
}

function testo() {
  const { campi, dati, s } = st, t = tipo(), piu = campi.length > 1, n = piu ? `medio di ${campi.length} campi ` : '';
  if (st.errore && !dati.size) return `<span class="t-bad">${esc(st.errore)}</span> <button type="button" class="btn sm ghost" data-nd="riprova">Riprova</button>`;
  if (st.attesa) return piu && dati.size ? `Leggo il satellite… ${dati.size} campi su ${campi.length}` : 'Leggo il satellite…';
  if (!s) return sc.anno ? `Nessuna immagine serena nel ${sc.anno}` : 'Nessuna immagine serena negli ultimi mesi';
  const buoni = campi.map(c => [c, valori(c)]).filter(x => x[1]), senza = campi.length - buoni.length - st.falliti, riprova = '<button type="button" class="btn sm ghost" data-nd="riprova">Riprova</button>';
  const letti = campi.map(c => dati.get(c.id)).filter(d => d && d.copre), nuv = letti.length ? letti.reduce((a, d) => a + d.nuvole, 0) / letti.length : 0;
  if (!buoni.length) return letti.length ? `Il ${fd(s.data)}${confronto() ? ' o il ' + fd(st.s0.data) : ''} c'erano nuvole sopra ${piu ? 'questi campi' : 'il campo'}: scegli un'altra data` : `L'immagine del ${fd(s.data)} non prende ${piu ? 'questi campi' : 'questo campo'}: scegli un'altra data`;
  const ha = buoni.reduce((a, [c]) => a + (campoHa(c) || 0), 0), pesa = f => ha ? buoni.reduce((a, [c, r]) => a + f(r) * (campoHa(c) || 0), 0) / ha : buoni.reduce((a, [, r]) => a + f(r), 0) / buoni.length;
  let h;
  if (t.id === 'foto') h = `Foto del <b>${fd(s.data)}</b>`;
  else if (confronto()) { const m = pesa(r => r.media); h = `${t.id === 'verde' ? 'NDVI' : t.breve} ${n}<b>${segno(m)}</b> dal ${[st.s0.data, s.data].sort().map(fd).join(' al ')} · ${Math.abs(m) < .03 ? 'quasi uguale' : m > 0 ? 'è salito' : 'è sceso'}`; }
  else if (t.id === 'verde') h = `<b>${pc(pesa(r => r.quota(v => v >= .45)))}</b> coperto · ${pc(pesa(r => r.quota(v => v >= .25 && v < .45)))} in parte · ${pc(pesa(r => r.quota(v => v < .25)))} nudo`;
  else if (t.id === 'acqua') { const q = pesa(r => r.quota(v => v > 0)); h = q < .005 ? 'Nessuna acqua in superficie' : `Acqua in superficie sul <b>${q < .01 ? 'meno dell\'1%' : pc(q)}</b> ${piu ? 'dei campi' : 'del campo'}`; }
  else { const m = pesa(r => r.media); h = `${t.id === 'ndvi' ? `<i style="display:inline-block;background:${ndviColor(m)}"></i> ` : ''}${t.breve} ${n}<b>${d2(m)}</b> · ${t.dice(m)}`; }
  const note = [];
  if (nuv > .1) note.push(`${pc(nuv)} ${piu ? 'della superficie' : 'del campo'} sotto le nuvole`);
  if (t.id === 'ndmi' && !confronto()) { const v = buoni.map(([c]) => indice(dati.get(c.id), 'ndvi')).filter(Boolean); if (v.length && v.reduce((a, r) => a + r.media, 0) / v.length < .35) note.push('poche piante verdi: qui il dato dice poco'); }
  if (senza) note.push(`${senza} ${senza === 1 ? 'campo' : 'campi'} senza dati in questa immagine`);
  if (st.falliti) note.push(`${st.falliti} ${st.falliti === 1 ? 'campo non letto' : 'campi non letti'} per un errore ${riprova}`);
  return h + (note.length ? `<br><small class="muted">${note.join(' · ')}</small>` : '');
}
function legenda() {
  const t = tipo(); if (!st.s || t.id === 'foto') return '';
  const r = st.campi.length === 1 && conDiff() ? valori(st.campi[0]) : null, s = r ? scalaDi(r) : null;
  const [a, b, g] = confronto() ? ['sceso', 'salito', gradiente(DIFF)] : t.id === 'verde' ? ['nudo · in parte', 'coperto', 'linear-gradient(90deg,#A8754B 33%,#E8CF5A 33% 66%,#3E9B4A 66%)']
    : conDiff() ? [`più basso${s ? ' ' + d2(s.da) : ''}`, `più alto${s ? ' ' + d2(s.a) : ''}`, gradiente(t.colori)] : [t.basso, t.alto, gradiente(t.colori)];
  return `<span class="nd-leg"><i style="background:${g}"></i><em>${a}</em><em>${b}</em></span>`;
}
function opzioni() {
  const t = tipo(), oggi = new Date().getFullYear(), anni = Array.from({ length: oggi - 2016 }, (_, i) => oggi - i);
  const per = {}; (sc.elencoCfr || []).forEach(x => { if (!st.s || x.data !== st.s.data) (per[x.data.slice(0, 4)] = per[x.data.slice(0, 4)] || []).push(x); });
  return `<div class="nd-opz">${t.colori ? `<label class="nd-scala"><input type="checkbox" data-nd="diff"${cx.prefs.ndviDiff ? ' checked' : ''}${confronto() ? ' disabled' : ''}>Differenze nel campo</label>` : ''}
    <label>Periodo<select data-nd="anno"><option value="">Ultimi mesi</option>${anni.map(a => `<option${sc.anno === a ? ' selected' : ''}>${a}</option>`).join('')}</select></label>
    ${t.id === 'foto' ? '' : `<label>Confronta con<select data-nd="cfr"><option value="">${sc.elencoCfr ? 'Nessuna data' : 'Cerco le date…'}</option>${Object.keys(per).sort().reverse().map(a => `<optgroup label="${a}">${per[a].map(x => `<option value="${x.data}"${sc.cfr === x.data ? ' selected' : ''}>${fd(x.data)} (${pc(x.nuvole)} nuvole)</option>`).join('')}</optgroup>`).join('')}</select></label>`}</div>`;
}
// mentre arrivano i campi si cambia solo il testo: rifacendo tutta la barra si chiuderebbe la tendina aperta
function titolo() { const x = $('#ndviBar .nd-tit > span'); if (x) x.innerHTML = testo(); }
function barra() {
  const el = $('#ndviBar'); if (!el) return;
  const sx = (el.querySelector('.nd-dates') || {}).scrollLeft || 0, t = tipo();
  const scelta = `<div class="nd-cima">${ic('satellite')}<select data-nd="tipo" aria-label="Cosa vedere">${INDICI.map(x => `<option value="${x.id}"${x === t ? ' selected' : ''}>${x.nome}</option>`).join('')}</select>${st.campi.length ? `<button type="button" class="btn sm ghost" data-nd="opz" aria-expanded="${sc.aperte}">${sc.aperte ? 'Meno' : 'Altro'}</button>` : ''}</div>`;
  if (!st.campi.length) el.innerHTML = scelta + '<div class="nd-tit"><span>Tocca un campo per vederlo dal satellite</span></div>';
  else el.innerHTML = scelta + `<div class="nd-tit"><span>${testo()}</span></div>` + legenda() + (sc.aperte ? opzioni() : '')
    + (st.scene ? `<div class="nd-dates"><button type="button" data-nd="data" data-data="" class="${sc.data ? '' : 'on'}">Ultima<small>serena</small></button>${st.scene.map(x => `<button type="button" data-nd="data" data-data="${x.data}" class="${st.s && x.data === st.s.data ? 'on' : ''}">${fd(x.data)}<small>${pc(x.nuvole)} nuvole</small></button>`).join('')}</div>` : '');
  const nd = el.querySelector('.nd-dates'); if (nd) nd.scrollLeft = sx;
  el.onclick = e => {
    const b = e.target.closest('button[data-nd]'); if (!b) return; const k = b.dataset.nd;
    if (k === 'opz') { sc.aperte = !sc.aperte; barra(); if (sc.aperte) cercaCfr(); return; }
    if (k === 'data') sc.data = b.dataset.data || null;
    carica(st.campi);
  };
  el.onchange = e => {
    const x = e.target, k = x.dataset.nd;
    if (k === 'diff') { cx.prefs.ndviDiff = x.checked; cx.savePrefs(); }
    else if (k === 'tipo') { cx.prefs.ndviTipo = x.value; cx.savePrefs(); }
    else if (k === 'anno') { sc.anno = +x.value || null; sc.data = null; carica(st.campi); return; }
    else if (k === 'cfr') { sc.cfr = x.value || null; carica(st.campi); return; }
    barra(); ridisegna();
  };
}
// pochi campi per volta: con tutta l'azienda scelta la pagina non deve fermarsi
async function ridisegna() {
  const mio = st, t = tipo().id, d = conDiff();
  for (const [i, c] of mio.campi.entries()) { if (i && i % 6 === 0) await new Promise(r => setTimeout(r)); if (mio !== st || t !== tipo().id || d !== conDiff()) return; if (mio.dati.has(c.id)) mostra(c); }
}
async function cercaCfr() {
  if (!st.campi.length) return; const mio = giro;
  try { const el = await anniDiConfronto(st.campi.map(c => c.geom)); if (mio !== giro) return; const nuovo = JSON.stringify(el) !== JSON.stringify(sc.elencoCfr); sc.elencoCfr = el; if (nuovo && sc.aperte) barra(); } catch (e) { if (mio === giro && !sc.elencoCfr) { sc.elencoCfr = []; if (sc.aperte) barra(); } /* si riprova riaprendo «Altro» */ }
}
