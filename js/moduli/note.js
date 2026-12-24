// Moduli di inserimento: note, con il punto preso dal GPS o scelto sulla mappa
import { today } from '../util.js';
import { setVal, toast, FORM, readForm, closeSheet } from '../ui.js';
import { ic } from '../icons.js';
import { TIPI_NOTA } from '../domain.js';
import { boxAllegati, salvaAllegati } from '../views/libretto.js';
import { oCampi } from './aiuti.js';

// Punto della nota: posizione del telefono o tocco sulla mappa (il modulo si chiude e si riapre con quello che c'era scritto)
function boxPunto() {
  const box = document.getElementById('box_punto'); if (!box) return;
  box.innerHTML = `<div class="btns"><button type="button" class="btn sm" data-pt="gps">${ic('locate-fixed')}Usa la mia posizione</button><button type="button" class="btn sm" data-pt="mappa">${ic('map-pin')}Scegli sulla mappa</button><button type="button" class="btn sm ghost" data-pt="via">${ic('x')}Togli il punto</button></div>`;
  box.onclick = async e => {
    const b = e.target.closest('[data-pt]'); if (!b) return; const k = b.dataset.pt;
    if (k === 'via') { setVal('lat', ''); setVal('lon', ''); return; }
    if (k === 'gps') {
      if (!navigator.geolocation) return toast('Questo dispositivo non dà la posizione', 'err');
      b.disabled = true; navigator.geolocation.getCurrentPosition(p => { b.disabled = false; setVal('lat', +p.coords.latitude.toFixed(6)); setVal('lon', +p.coords.longitude.toFixed(6)); toast('Posizione presa (precisione ' + Math.round(p.coords.accuracy) + ' m)'); }, () => { b.disabled = false; toast('Posizione non disponibile: controlla il permesso della posizione', 'err'); }, { enableHighAccuracy: true, timeout: 15000 });
      return;
    }
    const id = FORM.id || null, vals = Object.assign({}, readForm()), all = (FORM.allegati || []).slice();
    closeSheet();
    const tb = document.createElement('button'); tb.hidden = true; tb.dataset.act = 'nav'; tb.dataset.tab = 'mappa'; document.body.appendChild(tb); tb.click(); tb.remove();
    const MAP = await import('../map.js'); const { openEdit } = await import('../forms.js');
    const via = Date.now(); while (!MAP.mappaPronta() && Date.now() - via < 8000) await new Promise(r => setTimeout(r, 150));
    if (!MAP.mappaPronta()) return toast('La mappa non si è aperta', 'err');
    MAP.sceltaPunto((lat, lon) => {
      openEdit('note', id, id ? null : vals);
      if (!FORM) return;
      Object.entries(vals).forEach(([k2, x]) => { if (k2 !== 'lat' && k2 !== 'lon') setVal(k2, x); });
      setVal('lat', lat); setVal('lon', lon); FORM.dirty.add('lat');
      FORM.allegati = all; if (FORM.redrawAllegati) FORM.redrawAllegati();
    });
  };
}

export const SPEC_NOTE = {
  note: {
    title: 'Nota', icon: 'pencil',
    fields: () => [
      { k: 'titolo', l: 'Titolo', req: 1, ph: 'Es. Prova irrigazione pivot' },
      { k: 'tipoNota', l: 'Tipo di nota', t: 'select', opts: TIPI_NOTA, half: 1, blank: false },
      { k: 'data', l: 'Data', t: 'date', req: 1, half: 1 },
      { k: 'campoId', l: 'Campo', t: 'select', opts: oCampi, half: 1, blank: 'Nessun campo' },
      { k: 'colore', l: 'Etichetta', t: 'seg', opts: [['', 'Nessuna'], ['verde', 'Verde'], ['giallo', 'Gialla'], ['rossa', 'Rossa'], ['blu', 'Blu']] },
      { k: 'testo', l: 'Testo', t: 'textarea', ph: 'Osservazioni, misure, promemoria…' },
      { k: 's1', l: 'Punto sulla mappa', t: 'section' },
      { k: 'lat', l: 'Latitudine', t: 'number', half: 1, ph: 'Es. 46,1234' },
      { k: 'lon', l: 'Longitudine', t: 'number', half: 1, ph: 'Es. 13,2345' },
      { k: 'punto', t: 'box' },
      { k: 'allegati', l: 'Foto e file', t: 'box' }],
    defaults: () => ({ data: today(), colore: '', tipoNota: 'Nota generica' }),
    onChange(ch, v) { if (ch === null) { boxAllegati({ l: 'Foto e file', scan: false }); boxPunto(); } },
    validate: v => (v.lat === null) !== (v.lon === null) ? 'Scrivi tutte e due le coordinate del punto, o nessuna.' : v.lat !== null && (Math.abs(v.lat) > 90 || Math.abs(v.lon) > 180) ? 'Coordinate del punto non valide.' : null,
    async save(id, v) { if (v.lat === null) { delete v.lat; delete v.lon; } return salvaAllegati(id, v, 'note'); },
  },
};
