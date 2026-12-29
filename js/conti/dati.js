// Dati del modulo Conti: la porta d'ingresso per le pagine. I calcoli stanno su tre piani e si richiamano solo verso il basso:
// dati-base.js (impostazioni e fatture) → dati-anno.js (prospetti dell'anno) → rls.js e centri.js → qui (parametri e PLV).
// Chi sta sotto (beni, rls, centri…) usa dati-base e dati-anno, mai questo file: lo controlla prove/intrecci.test.mjs.
import { N, today } from '../util.js';
import { calcolaParametri } from './analisi.js';
import { memo, righeAnno, anniBilancio, anniFatture } from './dati-base.js';
import { calc, ind, datiTecnici, datiFino, ceAl, dipendenze } from './dati-anno.js';
import { rls } from './rls.js';
import { centri } from './centri.js';

export * from './dati-base.js';
export * from './dati-anno.js';

/** Parametri dell'anno. Con un bilancino di metà anno quelli che usano il conto economico prendono litri e giorni dello stesso periodo. */
export const parametri = y => memo('par' + y, dipendenze(), () => {
  const t = datiTecnici(y), F = Object.assign({}, t.F, plvAnno(y)), c = calc(y); const P = calcolaParametri(c, ind(y), t.val, F);
  const al = c.has.ce ? ceAl(y) : ''; if (!al || al >= today()) return P;
  const senza = calcolaParametri(Object.assign({}, c, { has: Object.assign({}, c.has, { ce: false }) }), ind(y), t.val, F), parte = calcolaParametri(c, ind(y), datiFino(y, al), F);
  return Object.fromEntries(Object.keys(P).map(k => [k, senza[k] == null || k === 'costo_pieno' ? parte[k] : P[k]]));
});

// alimenti comprati: categorie delle fatture di acquisto (mangimi, materie prime, integratori, foraggi)
const ALIMENTI = /mangim|materie prime|integrat|additiv|foragg|alimen/i;
/** PLV, spese varie, reddito lordo standard e costi della campagna dell'anno (dalle fatture e dai centri di costo). */
export const plvAnno = y => Object.assign({}, memo('plv' + y, dipendenze(), () => calcolaPlv(y)));
function calcolaPlv(y) {
  const r = rls(y); if (!r.plv) return {};
  const alimAcq = righeAnno(y).filter(x => x.tipo === 'Acquisto' && ALIMENTI.test(x.categoria || '')).reduce((t, x) => t + N(x.importo), 0);
  let campagna = null; try { campagna = centri(y).R.campagna.costi; } catch (e) { campagna = null; }
  return { plv: r.plv, sv: r.sv, rls: r.rls, pac: r.pac, alimAcq: alimAcq || null, campagna };
}

/** Anni da mostrare nei prospetti: quelli con dati, fino all'anno scelto (al massimo 5). */
export function anniProspetto(fino, conFatture = false) {
  const tutti = [...new Set([...anniBilancio(), ...(conFatture ? anniFatture() : []), fino])].filter(y => y <= fino).sort((a, b) => a - b);
  const out = tutti.slice(-5); if (!out.length) out.push(fino);
  return out;
}
