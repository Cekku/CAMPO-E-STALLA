// Conti della copia di sicurezza sul PC (1.80.0): senza import, così li usano sia l'app (copia-pc.js)
// sia la prova di ripristino in Node (strumenti/copie/prova-ripristino.mjs) e le prove (prove/copia-pc.test.mjs).

const ID_ALLEGATO = /^(conti\/)?[A-Za-z0-9_-]{1,100}$/;

/** Allegati nominati dalle registrazioni: { id: tipo }. Campo "allegati" [{id, tipo}] di ogni raccolta e originali
 *  dei Conti con la copia nell'app (econfig "do-<impronta>", copia: true → "conti/<impronta>").
 *  Uguale ad allegati_di di strumenti/archivio/copie.py. */
export function allegatiDi(dati) {
  const visti = {};
  for (const [col, righe] of Object.entries(dati || {})) {
    if (!Array.isArray(righe)) continue;
    for (const r of righe) {
      if (!r || typeof r !== 'object') continue;
      if (Array.isArray(r.allegati)) for (const a of r.allegati) if (a && typeof a.id === 'string' && ID_ALLEGATO.test(a.id) && !(a.id in visti)) visti[a.id] = a.tipo || '';
      if (col === 'econfig' && String(r.id || '').startsWith('do-') && r.copia === true && typeof r.impronta === 'string') {
        const id = 'conti/' + r.impronta; if (ID_ALLEGATO.test(id) && !(id in visti)) visti[id] = r.mime || '';
      }
    }
  }
  return visti;
}

/** Quante registrazioni deve rimettere "Carica copia" (app.js, restore): tutte quelle con l'id, tranne gli errori dell'app. */
export function attesi(dati, cols) {
  const o = {};
  for (const c of cols) if (c !== 'errori') o[c] = (Array.isArray(dati && dati[c]) ? dati[c] : []).filter(x => x && x.id).length;
  return o;
}

/** Confronto fra le registrazioni attese e quelle trovate dopo il ripristino, raccolta per raccolta. */
export function confronta(att, trov) {
  const righe = Object.keys(att).map(col => ({ col, attesi: att[col], trovati: (trov && trov[col]) || 0 })).map(r => Object.assign(r, { ok: r.attesi === r.trovati }));
  const somma = k => righe.reduce((s, r) => s + r[k], 0);
  return { ok: righe.every(r => r.ok), righe, diverse: righe.filter(r => !r.ok).map(r => r.col), attese: somma('attesi'), trovate: somma('trovati') };
}

/** È ora di rifarla? ultima = "AAAA-MM-GG" o null; ogni = giorni. */
export function dovuta(ultima, oggi, ogni) {
  if (!ultima) return true;
  const g = Math.round((Date.parse(oggi + 'T12:00:00Z') - Date.parse(String(ultima).slice(0, 10) + 'T12:00:00Z')) / 864e5);
  return !(g < ogni);
}

/** Registrazioni tranne lo stato della copia stessa (econfig "copia-pc"), che c'è anche in un browser vuoto (1.84.0).
 *  Uguale a registrazioni_vere di strumenti/archivio/copie.py. */
export function registrazioniVere(dati) {
  let n = 0;
  for (const [c, v] of Object.entries(dati || {})) if (Array.isArray(v) && !c.startsWith('_')) n += v.filter(r => !(c === 'econfig' && r && r.id === 'copia-pc')).length;
  return n;
}

/** Una copia di n registrazioni è troppo piccola rispetto a quella prima (meno della metà)? Uguale a troppo_piccola di copie.py. */
export const SOGLIA_PICCOLA = 0.5;
export const troppoPiccola = (n, prima) => prima > 0 && n < prima * SOGLIA_PICCOLA;

/** Per la prova di ripristino: perché questa copia non va bene ('' = va bene). prima = { nome, registrazioni } della copia
 *  precedente nella cartella, o null. Una copia quasi vuota non deve dare "ok" (30/11/2026: "ok" con 1 registrazione su 1). */
export function difettoCopia(dati, prima) {
  if (!registrazioniVere(dati)) return "è vuota: c'è solo lo stato della copia, non i dati dell'azienda";
  const n = Object.entries(dati || {}).reduce((s, [c, v]) => s + (Array.isArray(v) && !c.startsWith('_') ? v.length : 0), 0);
  if (prima && troppoPiccola(n, prima.registrazioni)) return `ha solo ${n} registrazioni contro ${prima.registrazioni} della copia prima (${prima.nome})`;
  return '';
}
