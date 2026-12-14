// Registrazione guidata di un'attività: tipologia → campi (anche più di uno) → dettagli
import { S, UI, get } from './state.js';
import { esc, nf, N, uid, byName } from './util.js';
import { ic } from './icons.js';
import { TIPI_OP, campoHa, cropOf, cropColor } from './domain.js';
import { thumb } from './geo.js';
import { openSheet, openForm, toast } from './ui.js';
import { SPEC, runChecks, erroreFine, meteoAuto, chiudeAuto, listaSottotipi, oreDaOrari, volumeIrrAuto, etichettaAuto } from './forms.js';
import { forceOk } from './checks.js';
import { haTrattati } from './registro.js';
import { FORM, readForm } from './ui.js';

const TIPI = [
  ['Lavorazione terreno', 'tractor', 'Aratura, erpicatura, rullatura'], ['Semina', 'sprout', 'Semina e trapianto'], ['Concimazione', 'leaf', 'Nutrizione e fertilizzanti'],
  ['Trattamento fitosanitario', 'shield-check', 'Difesa da malattie e insetti'], ['Diserbo', 'leaf', 'Controllo delle infestanti'], ['Irrigazione', 'droplets', 'Turni e volumi d\'acqua'],
  ['Sfalcio', 'wheat', 'Fienagione e foraggi'], ['Raccolta', 'wheat', 'Trebbiatura, trinciatura'], ['Altro', 'clipboard-list', 'Qualsiasi altra operazione'],
];
const W = { tipo: null, campi: new Set(), q: '', stato: 'Fatto', pre: {}, scelti: false, primi: new Set(), edit: null };

export function startWizard(pre = {}) {
  W.tipo = pre.tipo || null; W.campi = new Set(pre.campi || (pre.campoId ? [pre.campoId] : [])); W.q = ''; W.stato = pre.stato || 'Fatto'; W.pre = pre.values || {};
  // campi già scelti (dalla scheda del campo o dalla mappa): dopo il tipo di lavoro si va dritti ai dettagli, con "Cambia campi"
  W.scelti = W.campi.size > 0;
  W.edit = pre.blocco || null; // modifica di un blocco già registrato (le attività con lo stesso `gruppo`)
  if (!S.campi.length) { toast('Prima aggiungi almeno un campo.', 'err'); return; }
  if (W.tipo && W.campi.size) return step3(); if (W.tipo) return step2();
  step1();
}
const bar = n => `<div class="wz-steps">${[1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>`;

function step1() {
  const b = openSheet('Nuova attività', `${bar(1)}<p class="wz-q">Che lavoro hai fatto o devi fare?</p>
  <div class="seg wide"><label><input type="radio" name="wzStato" value="Fatto"${W.stato === 'Fatto' ? ' checked' : ''}><span>Fatta</span></label><label><input type="radio" name="wzStato" value="Pianificata"${W.stato === 'Pianificata' ? ' checked' : ''}><span>Da pianificare</span></label></div>
  <div class="wz-types">${TIPI.map(([t, i, s]) => `<button data-wz="tipo" data-v="${esc(t)}"><span class="q-ic">${ic(i)}</span><b>${esc(t)}</b><span>${esc(s)}</span></button>`).join('')}</div>`);
  b.onclick = e => { const x = e.target.closest('[data-wz=tipo]'); if (x) { W.tipo = x.dataset.v; if (W.scelti && W.campi.size) step3(); else step2(); } };
  b.onchange = e => { if (e.target.name === 'wzStato') W.stato = e.target.value; };
}

