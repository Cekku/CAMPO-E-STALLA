// Allegati (fatture e foto degli interventi): copia sul dispositivo nella cache 'ces-allegati-1',
// copia online nello spazio file di Supabase (bucket privato 'allegati', cartella = id dell'azienda, regole in supabase/aggiornamento-allegati.sql).
// Nelle registrazioni resta solo { id, nome, tipo, kb }: i file si scaricano quando si aprono, non a ogni sincronizzazione.
import { uid, lsGet, lsSet } from './util.js';
import { sync, cloudClient, puoAllegati } from './store.js';

const CACHE = 'ces-allegati-1', BUCKET = 'allegati', CODA = 'ces.allegatiDaInviare';
export const MAX_MB = 12;
const chiave = id => new URL('./allegati/' + id, location.href).href;
const percorso = id => sync.farm.id + '/' + id;
export const NO_ALLEGATI = 'Il titolare non ti ha dato il permesso di vedere gli allegati (fattura e foto degli interventi).';
export const stato = { archivio: null, riservati: null }; // archivio: null = non provato, true = attivo, false = manca il bucket (SQL da eseguire)
// riservati: originali dei Conti (id "conti/…", js/conti/originali.js). Online solo se la cartella "conti" è riservata al titolare
// (supabase/aggiornamento-documenti-conti.sql, versione dello schema 6): fino ad allora restano sul dispositivo.
const riservato = id => String(id).startsWith('conti/');

async function salvaLocale(id, blob, tipo) {
  try { const c = await caches.open(CACHE); await c.put(chiave(id), new Response(blob, { headers: { 'content-type': tipo || blob.type || 'application/octet-stream' } })); } catch (e) { console.warn('allegato non salvato in locale', e); }
}
async function leggiLocale(id) { try { const c = await caches.open(CACHE); const r = await c.match(chiave(id)); return r ? await r.blob() : null; } catch (e) { return null; } }

