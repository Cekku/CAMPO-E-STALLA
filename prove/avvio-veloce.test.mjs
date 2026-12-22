// Apertura veloce: le raccolte lette per ultime devono essere proprio quelle dei Conti, e finché mancano niente automazioni
import test from 'node:test';
import assert from 'node:assert/strict';
const { UI, COLS, COLS_DOPO } = await import('../js/state.js');
const { RISERVATE } = await import('../js/conti/dati.js');
const { pronto, dubbi } = await import('../js/automazioni.js');
const { avvioVeloce, avvioGuasto, setAvvioVeloce, spegniPerGuasto, mostrabile } = await import('../js/avvio-veloce.js');

test('le raccolte lette per ultime sono quelle riservate dei Conti', () => {
  assert.deepEqual([...COLS_DOPO].sort(), [...RISERVATE].sort());
  assert.ok(COLS_DOPO.every(c => COLS.includes(c)));
});
test('spenta finché non si accende, e spenta dopo un guasto', () => {
  localStorage.removeItem('ces.avvioVeloce'); assert.equal(avvioVeloce(), false);
  setAvvioVeloce(true); assert.equal(avvioVeloce(), true);
  assert.equal(spegniPerGuasto(), true); assert.equal(avvioVeloce(), false); assert.equal(avvioGuasto(), true);
  // spazio pieno: la scrittura non riesce, ma si spegne lo stesso (altrimenti si ricaricherebbe senza fine)
  setAvvioVeloce(true); const scrivi = localStorage.setItem; localStorage.setItem = () => { throw new Error('pieno'); };
  try { assert.equal(spegniPerGuasto(), true); assert.equal(avvioVeloce(), false); } finally { localStorage.setItem = scrivi; }
});
test('con i Conti non ancora letti le automazioni non partono e i Conti non si mostrano', () => {
  const prima = { ...UI }; Object.assign(UI, { loaded: true, parziale: true, detail: null, tab: 'oggi' });
  try {
    assert.equal(pronto(), false); assert.deepEqual(dubbi(), []); assert.equal(mostrabile(), true);
    UI.tab = 'conti'; assert.equal(mostrabile(), false);
    UI.parziale = false; assert.equal(pronto(), true); assert.equal(mostrabile(), true);
  } finally { Object.assign(UI, prima); }
});
