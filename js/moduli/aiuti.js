// Moduli di inserimento: elenchi delle caselle a scelta e pezzi usati da più moduli
import { S } from '../state.js';
import { byName, nf, esc, fd } from '../util.js';
import { setVal, FORM } from '../ui.js';
import { campoHa, giac, capoI, nomeCapoLungo, numCapo } from '../domain.js';
import { fitoLookup, etichettaUrl, fitoMeta, fitoSearch } from '../fitodb.js';

export const oCampi = () => [...S.campi].sort(byName).map(c => [c.id, `${c.nome} · ${nf(campoHa(c), 2)} ha`]);
export const oProd = cats => () => [...S.prodotti].filter(p => !cats || cats.includes(p.categoria)).sort(byName).map(p => [p.id, `${p.nome} — ${nf(giac(p), 1)} ${p.unita || ''}`]);
export const oMezzi = () => [...S.mezzi].sort(byName).map(m => [m.id, m.nome]);

export const tipK = cat => 'tip_' + cat.replace(/\W/g, '');

// Prima i capi con il numero aziendale, in ordine di numero; poi gli altri per matricola
const nInt = c => { const n = parseInt(numCapo(c), 10); return isNaN(n) ? Infinity : n; };
export const oCapi = () => [...S.capi].filter(c => capoI(c).stato !== 'Uscita').sort((a, b) => nInt(a) - nInt(b) || (a.matricola || '').localeCompare(b.matricola || '')).map(c => [c.id, [nomeCapoLungo(c), c.matricola && numCapo(c) ? c.matricola.slice(-6) : ''].filter(Boolean).join(' · ')]);
export const isT = (...t) => v => t.includes(v.tipo);

export const oOperatori = () => S.operatori.map(o => o.nome).filter(Boolean).sort();

// Ricerca nella banca dati ministeriale dentro la scheda prodotto
export function dbBox(v) {
  const box = document.getElementById('box_dbbox'); if (!box) return;
  const hit = fitoLookup(v.nReg);
  const status = hit ? `<div class="db-hit ${hit.revocato ? 'bad' : 'ok'}"><b>${esc(hit.nome)}</b><span>reg. ${esc(hit.nReg)} · ${esc(hit.impresa || '')}${hit.scadenza ? ' · autorizzato fino al ' + fd(hit.scadenza) : ''}${hit.stato ? ' · ' + esc(hit.stato) : ''}</span>${etichettaUrl(hit) ? `<a class="btn sm ghost" href="${etichettaUrl(hit)}" target="_blank" rel="noopener">Apri l'etichetta${hit.etichetta.data ? ' del ' + fd(hit.etichetta.data) : ''}</a>` : ''}</div>` : '';
  if (!fitoMeta.n) { box.innerHTML = `<div class="db-box"><p class="muted small" style="margin:0">La banca dati del Ministero arriva da sola quando l'app è collegata a internet (oppure si carica in <b>La mia azienda → Banca dati fitofarmaci</b>): serve a compilare questa scheda e a sapere se il prodotto è ancora autorizzato.</p></div>`; return; }
  box.innerHTML = `<div class="db-box"><div class="search">${'<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'}<input class="inp" id="dbq" placeholder="Cerca nella banca dati (${fitoMeta.n} prodotti): nome, n. registrazione o sostanza" autocomplete="off"></div><div id="dbres" class="db-res"></div>${status}</div>`;
  const q = box.querySelector('#dbq'), res = box.querySelector('#dbres');
  q.oninput = () => { const r = fitoSearch(q.value, 12); res.innerHTML = r.map(x => `<button type="button" class="db-row${x.revocato ? ' rev' : ''}" data-reg="${esc(x.nReg)}"><b>${esc(x.nome)}</b><span>reg. ${esc(x.nReg)} · ${esc(x.sostanze || x.attivita || '')}${x.revocato ? ' · non autorizzato' : ''}</span></button>`).join('') || (q.value.trim().length > 1 ? '<div class="muted small">Nessun prodotto trovato.</div>' : ''); };
  res.onclick = e => { const b = e.target.closest('[data-reg]'); if (!b) return; const x = fitoLookup(b.dataset.reg); if (!x) return;
    setVal('nome', x.nome); setVal('nReg', x.nReg); if (x.sostanze) setVal('sostanze', x.sostanze); if (x.scadenza) setVal('scadenzaAut', x.scadenza); if (x.impresa) setVal('impresa', x.impresa);
    ['nome', 'nReg', 'sostanze', 'scadenzaAut', 'impresa'].forEach(k => FORM && FORM.dirty.add(k)); q.value = ''; res.innerHTML = ''; dbBox(Object.assign({}, v, { nReg: x.nReg })); };
}