function campiList() {
  const q = W.q.toLowerCase();
  // in cima quelli che erano già scelti quando si è aperto l'elenco (l'ordine non cambia mentre si spuntano)
  const list = [...S.campi].filter(c => !q || (c.nome + ' ' + cropOf(c)).toLowerCase().includes(q)).sort((a, b) => (W.primi.has(b.id) - W.primi.has(a.id)) || byName(a, b));
  return list.map(c => { const col = cropColor(c); return `<label class="wz-field${W.campi.has(c.id) ? ' on' : ''}"><span class="fc-thumb sm" style="color:${col}">${thumb(c.geom, 44, col)}</span><span class="r-main"><b>${esc(c.nome)}</b><span><i class="dot" style="background:${col}"></i>${esc(cropOf(c) || 'Nessuna coltura')}</span></span><span class="chip ok num">${nf(campoHa(c), 2)} ha</span><input type="checkbox" value="${c.id}"${W.campi.has(c.id) ? ' checked' : ''}></label>`; }).join('') || '<div class="empty slim">Nessun campo trovato.</div>';
}
function step2() {
  W.primi = new Set(W.campi);
  const b = openSheet(W.tipo, `${bar(2)}<p class="wz-q">Su quali campi?</p>
  <div class="wz-tools"><div class="search">${ic('search')}<input class="inp" id="wzq" placeholder="Cerca campo o coltura" autocomplete="off"></div><label class="wz-all"><span>Tutti</span><input type="checkbox" id="wzAll"></label></div>
  <div class="wz-list" id="wzList">${campiList()}</div>
  <div class="wz-foot"><button class="btn ghost" data-wz="back">${ic('chevron-left')}Indietro</button><span class="sp"></span><span class="muted small" id="wzSum"></span><button class="btn primary" data-wz="next" id="wzNext">Avanti</button></div>`);
  const sum = () => { const ha = [...W.campi].reduce((t, id) => t + campoHa(get('campi', id) || {}), 0); $('#wzSum').textContent = W.campi.size ? `${W.campi.size} ${W.campi.size === 1 ? 'campo' : 'campi'} · ${nf(ha, 2)} ha` : 'Nessun campo scelto'; $('#wzNext').disabled = !W.campi.size; };
  const $ = s => b.querySelector(s);
  b.onclick = e => { const x = e.target.closest('[data-wz]'); if (!x) return; if (x.dataset.wz === 'back') step1(); if (x.dataset.wz === 'next' && W.campi.size) step3(); };
  b.onchange = e => {
    if (e.target.id === 'wzAll') { S.campi.forEach(c => e.target.checked ? W.campi.add(c.id) : W.campi.delete(c.id)); $('#wzList').innerHTML = campiList(); }
    else if (e.target.type === 'checkbox') { e.target.checked ? W.campi.add(e.target.value) : W.campi.delete(e.target.value); e.target.closest('.wz-field').classList.toggle('on', e.target.checked); }
    sum();
  };
  b.oninput = e => { if (e.target.id === 'wzq') { W.q = e.target.value; $('#wzList').innerHTML = campiList(); } };
  sum();
}

