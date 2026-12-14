// Finestre del piano colturale (1.91.0, idee da xFarm): "Copia le colture" da un anno ad altri, con l'anteprima campo per
// anno, e "Modifica più colture" cambiando solo le voci compilate. I calcoli sono in ../colture.js.
import { S, UI, get } from '../state.js';
import { esc, nf, byName, plural } from '../util.js';
import { ic } from '../icons.js';
import * as store from '../store.js';
import { openSheet, closeSheet, openForm, toast, FORM } from '../ui.js';
import { coltureNote, cropColorName, campoHa, colturaOf } from '../domain.js';
import { casella, conCopia, ristoppi, coltureDi, valoriDi, conVoci } from '../colture.js';
import { LOTTE, PERIODI, UNITA_RESA, DESTINAZIONI, USI, QUALITA_COLT } from '../particelle.js';

const campiOrd = () => [...S.campi].sort(byName);
const opz = (l, v) => l.map(([k, t]) => `<option value="${esc(k)}"${String(k) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('');
const gruppi = () => [...new Set(S.campi.map(c => (c.gruppo || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it'));
const anniCon = () => { const o = new Date().getFullYear(), s = new Set([o, o + 1]); S.campi.forEach(c => (c.colture || []).forEach(e => e && +e.anno > 1990 && s.add(+e.anno))); return [...s].sort((a, b) => b - a); };
const spunta = (id, on, nome) => `<input type="checkbox" class="cp-ck" data-cp="campo" data-id="${esc(id)}"${on ? ' checked' : ''} aria-label="Scegli ${esc(nome)}">`;
const filtri = (st, col) => `<label class="fl-sel"><span>Coltura</span><select class="inp sm" data-cp="coltura">${opz([['', 'Tutte']].concat(col.map(g => [g.coltura, `${g.coltura} (${g.ids.length})`])), st.coltura)}</select></label>
  ${gruppi().length ? `<label class="fl-sel"><span>Gruppo</span><select class="inp sm" data-cp="gruppo">${opz([['', 'Tutti']].concat(gruppi().map(g => [g, g])), st.gruppo)}</select></label>` : ''}`;

/* ---------- copia ---------- */
export function copiaColture(daAnno) {
  if (!S.campi.length) { toast('Prima aggiungi un campo.', 'err'); return; }
  const o = new Date().getFullYear();
  const st = { da: +daAnno || o, anni: new Set(), coltura: '', gruppo: '', fuori: new Set(), celle: new Map(), sost: false, sec: true };
  st.anni.add(Math.min(st.da + 1, o + 3));
  const K = (id, a) => id + '|' + a;
  const inVista = () => campiOrd().filter(c => { const e = colturaOf(c, st.da); return (!st.gruppo || (c.gruppo || '').trim() === st.gruppo) && (!st.coltura || (e ? e.coltura : '') === st.coltura); });
  const anni = () => [...st.anni].sort((a, b) => a - b);
  const libera = k => k.stato === 'nuova' || (k.stato === 'occupata' && st.sost);
  // la casella scritta a mano vince sulla proposta
  const valore = (c, a, k) => { const v = st.celle.get(K(c.id, a)); return v !== undefined ? v : k.proposta; };
  const fai = c => conCopia(c, st.da, anni().map(a => ({ anno: a, coltura: valore(c, a, casella(c, st.da, a)) })), { sostituisci: st.sost, seconda: st.sec });
  const scelti = () => inVista().filter(c => !st.fuori.has(c.id));

  const body = openSheet('Copia le colture', '', { wide: true, sub: 'Ripeti le colture di un\'annata in altri anni, cambiando quello che serve' });
  function cella(c, a, on) {
    const k = casella(c, st.da, a);
    const dentro = libera(k)
      ? `<input class="inp sm" list="cp-colt" data-cp="cella" data-id="${esc(c.id)}" data-anno="${a}" value="${esc(valore(c, a, k))}" placeholder="niente" autocomplete="off" aria-label="Coltura ${a} di ${esc(c.nome)}"${on ? '' : ' disabled'}>${k.attuale ? `<small>ora c'è ${esc(k.attuale)}</small>` : ''}`
      : `<span class="cp-gia"><i class="dot" style="background:${cropColorName(k.attuale)}"></i> ${esc(k.attuale)}</span><small>${k.stato === 'bloccata' ? 'pluriennale, resta' : 'già scritta, resta'}</small>`;
    return `<td data-cella="${a}">${dentro}<small class="cp-rist" hidden></small></td>`;
  }
  function disegna() {
    const list = inVista(), A = anni();
    const tutti = list.length && list.every(c => !st.fuori.has(c.id));
    const seconde = S.campi.some(c => { const e = colturaOf(c, st.da); return e && e.secondo && e.secondo.coltura; });
    const scelte = []; for (let a = o - 4; a <= o + 3; a++) if (a !== st.da) scelte.push(a);
    body.innerHTML = `<div class="cp-top"><label class="fl-sel"><span>Dall'annata</span><select class="inp sm" data-cp="da">${opz([...new Set([st.da, ...anniCon()])].sort((a, b) => b - a).map(a => [a, a]), st.da)}</select></label>${filtri(st, coltureDi(S.campi, st.da))}</div>
      <div class="cp-anni"><span class="flabel">Negli anni</span><div class="ck-l">${scelte.map(a => `<label class="ck"><input type="checkbox" data-cp="anno" value="${a}"${st.anni.has(a) ? ' checked' : ''}><span>${a}</span></label>`).join('')}</div></div>
      <div class="cp-opz"><label><input type="checkbox" data-cp="sost"${st.sost ? ' checked' : ''}> Sostituisci anche le colture già scritte</label>${seconde ? `<label><input type="checkbox" data-cp="sec"${st.sec ? ' checked' : ''}> Copia anche la seconda coltura</label>` : ''}</div>
      ${!list.length ? '<div class="empty slim">Nessun campo con questi filtri.</div>' : !A.length ? '<div class="empty slim">Scegli almeno un anno di arrivo.</div>' : `<div class="tablewrap cp-tab"><table class="rot-table"><thead><tr><th><label class="cp-nome"><input type="checkbox" class="cp-ck" data-cp="tutti"${tutti ? ' checked' : ''} aria-label="Scegli tutti i campi"><span>Campo</span></label></th><th>${st.da}</th>${A.map(a => `<th>${a}</th>`).join('')}</tr></thead><tbody>
      ${list.map(c => { const e = colturaOf(c, st.da), on = !st.fuori.has(c.id); return `<tr class="${on ? '' : 'cp-off'}" data-riga="${esc(c.id)}"><td><label class="cp-nome">${spunta(c.id, on, c.nome)}<span><b>${esc(c.nome)}</b><small>${nf(campoHa(c), 2)} ha</small></span></label></td>
        <td class="cp-da">${e ? `<i class="dot" style="background:${cropColorName(e.coltura)}"></i> ${esc(e.coltura)}${e.pluri ? '<small>pluriennale</small>' : ''}` : '<span class="muted">—</span>'}</td>${A.map(a => cella(c, a, on)).join('')}</tr>`; }).join('')}</tbody></table></div>`}
      <datalist id="cp-colt">${coltureNote().map(x => `<option value="${esc(x)}">`).join('')}</datalist>
      <p class="muted small">Svuota una casella per non scrivere niente in quell'anno. Se la coltura resta la stessa si copiano anche varietà, resa attesa, destinazione e uso; le date di semina no.</p>
      <div class="factions"><button type="button" class="btn primary" data-cp="salva"></button><button type="button" class="btn ghost" data-act="close">Annulla</button><span class="cp-avv small" role="status"></span></div>`;
    conta();
  }
  // numeri del pulsante e avvisi di ristoppio, senza ridisegnare le caselle (il cursore resta dov'è)
  function conta() {
    let nuove = 0, sost = 0, rist = 0; const A = anni();
    body.querySelectorAll('.cp-rist').forEach(x => { x.hidden = true; });
    scelti().forEach(c => {
      const r = fai(c); nuove += r.nuove; sost += r.sostituite; if (!(r.nuove + r.sostituite)) return;
      ristoppi(r.campo, A).forEach(({ anno, r: q }) => {
        rist++; const a = A.includes(anno) ? anno : anno - 1;
        const el = body.querySelector(`tr[data-riga="${CSS.escape(c.id)}"] td[data-cella="${a}"] .cp-rist`);
        if (el) { el.hidden = false; el.textContent = anno === a ? `ristoppio: ${q.anni === 3 ? 'terzo' : 'secondo'} anno di fila` : `ristoppio con il ${anno}`; }
      });
    });
    const b = body.querySelector('[data-cp=salva]'), n = nuove + sost;
    b.disabled = !n; b.innerHTML = ic('copy') + (n ? `Scrivi ${plural(n, 'coltura', 'colture')}` : 'Niente da copiare');
    body.querySelector('.cp-avv').textContent = [sost ? `${sost} ${sost === 1 ? 'cambia una coltura già scritta' : 'cambiano colture già scritte'}` : '', rist ? `${plural(rist, 'ristoppio', 'ristoppi')} da verificare` : ''].filter(Boolean).join(' · ');
  }
  body.oninput = e => { const x = e.target; if (x.dataset.cp !== 'cella') return; st.celle.set(K(x.dataset.id, x.dataset.anno), x.value.trim()); conta(); };
  body.onchange = e => {
    const x = e.target, k = x.dataset.cp; if (!k || k === 'cella') return;
    if (k === 'da') { st.da = +x.value; st.anni.delete(st.da); if (!st.anni.size && st.da + 1 <= o + 3) st.anni.add(st.da + 1); st.celle.clear(); st.coltura = ''; }
    else if (k === 'coltura' || k === 'gruppo') st[k] = x.value;
    else if (k === 'anno') { if (x.checked) st.anni.add(+x.value); else st.anni.delete(+x.value); }
    else if (k === 'sost' || k === 'sec') st[k] = x.checked;
    else if (k === 'campo') { if (x.checked) st.fuori.delete(x.dataset.id); else st.fuori.add(x.dataset.id); }
    else if (k === 'tutti') inVista().forEach(c => { if (x.checked) st.fuori.delete(c.id); else st.fuori.add(c.id); });
    const t = body.querySelector('.cp-tab'), dx = t ? t.scrollLeft : 0, y = body.scrollTop;
    disegna(); const t2 = body.querySelector('.cp-tab'); if (t2) t2.scrollLeft = dx; body.scrollTop = y;
  };
  body.onclick = async e => {
    const b = e.target.closest('[data-cp=salva]'); if (!b || b.disabled) return; b.disabled = true;
    let n = 0; const rows = [];
    scelti().forEach(c => { const r = fai(c); if (r.nuove + r.sostituite) { n += r.nuove + r.sostituite; rows.push({ col: 'campi', id: c.id, data: r.campo }); } });
    try { await store.bulkPut(rows); closeSheet(); toast(`${plural(n, 'coltura scritta', 'colture scritte')} su ${plural(rows.length, 'campo', 'campi')}`); }
    catch (err) { b.disabled = false; toast(err.message || 'Salvataggio non riuscito', 'err'); }
  };
  disegna();
}

/* ---------- modifica ---------- */
export function modificaColture(anno) {
  if (!S.campi.length) { toast('Prima aggiungi un campo.', 'err'); return; }
  const st = { anno: +anno || UI.anno, coltura: '', gruppo: '', fuori: new Set() };
  const body = openSheet('Modifica più colture', '', { sub: 'Prima scegli la coltura e i campi, poi cambi solo quello che ti serve' });
  const inVista = () => campiOrd().filter(c => { const e = colturaOf(c, st.anno); return e && e.coltura && (!st.coltura || e.coltura === st.coltura) && (!st.gruppo || (c.gruppo || '').trim() === st.gruppo); });
  const scelti = () => inVista().filter(c => !st.fuori.has(c.id));
  const voce = c => { const e = colturaOf(c, st.anno); return `<label class="cp-nome">${spunta(c.id, !st.fuori.has(c.id), c.nome)}<span><b>${esc(c.nome)}</b><small><i class="dot" style="background:${cropColorName(e.coltura)}"></i> ${esc([e.coltura, e.varieta, e.pluri ? 'pluriennale' : ''].filter(Boolean).join(' · '))} · ${nf(campoHa(c), 2)} ha</small></span></label>`; };
  function disegna() {
    const col = coltureDi(S.campi, st.anno); if (st.coltura && !col.some(g => g.coltura === st.coltura)) st.coltura = '';
    const list = inVista(), sc = scelti(), ha = sc.reduce((t, c) => t + campoHa(c), 0);
    body.innerHTML = `<div class="cp-top"><label class="fl-sel"><span>Annata</span><select class="inp sm" data-cp="anno">${opz([...new Set([st.anno, ...anniCon()])].sort((a, b) => b - a).map(a => [a, a]), st.anno)}</select></label>${filtri(st, col)}</div>
      ${list.length ? `<div class="cp-lista"><label class="cp-nome"><input type="checkbox" class="cp-ck" data-cp="tutti"${sc.length === list.length ? ' checked' : ''}><span><b>Tutti</b></span></label>${list.map(voce).join('')}</div>` : `<div class="empty slim">Nessuna coltura scritta nel ${st.anno}${st.gruppo ? ' in questo gruppo' : ''}.</div>`}
      <div class="factions"><button type="button" class="btn primary" data-cp="avanti"${sc.length ? '' : ' disabled'}>${sc.length ? `Avanti con ${plural(sc.length, 'campo', 'campi')} · ${nf(ha, 2)} ha` : 'Scegli almeno un campo'}</button><button type="button" class="btn ghost" data-act="close">Annulla</button></div>`;
  }
  body.onchange = e => {
    const x = e.target, k = x.dataset.cp; if (!k) return;
    if (k === 'anno') { st.anno = +x.value; st.fuori.clear(); } else if (k === 'coltura' || k === 'gruppo') st[k] = x.value;
    else if (k === 'campo') { if (x.checked) st.fuori.delete(x.dataset.id); else st.fuori.add(x.dataset.id); }
    else if (k === 'tutti') inVista().forEach(c => { if (x.checked) st.fuori.delete(c.id); else st.fuori.add(c.id); });
    const y = body.scrollTop; disegna(); body.scrollTop = y;
  };
  body.onclick = e => { const b = e.target.closest('[data-cp=avanti]'); if (b && !b.disabled) voci(scelti().map(c => c.id), st.anno); };
  disegna();
}

const TOGLI = [['', 'Non cambiare'], ['-', 'Togli quello che c\'è']];
function voci(ids, anno) {
  const campi = ids.map(id => get('campi', id)).filter(Boolean); if (!campi.length) return;
  const n = plural(campi.length, 'campo', 'campi'), ha = campi.reduce((t, c) => t + campoHa(c), 0);
  const plu = campi.filter(c => (colturaOf(c, anno) || {}).pluri).length;
  const ora = k => { const v = valoriDi(campi, anno, k); return 'Adesso: ' + (v.uguale ? v.valore || 'vuoto' : v.testo); };
  const testo = (k, l, list) => ({ k, l, list, half: 1, ph: 'Non cambiare', hint: ora(k) });
  const sel = (k, l, opts) => ({ k, l, t: 'select', half: 1, blank: false, opts: TOGLI.concat(opts.map(v => [v, v])), hint: ora(k) });
  openForm({
    title: 'Modifica ' + plural(campi.length, 'coltura', 'colture') + ' del ' + anno,
    sub: `${n} · ${nf(ha, 2)} ha · quello che lasci vuoto resta com'è; scrivi "-" per svuotare una voce${plu ? ' · le pluriennali cambiano in tutti i loro anni' : ''}`,
    fields: [
      testo('varieta', 'Varietà o ibrido'),
      ...(plu ? [] : [{ k: 'semina', l: 'Data di semina o trapianto', t: 'date', half: 1 }]),
      testo('resa', 'Resa attesa'),
      { k: 'resaUnita', l: 'Unità della resa', t: 'select', half: 1, blank: false, opts: [['', 'Non cambiare']].concat(UNITA_RESA.map(v => [v, v])), hint: ora('resaUnita') },
      sel('periodo', 'Periodo di inizio', PERIODI), sel('lotta', 'Tipo di lotta', LOTTE), sel('ogm', 'OGM', ['No', 'Sì']),
      testo('destinazione', "Destinazione d'uso", DESTINAZIONI), testo('qualita', 'Qualità', QUALITA_COLT), testo('uso', 'Uso', USI)],
    values: {},
    // la resa è una casella di testo perché accetta anche "-"
    validate: v => { const r = String(v.resa || '').trim(); return r && r !== '-' && !/^\d+([.,]\d+)?$/.test(r) ? 'La resa attesa dev\'essere un numero, per esempio 12,5.' : null; },
    saveLabel: 'Salva su ' + n,
    onSave: async v => {
      const c = {}; Object.keys(v).forEach(k => { const x = typeof v[k] === 'string' ? v[k].trim() : v[k]; if (x === null || x === '' || x === undefined) return; c[k] = x === '-' ? null : k === 'resa' ? +x.replace(',', '.') : x; });
      if (!Object.keys(c).length) throw new Error('Non hai cambiato niente: compila almeno una voce.');
      const rows = campi.map(x => { const vivo = get('campi', x.id), d = vivo && conVoci(vivo, anno, c); return d ? { col: 'campi', id: x.id, data: d } : null; }).filter(Boolean);
      await store.bulkPut(rows); if (FORM) FORM.done = 'Aggiornate ' + plural(rows.length, 'coltura', 'colture');
    },
  });
}
