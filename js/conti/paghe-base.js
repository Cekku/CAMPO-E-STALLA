// Personale, base: mesi e periodi, tipi di pagamento, nomi dei dipendenti e quando due movimenti sono lo stesso
import { S } from '../state.js';
import { MESI_NOMI, addDays, today, diff } from '../util.js';

export const periodo = (anno, mese) => `${anno}-${String(mese).padStart(2, '0')}`;
export const nomeMese = p => { const [y, m] = p.split('-').map(Number); return (m === 13 ? 'Tredicesima' : m === 14 ? 'Quattordicesima' : MESI_NOMI[m - 1]) + ' ' + y; };
export const meseCorto = p => { const [y, m] = p.split('-').map(Number); return (m > 12 ? (m === 13 ? '13ª' : '14ª') : MESI_NOMI[m - 1].slice(0, 3)) + ' ' + String(y).slice(2); };
export const slug = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '');
export const chiaveDip = c => c.cf && /^[A-Z0-9]{16}$/.test(c.cf) ? c.cf : 'N-' + slug(c.nome);
// fine del periodo: la tredicesima si paga a dicembre, la quattordicesima a giugno/luglio
export const finePeriodo = p => { const [y, m] = p.split('-').map(Number); const mm = m === 13 ? 12 : m === 14 ? 6 : m; return addDays(`${mm === 12 ? y + 1 : y}-${String(mm === 12 ? 1 : mm + 1).padStart(2, '0')}-01`, -1); };
export const inizioPeriodo = p => { const [y, m] = p.split('-').map(Number); const mm = m === 13 ? 12 : m === 14 ? 6 : m; return `${y}-${String(mm).padStart(2, '0')}-01`; };
// mese reale di pagamento: tredicesima a dicembre, quattordicesima a giugno
export const meseRif = p => { const [y, m] = p.split('-').map(Number); return m === 13 ? `${y}-12` : m === 14 ? `${y}-06` : p; };
export const meseSucc = p => { const [y, m] = p.split('-').map(Number); return m >= 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };

export const TIPI_PAG = { stipendio: 'Stipendio', anticipo: 'Anticipo sullo stipendio', prestito: 'Prestito al dipendente', rimborso: 'Restituzione di un prestito', f24: 'F24 (ritenute IRPEF)', contributi: 'Contributi INPS agricoli', fondo: 'Fondo pensione (TFR)', altro: 'Altro' };
export const CON_DIP = new Set(['stipendio', 'anticipo', 'prestito', 'rimborso']);
// come si recupera un anticipo / come rientra una rata di prestito
export const RECUPERO = { stipendio: 'Lo tolgo io dal bonifico dello stipendio', busta: 'Lo trattiene il consulente in busta paga' };
export const COME_RIMB = { stipendio: 'Tolta dal bonifico dello stipendio', busta: 'Trattenuta in busta paga', versato: 'Restituita dal dipendente (bonifico o contanti)' };

/** I movimenti che contano come stipendio pagato: bonifici, anticipi e rate tolte dal bonifico. */
export const contaComeStipendio = p => p.dip && (p.tipo === 'stipendio' || (p.tipo === 'anticipo' && p.recupero !== 'busta') || (p.tipo === 'rimborso' && p.come === 'stipendio'));

export const MODALITA = { bonifico: 'Bonifico', assegno: 'Assegno', contanti: 'Contanti', carta: 'Carta / altro mezzo tracciabile' };
export const cfgPaghe = () => Object.assign({ giornoStipendi: 20, giornoF24: 16 }, ((S.econfig.find(x => x.id === 'cfg') || {}).paghe) || {});

// nome confrontabile: parole maiuscole in ordine alfabetico ("Rossi Mario" = "MARIO ROSSI")
export const nomeChiave = n => String(n || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(Boolean).sort().join(' ');

export const periodoOk = p => /^\d{4}-(0[1-9]|1[0-4])$/.test(p || '');
/** Scadenza nell'anno in corso (o dopo): solo lì si controlla se manca da pagare qualcosa. */
export const inCorso = scad => String(scad || '').slice(0, 4) >= today().slice(0, 4);

/* ---------------- pagamenti doppi ---------------- */
export const giorni = (a, b) => Math.abs(diff(a, b));
// documento da cui viene un pagamento: l'impronta del file, altrimenti il nome del file (non per quelli scritti a mano)
export const origine = p => p.imp || (p.fonte && p.fonte !== 'a mano' ? p.fonte : '');
const idSenzaSpazi = s => String(s || '').replace(/\s/g, '').toUpperCase();
/** Due pagamenti uguali sono di sicuro lo stesso movimento: stesso identificativo della banca (CRO/TRN), oppure
 *  l'identificativo della contabile è scritto nella descrizione dell'estratto conto. */
export function stessoMovimento(a, b) {
  if (a.idBanca && b.idBanca) return idSenzaSpazi(a.idBanca) === idSenzaSpazi(b.idBanca);
  const dentro = (x, y) => idSenzaSpazi(x.idBanca).length >= 8 && idSenzaSpazi([y.descrizione, y.causale].join(' ')).includes(idSenzaSpazi(x.idBanca));
  return dentro(a, b) || dentro(b, a);
}
/** Due pagamenti uguali sono di sicuro due pagamenti veri: righe diverse dello stesso documento (lo stesso estratto
 *  o la stessa distinta li elenca tutti e due), oppure identificativi della banca diversi. */
export const pagamentiDistinti = (a, b) => (a.id !== b.id && !!origine(a) && origine(a) === origine(b)) || (!!a.idBanca && !!b.idBanca && idSenzaSpazi(a.idBanca) !== idSenzaSpazi(b.idBanca));
/** Codice di una coppia di pagamenti forse doppi (lo stesso in qualunque ordine). */
export const idCoppia = (a, b) => 'pg-doppio-' + [a.id, b.id].sort().join('+');

export const aliasDi = d => String((d && d.alias) || '').split(',').map(a => a.trim()).filter(Boolean);
