// Moduli di inserimento: prodotti e movimenti del magazzino
import { get, S } from '../state.js';
import { okD, today, N, nf } from '../util.js';
import * as store from '../store.js';
import { FORM, setHint, setVal, setUnit, toast } from '../ui.js';
import { giacAl, CATEGORIE, UNITA, TIPOLOGIE, COLTURE, TIPI_MOV } from '../domain.js';
import { FITO } from '../checks.js';
import { boxAllegati, salvaAllegati } from '../views/libretto.js';
import { tipK, dbBox, oProd, isT, oMezzi } from './aiuti.js';

// il record com'era all'apertura del modulo (readForm dà solo i campi del modulo)
const recF = () => (FORM && FORM.values) || {};

// Inventario: sotto la quantità contata dice quanto calcola l'app quel giorno e di quanto cambia la giacenza
function hintInventario(v) {
  const p = get('prodotti', v.prodottoId);
  if (v.tipo !== 'Inventario' || !p) return setHint('quantita', '');
  const altri = S.movimenti.filter(m => m.id !== (FORM && FORM.id));
  const calc = giacAl(p, okD(v.data) ? v.data : today(), altri), u = p.unita || '';
  const q = String(v.quantita ?? '').trim() === '' ? null : N(v.quantita), d = q === null ? null : q - calc;
  setHint('quantita', `Quantità contata. L'app calcola ${nf(calc, 2)} ${u} a fine giornata` + (d === null ? '' : Math.abs(d) < 1e-9 ? ': nessuna differenza' : `: differenza ${d > 0 ? '+' : '−'}${nf(Math.abs(d), 2)} ${u}`));
}