function step3() {
  const ids = [...W.campi]; const campi = ids.map(id => get('campi', id)).filter(Boolean);
  const totHa = campi.reduce((t, c) => t + campoHa(c), 0);
  const fields = SPEC.operazioni.fields().filter(f => !['tipo', 'campoId', 'stato'].includes(f.k)).map(f => f.show ? Object.assign({}, f, { show: (sh => v => sh(Object.assign({}, v, { tipo: W.tipo })))(f.show) }) : f);
  const ht = fields.find(f => f.k === 'haTrattati'); if (ht && campi.length > 1) ht.hint = 'Totale dei campi scelti, solo se ne hai trattato una parte: vuoto = tutto';
  const q = fields.find(f => f.k === 'quantita'); if (q) q.hint = campi.length > 1 ? `Totale su ${nf(totHa, 2)} ha, ripartito per superficie` : 'Dose × ettari, si scarica dal magazzino';
  const vals = Object.assign(SPEC.operazioni.defaults(), W.pre, { tipo: W.tipo, stato: W.stato });
  if (N(vals.dose) > 0 && !N(vals.quantita) && vals.prodottoId) vals.quantita = Math.round(N(vals.dose) * (N(vals.haTrattati) > 0 ? Math.min(N(vals.haTrattati), totHa) : totHa) * 100) / 100;
  openForm({
    title: (W.edit ? 'Modifica · ' : '') + W.tipo, sub: (W.stato === 'Pianificata' ? 'Da fare · ' : '') + (campi.length === 1 ? campi[0].nome + ' · ' + nf(totHa, 2) + ' ha' : campi.length + ' campi · ' + nf(totHa, 2) + ' ha'),
    fields, values: vals, saveLabel: W.edit ? (campi.length > 1 ? 'Salva tutte' : 'Salva') : W.stato === 'Pianificata' ? 'Pianifica' : 'Registra',
    validate: v => erroreFine(v) || forceOk((FORM && FORM.checks) || []),
    onChange(ch, v) {
      const p = get('prodotti', v.prodottoId);
      if (ch === null || ch === 'prodottoId') { const u = document.getElementById('u_dose'); if (u) u.textContent = (p ? p.unita : '') + '/ha'; const u2 = document.getElementById('u_quantita'); if (u2) u2.textContent = p ? p.unita : ''; }
      if (['dose', 'prodottoId', 'haTrattati'].includes(ch) && v.dose !== null) { const el = document.getElementById('f_quantita'); if (el && !(window.__wzDirty)) el.value = String(Math.round(N(v.dose) * (N(v.haTrattati) > 0 ? Math.min(N(v.haTrattati), totHa) : totHa) * 100) / 100).replace('.', ','); }
      if (ch === 'quantita') window.__wzDirty = true;
      if (['Raccolta', 'Sfalcio'].includes(W.tipo) && [null, 'data'].includes(ch)) {   // totale delle pesate dei campi scelti (1.56.0)
        const y = Number(String(v.data || '').slice(0, 4)), ids = new Set(campi.map(c => c.id));
        const t = S.carichi.filter(x => ids.has(x.campoId) && Number(String(x.data || '').slice(0, 4)) === y).reduce((s, x) => s + N(x.netto), 0) / 1000;
        const h = document.getElementById('h_raccolto'); if (h) h.textContent = t > 0 ? "Dalle pesate di quest'anno: " + nf(t, 1) + ' t' : ' ';
      }
      if (['Trattamento fitosanitario', 'Diserbo'].includes(W.tipo) && [null, 'data', 'oraInizio'].includes(ch)) meteoAuto(ch, Object.assign({}, v, { tipo: W.tipo }));   // meteo del momento (1.54.0)
      if (ch === null) listaSottotipi(W.tipo);   // 1.67.0
      etichettaAuto(ch, Object.assign({}, v, { tipo: W.tipo }), campi[0]);   // 1.68.0
      oreDaOrari(ch, v); volumeIrrAuto(ch, Object.assign({}, v, { tipo: W.tipo }));
      chiudeAuto(ch, v, W.tipo, campi[0] && campi[0].id);
      runChecks(Object.assign({}, readForm(), { tipo: W.tipo, stato: W.stato }), campi, null);
    },
    onSave: async v => {
      window.__wzDirty = false;
      const ed = W.edit; const usate = new Set();
      const gruppo = ed ? ed[0].gruppo : campi.length > 1 ? uid() : null;
      for (const c of campi) {
        const share = totHa ? campoHa(c) / totHa : 1 / campi.length;
        // attività già nel blocco per questo campo: si parte dal record vecchio per non perdere i dati fuori dal modulo
        const ex = ed && ed.find(o => o.campoId === c.id && !usate.has(o.id)); if (ex) usate.add(ex.id);
        const rec = Object.assign({}, ex || {}, v, { tipo: W.tipo, stato: W.stato, campoId: c.id }); delete rec.id;
        if (gruppo) rec.gruppo = gruppo;
        if (N(v.quantita) > 0) rec.quantita = Math.round(N(v.quantita) * share * 100) / 100;
        if (N(v.ore) > 0 && campi.length > 1) rec.ore = Math.round(N(v.ore) * share * 100) / 100;
        if (N(v.costoExtra) > 0 && campi.length > 1) rec.costoExtra = Math.round(N(v.costoExtra) * share * 100) / 100;
        if (Array.isArray(v.altriProdotti) && campi.length > 1) rec.altriProdotti = v.altriProdotti.map(r => Object.assign({}, r, { quantita: N(r.quantita) > 0 ? Math.round(N(r.quantita) * share * 100) / 100 : null }));   // 1.68.0
        if (N(v.volumeIrr) > 0 && campi.length > 1) rec.volumeIrr = Math.round(N(v.volumeIrr) * share * 10) / 10;   // 1.67.0
        // superficie trattata (1.92.0): il totale si divide; se non è cambiata ogni attività del blocco tiene la sua
        if (N(v.haTrattati) > 0 && campi.length > 1) rec.haTrattati = ex && campi.length === ed.length && Math.abs(N(v.haTrattati) - N(W.pre.haTrattati)) < 1e-6 && new Set(ed.map(o => o.campoId)).size === ed.length ? ex.haTrattati || null : Math.round(Math.min(N(v.haTrattati) * share, campoHa(c)) * 10000) / 10000;
        if (N(v.raccolto) > 0 && campi.length > 1) rec.raccolto = Math.round(N(v.raccolto) * share * 100) / 100;
        await SPEC.operazioni.save(ex ? ex.id : null, rec);
      }
      // attività del blocco non riusate (campi tolti o doppioni sullo stesso campo): si eliminano, con lo scarico di magazzino
      if (ed) for (const o of ed) if (!usate.has(o.id)) await SPEC.operazioni.remove(o);
      W.edit = null;
    },
  });
  // nella modifica di un blocco la quantità si ricalcola se cambi la dose
  window.__wzDirty = !W.edit && N(W.pre.quantita) > 0; if (!W.edit) W.pre = {};
  if (campi.length) setTimeout(() => { const f = document.getElementById('frm'); if (f) { const s = document.createElement('div'); s.className = 'wz-picked'; s.innerHTML = bar(3) + campi.map(c => `<span class="chip"><i class="dot" style="background:${cropColor(c)}"></i>${esc(c.nome)}</span>`).join('') + '<button type="button" class="linkbtn" data-wz2="campi">Cambia campi</button>'; f.prepend(s); s.querySelector('[data-wz2]').onclick = () => step2(); } }, 0);
}

