// Riga di un movimento di magazzino, uguale in Movimenti, nella scheda del prodotto e in "Da fatture"
import { get } from '../state.js';
import { esc, nf, fd } from '../util.js';
import { ic } from '../icons.js';
import { segnoMov } from '../domain.js';
import { exChip } from '../ui.js';
import { docFattura } from '../magfatture.js';

export function movRow(m) {
  const p = get('prodotti', m.prodottoId); const u = esc(p ? p.unita || '' : ''); const nome = esc(p ? p.nome : 'prodotto eliminato');
  const df = docFattura(m); const na = (m.allegati || []).length;
  if (m.tipo === 'Inventario') {
    const d = segnoMov(m);
    return `<button class="row" data-act="edit" data-form="movimenti" data-id="${m.id}"><span class="r-icon">${ic('clipboard-list')}</span><span class="r-main"><b>${nome}${exChip(m)}</b><span>${fd(m.data)} · Inventario · contati ${nf(m.quantita, 2)} ${u}${m.note ? ' · ' + esc(m.note) : ''}${na ? ' · ' + na + (na === 1 ? ' allegato' : ' allegati') : ''}</span></span><span class="r-side">${d ? `<span class="num ${d > 0 ? 't-ok' : 't-bad'}">${d > 0 ? '+' : '−'}${nf(Math.abs(d), 2)} ${u}</span>` : '<span class="muted small">nessuna differenza</span>'}</span></button>`;
  }
  const src = m.opId ? 'dal quaderno' : m.evId ? 'dalla stalla' : m.razioneId ? (m.auto ? 'da razione, automatico' : 'da razione') : m.fattRiga ? 'da fattura' : '';
  const out = m.tipo === 'Scarico';
  const extra = (m.fornitore ? ' · ' + esc(m.fornitore) : '') + (m.destinazione === 'Venduto' ? ' · venduto' + (m.cliente ? ' a ' + esc(m.cliente) : '') : '') + (m.provenienza === 'Prodotto in azienda' || m.autoprodotto ? ' · prodotto in azienda' : '') + (na ? ' · ' + na + (na === 1 ? ' allegato' : ' allegati') : '');
  return `<button class="row" data-act="edit" data-form="movimenti" data-id="${m.id}"><span class="r-icon ${out ? 'out' : 'in'}">${ic(out ? 'upload' : 'download')}</span><span class="r-main"><b>${nome}${exChip(m)}</b><span>${fd(m.data)}${m.documento ? ' · ' + esc(m.documento) : ''}${df ? ' · ' + esc(df) : ''}${src ? ' · ' + src : ''}${extra}${m.note ? ' · ' + esc(m.note) : ''}</span></span><span class="r-side"><span class="num ${out ? 't-bad' : 't-ok'}">${out ? '−' : '+'}${nf(m.quantita, 2)} ${u}</span></span></button>`;
}
