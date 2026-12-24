// Azioni della mappa: campi, selezione di più campi, catasto, PAC, satellite.
// Ogni voce: data-act del pulsante → cosa fa, con (pulsante, i suoi data-…). Con await dentro: attesa(…)
import { UI, get } from '../state.js';
import { $ } from '../util.js';
import * as store from '../store.js';
import { closeSheet, toast } from '../ui.js';
import { openColturaGruppo, openDatiGruppo } from '../forms.js';
import { startWizard } from '../wizard.js';
import * as MAP from '../map.js';
import { contiVisibili } from '../conti/visibili.js';
import { render } from './disegno.js';
import { saveUI, setTab, openDetail } from './naviga.js';
import { nonRiuscita, attesa } from './errori-azioni.js';

export const AZIONI_MAPPA = {
  mapDraw: (b, d) => MAP.startDraw(d.id || null),
  mapEdit: (b, d) => MAP.startEdit(d.id),
  campoDividi: attesa(async (b, d) => {
    const c = get('campi', d.id); if (!c) return; if (store.soloLettura()) return toast('Hai il permesso di sola lettura: non puoi dividere i campi.', 'err');
    if (!c.geom) return (await import('../views/dividi.js')).scheda(c, null, null, () => openDetail('campo', c.id));
    if (UI.tab === 'mappa') return MAP.startDividi(c.id);
    setTab('mappa'); return setTimeout(() => MAP.startDividi(d.id), 250);
  }),
  campoRiunisci: attesa(async (b, d) => { return (await import('../views/dividi.js')).chiediAnnulla(d.id, id => { if (UI.tab === 'campi') openDetail('campo', id); }); }),
  mapSaveEdit: () => MAP.saveEdit(),
  mapCancel: () => MAP.endMode(),
  mapUndo: () => MAP.undoPoint(),
  mapDeselect: () => MAP.select(null),
  // selezione di più campi sulla mappa
  mapMulti: (b, d) => MAP.startMulti(d.id ? [d.id] : null),
  mapMultiVoce: (b, d) => MAP.multiVoce(d.k),
  mapMultiVisibili: () => MAP.multiVisibili(),
  mapMultiSvuota: () => MAP.multiSvuota(),
  mapMultiAtt: () => { const ids = MAP.multiScelti(); if (ids.length) startWizard({ campi: ids }); },
  mapMultiColtura: () => { const ids = MAP.multiScelti(); if (ids.length) openColturaGruppo(ids, UI.anno); },
  mapMultiDati: () => { const ids = MAP.multiScelti(); if (ids.length) openDatiGruppo(ids); },
  mapLayers: () => MAP.layersPanel(),
  mapApply: () => MAP.applyPanel(),
  pacSalva: () => import('../pacmappa.js').then(m => m.pacSalva()).catch(err => nonRiuscita(err)),
  pacElimina: b => import('../pacmappa.js').then(m => m.pacElimina(b)).catch(err => nonRiuscita(err)),
  pacSraSalva: () => import('../pacmappa.js').then(m => m.pacSraSalva()).catch(err => nonRiuscita(err)),
  pacSraElimina: b => import('../pacmappa.js').then(m => m.pacSraElimina(b)).catch(err => nonRiuscita(err)),
  mapLegend: () => MAP.toggleLegend(),
  mapPlus: () => MAP.plusMenu(),
  mapNoteHere: () => MAP.noteHere(),
  mapLocate: () => MAP.locate(),
  mapFit: () => MAP.fitAll(),
  mapGo: b => MAP.goPlace(b),
  catClose: () => MAP.closeCat(),
  catAssign: (b, d) => MAP.assignCatasto(d.txt, d.comune),
  catSearch: () => MAP.cercaPanel(),
  catCopia: attesa(async (b, d) => { try { const t = await (await fetch('./supabase/functions/catasto/' + d.f, { cache: 'no-cache' })).text(); await navigator.clipboard.writeText(t); toast('Codice copiato: incollalo nell\'editor e premi Deploy'); } catch (e) { toast('Non riesco a copiare: apri il file ' + d.f + ' dal progetto', 'err'); } }),
  catSalva: attesa(async () => { const { salvaCfgCatasto } = await import('../catasto.js'); const u = ($('#cat_url').value || '').trim(); if (u && !/^https:\/\//.test(u)) return toast('L\'indirizzo deve iniziare con https://', 'err'); salvaCfgCatasto({ url: u }); toast('Collegamento salvato'); return render(); }),
  catProva: attesa(async b => { b.disabled = true; const C = await import('../catasto.js'); const u = ($('#cat_url').value || '').trim(); if (u !== (C.cfgCatasto().url || '')) C.salvaCfgCatasto({ url: u }); try { await C.provaCollegamento(); toast('Il collegamento al catasto funziona'); } catch (e) { toast(e.message, 'err'); } b.disabled = false; return render(); }),
  catFind: b => MAP.cercaEsegui(b),
  catNuovo: () => MAP.catNuovo(),
  catAggiungi: () => MAP.catAggiungi(),
  catVisura: () => MAP.catVisura(),
  catValuta: attesa(async () => { const p = MAP.particellaScelta(); if (!p) return; const m = await import('../views/conti-terreni.js'); await m.daParticella(p); UI.area = 'conti'; saveUI(); return setTab('conti', 'terreni'); }),
  catImposta: () => { closeSheet(); UI.tab = 'impostazioni'; UI.detail = null; render(); return setTimeout(() => { const el = document.getElementById('catastoSez'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }, 200); },
  mapNote: (b, d) => MAP.noteForField(d.id),
  ndviField: (b, d) => ndviField(d.id, b),
  campoValuta: attesa(async (b, d) => { const c = get('campi', d.id); if (!c || !contiVisibili()) return; const m = await import('../views/conti-terreni.js'); await m.daCampo(c); if (UI.tab === 'mappa') MAP.endMode(); UI.area = 'conti'; saveUI(); return setTab('conti', 'terreni'); }),
  vtMappa: () => { UI.area = 'campagna'; saveUI(); setTab('mappa'); return setTimeout(() => MAP.sceltaParticella(), 300); },   // la Mappa non si apre nell'area Conti
  ndviCampo: () => MAP.ndviCampo(),
  ndviMap: (b, d) => { setTab('mappa'); return setTimeout(() => MAP.showNdvi(d.id), 250); },
  mapFocus: (b, d) => { setTab('mappa'); return setTimeout(() => MAP.focusCampo(d.id), 250); },
};

async function ndviField(id, btn) {
  const c = get('campi', id); if (!c || !c.geom) return toast('Disegna prima il confine del campo.', 'err');
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>Leggo le immagini…';
  try { const { serieCampo } = await import('../ndvi.js'); const s = await serieCampo(c, 8); toast(s.length ? 'NDVI aggiornato: ' + s.length + ' immagini' : 'Nessuna immagine serena negli ultimi mesi'); }
  catch (e) { toast(e.message, 'err'); }
  render();
}
