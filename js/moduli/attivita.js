// Moduli di inserimento: attività in campo e pesate del raccolto, con meteo, orari, etichetta e controlli automatici
import { get, S } from '../state.js';
import { okD, today, esc, N, nf, yearOf, byName } from '../util.js';
import * as store from '../store.js';
import { FORM, setVal, setHint, setUnit, readForm } from '../ui.js';
import { prodottiOp, colturaAlla, TIPI_OP, OP_PROD, kgUnita } from '../domain.js';
import { meteoAlMomento } from '../meteo.js';
import { isFitoOp, FITO, controlliOp, checksHTML, avversitaAmmesse, impiegoPer, forceOk } from '../checks.js';
import { haTrattati } from '../registro.js';
import { sottotipiDi, PROFONDITA, METODI_CONCIMAZIONE, METODI_IRRIGAZIONE, CIELO, MODI_FITO, LIVELLI_INFESTAZIONE, MOTIVI_INTERVENTO, RESIDUI } from '../elenchi.js';
import { oCampi, isT, oProd, oMezzi, oOperatori } from './aiuti.js';

// Meteo del trattamento: compila da solo temperatura, umidità, vento e pioggia se non li ha toccati l'utente
const CAMPI_METEO = ['temp', 'umidita', 'ventoKmh', 'pioggia24'];
let meteoSeq = 0;   // conta le richieste: vale solo la risposta dell'ultima
export async function meteoAuto(ch, v) {
  const f = FORM; if (!f || !okD(v.data)) return;
  const toccati = () => CAMPI_METEO.some(k => f.dirty.has(k));
  if (toccati()) return;
  if ((ch === null || ch === 'tipo') && CAMPI_METEO.some(k => v[k] !== null && v[k] !== undefined && v[k] !== '')) return;
  let m = null, errore = false; const mia = ++meteoSeq;
  try { m = await meteoAlMomento(v.data, v.oraInizio); } catch (e) { errore = true; }
  if (mia !== meteoSeq || FORM !== f || toccati()) return;
  if (errore) { if (ch !== null) CAMPI_METEO.forEach(k => setVal(k, '')); setHint('temp', 'Meteo non disponibile senza internet: scrivilo tu'); return; }
  if (!m) { if (ch !== null) CAMPI_METEO.forEach(k => setVal(k, '')); setHint('temp', 'Meteo non trovato per quel giorno: scrivilo tu'); return; }
  setVal('temp', m.temp); setVal('umidita', m.umidita); setVal('ventoKmh', m.ventoKmh); setVal('pioggia24', m.pioggia24);
  setHint('temp', 'Meteo preso da Open-Meteo per le ' + (m.ora || '10:00') + (m.fonte === 'archivio' ? ' (archivio storico)' : '') + ': controllalo');
}

// Raccolta (1.50.0): come è stata fatta e cosa si è ottenuto (si può scrivere anche altro)
export const MODI_RACCOLTA = ['Trebbiatura', 'Trinciatura', 'Sfalcio', 'Pressatura', 'Altro'];
export const PRODOTTI_RACCOLTA = ['Granella', 'Pastone di granella', 'Pastone integrale (spiga)', 'Insilato', 'Fieno', 'Fieno-silo (fasciato)', 'Erba verde', 'Paglia', 'Stocchi', 'Altro'];
export const BBCH = ['00 Seme secco', '09 Emergenza', '10-19 Sviluppo fogliare', '21-29 Accestimento', '30-39 Levata / allungamento', '41-49 Botticella', '51-59 Spigatura / pennacchio', '61-69 Fioritura', '71-79 Sviluppo frutti / granella', '81-89 Maturazione', '91-99 Senescenza', 'Pre-semina', 'Pre-emergenza', 'Post-raccolta'];
// Riquadro dei controlli, condiviso tra modulo singolo e registrazione guidata
export function runChecks(v, campi, opId) {
  const box = document.getElementById('box_controlli'); if (!box) return [];
  const list = isFitoOp(v.tipo) || prodottiOp(v).some(r => FITO.includes((get('prodotti', r.prodottoId) || {}).categoria)) ? controlliOp(v, campi, opId) : [];
  const was = document.getElementById('chkForce'); const keep = was && was.checked;
  box.innerHTML = checksHTML(list); box.hidden = !list.length;
  const now = document.getElementById('chkForce'); if (now && keep) now.checked = true;
  if (FORM) FORM.checks = list;
  return list;
}

