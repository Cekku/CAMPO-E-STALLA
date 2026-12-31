// Registrazione rapida: foglio "Registra", frase scritta o dettata, scorciatoie
import { UI, get } from '../state.js';
import { $, esc, nf, fd } from '../util.js';
import { ic } from '../icons.js';
import { openSheet, closeSheet } from '../ui.js';
import { openEdit } from '../forms.js';
import { startWizard } from '../wizard.js';
import * as MAP from '../map.js';
import { parseLocal, parseAI, aiConfig, canDictate, dictate } from '../nlp.js';
import { apri as apriChiedi } from '../chiedi/pannello.js';
import { setTab } from './naviga.js';
import { contiVisibili } from '../conti/visibili.js';

export function quickSheet() {
  if (UI.area === 'conti') { setTab('conti', 'importa'); return; }
  const Q = UI.area === 'stalla'
    ? [['ev', 'cow', 'Evento di stalla', 'Parto, fecondazione, diagnosi'], ['tr', 'syringe', 'Trattamento', 'Farmaco e sospensioni'], ['latte', 'milk', 'Latte del giorno', 'Litri e qualità'], ['capo', 'baby', 'Nuovo capo', 'Acquisto o nascita'], ['carico', 'download', 'Carico magazzino', 'Mangimi, farmaci'], ['nota', 'pencil', 'Nota', 'Promemoria e osservazioni']]
    : [['att', 'notebook-pen', 'Nuova attività', 'Su uno o più campi'], ['plan', 'calendar', 'Pianifica attività', 'Da fare nei prossimi giorni'], ['campo', 'pentagon', 'Nuovo campo', 'Disegnalo sulla mappa'], ['carico', 'download', 'Carico magazzino', 'Merce arrivata'], ['nota', 'pencil', 'Nota', 'Promemoria e osservazioni'], ['man', 'wrench', 'Manutenzione', 'Tagliando, riparazione']];
  const ph = UI.area === 'stalla' ? 'Es. "Stella fecondata oggi con toro Alfa" oppure "munti 2.300 litri"' : 'Es. "ieri diserbo su Pradone con Erbicida 1,5 l/ha, Marco"';
  openSheet('Registra', `<form class="nl-bar" id="nlForm"><span class="nl-ic">${ic('sparkles')}</span><textarea id="nlText" rows="1" placeholder="${esc(ph)}" enterkeyhint="send"></textarea>${canDictate() ? `<button type="button" class="iconbtn nl-mic" id="nlMic" aria-label="Detta">${ic('mic')}</button>` : ''}<button type="submit" class="iconbtn nl-go" aria-label="Interpreta">${ic('send')}</button></form>
  <div id="nlOut"></div><p class="nl-tip muted small">${aiConfig() ? 'Interpretazione con Claude attiva.' : 'Scrivi o detta cosa hai fatto: lo trasformo in una registrazione da controllare.'}</p>
  ${contiVisibili() ? `<button class="btn sn-reg" data-act="sn-nuova">${ic('camera')}Scansiona un documento</button>` : ''}
  <div class="quick">${Q.map(q => `<button data-act="quickgo" data-k="${q[0]}"><span class="q-ic">${ic(q[1])}</span><b>${q[2]}</b><span>${q[3]}</span></button>`).join('')}</div>`);
  const f = $('#nlForm'), ta = $('#nlText'), mic = $('#nlMic');
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight) + 'px'; };
  ta.addEventListener('input', grow);
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } });
  f.addEventListener('submit', e => { e.preventDefault(); interpreta(ta.value); });
  if (mic) mic.onclick = () => { const on = dictate((txt, fin) => { ta.value = txt; grow(); if (fin) interpreta(txt); }, () => mic.classList.remove('on')); mic.classList.toggle('on', on); };
}
let nlLast = null;
async function interpreta(text) {
  const out = $('#nlOut'); if (!out || !text.trim()) return;
  out.innerHTML = `<div class="nl-res busy"><span class="spinner"></span>Interpreto…</div>`;
  let r = null, aiErr = '';
  if (aiConfig()) { try { r = await parseAI(text); } catch (e) { aiErr = e.message; } }
  if (!r) r = parseLocal(text);
  nlLast = r; if (!$('#nlOut')) return;
  const v = r.values; const lines = [];
  const g = (c, id) => (get(c, id) || {});
  if (r.kind === 'latte') { lines.push(['milk', 'Latte del ' + fd(v.data), nf(v.litri, 0) + ' litri' + (v.conferiti ? ' · ' + nf(v.conferiti, 0) + ' conferiti' : '') + (v.vacche ? ' · ' + v.vacche + ' vacche' : '')]); }
  else if (r.kind === 'evento') { const c = g('capi', v.capoId); lines.push(['cow', v.tipo + ' · ' + (c.nome || c.matricola || ''), fd(v.data) + (v.esito ? ' · ' + v.esito : '') + (v.toro ? ' · toro ' + v.toro : '') + (v.motivo ? ' · ' + v.motivo : '')]); }
  else {
    const campi = (r.campi || []).map(id => g('campi', id).nome).filter(Boolean); const p = g('prodotti', v.prodottoId);
    lines.push(['notebook-pen', (v.tipo || 'Attività da scegliere') + (v.stato === 'Pianificata' ? ' (da fare)' : ''), fd(v.data) + (campi.length ? ' · ' + campi.join(', ') : '')]);
    if (p.nome) lines.push(['package', p.nome, [v.dose ? nf(v.dose, 3) + ' ' + (p.unita || '') + '/ha' : '', v.quantita ? nf(v.quantita, 2) + ' ' + (p.unita || '') + ' in tutto' : ''].filter(Boolean).join(' · ') || 'dose da indicare']);
    const ex = [v.avversita ? 'contro ' + v.avversita : '', v.operatore ? 'operatore ' + v.operatore : '', v.mezzoId ? g('mezzi', v.mezzoId).nome : '', v.ore ? nf(v.ore, 1) + ' ore' : '', v.raccolto ? nf(v.raccolto, 2) + ' t raccolte' : '', v.vento ? 'vento ' + v.vento.toLowerCase() : ''].filter(Boolean);
    if (ex.length) lines.push(['clipboard-list', 'Dettagli', ex.join(' · ')]);
  }
  const miss = r.capire || [];
  out.innerHTML = `<div class="nl-res"><div class="nl-h">${ic(r.ai ? 'sparkles' : 'circle-check')}<b>Ho capito così</b>${r.ai ? '<span class="chip info">Claude</span>' : ''}</div>${lines.map(([i, t, s]) => `<div class="nl-line">${ic(i)}<span><b>${esc(t)}</b><small>${esc(s)}</small></span></div>`).join('')}${miss.length ? `<p class="nl-miss">${ic('circle-alert')}Manca: ${esc(miss.join(', '))}. Lo scegli nel passo successivo.</p>` : ''}${aiErr ? `<p class="nl-miss">${ic('info')}${esc(aiErr)}: uso l'interprete locale.</p>` : ''}<div class="btns"><button class="btn action" data-act="nlApply">${ic('check')}Apri e controlla</button></div></div>`;
}
export function nlApply() {
  const r = nlLast; if (!r) return; closeSheet();
  setTimeout(() => {
    if (r.kind === 'latte') return openEdit('latte', null, r.values);
    if (r.kind === 'evento') return openEdit('eventi', null, r.values);
    const { tipo, stato, ...rest } = r.values;
    startWizard({ tipo, stato, campi: r.campi, values: rest });
  }, 230);
}
export function quickGo(k) {
  closeSheet();
  const later = fn => setTimeout(fn, 230);
  switch (k) {
    case 'att': return later(() => startWizard());
    case 'plan': return later(() => startWizard({ stato: 'Pianificata' }));
    case 'campo': setTab('mappa'); return setTimeout(() => MAP.startDraw(), 300);
    case 'carico': return later(() => openEdit('movimenti', null, { tipo: 'Carico' }));
    case 'nota': return later(() => openEdit('note'));
    case 'man': return later(() => openEdit('manutenzioni'));
    case 'ev': return later(() => openEdit('eventi'));
    case 'tr': return later(() => openEdit('eventi', null, { tipo: 'Trattamento sanitario' }));
    case 'latte': return later(() => openEdit('latte'));
    case 'capo': return later(() => openEdit('capi'));
    case 'chiedi': return apriChiedi();
  }
}