// Modifica di tutto un blocco: si riparte dai dettagli con i campi del blocco e le quantità sommate
export function modificaBlocco(gruppo) {
  // solo le attività di campi che esistono ancora (quelle di un campo eliminato restano come sono)
  const ops = S.operazioni.filter(o => o.gruppo === gruppo && get('campi', o.campoId)); if (!ops.length) return;
  const o0 = ops[0]; const values = Object.assign({}, o0);
  ['id', 'campoId', 'gruppo', 'tipo', 'stato', 'controlli', 'controllato'].forEach(k => delete values[k]);
  ['quantita', 'ore', 'costoExtra', 'raccolto', 'volumeIrr'].forEach(k => { const t = ops.reduce((s, o) => s + N(o[k]), 0); values[k] = t ? Math.round(t * 100) / 100 : null; });
  // altri prodotti: quelli della prima attività, con i totali sommati riga per riga (1.68.0)
  if (Array.isArray(o0.altriProdotti)) values.altriProdotti = o0.altriProdotti.map((r, i) => { const t = ops.reduce((s, o) => s + N(((o.altriProdotti || [])[i] || {}).quantita), 0); return Object.assign({}, r, { quantita: t ? Math.round(t * 100) / 100 : null }); });
  // superficie trattata: la somma dei campi (chi non l'ha scritta vale tutto il campo)
  values.haTrattati = ops.some(o => N(o.haTrattati)) ? Math.round(ops.reduce((s, o) => s + haTrattati(o, get('campi', o.campoId)), 0) * 10000) / 10000 : null;
  startWizard({ tipo: o0.tipo, stato: o0.stato, campi: ops.map(o => o.campoId), values, blocco: ops });
}