// Etichetta sulla coltura del campo (1.68.0): avversità ammesse nell'elenco, dose e carenza nel suggerimento,
// e nell'elenco dei prodotti i fitofarmaci non autorizzati su quella coltura sono segnati
export function etichettaAuto(ch, v, campo) {
  if (![null, 'tipo', 'prodottoId', 'campoId', 'data', 'avversita'].includes(ch) || !isFitoOp(v.tipo)) return;
  const col = campo ? (colturaAlla(campo, okD(v.data) ? v.data : today()) || {}).coltura || '' : '';
  const p = get('prodotti', v.prodottoId);
  const dl = document.getElementById('dl_avversita');
  if (dl && ch !== 'avversita') dl.innerHTML = (p && col ? avversitaAmmesse(p, col) : []).map(x => `<option value="${esc(x)}">`).join('');
  const imp = p && col ? impiegoPer(p, col, v.avversita) : null;
  const amm = p && col ? avversitaAmmesse(p, col) : [];
  setHint('avversita', imp ? 'In etichetta su ' + col + (amm.length ? ': ' + amm.join(', ') : '') + (N(imp.doseMax) > 0 ? ' · dose fino a ' + nf(imp.doseMax, 3) + ' ' + (p.unita || '') + '/ha' : '') + (N(imp.carenza) ? ' · carenza ' + imp.carenza + ' giorni' : '') : '');
  const sel = document.getElementById('f_prodottoId');
  if (sel && ['null', 'tipo', 'campoId', 'data'].includes(String(ch))) for (const o of sel.options) {
    if (!o.value) continue; if (o.dataset.t === undefined) o.dataset.t = o.textContent;
    const q = get('prodotti', o.value); const no = col && q && FITO.includes(q.categoria) && Array.isArray(q.impieghi) && q.impieghi.length && !impiegoPer(q, col);
    o.textContent = o.dataset.t + (no ? ' · non autorizzato su ' + col : '');
  }
}
// Sottotipo (1.67.0): l'elenco cambia con il tipo di attività
export function listaSottotipi(tipo) {
  const dl = document.getElementById('dl_sottotipo'); if (!dl) return;
  dl.innerHTML = sottotipiDi(tipo).map(x => `<option value="${esc(x)}">`).join('');
}
// Minuti fra due orari dello stesso giorno (null se mancano o la fine non è dopo)
const minuti = t => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
export const oreFra = (a, b) => { const x = minuti(a), y = minuti(b); return x !== null && y !== null && y > x ? Math.round((y - x) / 60 * 100) / 100 : null; };
// Ore di lavoro dagli orari, se non le ha scritte l'utente (solo lavori di un giorno)
// Una sola attività di un blocco (ore e acqua sono la sua parte): niente calcolo automatico
const inBlocco = () => { const r = FORM && FORM.id && get('operazioni', FORM.id); return !!(r && r.gruppo && S.operazioni.some(x => x.gruppo === r.gruppo && x.id !== r.id)); };
export function oreDaOrari(ch, v) {
  if (!['oraInizio', 'oraFine'].includes(ch) || !FORM || FORM.dirty.has('ore') || okD(v.dataFine) || inBlocco()) return;
  const h = oreFra(v.oraInizio, v.oraFine); if (h !== null) setVal('ore', h);
}
// Irrigazione: acqua = portata × durata (durata dagli orari se manca)
export function volumeIrrAuto(ch, v) {
  if (!['portata', 'durataIrr', 'oraInizio', 'oraFine', 'tipo'].includes(ch) || !FORM || FORM.dirty.has('volumeIrr') || v.tipo !== 'Irrigazione' || inBlocco()) return;
  const d = N(v.durataIrr) > 0 ? N(v.durataIrr) : okD(v.dataFine) ? null : oreFra(v.oraInizio, v.oraFine);
  if (N(v.portata) > 0 && d) setVal('volumeIrr', Math.round(N(v.portata) * d * 10) / 10);
}
// "Fino al" prima del primo giorno: errore (vuoto o uguale = lavoro di un giorno)
export const erroreFine = v => okD(v.dataFine) && okD(v.data) && v.dataFine < v.data ? '"Fino al" non può essere prima del primo giorno.' : null;

