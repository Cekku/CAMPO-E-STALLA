// Moduli di inserimento: silos, capi, eventi, latte e razioni
import { S, get, D } from '../state.js';
import { today, N, fd, addDays, okD } from '../util.js';
import * as store from '../store.js';
import { FORM, setVal, setHint, toast } from '../ui.js';
import { RAZZE, GRUPPI, TIPI_EV, capoI } from '../domain.js';
import { allBoxes } from '../herd.js';
import { scaricaRazioni } from '../razauto.js';
import { isT, oProd, oCapi } from './aiuti.js';

const isTr = isT('Trattamento sanitario', 'Vaccinazione');

// Coda degli invii: il ponte (programma sul PC) manda l'evento a MooMonitor e Si@lleva e scrive l'esito.
// Non si rimette in coda un evento gia' inviato con gli stessi dati.
async function mettiInCoda(eventoId, v) {
  const dest = Array.isArray(v.invia) ? v.invia.filter(d => d === 'moomonitor' || d === 'sialleva') : [];
  if (!dest.length) return;
  const prima = S.invii.filter(x => x.eventoId === eventoId);
  const uguale = x => x.tipo === v.tipo && x.data === v.data && x.capoId === v.capoId && dest.every(d => (x.destinazioni || []).includes(d));
  if (prima.some(x => x.stato !== 'in attesa' && x.stato !== 'errore' && uguale(x))) return;
  // un invio ancora in coda o andato in errore si rimette in coda (dopo aver corretto l'evento); le destinazioni gia' riuscite restano tali
  const aperto = prima.find(x => x.stato === 'in attesa') || prima.find(x => x.stato === 'errore');
  const esiti = aperto && aperto.tipo === v.tipo && aperto.data === v.data ? Object.fromEntries(Object.entries(aperto.esiti || {}).filter(([d, e]) => dest.includes(d) && e && (e.stato === 'inviato' || e.stato === "gia' presente"))) : {};
  await store.put('invii', aperto ? aperto.id : null, { eventoId, capoId: v.capoId, tipo: v.tipo, data: v.data, destinazioni: dest, stato: 'in attesa', esiti, creato: aperto ? aperto.creato : new Date().toISOString(), rimesso: aperto ? new Date().toISOString() : undefined });
  if (FORM) FORM.done = 'Evento salvato e messo in coda per ' + dest.map(d => d === 'moomonitor' ? 'MooMonitor' : 'Si@lleva').join(' e ');
}

