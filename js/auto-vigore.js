// Avviso di calo del vigore nel Centro automatico (1.97.0): una volta al giorno guarda le immagini nuove del satellite su ogni campo e, se il
// vigore è sceso in modo marcato senza un lavoro che lo spieghi, lo mette in "Da controllare". Le regole sono in calo.js.
// Raccolta `satellite` (si sincronizza, così il lavoro di un dispositivo vale per tutti): `vg-<campo>` = { f, u, serie, avviso?, no? }
// (f = impronta del confine, u = ultima immagine guardata, no = calo già guardato e scartato), `giro` = { giorno }, `zn-<campo>` = zone (ndvimappa.js).
// Nei record niente ore né nomi di dispositivi: due dispositivi che fanno lo stesso conto scrivono la stessa cosa. bulkPut non salva la base: vale
// l'ultimo che invia, e un avviso perso così torna al giro completo dopo.
import { S } from './state.js';
import * as store from './store.js';
import { registra, vai } from './automazioni.js';
import { today, addDays, fd, nf } from './util.js';
import { colturaAlla } from './domain.js';
import { scene, valoriCampo } from './ndvi.js';
import { improntaGeom } from './zone.js';
import { valoreData, matura, inRiposo, cali, doveSceso, avvisoVivo } from './calo.js';

const COL = 'satellite', GIRO = 'giro', INSIEME = 4;   // campi alla volta
const d2 = v => v.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const mappa = () => new Map(S[COL].map(x => [x.id, x]));
const senzaId = r => { const { id, ...d } = r || {}; return d; };
const seguiti = oggi => S.campi.filter(c => c.geom && !matura(colturaAlla(c, oggi), oggi));
let prove = { giorno: '', n: 0 };   // giri di oggi con errori, su questo dispositivo
const risparmio = () => !!(globalThis.navigator && navigator.connection && navigator.connection.saveData);

// Immagini nuove di un campo: la prima volta bastano 4 date serene, poi solo quelle dopo l'ultima guardata. Una data guasta si salta: se è recente
// si riprova (u resta prima di lei), dopo due giorni si lascia perdere. Nessuna data letta = errore (rete o servizio giù): non si scrive niente.
async function aggiorna(c, list, serve) {
  const f = improntaGeom(c.geom), v = S[COL].find(x => x.id === 'vg-' + c.id), r = v && v.f === f ? senzaId(v) : { f, u: '', serie: [] };   // confine cambiato: si ricomincia
  const nuove = list.filter(s => s.data > r.u).slice(0, 8); if (!nuove.length) return null;
  const serie = []; let lette = 0, errore = null, u = list[0].data;
  for (const s of nuove) {
    if (serie.length >= 4) break; let d;
    try { d = await valoriCampo(c, s, serve); } catch (e) { errore = e; if (s.data >= addDays(today(), -2)) u = addDays(s.data, -1); continue; }
    if (!d) return 'tempo'; lette++; const x = valoreData(d); if (x) serie.push({ d: s.data, ...x });
  }
  if (errore && !lette) throw errore;
  const nuovi = new Set(serie.map(x => x.d));
  return { col: COL, id: 'vg-' + c.id, data: Object.assign(r, { u, serie: [...r.serie.filter(x => x.d >= addDays(list[0].data, -75) && !nuovi.has(x.d)), ...serie].sort((a, b) => a.d.localeCompare(b.d)).slice(-30) }) };
}
// Un calo trovato sulle medie: si guardano i punti del campo nelle tre date e si scrive l'avviso (o che non era niente)
async function verifica(k, list, serve) {
  const id = 'vg-' + k.campo.id, r = senzaId(S[COL].find(x => x.id === id)), segno = k.dal + '|' + k.al, sc = [k.dal, k.primo, k.al].map(d => list.find(x => x.data === d));
  if (sc.some(x => !x)) return null;
  const dd = await Promise.all(sc.map(s => valoriCampo(k.campo, s, serve))); if (dd.some(d => !d)) return 'tempo';
  const z = doveSceso(...dd);
  if (!z) return { col: COL, id, data: Object.assign(r, { no: segno }) };
  delete r.no; return { col: COL, id, data: Object.assign(r, { avviso: { dal: k.dal, primo: k.primo, al: k.al, coltura: k.coltura, v0: k.v0, v1: k.v1, zona: k.zona, ...z } }) };
}
const daGuardare = (campi, oggi) => {
  const m = mappa(), serie = new Map(campi.map(c => [c.id, m.get('vg-' + c.id)]).filter(([, r]) => r && r.serie).map(([id, r]) => [id, r.serie]));
  return cali(campi, serie).filter(k => { const r = m.get('vg-' + k.campo.id), a = r.avviso; return r.no !== k.dal + '|' + k.al && !(a && (a.dal === k.dal || avvisoVivo(k.campo, r, oggi))); });   // un avviso per calo
};

