// Moduli di inserimento: mezzi, manutenzioni, operatori e strutture
import { S, get } from '../state.js';
import { today } from '../util.js';
import { FORM, setVal } from '../ui.js';
import { TIPI_MEZZO, TIPI_MAN, capoI } from '../domain.js';
import { FASI_BOX } from '../herd.js';
import { OPZ_MODELLI, MODELLI, GRUPPI_COMP, CATALOGO, isTrattore } from '../trattori.js';
import { boxAllegati, salvaAllegati } from '../views/libretto.js';
import { oMezzi } from './aiuti.js';

export const SPEC_MEZZI = {
  mezzi: {
    title: 'Mezzo', icon: 'tractor',
    fields: () => [
      { k: 'nome', l: 'Nome', req: 1, ph: 'Es. Trattore 140 CV' },
      { k: 'tipo', l: 'Tipo', t: 'select', opts: TIPI_MEZZO, half: 1 },
      { k: 'catalogo', l: 'Modello per il libretto', t: 'select', opts: OPZ_MODELLI, blank: 'Altro modello', show: v => v.tipo === 'Trattore', hint: 'Collega il catalogo ricambi e gli intervalli di manutenzione del modello' },
      { k: 'modello', l: 'Marca e modello', half: 1 },
      { k: 'targa', l: 'Targa', half: 1 },
      { k: 'serie', l: 'Numero di serie (PIN)', half: 1, show: v => v.tipo === 'Trattore', hint: 'Sulla targhetta del trattore: i ricambi cambiano con il numero di serie' },
      { k: 'telaio', l: 'Numero di telaio', half: 1, show: v => v.tipo !== 'Trattore' },
      { k: 'anno', l: 'Anno', t: 'number', half: 1 },
      { k: 'potenza', l: 'Potenza', t: 'number', half: 1, hint: 'kW × 1,36 = CV' },
      { k: 'potenzaU', l: 'Unità della potenza', t: 'seg', opts: ['CV', 'kW'], half: 1 },
      { k: 'larghezza', l: 'Larghezza di lavoro', t: 'number', half: 1, unit: 'm' },
      { k: 'inAffitto', l: 'In affitto o noleggio', t: 'seg', opts: [['', 'No'], ['Sì', 'Sì']], half: 1 },
      { k: 'dataImmatricolazione', l: 'Immatricolato il', t: 'date', half: 1 },
      { k: 'dataAcquisto', l: 'Comprato il', t: 'date', half: 1 },
      { k: 'vitaAnni', l: 'Durata di vita prevista', t: 'number', half: 1, unit: 'anni', hint: 'Per sapere quando conviene sostituirlo' },
      { k: 's1', l: 'Ore e costi', t: 'section' },
      { k: 'oreIniziali', l: 'Ore motore attuali', t: 'number', half: 1, unit: 'h', hint: 'Le ore dei lavori si sommano da qui' },
      { k: 'costoOra', l: 'Costo orario', t: 'number', half: 1, unit: '€/h', hint: 'Gasolio, usura, ammortamento' },
      { k: 'consumoLh', l: 'Consumo di gasolio', t: 'number', half: 1, unit: 'l/h', hint: "Litri all'ora. Se lo lasci vuoto l'app lo impara dai rifornimenti dalla cisterna" },
      { k: 'intervallo', l: 'Tagliando ogni', t: 'number', half: 1, unit: 'h', show: v => v.tipo !== 'Trattore' },
      { k: 'oreUltimoTagliando', l: 'Ultimo tagliando a', t: 'number', half: 1, unit: 'h', show: v => v.tipo !== 'Trattore' },
      { k: 's2', l: 'Scadenze', t: 'section' },
      { k: 'scadenzaRevisione', l: 'Revisione', t: 'date', half: 1 },
      { k: 'scadenzaAssicurazione', l: 'Assicurazione', t: 'date', half: 1 },
      { k: 'controlloFunzionale', l: 'Controllo funzionale valido fino al', t: 'date', half: 1, show: v => v.tipo === 'Irroratrice', hint: 'Obbligatorio per le irroratrici (PAN)' },
      { k: 'taratura', l: 'Ultima regolazione strumentale', t: 'date', half: 1, show: v => v.tipo === 'Irroratrice' },
      { k: 'note', l: 'Note', t: 'textarea' }],
    canDel: m => S.manutenzioni.some(x => x.mezzoId === m.id) || S.operazioni.some(o => o.mezzoId === m.id || o.attrezzoId === m.id) ? 'Il mezzo ha lavori o manutenzioni registrati e non si può eliminare.' : null,
    defaults: () => ({ potenzaU: 'CV' }),
    onChange(ch, v) { if (ch === 'catalogo' && MODELLI[v.catalogo]) { const md = MODELLI[v.catalogo], n = md.marca + ' ' + md.modello; if (!FORM.dirty.has('modello')) setVal('modello', n); if (!v.nome) setVal('nome', n); } },
  },
  manutenzioni: {
    title: 'Manutenzione', icon: 'wrench',
    fields: () => [
      { k: 'mezzoId', l: 'Mezzo', t: 'select', opts: oMezzi, req: 1, blank: 'Scegli' },
      { k: 'tipo', l: 'Intervento', t: 'select', opts: TIPI_MAN, req: 1, half: 1, blank: false },
      { k: 'data', l: 'Data', t: 'date', req: 1, half: 1 },
      { k: 'ore', l: 'Ore motore', t: 'number', half: 1, unit: 'h' },
      { k: 'costo', l: 'Costo', t: 'number', half: 1, unit: '€' },
      { k: 'descrizione', l: 'Descrizione', ph: 'Es. olio motore e filtri' },
      { k: 'officina', l: 'Officina', half: 1 },
      { k: 'fattura', l: 'N. fattura', half: 1 },
      { k: 'componenti', l: 'Pezzi sostituiti o rabboccati', t: 'checks', opts: () => GRUPPI_COMP.map(([g, l]) => [l, CATALOGO.filter(c => c.g === g).map(c => [c.id, c.nome])]), show: v => isTrattore(get('mezzi', v.mezzoId)), hint: 'Aggiornano il libretto: da qui partono le prossime scadenze di ogni pezzo' },
      { k: 'ricambi', l: 'Ricambi e voci della fattura', t: 'rows', addLabel: 'Aggiungi voce', cols: [{ k: 'codice', l: 'Codice', ph: 'Codice', w: '1fr' }, { k: 'descrizione', l: 'Descrizione', ph: 'Descrizione', w: '1.6fr' }, { k: 'qta', l: 'Q.tà', ph: 'Q.tà', t: 'number', w: '60px' }, { k: 'importo', l: 'Importo', ph: 'Importo €', t: 'number', unit: '€', w: '90px' }] },
      { k: 'allegati', l: 'Fattura e foto', t: 'box' },
      { k: 'note', l: 'Note', t: 'textarea' }],
    defaults: () => ({ data: today(), tipo: 'Tagliando' }),
    onChange(ch, v) {
      if (ch === null) boxAllegati();
      if ((ch === null || ch === 'tipo' || ch === 'mezzoId') && v.tipo === 'Tagliando' && !FORM.dirty.has('componenti') && !(v.componenti || []).length && isTrattore(get('mezzi', v.mezzoId)) && !FORM.id) setVal('componenti', ['olio_motore']);
    },
    async save(id, v) { await salvaAllegati(id, v); },
  },
  operatori: {
    title: 'Operatore', icon: 'id-card',
    fields: () => [
      { k: 'nome', l: 'Nome e cognome', req: 1, ph: 'Come lo scrivi nelle attività' },
      { k: 'ruolo', l: 'Ruolo', t: 'seg', opts: ['Titolare', 'Dipendente', 'Familiare', 'Contoterzista'] },
      { k: 'patentino', l: 'N. certificato di abilitazione (patentino)', half: 1, ph: 'Es. FVG/UD/12345' },
      { k: 'scadenzaPatentino', l: 'Valido fino al', t: 'date', half: 1 },
      { k: 'cf', l: 'Codice fiscale', half: 1 },
      { k: 'telefono', l: 'Telefono', half: 1 },
      { k: 'note', l: 'Note', t: 'textarea' }],
    defaults: () => ({ ruolo: 'Dipendente' }),
    validate: v => { const dup = S.operatori.find(o => (o.nome || '').toLowerCase() === (v.nome || '').toLowerCase() && o.id !== (FORM && FORM.id)); return dup ? 'Esiste già un operatore con questo nome.' : null; },
  },
  strutture: {
    title: 'Stalla', icon: 'layout-grid',
    fields: () => [
      { k: 'nome', l: 'Nome', req: 1, ph: 'Es. Stalla vacche in lattazione' },
      { k: 'tipo', l: 'Tipo', t: 'seg', opts: ['Stalla libera', 'Stalla fissa', 'Vitellaia', 'Paddock o pascolo'] },
      { k: 'box', l: 'Box e recinti', t: 'rows', addLabel: 'Aggiungi box', hint: 'Ogni box ha una fase e un numero di posti: i capi si assegnano ai box.',
        cols: [{ k: 'nome', l: 'Nome box', ph: 'Es. Box 1', w: 'minmax(110px,1.4fr)' }, { k: 'fase', l: 'Fase', t: 'select', opts: FASI_BOX, ph: 'Fase', w: 'minmax(110px,1.2fr)' }, { k: 'posti', l: 'Posti', t: 'number', ph: '0', w: '90px' }] },
      { k: 'note', l: 'Note', t: 'textarea' }],
    defaults: () => ({ tipo: 'Stalla libera', box: [{ nome: 'Box 1', fase: 'Lattazione' }] }),
    validate: v => { const n = (v.box || []).map(b => (b.nome || '').trim()); if (n.some(x => !x)) return 'Dai un nome a ogni box.'; if (new Set(n).size !== n.length) return 'Due box hanno lo stesso nome.'; return null; },
    canDel: x => S.capi.some(c => String(c.box || '').startsWith(x.id + '|') && capoI(c).stato !== 'Uscita') ? 'Nella stalla ci sono ancora capi: spostali prima in un altro box.' : null,
  },
};
