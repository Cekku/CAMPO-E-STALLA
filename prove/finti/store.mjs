// Archivio finto al posto di js/store.js: scrive solo in S (js/state.js), in memoria, e tiene l'elenco delle scritture.
import { S } from '../../js/state.js';

// Come quello vero (js/store.js put/bulkPut): senza id ne crea uno nuovo, e l'id passato vince su quello dentro i dati.
export const scritti = [];
let n = 0;
// Come quello vero: chi è in osservatori riceve (raccolta, id, versione di prima, cancellato) a ogni scrittura (Centro automatico).
export const osservatori = new Set();
const metti = (col, id, data) => {
  if (osservatori.size) { const prima = (S[col] || []).find(x => x.id === id) || null; for (const f of osservatori) f(col, id, prima, !data); }
  const a = (S[col] || []).filter(x => x.id !== id);
  if (data) a.push(Object.assign({}, data, { id }));
  S[col] = a;
};
export async function put(col, id, data) { const nid = id || 'finto-' + (++n); scritti.push(['put', col, nid]); metti(col, nid, data); return nid; }
export async function remove(col, id) { scritti.push(['remove', col, id]); metti(col, id, null); }
export async function bulkPut(rows) { for (const r of rows) { scritti.push(['put', r.col, r.id]); metti(r.col, r.id, r.data); } }
// Come quello vero (1.92.0): più record insieme, `via` = cancellato
export async function scriviInsieme(righe) { for (const r of righe) { scritti.push([r.via ? 'remove' : 'put', r.col, r.id]); metti(r.col, r.id, r.via ? null : JSON.parse(JSON.stringify(r.data))); } }
export const sync = { mode: 'local', farm: null, user: null, members: [] };
export const soloLettura = () => !!(sync.farm && sync.perm && sync.perm.role === 'lettore');
const ascolta = [];
export const onSync = f => { ascolta.push(f); };
export const avvisaSync = () => ascolta.forEach(f => f());      // le prove cambiano `sync` e poi avvisano
export const cloudConfig = () => null;
export const puoAllegati = () => !sync.farm || !sync.perm || sync.perm.role === 'titolare' || (sync.perm.role === 'membro' && sync.perm.allegati !== false);   // come quello vero
export const finto = { cloud: null, schema: 0 };      // le prove dell'invio online mettono qui il loro servizio finto
export const schemaVersion = () => finto.schema;
export const cloudClient = () => finto.cloud;