registra({
  id: 'vigore-calo', nome: 'Calo del vigore dal satellite', area: 'campagna',
  descr: 'Una volta al giorno guarda le immagini nuove del satellite: se in un campo il vigore scende di colpo e non c\'è un lavoro registrato che lo spieghi, te lo segnala. Fermo dal 15 novembre a fine febbraio e quando la coltura matura.',
  raccolte: [],   // tiene solo i suoi conti: niente da annullare, niente nel diario
  apriPagina: { area: 'campagna', tab: 'mappa' },
  pronta(ctx) {
    const oggi = today(); if (!S.campi.some(c => c.geom)) return 'Nessun campo con il confine disegnato.';
    if (inRiposo(oggi)) return 'Fermo fino a fine febbraio: in inverno il vigore scende da solo.';
    if (ctx.auto && (S[COL].find(x => x.id === GIRO) || {}).giorno === oggi) return false;   // già fatto oggi, da questo dispositivo o da un altro
    if (!seguiti(oggi).length) return 'Nessun campo con una coltura da controllare adesso (senza coltura, in maturazione o già raccolta).';
    if (globalThis.navigator && navigator.onLine === false) return 'Senza rete: le immagini si guardano appena torna.';
    if (ctx.auto && risparmio()) return 'Risparmio dati acceso su questo telefono: le immagini le guarda un altro dispositivo, oppure premi Avvia.';
    return true;
  },
  async esegui(ctx) {
    const oggi = today(), campi = seguiti(oggi), fine = Date.now() + (ctx.auto ? 45e3 : 150e3), serve = () => Date.now() < fine; let letti = 0, falliti = 0, daFare = 0, nuovi = 0;
    if (S.campi.length) for (const r of S[COL].filter(x => /^(vg|zn)-/.test(x.id) && !S.campi.some(c => c.id === x.id.slice(3)))) await store.remove(COL, r.id);   // campi eliminati
    let list; try { list = await scene(campi.map(c => c.geom), { dal: addDays(oggi, -60), al: oggi }); } catch (e) { return { salvati: 0, note: 'Satellite non raggiungibile: riprovo al prossimo giro' }; }
    if (prove.giorno !== oggi) prove = { giorno: oggi, n: 0 };
    for (let i = 0; i < campi.length; i += INSIEME) {
      if (!serve() || (falliti >= 8 && !letti && !prove.n)) { daFare += campi.length - i; break; }   // il resto al giro dopo: intanto il Centro resta libero (al secondo tentativo si provano tutti)
      const esiti = await Promise.all(campi.slice(i, i + INSIEME).map(c => aggiorna(c, list, serve).catch(() => { falliti++; return null; })));
      daFare += esiti.filter(x => x === 'tempo').length;
      const righe = esiti.filter(x => x && x !== 'tempo'); if (righe.length) { await store.bulkPut(righe); letti += righe.length; }
    }
    // niente errori ma tempo finito: si continua al giro dopo. Con errori si riprova una volta, poi per oggi basta: un'immagine guasta non deve fermare gli avvisi degli altri campi
    if (falliti) prove.n++; const basta = prove.n >= 2, ancora = () => ({ salvati: 0, note: `Satellite: ${daFare + falliti} campi ancora da guardare, continuo al prossimo giro` });
    if (daFare && !(falliti && basta)) return ancora();
    for (const k of daGuardare(campi, oggi)) {
      let r; try { r = await verifica(k, list, serve); } catch (e) { falliti++; continue; }
      if (r === 'tempo') { daFare++; break; } if (r) { await store.bulkPut([r]); if (r.data.avviso && r.data.avviso.al === k.al) nuovi++; }
    }
    if (!nuovi && daFare && !falliti) return ancora();
    if (!daFare && (!falliti || basta) || (falliti && basta)) if ((S[COL].find(x => x.id === GIRO) || {}).giorno !== oggi) await store.put(COL, GIRO, { giorno: oggi });
    if (!nuovi && falliti) return basta ? { salvati: 0, note: `Satellite: ${falliti} campi non letti per un errore del servizio, riprovo domani` } : ancora();
    return { salvati: 0, note: nuovi ? `${nuovi} ${nuovi === 1 ? 'campo' : 'campi'} con il vigore sceso` : letti ? `Immagini nuove su ${letti} ${letti === 1 ? 'campo' : 'campi'}: nessun calo` : 'Nessuna immagine nuova' };
  },
  dubbi() {
    const oggi = today(), out = [];
    for (const r of S[COL]) {
      if (!r.avviso) continue; const c = S.campi.find(x => 'vg-' + x.id === r.id), a = r.avviso; if (!c || r.f !== improntaGeom(c.geom) || !avvisoVivo(c, r, oggi)) continue;
      const dove = a.tutto ? 'in tutto il campo' : `in una parte del campo (circa ${nf(a.ha, 1)} ettari, ${Math.round(a.quota * 100)}%${a.dove ? ', verso ' + a.dove : ''})`;
      out.push({
        id: `calo:${c.id}:${a.dal}`, testo: `${c.nome || 'Campo'} (${a.coltura}): vigore sceso ${dove}. ${a.zona ? 'Nei punti più deboli da' : 'Da'} ${d2(a.v0)} del ${fd(a.dal)} a ${d2(a.v1)} del ${fd(a.al)}.`,
        proposta: 'Vai a vedere: può essere sete, grandine, malattia, insetti o piante a terra. Se invece hai raccolto, sfalciato o lavorato, registra l\'attività e l\'avviso sparisce da solo.',
        apri: () => { vai({ area: 'campagna', tab: 'mappa' }); setTimeout(async () => (await import('./map.js')).showNdvi(c.id, { data: a.al, cfr: a.dal }), 250); },
      });
    }
    return out;
  },
});
