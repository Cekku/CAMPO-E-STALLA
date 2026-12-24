// Moduli di inserimento: campi e analisi del suolo
import { S } from '../state.js';
import { okD, today, nf } from '../util.js';
import * as store from '../store.js';
import { FORM, setVal, setHint } from '../ui.js';
import { coltureNote, pluriDi } from '../domain.js';
import { annataSemina, primaColtura, allinea, copreOggi } from '../colture.js';
import { VOCI_SUOLO, tessitura, reazione, rapportoCN, erroreSuolo } from '../suolo.js';
import { boxAllegati, salvaAllegati } from '../views/libretto.js';
import { IRRIGAZIONI, FONTI, ENERGIE, UNITA_PORTATA, GESTIONI, QUALITA_CAT, ECOSCHEMI, COPERTURE, particelleDa, testoUguale, catastoDa } from '../particelle.js';
import { oCampi } from './aiuti.js';
import { anniScelta } from './coltura.js';

let CAT_LIBERO = false;   // testo del catasto che non diventa righe: il campo di testo resta visibile
const comuniCampi = () => [...new Set(S.campi.map(c => (c.comune || '').trim()).filter(Boolean))].sort();
let CAMPO_NUOVO = false, RIGA_OGGI = false;   // RIGA_OGGI: il campo ha già la riga dell'annata in corso, la coltura si cambia da lì
const conColtura = v => CAMPO_NUOVO && !!String(v.coltura || '').trim();
export const SPEC_CAMPI = {
  campi: {
    title: 'Appezzamento', icon: 'map',
    fields: () => [
      { k: 'nome', l: 'Nome', req: 1, ph: 'Es. Campo della roggia' },
      { k: 'superficie', l: 'Superficie', t: 'number', req: 1, half: 1, unit: 'ha', hint: 'Calcolata dal confine disegnato, modificabile' },
      { k: 'coltura', l: 'Coltura in atto', half: 1, list: coltureNote(), show: () => !RIGA_OGGI },
      { k: 'varieta', l: 'Varietà o ibrido', half: 1, show: () => !RIGA_OGGI },
      // solo per un campo nuovo (anche appena disegnato): la coltura entra subito nelle annate; dopo si cambia da "Colture per annata"
      { k: 'pluri', l: 'Coltura pluriennale', t: 'seg', opts: ['No', 'Sì'], show: conColtura, hint: 'Medica, prato stabile e simili: Sì = vale anche per gli anni dopo, dalla data di impianto.' },
      { k: 'semina', l: 'Data di semina o trapianto', t: 'date', half: 1, show: v => conColtura(v) && v.pluri !== 'Sì' },
      { k: 'annata', l: 'Annata', t: 'select', half: 1, blank: false, opts: anniScelta(), show: v => conColtura(v) && v.pluri !== 'Sì', hint: "L'anno in cui si raccoglie" },
      { k: 'impianto', l: 'Data di impianto', t: 'date', half: 1, show: v => conColtura(v) && v.pluri === 'Sì' },
      { k: 'irriguo', l: 'Irriguo', t: 'seg', opts: ['Sì', 'No'], half: 1 },
      { k: 'irrigazione', l: 'Metodo di irrigazione', t: 'select', opts: IRRIGAZIONI, half: 1, show: v => v.irriguo === 'Sì' },
      { k: 'fonteAcqua', l: "Da dove arriva l'acqua", t: 'select', opts: FONTI, half: 1, show: v => v.irriguo === 'Sì' },
      { k: 'energia', l: 'Energia della pompa', t: 'select', opts: ENERGIE, half: 1, show: v => v.irriguo === 'Sì' },
      { k: 'portata', l: "Portata dell'impianto", t: 'number', third: 1, show: v => v.irriguo === 'Sì' },
      { k: 'portataUnita', l: 'Unità', t: 'select', opts: UNITA_PORTATA, blank: false, third: 1, show: v => v.irriguo === 'Sì' },
      { k: 's1', l: 'Dati catastali', t: 'section' },
      { k: 'comune', l: 'Comune', half: 1, list: comuniCampi() },
      { k: 'conduzione', l: 'Conduzione', t: 'seg', opts: ['Proprietà', 'Affitto', 'Comodato'], half: 1 },
      { k: 'catasto', l: 'Foglio e particelle (testo)', ph: 'Fg. 12 mapp. 45, 46', show: () => CAT_LIBERO, hint: "Questo testo non si legge tutto nelle righe qui sotto, quindi resta com'è. Controlla le particelle; se svuoti il testo, si riscrive da solo dalle righe." },
      { k: 'particelle', l: 'Particelle catastali', t: 'rows', stack: 1, addLabel: 'Aggiungi particella', hint: 'Una riga per particella. Area usata = la parte della particella dentro questo campo.', cols: [
        { k: 'comune', l: 'Comune', list: comuniCampi() }, { k: 'foglio', l: 'Foglio', ph: 'Es. 12' }, { k: 'particella', l: 'Particella', ph: 'Es. 45' }, { k: 'sub', l: 'Sub', ph: '—' },
        { k: 'areaCat', l: 'Area catastale', t: 'number', unit: 'ha' }, { k: 'areaUsata', l: 'Area usata', t: 'number', unit: 'ha' },
        { k: 'proprietario', l: 'Proprietario', ph: 'Nome' }, { k: 'gestione', l: 'Gestione', t: 'select', opts: GESTIONI },
        { k: 'qualita', l: 'Qualità catastale', t: 'select', opts: QUALITA_CAT }, { k: 'pac', l: 'Nella domanda PAC', t: 'select', opts: ['Sì', 'No'] }] },
      { k: 's2', l: 'PAC e altri dati', t: 'section' },
      { k: 'ecoschemi', l: 'Ecoschemi PAC', t: 'checks', opts: [['', ECOSCHEMI]] },
      { k: 'copertura', l: 'Copertura', t: 'select', opts: COPERTURE, half: 1 },
      { k: 'strada', l: 'Confina con strada o area pubblica', t: 'seg', opts: ['Sì', 'No'], half: 1 },
      { k: 'gruppo', l: 'Gruppo', ph: 'Es. Campi della stalla' },
      { k: 'note', l: 'Note', t: 'textarea' }],
    defaults: () => ({ irriguo: 'No', conduzione: 'Proprietà', portataUnita: 'l/s', pluri: 'No', annata: String(new Date().getFullYear()) }),
    // semina d'autunno: si propone l'annata dopo, finché non la si sceglie a mano
    onChange(ch, v) { if (ch === 'semina' && okD(v.semina) && !(FORM && FORM.dirty.has('annata'))) setVal('annata', String(annataSemina(v.semina))); },
    validate: v => conColtura(v) && v.pluri === 'Sì' && !okD(v.impianto) ? 'Scrivi la data di impianto della coltura pluriennale.' : null,
    // il vecchio testo del catasto diventa righe; con le righe il testo si riscrive come riassunto
    prepara(v) {
      CAMPO_NUOVO = !v.id; const o = new Date().getFullYear();
      RIGA_OGGI = !!v.id && ((v.colture || []).some(x => +x.anno === o) || !!pluriDi(v, o));
      const righe = Array.isArray(v.particelle) && v.particelle.length ? v.particelle : particelleDa(v.catasto, v.comune);
      CAT_LIBERO = !!String(v.catasto || '').trim() && !testoUguale(v.catasto, righe);   // il testo che le righe non dicono tutto non si riscrive
      if (righe.length) v.particelle = righe.map(r => Object.assign({}, r));
    },
    save: async (id, v) => {
      const righe = Array.isArray(v.particelle) ? v.particelle : [];
      if (CAT_LIBERO && String(v.catasto || '').trim()) { /* resta il testo scritto */ } else v.catasto = righe.length ? catastoDa(righe) : '';
      if (!Array.isArray(v.ecoschemi) || !v.ecoschemi.length) delete v.ecoschemi;
      if (v.irriguo !== 'Sì') ['irrigazione', 'fonteAcqua', 'energia', 'portata'].forEach(k => { if (!v[k]) delete v[k]; });
      if (!id && String(v.coltura || '').trim() && !(Array.isArray(v.colture) && v.colture.length)) {
        const riga = primaColtura(v); v.colture = [riga]; allinea(v, null);
        if (!copreOggi(riga)) { v.coltura = ''; v.varieta = ''; }   // coltura di un'altra annata: nell'anno in corso il campo non ce l'ha
      }
      if (id && RIGA_OGGI) allinea(v, null);   // caselle nascoste (vuote): coltura e varietà tornano dalla riga dell'annata
      ['pluri', 'semina', 'impianto', 'annata'].forEach(k => delete v[k]);
      await store.put('campi', id, v);
    },
    canDel: c => S.operazioni.some(o => o.campoId === c.id) ? 'Il campo ha operazioni registrate: eliminale prima dal quaderno.' : S.carichi.some(k => k.campoId === c.id) ? 'Il campo ha pesate del raccolto: eliminale prima da Pesate del raccolto.' : S.suolo.some(a => a.campoId === c.id) ? 'Il campo ha analisi del suolo: eliminale prima dalla scheda del campo.' : null,
  },
  // Analisi del suolo di un campo (1.91.0): valori del rapporto del laboratorio, con il PDF allegato
  suolo: {
    title: 'Analisi del suolo', icon: 'flask-conical',
    fields: () => {
      const out = [
        { k: 'campoId', l: 'Campo', t: 'select', opts: oCampi, req: 1, blank: 'Scegli' },
        { k: 'data', l: 'Data del campione', t: 'date', req: 1, half: 1 },
        { k: 'profondita', l: 'Profondità', half: 1, list: ['0-30 cm', '30-60 cm'], ph: 'Es. 0-30 cm' },
        { k: 'nome', l: 'Laboratorio e numero del rapporto', ph: 'Es. Laboratorio, rapporto 123' },
        { k: 'punto', l: 'Punto del prelievo', ph: 'Es. metà campo, lato nord' }];
      let sez = '';
      VOCI_SUOLO.forEach(([k, l, u, s]) => { if (s !== sez) { sez = s; out.push({ k: 'sz_' + k, l: s, t: 'section' }); } out.push({ k, l, t: 'number', third: 1, unit: u || undefined, hint: ['argilla', 'ph', 'n'].includes(k) ? ' ' : undefined }); });
      return out.concat([{ k: 'note', l: 'Note', t: 'textarea' }, { k: 'allegati', l: 'Rapporto del laboratorio', t: 'box' }]);
    },
    defaults: () => ({ data: today(), profondita: '0-30 cm' }),
    onChange(ch, v) {
      if (ch === null) boxAllegati({ l: 'Rapporto del laboratorio (PDF o foto)', scan: false });
      const t = tessitura(v), r = reazione(v.ph), cn = rapportoCN(v);
      setHint('argilla', t ? 'Terreno: ' + t.toLowerCase() : ' '); setHint('ph', r ? 'Terreno ' + r : ' '); setHint('n', cn ? 'Rapporto C/N ' + nf(cn, 1) : ' ');
    },
    validate: erroreSuolo,
    save: (id, v) => { VOCI_SUOLO.forEach(([k]) => { if (v[k] === null || v[k] === '') delete v[k]; }); return salvaAllegati(id, v, 'suolo'); },
  },
};