// Foto ridotte a 2200 px in JPEG (una fattura resta leggibile e pesa 300-600 kB); i PDF restano come sono
async function riduci(file) {
  if (!/^image\//.test(file.type) || file.type === 'image/gif') return file;
  let img;
  try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { return file; }
  const k = Math.min(1, 2200 / Math.max(img.width, img.height));
  if (k === 1 && file.size < 900e3) return file;
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
  return b || file;
}

// Aggiunge un file: copia locale subito, invio online appena possibile. Restituisce i dati da tenere nella registrazione.
export async function aggiungi(file, nome) {
  if (!puoAllegati()) throw new Error(NO_ALLEGATI);
  if (file.size > MAX_MB * 1e6 && !/^image\//.test(file.type)) throw new Error(`Il file supera ${MAX_MB} MB: riducilo o fotografa le pagine.`);
  const blob = await riduci(file), id = uid();
  const tipo = blob.type || file.type || 'application/octet-stream';
  let n = nome || file.name || 'allegato'; if (tipo === 'image/jpeg' && !/\.jpe?g$/i.test(n)) n = n.replace(/\.[^.]+$/, '') + '.jpg';
  await salvaLocale(id, blob, tipo);
  lsSet(CODA, [...lsGet(CODA, []), id]);
  inviaInSospeso();
  return { id, nome: n, tipo, kb: Math.round(blob.size / 1024) };
}
export const daInviare = () => lsGet(CODA, []).filter(id => !riservato(id)).length;
/** Originale di un documento dei Conti: si tiene così com'è (niente riduzione), con l'id scelto da chi lo chiama. */
export async function conservaRiservato(id, blob, tipo) {
  await salvaLocale(id, blob, tipo);
  if (!lsGet(CODA, []).includes(id)) lsSet(CODA, [...lsGet(CODA, []), id]);
  inviaInSospeso();
}
/** Il file è su questo dispositivo? / È ancora in fila per andare online? (scansioni.js) */
export const presente = async id => !!(await leggiLocale(id));
export const inFila = id => lsGet(CODA, []).includes(id);
/** Controlla una volta se il database ha la cartella riservata dei Conti (versione dello schema 6 o più). */
export async function provaRiservati() {
  if (stato.riservati !== null) return stato.riservati;
  if (!sync.farm || !sync.user) return null;
  const { schemaVersion } = await import('./store.js'); const v = await entro(schemaVersion(), TEMPO_DOMANDA).catch(() => null);
  if (v == null) return null;
  stato.riservati = v >= 6; if (stato.riservati) inviaInSospeso();
  return stato.riservati;
}
// Controlla una volta se l'archivio online esiste (il bucket si crea con supabase/aggiornamento-allegati.sql)
export async function prova() {
  const sb = cloudClient(); if (!sb || !sync.user || !sync.farm || stato.archivio !== null || !puoAllegati()) return stato.archivio;
  const { error } = await sb.storage.from(BUCKET).list(sync.farm.id, { limit: 1 });
  stato.archivio = error ? (/not found/i.test(error.message || '') ? false : null) : true;
  return stato.archivio;
}

let invio = null;
const TEMPO_DOMANDA = 30e3;
// Un file rifiutato si rimanda solo dopo 10 minuti (la fila riparte a ogni sincronizzazione: rispedirebbe tutto ogni volta)
const fermi = new Map(), FERMO = 10 * 60e3;
export const sblocca = () => fermi.clear();      // "Riprova ora"
// Perché un file in fila non è ancora partito (id → testo dell'errore; '' = nessun errore): lo mostra scansioni.js (1.115.0)
const motivi = new Map();
export const motivo = id => motivi.get(id) || '';
const TEMPO_INVIO = 5 * 60e3;   // una richiesta rimasta appesa (app messa da parte da Android) non deve fermare la fila per sempre
const entro = (p, ms) => { let t; return Promise.race([p, new Promise((ok, ko) => { t = setTimeout(() => ko(new Error('tempo scaduto')), ms); })]).finally(() => clearTimeout(t)); };
const diRete = m => /failed to fetch|network|load failed|tempo scaduto|timeout/i.test(m);
export function inviaInSospeso() {
  if (invio) return invio;
  invio = (async () => {
    const sb = cloudClient();
    if (!sb || !sync.user || !sync.farm || !navigator.onLine || !puoAllegati()) return;
    // prima le scansioni: sono piccole e c'è chi le aspetta
    const scan = id => (String(id).startsWith('conti/scan-') ? 0 : 1);
    for (const id of lsGet(CODA, []).sort((a, b) => scan(a) - scan(b))) {
      if (riservato(id) && stato.riservati !== true) continue;
      if ((fermi.get(id) || 0) > Date.now()) continue;
      const blob = await leggiLocale(id);
      if (blob) {
        let error; try { ({ error } = await entro(sb.storage.from(BUCKET).upload(percorso(id), blob, { contentType: blob.type, upsert: true }), TEMPO_INVIO)); } catch (e) { error = e; }
        if (error) {
          const m = error.message || String(error); motivi.set(id, m); if (/bucket not found|not found|row-level security|violates/i.test(error.message || '')) stato.archivio = false; console.warn('allegato non inviato', error);
          if (diRete(m) || /bucket not found/i.test(m)) return;      // senza rete, o senza lo spazio online, non parte nessuno
          fermi.set(id, Date.now() + FERMO);
          continue;                   // un file rifiutato non deve fermare quelli dopo
        }
        stato.archivio = true; motivi.delete(id);
      }
      lsSet(CODA, lsGet(CODA, []).filter(x => x !== id));
    }
  })().catch(e => console.warn(e)).finally(() => { invio = null; });
  return invio;
}
window.addEventListener('online', () => inviaInSospeso());

// Il file: dalla copia locale, altrimenti dall'archivio online (e da quel momento resta anche sul dispositivo)
export async function apri(a) {
  if (!puoAllegati()) throw new Error(NO_ALLEGATI);
  let blob = await leggiLocale(a.id);
  if (!blob) {
    const sb = cloudClient();
    if (!sb || !sync.farm) throw new Error('Il file è su un altro dispositivo: collega l\'azienda per scaricarlo.');
    const { data, error } = await sb.storage.from(BUCKET).download(percorso(a.id));
    if (error || !data) throw new Error(navigator.onLine ? 'File non trovato nell\'archivio online: forse il dispositivo che l\'ha caricato non l\'ha ancora inviato.' : 'Sei offline e il file non è su questo dispositivo.');
    blob = data.type ? data : new Blob([data], { type: a.tipo });
    await salvaLocale(a.id, blob, a.tipo);
  }
  return blob.type ? blob : new Blob([blob], { type: a.tipo });
}
// Vista dentro l'app: le foto come immagini, i PDF disegnati pagina per pagina con pdf.js
// (Chrome su Android non mostra i PDF in una scheda: li scaricherebbe soltanto)
let urlAperto = null;
export async function mostra(a, el) {
  const blob = await apri(a);
  if (urlAperto) URL.revokeObjectURL(urlAperto);
  urlAperto = URL.createObjectURL(blob);
  const scarica = `<a class="btn ghost sm" href="${urlAperto}" download="${a.nome.replace(/"/g, '')}">Scarica il file</a>`;
  if (!/pdf/i.test(blob.type || a.tipo)) { el.innerHTML = `<img class="all-img" src="${urlAperto}" alt="">${scarica}`; return; }
  el.innerHTML = `<div class="all-pdf"></div>${scarica}`;
  const { pdfLibrary } = await import('./conti/pdftext.js');
  const lib = await pdfLibrary(), pdf = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise, box = el.querySelector('.all-pdf');
  const w = Math.min(1600, (box.clientWidth || 360) * Math.min(2, devicePixelRatio || 1));
  for (let i = 1; i <= Math.min(pdf.numPages, 12) && box.isConnected; i++) {
    const p = await pdf.getPage(i), vp = p.getViewport({ scale: w / p.getViewport({ scale: 1 }).width });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height); box.appendChild(c);
    await p.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  }
}
export async function elimina(id) {
  try { const c = await caches.open(CACHE); await c.delete(chiave(id)); } catch (e) { }
  lsSet(CODA, lsGet(CODA, []).filter(x => x !== id));
  const sb = cloudClient();
  if (sb && sync.farm && navigator.onLine) await sb.storage.from(BUCKET).remove([percorso(id)]).catch(() => { });
}
// Come elimina, ma senza rete (o con un errore) la copia online resta in un elenco e si toglie appena si può (scansioni.js)
const TOGLIERE = 'ces.allegatiDaTogliere';
export const daTogliere = () => lsGet(TOGLIERE, []).length;
export async function eliminaSicuro(id) {
  if (!lsGet(TOGLIERE, []).includes(id)) lsSet(TOGLIERE, [...lsGet(TOGLIERE, []), id]);
  lsSet(CODA, lsGet(CODA, []).filter(x => x !== id));
  try { const c = await caches.open(CACHE); await c.delete(chiave(id)); } catch (e) { }
  return togliInSospeso();
}
export async function togliInSospeso() {
  const sb = cloudClient(), L = lsGet(TOGLIERE, []); if (!L.length || !sb || !sync.farm || !sync.user || !navigator.onLine) return;
  try { const { error } = await entro(sb.storage.from(BUCKET).remove(L.map(percorso)), TEMPO_DOMANDA); if (!error) lsSet(TOGLIERE, lsGet(TOGLIERE, []).filter(x => !L.includes(x))); } catch (e) { }
}
// Da base64 (la foto che arriva dalla pagina di lettura delle fatture) a file
export function daBase64(b64, tipo, nome) {
  const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new File([u8], nome || 'fattura.jpg', { type: tipo || 'image/jpeg' });
}