export const SPEC_MAGAZZINO = {
  prodotti: {
    title: 'Prodotto', icon: 'package',
    fields: () => [
      { k: 'nome', l: 'Nome commerciale', req: 1 },
      { k: 'categoria', l: 'Categoria', t: 'select', opts: CATEGORIE, req: 1, half: 1, blank: 'Scegli' },
      { k: 'unita', l: 'Unità di misura', t: 'select', opts: UNITA, req: 1, half: 1, blank: false },
      // un menu per categoria (le voci cambiano): il valore scelto va in `tipologia` al salvataggio
      ...Object.entries(TIPOLOGIE).map(([cat, opts]) => ({ k: tipK(cat), l: 'Tipologia', t: 'select', opts, half: 1, blank: 'Non indicata', show: v => v.categoria === cat })),
      { k: 'prezzo', l: 'Prezzo per unità', t: 'number', half: 1, unit: '€' },
      { k: 'giacenzaIniziale', l: 'Giacenza iniziale', t: 'number', half: 1, hint: 'Quantità presente quando inizi a usare l\'app', show: v => v.categoria !== 'Effluente' },
      { k: 'scortaMin', l: 'Scorta minima', t: 'number', half: 1, show: v => v.categoria !== 'Effluente' },
      { k: 'scadenza', l: 'Scadenza', t: 'date', half: 1 },
      { k: 'nReg', l: 'N. registrazione', half: 1, show: v => ['Fitofarmaco', 'Diserbante', 'Farmaco veterinario'].includes(v.categoria) },
      { k: 'carenza', l: 'Tempo di carenza', t: 'number', half: 1, unit: 'giorni', show: v => ['Fitofarmaco', 'Diserbante'].includes(v.categoria), hint: 'Valore generale: se in etichetta cambia per coltura, indicalo negli impieghi' },
      { k: 'titN', l: 'Azoto (N)', t: 'number', half: 1, unit: '%', show: v => v.categoria === 'Concime', hint: 'Titolo in etichetta, es. urea 46 - 0 - 0' },
      { k: 'titP', l: 'Fosforo (P₂O₅)', t: 'number', half: 1, unit: '%', show: v => v.categoria === 'Concime' },
      { k: 'titK', l: 'Potassio (K₂O)', t: 'number', half: 1, unit: '%', show: v => v.categoria === 'Concime' },
      { k: 'titMg', l: 'Magnesio (MgO)', t: 'number', half: 1, unit: '%', show: v => v.categoria === 'Concime' },
      { k: 'titS', l: 'Zolfo (SO₃)', t: 'number', half: 1, unit: '%', show: v => v.categoria === 'Concime' },
      { k: 'classeFao', l: 'Classe FAO', t: 'number', half: 1, show: v => v.categoria === 'Seme', ph: 'Es. 600', hint: 'Per mais e sorgo: più è alta, più è lungo il ciclo' },
      { k: 'giorniCiclo', l: 'Durata del ciclo', t: 'number', half: 1, unit: 'giorni', show: v => v.categoria === 'Seme', hint: 'Giorni dalla semina alla raccolta' },
      { k: 'kgN', l: 'Azoto (N)', t: 'number', half: 1, unit: 'kg per unità', show: v => v.categoria === 'Effluente', hint: 'Kg per m³ o per t: meglio dall\'analisi (liquame bovino circa 3-4 kg/m³, letame circa 5 kg/t)' },
      { k: 'kgP', l: 'Fosforo (P₂O₅)', t: 'number', half: 1, unit: 'kg per unità', show: v => v.categoria === 'Effluente' },
      { k: 'kgK', l: 'Potassio (K₂O)', t: 'number', half: 1, unit: 'kg per unità', show: v => v.categoria === 'Effluente' },
      { k: 'effN', l: 'Azoto efficiente', t: 'number', half: 1, unit: '%', show: v => v.categoria === 'Effluente', hint: 'Parte dell\'azoto che va alla coltura; se vuoto si usa 50%' },
      { k: 'dbbox', t: 'box', show: v => FITO.includes(v.categoria) },
      { k: 'sostanze', l: 'Sostanze attive', show: v => FITO.includes(v.categoria), ph: 'Es. glifosate 360 g/l' },
      { k: 'scadenzaAut', l: 'Autorizzazione valida fino al', t: 'date', half: 1, show: v => FITO.includes(v.categoria) },
      { k: 'impresa', l: 'Titolare della registrazione', half: 1, show: v => FITO.includes(v.categoria) },
      { k: 's2', l: 'Impieghi autorizzati (dall\'etichetta)', t: 'section', show: v => FITO.includes(v.categoria) },
      { k: 'impieghi', l: 'Una riga per coltura (o per coltura e avversità, se la dose cambia): i trattamenti vengono controllati su questi limiti', t: 'rows', show: v => FITO.includes(v.categoria), addLabel: 'Aggiungi coltura',
        cols: [{ k: 'coltura', l: 'Coltura', list: [...COLTURE.filter(c => c !== 'Riposo'), 'Cereali autunno-vernini', 'Mais', 'Frumento', 'Prati e pascoli'], ph: 'Coltura', w: 'minmax(110px,2fr)' }, { k: 'avversita', l: 'Avversità', ph: 'Tutte', w: 'minmax(100px,1.6fr)' }, { k: 'doseMin', l: 'Dose min', unit: '/ha', t: 'number', ph: '—' }, { k: 'doseMax', l: 'Dose max', unit: '/ha', t: 'number', ph: '—' }, { k: 'carenza', l: 'Carenza', unit: 'gg', t: 'number', ph: '—' }, { k: 'maxInterventi', l: 'Interventi', unit: 'max/anno', t: 'number', ph: '—' }, { k: 'intervallo', l: 'Intervallo', unit: 'gg', t: 'number', ph: '—' }] },
      { k: 'sospLatte', l: 'Sospensione latte', t: 'number', half: 1, unit: 'giorni', show: v => v.categoria === 'Farmaco veterinario' },
      { k: 'sospCarne', l: 'Sospensione carne', t: 'number', half: 1, unit: 'giorni', show: v => v.categoria === 'Farmaco veterinario' },
      { k: 'fornitore', l: 'Fornitore', half: 1 },
      { k: 'note', l: 'Note', t: 'textarea' }],
    defaults: () => ({ unita: 'kg' }),
    onChange(ch, v) {
      if (ch === null && FORM && FORM.values && FORM.values.tipologia && TIPOLOGIE[v.categoria]) setVal(tipK(v.categoria), FORM.values.tipologia);
      if (ch === null || ch === 'categoria' || ch === 'nReg') dbBox(v);
    },
    async save(id, v) {
      const sc = TIPOLOGIE[v.categoria] ? v[tipK(v.categoria)] : null; Object.keys(TIPOLOGIE).forEach(c => delete v[tipK(c)]);
      if (sc) v.tipologia = sc; else delete v.tipologia;
      return store.put('prodotti', id, v);
    },
    canDel: p => S.movimenti.some(m => m.prodottoId === p.id) || S.operazioni.some(o => o.prodottoId === p.id) ? 'Il prodotto ha movimenti registrati e non si può eliminare.' : null,
  },
  movimenti: {
    title: 'Movimento di magazzino', icon: 'warehouse',
    fields: () => [
      { k: 'tipo', l: 'Tipo', t: 'seg', opts: TIPI_MOV, req: 1 },
      { k: 'prodottoId', l: 'Prodotto', t: 'select', opts: oProd(), req: 1, blank: 'Scegli' },
      { k: 'data', l: 'Data', t: 'date', req: 1, half: 1 },
      { k: 'quantita', l: 'Quantità', t: 'number', req: 1, half: 1, hint: ' ' },
      { k: 'provenienza', l: 'Provenienza', t: 'seg', opts: ['Comprato', 'Prodotto in azienda'], show: isT('Carico'), hint: 'Per i silos: quanto del contenuto è prodotto in azienda e quanto comprato' },
      { k: 'destinazione', l: 'Dove va', t: 'seg', opts: [['', 'Usato in azienda'], ['Venduto', 'Venduto']], show: v => v.tipo === 'Scarico' && !['reso', 'opId', 'evId', 'razioneId'].some(k => recF()[k]) },
      { k: 'prezzo', l: 'Prezzo unitario', t: 'number', half: 1, unit: '€', show: v => v.tipo === 'Carico' || (v.tipo === 'Scarico' && v.destinazione === 'Venduto'), hint: 'Nei carichi aggiorna il prezzo del prodotto' },
      { k: 'fornitore', l: 'Fornitore', half: 1, show: v => v.tipo === 'Carico' && v.provenienza !== 'Prodotto in azienda' && !(recF().autoprodotto && v.provenienza !== 'Comprato') && !recF().fattRiga, list: [...new Set([...S.prodotti.map(p => p.fornitore), ...S.movimenti.map(m => m.fornitore)].filter(Boolean))].sort() },
      { k: 'cliente', l: 'Venduto a', half: 1, show: v => v.tipo === 'Scarico' && v.destinazione === 'Venduto' },
      { k: 'documento', l: 'DDT o fattura', half: 1, show: v => v.tipo === 'Carico' || (v.tipo === 'Scarico' && v.destinazione === 'Venduto') },
      { k: 'allegati', l: 'Bolla e foto', t: 'box', show: v => v.tipo !== 'Inventario' },
      { k: 'mezzoId', l: 'Messo nel mezzo', t: 'select', opts: oMezzi, blank: 'Nessuno', show: v => v.tipo === 'Scarico' && (get('prodotti', v.prodottoId) || {}).categoria === 'Gasolio', hint: "Rifornimento dalla cisterna, fatto a pieno: serve a imparare quanto consuma il mezzo" },
      { k: 'note', l: 'Note', t: 'textarea' }],
    defaults: () => ({ data: today(), tipo: 'Carico' }),
    onChange(ch, v) {
      if (ch === null || ch === 'prodottoId') { const p = get('prodotti', v.prodottoId); setUnit('quantita', p ? p.unita : ''); }
      // le pesate del raccolto segnano `autoprodotto`: nel modulo compaiono come "Prodotto in azienda"
      // un movimento fatto da un'attività, una razione, la stalla, una pesata o una fattura non cambia tipo (si rifarebbe da solo)
      if (ch === 'tipo' && FORM.id && recF().tipo && v.tipo !== recF().tipo && ['opId', 'evId', 'razioneId', 'caricoId', 'fattRiga'].some(k => recF()[k])) { setVal('tipo', recF().tipo); toast("Questo movimento è registrato dall'app: il tipo non si cambia qui."); return; }
      if (ch === null) { if (recF().autoprodotto && !recF().provenienza) setVal('provenienza', 'Prodotto in azienda'); boxAllegati({ l: 'Bolla e foto', scan: false }); }
      if ([null, 'tipo', 'prodottoId', 'data', 'quantita'].includes(ch)) hintInventario(v);
    },
    validate: v => v.tipo === 'Inventario' ? (String(v.quantita ?? '').trim() === '' || N(v.quantita) < 0 ? 'Scrivi la quantità contata (anche 0).' : null) : null,
    async save(id, v) {
      const old = id ? get('movimenti', id) : null;
      if (v.tipo === 'Inventario') { v.creato = (old && old.tipo === 'Inventario' && old.creato) || new Date().toISOString(); v.quantita = N(v.quantita); ['prezzo', 'documento', 'provenienza', 'fornitore', 'destinazione', 'cliente'].forEach(k => delete v[k]); }
      else if (v.tipo === 'Carico') { ['destinazione', 'cliente', 'creato'].forEach(k => delete v[k]); }
      else { ['provenienza', 'fornitore', 'creato'].forEach(k => delete v[k]); if (v.destinazione !== 'Venduto') ['cliente', 'destinazione'].forEach(k => delete v[k]); }
      // una pesata (autoprodotto) segnata a mano come comprata: vale la scelta del modulo
      if (v.autoprodotto && v.provenienza === 'Comprato') v.autoprodotto = false;
      const nid = await salvaAllegati(id, v, 'movimenti');
      if (v.tipo === 'Carico' && N(v.prezzo) > 0) { const p = get('prodotti', v.prodottoId); if (p && N(p.prezzo) !== N(v.prezzo)) await store.put('prodotti', p.id, Object.assign({}, p, { prezzo: N(v.prezzo) })); }
      return nid;
    },
    canDel: m => m.caricoId ? 'Questo carico viene da una pesata: modificalo da Pesate del raccolto.' : m.opId || m.evId ? 'Questo scarico viene da una registrazione: modificala dal quaderno o dalla stalla.' : null,
  },
};
