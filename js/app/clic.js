import { $ } from '../util.js';
import { closeSheet } from '../ui.js';
import { mano, segnaMano } from '../automazioni.js';
import { dimentica, ricorda } from '../ridisegno.js';
import { qdAct } from '../views/quaderno.js';
import { fvAct } from '../views/fotovoltaico.js';
import { onAct as contiAct } from '../views/conti.js';
import { arAct } from '../views/archivio.js';
import { auAct } from '../views/automatico.js';
import { rpAct } from '../views/report.js';
import { nzAct } from '../views/notizie.js';
import { avAct } from '../avvisi.js';
import { scAct } from '../views/sicurezza.js';
import { snAct } from '../views/scansioni.js';
import { erAct } from '../views/errori.js';
import { closeTn } from './menu.js';
import { chieste } from './disegno.js';
import { nonRiuscita } from './errori-azioni.js';
import { AZIONI_PAGINE } from './azioni-pagine.js';
import { AZIONI_REGISTRO } from './azioni-registro.js';
import { AZIONI_MAPPA } from './azioni-mappa.js';
import { AZIONI_AZIENDA } from './azioni-azienda.js';

// Clic: ogni pulsante ha data-act; qui si trova la sua azione. Prima le azioni con un nome loro (azioni-*.js), poi quelle
// delle pagine che hanno un prefisso (c-, ar-, lib-…) e le gestisce la pagina
const AZIONI = new Map(Object.entries({ ...AZIONI_PAGINE, ...AZIONI_REGISTRO, ...AZIONI_MAPPA, ...AZIONI_AZIENDA }));

// [prefisso, chi la gestisce]: vale il primo che combacia. Le pagine pesanti si caricano solo quando servono
const PREFISSI = [
  ['er-', erAct], ['sn-', snAct], ['rp-', rpAct], ['sc-', scAct], ['nz-', nzAct], ['au-', auAct], ['av-', avAct], ['ar-', arAct],
  ['p3d', (a, b, d) => import('../views/progetto3d.js').then(x => x.p3dAct(a, b, d))],
  ['lib-', (a, b, d) => import('../views/libretto.js').then(x => x.libAct(a, b, d))],
  ['qd-', qdAct], ['fv-', fvAct],
  ['tr-', (a, b, d) => import('../views/tracciabilita.js').then(x => x.trAct(a, b, d))],
  ['mf-', (a, b, d) => import('../views/magfatture.js').then(x => x.mfAct(a, b, d))],
  ['inv-', (a, b, d) => import('../views/inventario.js').then(x => a === 'inv-apri' ? x.apri() : x.invAct(a, b, d))],
  ['c-', contiAct],
];
/** Chi gestisce le azioni di una pagina, dal nome del data-act (niente = nessuno). */
export function gestorePagina(a) {
  if (a === 'tsort' || a === 'texp') return contiAct;   // tabelle dei Conti
  if (a === 'p3dFile') return null;   // è una casella: caselle.js
  const p = PREFISSI.find(([x]) => a.startsWith(x)); return p ? p[1] : null;
}
export const haAzione = a => AZIONI.has(a) || !!gestorePagina(a);

// Le azioni a mano (non quelle del Centro automatico, au-) si segnano: quello che scrivono non va nel diario di un giro in corso
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-act]'), prima = chieste;
  // un pulsante della pagina si prende quello che c'è scritto nel suo riquadro (Aggiungi, Salva, Ripristina…): al ridisegno non si rimette
  // ("Mostra altre" allunga solo l'elenco: quello che è scritto resta)
  const tolto = b && b.dataset.act !== 'c-tAltre' && /^(BUTTON|A)$/.test(b.tagName) && $('#view').contains(b) ? dimentica(b.closest('.card') || b.closest('form') || $('#view')) : null;
  const p = clic(e); if (tolto) Promise.resolve(p).catch(() => { }).then(() => { if (chieste === prima) ricorda(tolto); });   // niente ridisegno: il testo è ancora lì, non salvato
  if (b && !String(b.dataset.act).startsWith('au-')) mano(p);
});
['change', 'input', 'submit', 'drop'].forEach(ev => document.addEventListener(ev, segnaMano, true));
async function clic(e) {
  const b = e.target.closest('[data-act]');
  if (!e.target.closest('.tn-dd')) closeTn();
  if (!b) {
    if (e.target.id === 'sheet') closeSheet();
    if (!e.target.closest('#layerMenu,[data-act=mapLayers]')) { const m = $('#layerMenu'); if (m) m.hidden = true; }
    if (!e.target.closest('.mapsearch')) { const r = $('#mapResults'); if (r) r.hidden = true; }
    return;
  }
  const a = b.dataset.act; const d = b.dataset;
  if (b.tagName === 'INPUT' && (b.type === 'checkbox' || b.type === 'radio' || b.type === 'file')) return;
  try {
    const azione = AZIONI.get(a); if (azione) return azione(b, d);
    const pagina = gestorePagina(a); if (pagina) return pagina(a, b, d).catch(nonRiuscita);
  } catch (err) { nonRiuscita(err); }
}