export const SPEC_STALLA = {
  silos: {
    title: 'Silo o deposito', icon: 'cylinder',
    fields: () => [
      { k: 'nome', l: 'Nome', req: 1, ph: 'Es. Trincea 1' },
      { k: 'tipo', l: 'Tipo', t: 'seg', opts: ['Trincea', 'Silo verticale', 'Fienile', 'Serbatoio'] },
      { k: 'prodottoId', l: 'Contenuto (dal magazzino)', t: 'select', opts: oProd(['Foraggio', 'Mangime', 'Integratore', 'Altro']), blank: 'Non collegato', hint: 'Collegato al magazzino, il livello segue carichi, scarichi e razioni' },
      { k: 'capacita', l: 'Capacità', t: 'number', half: 1, unit: 't', req: 1 },
      { k: 'carico', l: 'Contenuto attuale', t: 'number', half: 1, unit: 't', show: v => !v.prodottoId },
      { k: 'note', l: 'Note', t: 'textarea' }],
    defaults: () => ({ tipo: 'Trincea' }),
  },
  capi: {
    title: 'Capo', icon: 'cow',
    fields: () => [
      { k: 'matricola', l: 'Matricola', req: 1, ph: 'IT012000123456', half: 1 },
      { k: 'nome', l: 'Nome', half: 1 },
      { k: 'sesso', l: 'Sesso', t: 'seg', opts: [['F', 'Femmina'], ['M', 'Maschio']], half: 1 },
      { k: 'razza', l: 'Razza', t: 'select', opts: RAZZE, half: 1 },
      { k: 'nascita', l: 'Data di nascita', t: 'date', half: 1 },
      { k: 'gruppo', l: 'Gruppo', t: 'select', opts: GRUPPI, half: 1 },
      { k: 'numero', l: 'N. aziendale o collare', half: 1, hint: 'Il numero usato da sala di mungitura e collari (Alpro, MooMonitor…)' },
      { k: 'box', l: 'Stalla e box', t: 'select', opts: allBoxes, half: 1, blank: 'Nessuno' },
      { k: 's1', l: 'Origine', t: 'section' },
      { k: 'ingresso', l: 'Ingresso in azienda', t: 'date', half: 1 },
      { k: 'lattazioniPrecedenti', l: 'Lattazioni precedenti', t: 'number', half: 1, hint: 'Prima dell\'ingresso o dell\'uso dell\'app' },
      { k: 'madre', l: 'Matricola madre', half: 1 },
      { k: 'padre', l: 'Padre (toro)', half: 1 },
      { k: 'note', l: 'Note', t: 'textarea' }],
    defaults: () => ({ sesso: 'F' }),
    validate: v => { const dup = S.capi.find(c => c.matricola === v.matricola && c.id !== (FORM && FORM.id)); return dup ? 'Esiste già un capo con questa matricola.' : null; },
    canDel: c => S.eventi.some(e => e.capoId === c.id) ? 'Il capo ha eventi registrati. Per toglierlo dalla mandria registra un\'Uscita.' : null,
  },
  eventi: {
    title: 'Evento di stalla', icon: 'cow',
    fields: () => [
      { k: 'tipo', l: 'Evento', t: 'select', opts: TIPI_EV, req: 1, blank: 'Scegli' },
      { k: 'capoId', l: 'Capo', t: 'select', opts: () => { const a = oCapi(); const cur = FORM && FORM.values && FORM.values.capoId; if (cur && !a.some(x => x[0] === cur)) { const c = get('capi', cur); if (c) a.unshift([c.id, c.matricola + ' (uscito)']); } return a; }, req: 1, half: 1, blank: 'Scegli il capo' },
      { k: 'data', l: 'Data', t: 'date', req: 1, half: 1 },
      { k: 'facilita', l: 'Andamento del parto', t: 'seg', opts: ['Normale', 'Assistito', 'Difficile', 'Cesareo'], show: isT('Parto') },
      { k: 'nVitelli', l: 'Vitelli', t: 'seg', opts: [['1', 'Uno'], ['2', 'Gemelli']], show: isT('Parto') },
      { k: 'vitelloSesso', l: 'Vitello', t: 'seg', opts: [['F', 'Femmina'], ['M', 'Maschio']], half: 1, show: isT('Parto') },
      { k: 'vitelloEsito', l: 'Nato', t: 'seg', opts: ['Vivo', 'Morto'], half: 1, show: isT('Parto') },
      { k: 'vitelloMatricola', l: 'Matricola del vitello', show: isT('Parto'), hint: 'Se la indichi, la scheda del vitello si crea da sola' },
      { k: 'vitello2Sesso', l: 'Secondo vitello', t: 'seg', opts: [['F', 'Femmina'], ['M', 'Maschio']], half: 1, show: v => isT('Parto')(v) && v.nVitelli === '2' },
      { k: 'vitello2Esito', l: 'Nato', t: 'seg', opts: ['Vivo', 'Morto'], half: 1, show: v => isT('Parto')(v) && v.nVitelli === '2' },
      { k: 'vitello2Matricola', l: 'Matricola del secondo vitello', show: v => isT('Parto')(v) && v.nVitelli === '2' },
      { k: 'metodoFec', l: 'Metodo', t: 'seg', opts: [['Inseminazione artificiale', 'IA'], ['Monta naturale', 'Monta'], ['Embryo transfer', 'ET']], show: isT('Fecondazione') },
      { k: 'toro', l: 'Toro o seme', half: 1, show: isT('Fecondazione') },
      { k: 'esito', l: 'Esito', t: 'seg', opts: ['Positiva', 'Negativa'], req: 1, half: 1, show: isT('Diagnosi gravidanza') },
      { k: 'metodoDiag', l: 'Metodo', t: 'select', opts: ['Ecografia', 'Palpazione', 'Test sul latte'], half: 1, show: isT('Diagnosi gravidanza') },
      { k: 'prodottoId', l: 'Farmaco dal magazzino', t: 'select', opts: oProd(['Farmaco veterinario']), show: isTr, blank: 'Non in magazzino' },
      { k: 'farmaco', l: 'Nome del farmaco', show: v => isTr(v) && !v.prodottoId },
      { k: 'quantita', l: 'Quantità usata', t: 'number', half: 1, show: v => !!v.prodottoId && isTr(v), hint: 'Si scarica dal magazzino' },
      { k: 'motivo', l: 'Diagnosi o motivo', half: 1, show: isTr, ph: 'Es. mastite clinica' },
      { k: 'sospLatte', l: 'Sospensione latte', t: 'number', half: 1, unit: 'giorni', show: isTr },
      { k: 'sospCarne', l: 'Sospensione carne', t: 'number', half: 1, unit: 'giorni', show: isTr },
      { k: 'ricetta', l: 'N. ricetta elettronica', half: 1, show: isTr },
      { k: 'veterinario', l: 'Veterinario', half: 1, show: isT('Trattamento sanitario', 'Vaccinazione', 'Diagnosi gravidanza') },
      { k: 'kg', l: 'Latte', t: 'number', half: 1, unit: 'kg/g', show: isT('Controllo funzionale') },
      { k: 'cellule', l: 'Cellule', t: 'number', half: 1, unit: '×1000', show: isT('Controllo funzionale') },
      { k: 'grasso', l: 'Grasso', t: 'number', half: 1, unit: '%', show: isT('Controllo funzionale') },
      { k: 'proteine', l: 'Proteine', t: 'number', half: 1, unit: '%', show: isT('Controllo funzionale') },
      { k: 'motivoUscita', l: 'Motivo', t: 'seg', opts: ['Vendita', 'Macellazione', 'Morte', 'Altro'], req: 1, show: isT('Uscita') },
      { k: 'destinatario', l: 'Destinatario', show: isT('Uscita') },
      { k: 'operatore', l: 'Operatore', half: 1, show: isT('Fecondazione', 'Calore', 'Messa in asciutta', 'Parto') },
      { k: 'invia', l: 'Invia anche a', t: 'checks', opts: [['', [['moomonitor', 'MooMonitor'], ['sialleva', 'Si@lleva']]]], show: isT('Fecondazione', 'Diagnosi gravidanza', 'Messa in asciutta', 'Parto') },
      { k: 'note', l: 'Note', t: 'textarea' }],
    defaults: () => ({ data: today() }),
    onChange(ch, v) { if (ch === 'prodottoId') { const p = get('prodotti', v.prodottoId); if (p) { if (!FORM.dirty.has('sospLatte') && N(p.sospLatte)) setVal('sospLatte', p.sospLatte); if (!FORM.dirty.has('sospCarne') && N(p.sospCarne)) setVal('sospCarne', p.sospCarne); setHint('quantita', 'In ' + (p.unita || '') + ', si scarica dal magazzino'); } } },
    async save(id, v) {
      const nid = await store.put('eventi', id, v);
      await mettiInCoda(nid, v);
      const mov = S.movimenti.find(m => m.evId === nid); const c = get('capi', v.capoId);
      if (v.prodottoId && N(v.quantita) > 0) await store.put('movimenti', mov ? mov.id : null, { data: v.data, prodottoId: v.prodottoId, tipo: 'Scarico', quantita: N(v.quantita), note: (v.tipo || '') + ' · ' + (c ? c.matricola : ''), evId: nid });
      else if (mov) await store.remove('movimenti', mov.id);
      // schede dei vitelli nati vivi con la matricola (anche i gemelli)
      if (!id && v.tipo === 'Parto') {
        const info = D.capi.get(v.capoId); const fec = info && info.fec; let n = 0;
        for (const [m, s, e] of [[v.vitelloMatricola, v.vitelloSesso, v.vitelloEsito], [v.nVitelli === '2' ? v.vitello2Matricola : '', v.vitello2Sesso, v.vitello2Esito]]) {
          if (!m || (s !== 'F' && s !== 'M') || e === 'Morto' || S.capi.some(x => x.matricola === m)) continue;
          await store.put('capi', null, { matricola: m, sesso: s, nascita: v.data, madre: c ? c.matricola : '', padre: (fec && fec.toro) || '', razza: c ? c.razza || '' : '', gruppo: s === 'F' ? 'Vitelle' : 'Vitelli', ingresso: v.data }); n++;
        }
        if (n && FORM) FORM.done = (n > 1 ? 'Parto registrato e schede dei vitelli create' : 'Parto registrato e scheda del vitello creata') + (FORM.done ? ' · ' + FORM.done.replace('Evento salvato e messo', 'messo') : '');
      }
    },
    async remove(e) { const mov = S.movimenti.find(m => m.evId === e.id); if (mov) await store.remove('movimenti', mov.id); await store.remove('eventi', e.id); },
  },
  latte: {
    title: 'Latte del giorno', icon: 'milk',
    fields: () => [
      { k: 'data', l: 'Data', t: 'date', req: 1, half: 1 },
      { k: 'vacche', l: 'Vacche munte', t: 'number', half: 1 },
      { k: 'litri', l: 'Prodotti', t: 'number', req: 1, half: 1, unit: 'litri' },
      { k: 'conferiti', l: 'Conferiti', t: 'number', half: 1, unit: 'litri', hint: 'Se vuoto, uguale ai prodotti' },
      { k: 'scartati', l: 'Scartati', t: 'number', half: 1, unit: 'litri' },
      { k: 'prezzo', l: 'Prezzo', t: 'number', half: 1, unit: '€/l' },
      { k: 's1', l: 'Qualità (analisi)', t: 'section' },
      { k: 'grasso', l: 'Grasso', t: 'number', half: 1, unit: '%' },
      { k: 'proteine', l: 'Proteine', t: 'number', half: 1, unit: '%' },
      { k: 'cellule', l: 'Cellule somatiche', t: 'number', half: 1, unit: '×1000/ml' },
      { k: 'cbt', l: 'Carica batterica', t: 'number', half: 1, unit: '×1000/ml' },
      { k: 'note', l: 'Note', t: 'textarea' }],
    defaults: () => { const last = D.latte[D.latte.length - 1]; const sosp = S.capi.filter(c => capoI(c).inSospLatte); return { data: today(), vacche: S.capi.filter(c => capoI(c).stato === 'In lattazione').length || null, prezzo: last ? last.prezzo : null, note: sosp.length ? 'In sospensione: ' + sosp.map(c => c.nome || c.matricola).join(', ') : '' }; },
    validate: v => { const ex = S.latte.find(l => l.id === v.data); return ex && ex.id !== (FORM && FORM.id) ? 'Il latte del ' + fd(v.data) + ' è già registrato: aprilo dal registro per modificarlo.' : null; },
    async save(id, v) { if (v.prodStima && N(v.litri) !== N(v.conferiti)) delete v.prodStima; await store.put('latte', v.data, v); if (id && id !== v.data) await store.remove('latte', id); },
  },
  razioni: {
    title: 'Razione', icon: 'wheat',
    fields: () => [
      { k: 'nome', l: 'Nome della razione', req: 1, ph: 'Es. Unifeed alta produzione' },
      { k: 'gruppo', l: 'Gruppo', t: 'select', opts: GRUPPI, half: 1 },
      { k: 'capi', l: 'Numero di capi', t: 'number', half: 1, hint: 'Vuoto: conta i capi del gruppo' },
      { k: 'ingredienti', l: 'Alimenti, kg tal quale per capo al giorno', t: 'lines', opts: oProd(['Mangime', 'Integratore', 'Foraggio', 'Altro']), req: 1 },
      { k: 'autoDal', l: 'Scarico automatico dal', t: 'date', hint: 'Ogni giorno toglie dal magazzino i kg per capo × i capi, anche per i giorni in cui l\'app è rimasta chiusa. Vuoto: niente scarico automatico' },
      { k: 'note', l: 'Note', t: 'textarea' }],
    // cambiando la data di partenza lo scarico riparte da lì (i giorni già scaricati non si ripetono)
    // riattivato dopo una pausa (prima senza data, ma già scaricato in passato): riparte da oggi, non recupera i giorni fermi
    async save(id, v) {
      const old = id ? get('razioni', id) : null;
      // togliendo la data autoFino resta (serve a riconoscere la ripresa); cambiandola lo scarico riparte dalla data nuova
      if (old && (old.autoDal || '') !== (v.autoDal || '') && v.autoDal) v.autoFino = !old.autoDal && old.autoFino ? addDays(today(), -1) : null;
      const nid = await store.put('razioni', id, v);
      if (okD(v.autoDal)) { try { const k = await scaricaRazioni(); if (k) setTimeout(() => toast('Razioni: ' + k + ' scarichi registrati in magazzino'), 1800); } catch (e) { console.warn('scarico delle razioni', e); } }
      return nid;
    },
  },
};