export const SPEC_OPERAZIONI = {
  operazioni: {
    title: 'Operazione in campo', icon: 'notebook-pen',
    fields: () => [
      { k: 'stato', l: 'Stato', t: 'seg', opts: [['Fatto', 'Fatta'], ['Pianificata', 'Da fare']] },
      { k: 'tipo', l: 'Operazione', t: 'select', opts: TIPI_OP, req: 1, blank: 'Scegli' },
      { k: 'sottotipo', l: 'Lavoro', list: [], show: v => !!v.tipo, ph: "Scegli dall'elenco o scrivi il tuo", hint: 'Facoltativo: es. aratura, ranghinatura, post-emergenza' },
      { k: 'data', l: 'Data (o primo giorno)', t: 'date', req: 1, half: 1 },
      { k: 'dataFine', l: 'Fino al', t: 'date', half: 1, hint: 'Solo se il lavoro dura più giorni' },
      { k: 'oraInizio', l: 'Ora di inizio', t: 'time', half: 1 },
      { k: 'oraFine', l: 'Ora di fine', t: 'time', half: 1 },
      { k: 'campoId', l: 'Appezzamento', t: 'select', opts: oCampi, req: 1, blank: 'Scegli il campo' },
      { k: 'haTrattati', l: 'Superficie trattata', t: 'number', half: 1, unit: 'ha', show: isT('Trattamento fitosanitario', 'Diserbo'), hint: 'Solo se hai trattato una parte del campo: vuoto = tutto il campo' },
      { k: 'prodottoId', l: 'Prodotto dal magazzino', t: 'select', opts: oProd(['Fitofarmaco', 'Diserbante', 'Concime', 'Effluente', 'Seme', 'Altro', 'Gasolio']), show: isT(...OP_PROD), blank: 'Nessun prodotto' },
      { k: 'dose', l: 'Dose', t: 'number', half: 1, unit: '/ha', show: v => !!v.prodottoId },
      { k: 'quantita', l: 'Quantità totale', t: 'number', half: 1, show: v => !!v.prodottoId, hint: 'Dose × ettari, si scarica dal magazzino' },
      { k: 'altriProdotti', l: 'Altri prodotti nella stessa passata (miscela in botte, seme e concime…)', t: 'rows', stack: 1, addLabel: 'Aggiungi prodotto', show: v => !!v.prodottoId && OP_PROD.includes(v.tipo), hint: "Totale vuoto = dose × ettari. Ogni prodotto si scarica dal magazzino e passa dai controlli dell'etichetta.",
        cols: [{ k: 'prodottoId', l: 'Prodotto', t: 'select', opts: oProd(['Fitofarmaco', 'Diserbante', 'Concime', 'Effluente', 'Seme', 'Altro']), ph: 'Scegli', w: '1.6fr' }, { k: 'dose', l: 'Dose', unit: '/ha', t: 'number', ph: 'Dose', w: '70px' }, { k: 'quantita', l: 'Totale', t: 'number', ph: 'Totale', w: '76px' }, { k: 'avversita', l: 'Avversità', ph: 'Come sopra', w: '1fr' }] },
      { k: 'profondita', l: 'Profondità di lavoro', t: 'seg', opts: PROFONDITA, show: v => v.tipo === 'Lavorazione terreno' && /arat|ripunt|vang|disca/i.test(v.sottotipo || '') },
      { k: 'trasemina', l: 'È una trasemina?', t: 'seg', opts: ['Sì', 'No'], half: 1, show: isT('Semina') },
      { k: 'concFondo', l: 'Concimazione di fondo?', t: 'seg', opts: ['Sì', 'No'], half: 1, show: isT('Concimazione') },
      { k: 'metodoConc', l: 'Metodo di distribuzione', t: 'select', opts: METODI_CONCIMAZIONE, blank: 'Scegli', show: isT('Concimazione') },
      { k: 'antibrina', l: 'Irrigazione antibrina?', t: 'seg', opts: ['Sì', 'No'], half: 1, show: isT('Irrigazione') },
      { k: 'metodoIrr', l: 'Metodo di irrigazione', t: 'select', opts: METODI_IRRIGAZIONE, blank: 'Scegli', half: 1, show: isT('Irrigazione') },
      { k: 'portata', l: 'Portata', t: 'number', half: 1, unit: 'm³/h', show: isT('Irrigazione') },
      { k: 'durataIrr', l: 'Durata', t: 'number', half: 1, unit: 'h', show: isT('Irrigazione'), hint: 'Vuoto = dalle ore di inizio e fine (lavori di un giorno)' },
      { k: 'volumeIrr', l: 'Acqua distribuita', t: 'number', half: 1, unit: 'm³', show: isT('Irrigazione'), hint: 'Portata × durata, si calcola da solo' },
      { k: 'avversita', l: 'Avversità o motivo', list: [], hint: ' ', show: isT('Trattamento fitosanitario', 'Diserbo'), ph: 'Es. piralide, infestanti dicotiledoni' },
      { k: 'bbch', l: 'Stadio BBCH', half: 1, list: BBCH, show: isT('Trattamento fitosanitario', 'Diserbo', 'Concimazione'), ph: 'Es. 32' },
      { k: 'fase', l: 'Fase fenologica', half: 1, show: isT('Trattamento fitosanitario', 'Diserbo', 'Concimazione'), ph: 'Es. 6 foglie' },
      { k: 'volumeAcqua', l: 'Volume d\'acqua', t: 'number', half: 1, unit: 'l/ha', show: isT('Trattamento fitosanitario', 'Diserbo') },
      { k: 'vento', l: 'Vento', t: 'seg', opts: ['Assente', 'Debole', 'Moderato', 'Forte'], show: isT('Trattamento fitosanitario', 'Diserbo') },
      { k: 'cielo', l: 'Stato del cielo', t: 'select', opts: CIELO, blank: 'Scegli', half: 1, show: isT('Trattamento fitosanitario', 'Diserbo') },
      { k: 'temp', l: 'Temperatura', t: 'number', half: 1, unit: '°C', hint: "Si compila da solo dal meteo del giorno e dell'ora di inizio", show: isT('Trattamento fitosanitario', 'Diserbo') },
      { k: 'umidita', l: 'Umidità', t: 'number', half: 1, unit: '%', show: isT('Trattamento fitosanitario', 'Diserbo') },
      { k: 'ventoKmh', l: 'Velocità del vento', t: 'number', half: 1, unit: 'km/h', show: isT('Trattamento fitosanitario', 'Diserbo') },
      { k: 'pioggia24', l: 'Pioggia nelle 24 ore prima', t: 'number', half: 1, unit: 'mm', show: isT('Trattamento fitosanitario', 'Diserbo') },
      { k: 'modoApplicazione', l: 'Modo di distribuzione', t: 'select', opts: MODI_FITO, blank: 'Scegli', half: 1, show: isT('Trattamento fitosanitario', 'Diserbo') },
      { k: 'livelloInfestazione', l: 'Livello di infestazione', t: 'select', opts: LIVELLI_INFESTAZIONE, blank: 'Scegli', half: 1, show: isT('Trattamento fitosanitario', 'Diserbo') },
      { k: 'sogliaSuperata', l: 'Soglia di intervento superata', t: 'seg', opts: ['Sì', 'No'], show: isT('Trattamento fitosanitario', 'Diserbo') },
      { k: 'motivoInt', l: 'Perché intervieni', t: 'select', opts: MOTIVI_INTERVENTO, blank: 'Scegli', show: isT('Trattamento fitosanitario', 'Diserbo') },
      { k: 'autTecnica', l: 'Con autorizzazione o consiglio del tecnico', t: 'seg', opts: ['Sì', 'No'], show: isT('Trattamento fitosanitario', 'Diserbo') },
      { k: 'fasciaRispetto', l: 'Fascia di rispetto lasciata (acque, case, strade)', t: 'seg', opts: ['Sì', 'No'], show: isT('Trattamento fitosanitario', 'Diserbo') },
      { k: 'efficacia', l: 'Efficacia (da segnare dopo)', t: 'seg', opts: ['Buona', 'Media', 'Scarsa'], show: isT('Trattamento fitosanitario', 'Diserbo') },
      { k: 'meteo', l: 'Note sul meteo', show: isT('Trattamento fitosanitario', 'Diserbo'), ph: 'Es. sereno, 18 °C' },
      { k: 'modoRaccolta', l: 'Tipo di raccolta', t: 'seg', opts: MODI_RACCOLTA, show: isT('Raccolta') },
      { k: 'prodottoRaccolto', l: 'Cosa hai ottenuto', list: PRODOTTI_RACCOLTA, show: isT('Raccolta', 'Sfalcio'), ph: 'Es. insilato, pastone, granella, fieno' },
      { k: 'chiude', l: 'Questa raccolta chiude la coltura?', t: 'seg', opts: [['Sì', 'Sì, il campo resta libero'], ['No', 'No, la coltura continua (altri tagli)']], show: isT('Raccolta') },
      { k: 'residui', l: 'Residui (paglia, stocchi)', t: 'select', opts: RESIDUI, blank: 'Scegli', show: isT('Raccolta') },
      { k: 'raccolto', l: 'Quantità raccolta', t: 'number', half: 1, unit: 't', show: isT('Raccolta', 'Sfalcio'), hint: ' ' },
      { k: 'prezzoVendita', l: 'Prezzo', t: 'number', half: 1, unit: '€/t', show: isT('Raccolta', 'Sfalcio') },
      { k: 's1', l: 'Mezzi e costi', t: 'section' },
      { k: 'mezzoId', l: 'Mezzo', t: 'select', opts: oMezzi, half: 1, blank: 'Nessuno' },
      { k: 'attrezzoId', l: 'Attrezzo collegato', t: 'select', opts: oMezzi, half: 1, blank: 'Nessuno', show: v => !!v.mezzoId },
      { k: 'ore', l: 'Ore di lavoro', t: 'number', half: 1, unit: 'h' },
      { k: 'operatore', l: 'Operatore', half: 1, list: oOperatori() },
      { k: 'costoExtra', l: 'Costi extra', t: 'number', half: 1, unit: '€', hint: 'Contoterzi, acqua, manodopera' },
      { k: 'note', l: 'Note', t: 'textarea' },
      { k: 'controlli', t: 'box' }],
    defaults: () => ({ data: today(), stato: 'Fatto' }),
    validate: v => erroreFine(v) || forceOk((FORM && FORM.checks) || []),
    onChange(ch, v) {
      const p = get('prodotti', v.prodottoId);
      if (ch === null || ch === 'prodottoId') { setUnit('dose', (p ? p.unita : '') + '/ha'); setUnit('quantita', p ? p.unita : ''); setHint('dose', p && N(p.carenza) ? 'Tempo di carenza: ' + p.carenza + ' giorni' : ''); }
      if (!(FORM && FORM.dirty.has('quantita')) && ['dose', 'campoId', 'prodottoId', 'haTrattati'].includes(ch)) { const c = get('campi', v.campoId); if (c && v.dose !== null) setVal('quantita', Math.round(N(v.dose) * haTrattati(v, c) * 100) / 100); }
      if (['Trattamento fitosanitario', 'Diserbo'].includes(v.tipo) && [null, 'data', 'oraInizio', 'tipo'].includes(ch)) meteoAuto(ch, v);
      if (['Raccolta', 'Sfalcio'].includes(v.tipo) && [null, 'campoId', 'data', 'tipo'].includes(ch)) { const y = yearOf(v.data), t = S.carichi.filter(x => x.campoId === v.campoId && yearOf(x.data) === y).reduce((s, x) => s + N(x.netto), 0) / 1000; setHint('raccolto', v.campoId && t > 0 ? 'Dalle pesate di quest\'anno: ' + nf(t, 1) + ' t' : ' '); }
      if (ch === null || ch === 'tipo') listaSottotipi(v.tipo);
      etichettaAuto(ch, v, get('campi', v.campoId));
      oreDaOrari(ch, v); volumeIrrAuto(ch, v);
      chiudeAuto(ch, v, v.tipo, v.campoId);
      const c0 = get('campi', v.campoId); runChecks(Object.assign({}, v, readForm()), c0 ? [c0] : [], FORM && FORM.id);
    },
    async save(id, v) {
      v.dataFine = okD(v.dataFine) && v.dataFine > v.data ? v.dataFine : null;
      if (FORM && FORM.checks) { const bad = FORM.checks.filter(x => x.lv === 'bad'); v.controlli = bad.length ? bad.map(x => x.t) : null; v.controllato = isFitoOp(v.tipo) ? today() : null; }
      const c = get('campi', v.campoId);
      // altri prodotti (1.68.0): solo le righe con il prodotto; il totale vuoto si calcola da dose × ettari
      const altri = (Array.isArray(v.altriProdotti) ? v.altriProdotti : []).filter(r => r && r.prodottoId).map(r => Object.assign({}, r, { quantita: N(r.quantita) > 0 ? N(r.quantita) : N(r.dose) > 0 && c ? Math.round(N(r.dose) * haTrattati(v, c) * 100) / 100 : null }));
      v.altriProdotti = v.prodottoId && altri.length ? altri : null;
      const nid = await store.put('operazioni', id, v);
      // uno scarico di magazzino per prodotto: riga 0 = il primo (senza "riga", come prima), poi riga 1, 2…
      const movs = S.movimenti.filter(m => m.opId === nid);
      for (const r of prodottiOp(v)) {
        const mov = movs.find(m => (m.riga || 0) === r.riga);
        const eff = (get('prodotti', r.prodottoId) || {}).categoria === 'Effluente';   // gli effluenti non hanno giacenza
        if (!eff && N(r.quantita) > 0 && v.stato !== 'Pianificata') await store.put('movimenti', mov ? mov.id : null, Object.assign({ data: v.data, prodottoId: r.prodottoId, tipo: 'Scarico', quantita: N(r.quantita), note: (v.tipo || '') + ' · ' + (c ? c.nome : ''), opId: nid }, r.riga ? { riga: r.riga } : {}));
        else if (mov) await store.remove('movimenti', mov.id);
      }
      const usate = new Set(prodottiOp(v).map(r => r.riga));
      for (const m of movs) if (!usate.has(m.riga || 0)) await store.remove('movimenti', m.id);
    },
    async remove(o) { for (const m of S.movimenti.filter(x => x.opId === o.id)) await store.remove('movimenti', m.id); await store.remove('operazioni', o.id); },
  },
  carichi: {
    title: 'Pesata del raccolto', icon: 'scale',
    fields: () => [
      { k: 'data', l: 'Data', t: 'date', req: 1, half: 1 },
      { k: 'campoId', l: 'Campo di provenienza', t: 'select', opts: oCampi, req: 1, blank: 'Scegli il campo' },
      { k: 'prodottoRaccolto', l: 'Cosa è', list: PRODOTTI_RACCOLTA, ph: 'Es. insilato, granella' },
      { k: 'lordo', l: 'Peso lordo', t: 'number', half: 1, unit: 'kg' },
      { k: 'tara', l: 'Tara', t: 'number', half: 1, unit: 'kg' },
      { k: 'netto', l: 'Peso netto', t: 'number', half: 1, unit: 'kg', req: 1, hint: 'Lordo meno tara: si calcola da solo' },
      { k: 'umidita', l: 'Umidità', t: 'number', half: 1, unit: '%' },
      { k: 'siloId', l: 'Dove va', t: 'select', opts: () => [...S.silos].sort(byName).map(s => [s.id, s.nome]), blank: 'Altro (vendita, essiccatoio…)', hint: 'Se il silo è collegato a un prodotto di magazzino, il carico entra in magazzino' },
      { k: 'destinazione', l: 'Destinazione', show: v => !v.siloId, ph: 'Es. venduto al consorzio' },
      { k: 's1', l: 'Documento e trasporto', t: 'section' },
      { k: 'documento', l: 'N. documento (DDT, bolla, scontrino della pesa)', half: 1 },
      { k: 'trasportatore', l: 'Trasportatore', half: 1 },
      { k: 'targa', l: 'Targa del mezzo', half: 1 },
      { k: 'mezzoId', l: 'Mezzo', t: 'select', opts: oMezzi, half: 1, blank: 'Nessuno' },
      { k: 'note', l: 'Note', t: 'textarea' }],
    defaults: () => ({ data: today() }),
    onChange(ch, v) {
      if (['lordo', 'tara'].includes(ch) && !FORM.dirty.has('netto') && N(v.lordo) > N(v.tara) && v.lordo !== null && v.tara !== null) setVal('netto', Math.round((N(v.lordo) - N(v.tara)) * 100) / 100);
      if (ch === 'campoId' && !v.prodottoRaccolto) { const col = String((colturaAlla(get('campi', v.campoId), v.data) || {}).coltura || '').toLowerCase(); if (col.includes('trinciato') || col.includes('insilato')) setVal('prodottoRaccolto', 'Insilato'); }
    },
    async save(id, v) {
      const nid = await store.put('carichi', id, v);
      const mov = S.movimenti.find(m => m.caricoId === nid), silo = get('silos', v.siloId), p = silo ? get('prodotti', silo.prodottoId) : null, c = get('campi', v.campoId);
      if (p && ['kg', 'q', 't'].includes(p.unita || 'kg') && N(v.netto) > 0) await store.put('movimenti', mov ? mov.id : null, { data: v.data, prodottoId: p.id, tipo: 'Carico', quantita: Math.round(N(v.netto) / kgUnita(p) * 1000) / 1000, note: 'Raccolto · ' + (c ? c.nome : ''), caricoId: nid, autoprodotto: true });
      else if (mov) await store.remove('movimenti', mov.id);
    },
    async remove(o) { const mov = S.movimenti.find(m => m.caricoId === o.id); if (mov) await store.remove('movimenti', mov.id); await store.remove('carichi', o.id); },
  },
};

// Raccolta: "chiude la coltura?" si propone da solo (No per medica, prato e simili) se non è già scelto
export function chiudeAuto(ch, v, tipo, campoId) {
  if (tipo !== 'Raccolta' || ![null, 'campoId', 'data', 'tipo'].includes(ch)) return;
  if ((ch === null && v.chiude) || (FORM && FORM.dirty.has('chiude'))) return;   // valore già salvato o scelto a mano
  const c = get('campi', campoId); const col = c && v.data ? (colturaAlla(c, v.data) || {}).coltura || '' : '';
  setVal('chiude', /medica|prato|loiessa|loietto|erba|trifoglio/i.test(col) ? 'No' : 'Sì');
}
