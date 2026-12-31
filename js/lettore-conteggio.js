// Quante proposte del lettore dell'archivio erano giuste (1.116.0): il PC conta gli spostamenti confermati (smista.py, conteggio),
// qui si tengono i numeri per mese (econfig "lettore-conteggio", riservato) e se ne fa una sezione del Report del mese.
import { S } from './state.js';
import * as store from './store.js';
import { registra, controllaPonte } from './automazioni.js';
import { aggiungiSezione } from './report.js';
import { contiVisibili } from './conti/visibili.js';

export const ID = 'lettore-conteggio';
export const mesi = () => (S.econfig.find(x => x.id === ID) || {}).mesi || {};
let visto = 0;

registra({
  id: ID, nome: 'Proposte del lettore', area: 'archivio',
  descr: 'Conta quante volte cartella e nome proposti per i documenti nuovi erano già giusti: il conto è nel Report del mese',
  raccolte: [],
  async pronta(ctx) {
    if (!contiVisibili() || store.soloLettura() || (ctx.auto && Date.now() - visto < 6 * 3600e3)) return false;
    if (store.sync.mode === 'cloud' && (!store.sync.farm || store.sync.status !== 'ok')) return false;
    const AD = await import('./views/archivio-dati.js');
    if (AD.conf().prova || !AD.pcVicino()) return false;
    return (await controllaPonte(!ctx.auto)) === 'acceso' ? true : ctx.auto ? false : 'Il ponte del PC è spento.';
  },
  async esegui() {
    const AD = await import('./views/archivio-dati.js'), c = (await AD.chiamaPonte('/smista', { tempo: 60000 })).conteggio;
    visto = Date.now();
    if (!c) return { note: 'il programma dell\'archivio sul PC va aggiornato' };
    if (Object.keys(c).length && JSON.stringify(c) !== JSON.stringify(mesi())) await store.put('econfig', ID, { tipo: 'lettore', mesi: c });
    return { note: 'conteggio aggiornato' };
  },
});

const perc = (a, n) => (n ? Math.round(a / n * 100) : null);
/** Sezione del Report di un mese ("2026-12"), null se non si è archiviato niente dalle proposte. */
export function sezione(mese) {
  const m = mesi()[mese]; if (!m) return null;
  const righe = [['scansioni', 'Scansioni dal telefono'], ['file', 'File scaricati']].filter(([k]) => m[k] && m[k].n).map(([k, nome]) => ({ nome, n: m[k].n, cartella: perc(m[k].cartella, m[k].n), nomeOk: perc(m[k].nome, m[k].n), tutto: m[k].tutto, corretti: m[k].n - m[k].tutto }));
  if (!righe.length) return null;
  const n = righe.reduce((a, r) => a + r.n, 0), ok = righe.reduce((a, r) => a + r.tutto, 0);
  return { id: 'lettore', titolo: 'Lettore dei documenti', icona: 'folder-open', area: 'archivio', riservata: true,
    kpi: [{ l: 'Documenti archiviati', v: n, f: 'n' }, { l: 'Proposte giuste', v: perc(ok, n), f: 'n', u: '%' }, { l: 'Corretti da te', v: n - ok, f: 'n' }],
    tabelle: [{ id: 'lettore', title: 'Proposte del lettore', sheet: 'Lettore', cols: [{ k: 'nome', h: 'Da dove' }, { k: 'n', h: 'Documenti', fmt: 'n' }, { k: 'cartella', h: 'Cartella giusta %', fmt: 'n' }, { k: 'nomeOk', h: 'Nome giusto %', fmt: 'n' }, { k: 'corretti', h: 'Corretti', fmt: 'n' }], rows: righe }], note: [] };
}
aggiungiSezione({ id: 'lettore', calcola: c => (c.conti ? sezione(c.mese) : null) });
