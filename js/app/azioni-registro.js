// Azioni sulle registrazioni: schede, righe dei moduli, colture, razioni, esportazioni.
// Ogni voce: data-act del pulsante → cosa fa, con (pulsante, i suoi data-…). Con await dentro: attesa(…)
import { UI, get } from '../state.js';
import { today } from '../util.js';
import { razioneInfo, kgUnita } from '../domain.js';
import * as store from '../store.js';
import { closeSheet, toast, addLine, formDelete } from '../ui.js';
import { openEdit, openColtura } from '../forms.js';
import { startWizard } from '../wizard.js';
import { moveSheet } from '../views/stalle.js';
import { esportaTutto } from '../views/conti.js';
import { drawer } from './naviga.js';
import { exportSheet, doExport } from './esporta.js';
import { attesa } from './errori-azioni.js';

export const AZIONI_REGISTRO = {
  new: (b, d) => { if (d.form === 'operazioni') return startWizard({ campoId: d.campo, tipo: d.tipo, stato: d.stato }); const pre = {}; if (d.campo) pre.campoId = d.campo; if (d.capo) pre.capoId = d.capo; if (d.tipo) pre.tipo = d.tipo; if (d.prodotto) pre.prodottoId = d.prodotto; if (d.mezzo) pre.mezzoId = d.mezzo; return openEdit(d.form, null, pre); },
  edit: (b, d) => openEdit(d.form, d.id),
  coltura: (b, d) => openColtura(d.id, d.anno ? +d.anno : null),
  colCopia: attesa(async (b, d) => { const m = await import('../views/colture-piano.js'); return m.copiaColture(d.anno ? +d.anno : null); }),
  colModifica: attesa(async (b, d) => { const m = await import('../views/colture-piano.js'); return m.modificaColture(d.anno ? +d.anno : null); }),
  done: (b, d) => { b.disabled = true; return markDone(d.id); },
  moveCapi: (b, d) => moveSheet(d.src || ''),
  export: (b, d) => doExport(d.what),
  exportSheet: () => exportSheet(),
  razScarico: (b, d) => { b.disabled = true; return razScarico(d.id); },
  formdel: b => formDelete(b),
  lineAdd: (b, d) => addLine(d.k),
  lineDel: b => { const l = b.closest('.line'); const par = l.parentElement; if (par.children.length > 1) l.remove(); else l.querySelectorAll('input,select').forEach(x => (x.value = '')); par.dispatchEvent(new Event('input', { bubbles: true })); },
  'c-expAll': attesa(async b => { drawer(false); closeSheet(); b.disabled = true; try { await esportaTutto(UI.anno); } finally { b.disabled = false; } }),
};

async function razScarico(id) {
  const r = get('razioni', id); if (!r) return; const i = razioneInfo(r);
  for (const x of i.ing) if (x.p && x.kgTot > 0) await store.put('movimenti', null, { data: today(), prodottoId: x.p.id, tipo: 'Scarico', quantita: Math.round(x.kgTot / kgUnita(x.p) * 1000) / 1000, note: 'Razione ' + r.nome, razioneId: r.id });
  toast('Scarico della razione registrato');
}
async function markDone(id) {
  const o = get('operazioni', id); if (!o) return;
  const { SPEC } = await import('../forms.js');
  await SPEC.operazioni.save(id, Object.assign({}, o, { stato: 'Fatto', data: o.data > today() ? today() : o.data, dataFine: o.dataFine && o.dataFine > today() ? today() : o.dataFine || null }));
  toast('Attività segnata come fatta');
}
