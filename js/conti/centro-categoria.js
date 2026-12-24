// A quale centro di costo va una categoria: lo usano i centri di costo (centri.js) e il registro dei beni (beni.js)
import { cfg, DA_CLASSIFICARE, CAT_RETTIFICA } from './dati-base.js';

/* ---------------- centro predefinito di una categoria ---------------- */
const R_ACQ = [
  ['segue', /spese accessorie|^differenze non dettagliate/i],
  ['finanza', /banc|commission|interess|finanziam|mutu|fideiuss|oneri finanz/i],
  ['inv', /materiali edili|calcestruzz|investiment|cespit|costruzion|acquisto bestiame|macchine nuove|acquisto (di )?(mezzi|macchin|trattor|attrezz)/i],
  ['stalla', /mangim|foragg|integrat|additiv|(?<!fito)farmac|veterin|medicin|fecondaz|azoto|seme anim|igiene|mungit|latte|bestiame|acquisto (di )?(capi|animali|bovin|manz|vacc)|controll[io] funzional|selezione|genetic|lettier|segatur|paglia|attrezzature ed elettronica|collar|podolog|pareggio|smaltimento (carcass|animal)|carcass/i],
  ['campagna', /sement|piantin|concim|ammendant|fertiliz|fitofarm|diserb|antiparassit|contoterz|lavorazion|terzist|affitt.*terren|fitti? (di )?terren|affitti passivi|irrigaz|consorzio di bonifica|bonifica|teli|film|spago|rete per|essicca|stoccaggio cereal/i],
  ['generali', /commercialist|consulen|paghe|elaborazione|telefon|internet|postal|cancelleri|assicuraz|tass|impost|\bimu\b|bollo|associativ|associazion|sindac|abbonament|software|vestiario|dpi|animali domestici|pulizia uffic|spese generali|formazione|corsi|certificaz|pubblicit|rappresentanz/i],
  ['comuni', /rifiut|carburant|gasolio|lubrific|ricamb|manutenz|riparaz|lavori e riparaz|tubi|idraulic|energia|elettric|acqua|gas\b|metano|noleggi|leasing|pneumat|attrezz|ferrament|trasport|officina|utensil|materiale elettric/i],
];
const R_VEN = [
  ['finanza', /interess|banc|proventi finanz/i],
  ['no', /plusvalen|cession|vendita di (mezzi|macchin|attrezz)|rimbors|indennizz|risarc|sopravvenien/i],
  ['stalla', /latte|premi|trattenut|vitell|bovin|vacc|manz|torell|animali|letame|liquame|digestat|stallatico/i],
  ['campagna', /cereal|foragg|mais|orzo|frument|grano|soia|fieno|insilat|paglia|erba|servizi|contoterz|prestaz|lavoraz|noleggi|contribut|\bpac\b|psr|sement/i],
  ['generali', /energia|fotovolt|biogas|altri prodotti|affitt/i],
];
/** Centro predefinito di una categoria (dal nome). */
export function centroPredefinito(tipo, categoria) {
  const c = String(categoria || '');
  if (tipo !== 'Vendita' && (c === CAT_RETTIFICA)) return 'segue';
  if (c === DA_CLASSIFICARE) return 'comuni';
  for (const [v, re] of tipo === 'Vendita' ? R_VEN : R_ACQ) if (re.test(c)) return v;
  return tipo === 'Vendita' ? 'generali' : 'comuni';
}
/** Centro di una categoria: scelta a mano (cfg.cdcCat) o predefinita. */
export const centroCategoria = (tipo, categoria) => ((cfg().cdcCat || {})[tipo + '|' + categoria]) || centroPredefinito(tipo, categoria);
