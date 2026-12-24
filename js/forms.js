// Apertura dei moduli di inserimento (openEdit). Le definizioni (caselle, controlli, salvataggio) sono in js/moduli/, una per area
import { get, S } from './state.js';
import { esc, nf, N } from './util.js';
import * as store from './store.js';
import { openSheet, toast, openForm } from './ui.js';
import { campoHa } from './domain.js';
import { areaHa } from './geo.js';
import { SPEC_CAMPI } from './moduli/campi.js';
import { SPEC_OPERAZIONI } from './moduli/attivita.js';
import { SPEC_MAGAZZINO } from './moduli/magazzino.js';
import { SPEC_MEZZI } from './moduli/mezzi.js';
import { SPEC_STALLA } from './moduli/stalla.js';
import { SPEC_NOTE } from './moduli/note.js';
// chi usa questi nomi li prende ancora da qui
export { meteoAuto, MODI_RACCOLTA, PRODOTTI_RACCOLTA, BBCH, runChecks, etichettaAuto, listaSottotipi, oreFra, oreDaOrari, volumeIrrAuto, erroreFine, chiudeAuto } from './moduli/attivita.js';
export { openColtura, openColturaGruppo, openDatiGruppo } from './moduli/coltura.js';

/** Le definizioni di tutti i moduli, una per raccolta: titolo, caselle, controlli e salvataggio. */
export const SPEC = { campi: SPEC_CAMPI.campi, operazioni: SPEC_OPERAZIONI.operazioni, carichi: SPEC_OPERAZIONI.carichi, prodotti: SPEC_MAGAZZINO.prodotti, movimenti: SPEC_MAGAZZINO.movimenti, mezzi: SPEC_MEZZI.mezzi, manutenzioni: SPEC_MEZZI.manutenzioni, operatori: SPEC_MEZZI.operatori, strutture: SPEC_MEZZI.strutture, silos: SPEC_STALLA.silos, capi: SPEC_STALLA.capi, eventi: SPEC_STALLA.eventi, latte: SPEC_STALLA.latte, note: SPEC_NOTE.note, suolo: SPEC_CAMPI.suolo, razioni: SPEC_STALLA.razioni };

function sceltaBlocco(rec, blocco) {
  const c0 = get('campi', rec.campoId); const ha = blocco.reduce((t, o) => t + campoHa(get('campi', o.campoId) || {}), 0);
  const nomi = blocco.map(o => (get('campi', o.campoId) || {}).nome || 'campo eliminato');
  const b = openSheet('Attività su più campi', `<p>Questa ${esc((rec.tipo || 'attività').toLowerCase())} fa parte di un <b>blocco di ${blocco.length} attività</b> registrate insieme (${nf(ha, 2)} ha):</p>
  <p class="muted small">${nomi.map(esc).join(' · ')}</p><p>Vuoi modificarle tutte?</p>
  <div class="btns"><button class="btn primary" data-bl="tutte">Modifica tutte e ${blocco.length}</button><button class="btn ghost" data-bl="una">Solo questa (${esc(c0 ? c0.nome : 'campo eliminato')})</button></div>`);
  b.onclick = e => { const x = e.target.closest('[data-bl]'); if (!x) return;
    if (x.dataset.bl === 'una') openEdit('operazioni', rec.id, null, true);
    else import('./wizard.js').then(m => m.modificaBlocco(rec.gruppo)); };
}
export function openEdit(c, id, pre, soloQuesta) {
  const spec = SPEC[c]; const rec = id ? get(c, id) : null;
  if (id && !rec) { toast('Registrazione non trovata', 'err'); return; }
  // attività registrata su più campi insieme (stesso `gruppo`): chiede se modificare tutto il blocco
  if (c === 'operazioni' && rec && rec.gruppo && !soloQuesta) { const blocco = S.operazioni.filter(o => o.gruppo === rec.gruppo); if (blocco.length > 1) return sceltaBlocco(rec, blocco); }
  const need = { operazioni: ['campi', 'Prima aggiungi un appezzamento.'], suolo: ['campi', 'Prima aggiungi un appezzamento.'], eventi: ['capi', 'Prima aggiungi un capo.'], manutenzioni: ['mezzi', 'Prima aggiungi un mezzo.'], movimenti: ['prodotti', 'Prima aggiungi un prodotto in magazzino.'] }[c];
  if (need && !S[need[0]].length) { toast(need[1], 'err'); return; }
  if (c === 'razioni' && !S.prodotti.some(p => ['Mangime', 'Integratore', 'Foraggio', 'Altro'].includes(p.categoria))) { toast('Prima inserisci in magazzino mangimi e foraggi in kg.', 'err'); return; }
  const values = rec ? Object.assign({}, rec) : Object.assign({}, spec.defaults ? spec.defaults() : {}, pre || {});
  if (c === 'campi' && values.geom && !N(values.superficie)) values.superficie = Math.round(areaHa(values.geom) * 10000) / 10000;
  if (spec.prepara) spec.prepara(values);
  const fields = spec.fields();
  const fk = new Set(fields.map(f => f.k));
  openForm({
    title: rec ? 'Modifica ' + spec.title.toLowerCase() : spec.title, fields, values, id,
    validate: spec.validate, onChange: spec.onChange,
    onSave: async v => {
      const full = {}; for (const k in values) if (!fk.has(k) && k !== 'id') full[k] = values[k];
      Object.assign(full, v);
      if (spec.save) await spec.save(id || null, full); else await store.put(c, id || null, full);
    },
    onDelete: rec ? async () => {
      const why = spec.canDel && spec.canDel(rec); if (why) { toast(why, 'err'); return false; }
      if (spec.remove) await spec.remove(rec); else await store.remove(c, id);
      document.dispatchEvent(new CustomEvent('ces:deleted', { detail: { c, id } }));
      return true;
    } : null,
  });
}
