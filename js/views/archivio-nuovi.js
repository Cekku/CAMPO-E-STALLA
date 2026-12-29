// Archivio → File nuovi (1.109.0): i file arrivati in Download con cartella e nome proposti dal programma sul PC
// (strumenti/archivio/smista.py). Niente si sposta da solo: ogni file va in archivio solo con "Sposta", e si può annullare.
import { bus, UI } from '../state.js';
import { esc, nf, fd } from '../util.js';
import { ic } from '../icons.js';
import { toast, arm } from '../ui.js';
import * as P from './archivio-dati.js';

const ROTTA = '/smista';
const PER_VOLTA = 15;
const bozze = new Map();        // impronta → { cartella, nome } scritti a mano e non ancora usati
let quanti = PER_VOLTA, tieni = 0, occupato = false;
const ridisegna = () => { if (bus.render) bus.render(); };
const giorno = s => { const d = new Date(s * 1000); return fd(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); };
const corta = p => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '';
const quando = s => (s ? fd(s.slice(0, 10)) + ' alle ' + s.slice(11, 16) : 'mai');
/** cartella dell'archivio dentro cui sta un percorso intero: le ultime parti, quelle che si leggono */
const dove = (p, cartelle) => { const c = String(p).replace(/\\/g, '/'); const k = c.slice(0, c.lastIndexOf('/')); return cartelle.filter(x => k.endsWith('/' + x)).sort((a, b) => b.length - a.length)[0] || corta(k); };

export function pagina() {
  const e = P.leggi(ROTTA);
  if (P.stato.v === 'spento') return '';
  if (e.carico) return '<div class="loading"><span class="spinner"></span>Chiedo al PC…</div>';
  if (e.err) {
    const vecchio = e.err.codice === 404;
    return `<div class="note-box bad">${ic('triangle-alert')}<span>${vecchio ? 'Il collegamento sul PC è di una versione vecchia: riaccendilo con <b>«Archivio - ponte riaccendi.bat»</b> (oppure riavvia il PC) e riprova.' : esc(e.err.message)} <button class="linkbtn" data-act="ar-riprova">Riprova</button></span></div>`;
  }
  const d = e.dati, lavora = d.cerco || d.in_corso;
  // mentre il PC lavora si richiede l'elenco; a riposo si rilegge quando ha più di 2 minuti (giro automatico delle 2 ore)
  if (d.cerco) aspetta(3000); else if (d.in_corso) aspetta(15000); else if (Date.now() - (e.ora || 0) > 120000) aspetta(50);
  const L = d.proposte.filter(p => !p.saltato), via = d.proposte.filter(p => p.saltato);
  const sicuri = L.filter(p => p.sicuro).length;
  const barra = `<div class="toolbar"><span class="muted small">${lavora ? '<span class="spinner"></span> Il PC sta lavorando sull\'archivio…' : 'Ultima ricerca: ' + esc(quando(d.quando))}</span><span class="sp"></span><button class="btn sm" data-act="ar-nCerca"${lavora ? ' disabled' : ''}>${ic('refresh-cw')}Cerca file nuovi</button></div>`;
  const spiega = `<p class="muted small">${ic('info')} Il PC guarda da solo i file scaricati ogni 2 ore e propone dove metterli. <b>Si sposta solo quello che premi tu</b>, e dall'elenco in fondo puoi annullare.</p>`;
  const elenco = L.length
    ? `<p class="muted small">${nf(L.length)} file da mettere a posto, ${nf(sicuri)} ${sicuri === 1 ? 'riconosciuto' : 'riconosciuti'} con certezza.</p><div class="ar-rvs">${L.slice(0, quanti).map(p => scheda(p)).join('')}</div>${L.length > quanti ? `<div class="btns"><button class="btn sm ghost" data-act="ar-nAltri">Mostra altri (${nf(L.length - quanti)})</button></div>` : ''}`
    : `<section class="card"><div class="empty">${ic('circle-check', 'big')}<b>Nessun file nuovo da mettere a posto</b><p>Quando scarichi un documento, compare qui.</p></div></section>`;
  // un solo elenco di cartelle per tutte le caselle
  const cartelle = `<datalist id="arn-cart">${d.cartelle.map(c => `<option value="${esc(c)}">`).join('')}</datalist>`;
  return barra + spiega + elenco + cartelle + fatti(d) + gia(d) + saltati(via);
}

function scheda(p) {
  const b = bozze.get(p.impronta) || {};
  const cart = b.cartella ?? p.cartella ?? '', nome = b.nome ?? p.nome;
  const altre = [p.cartella, ...p.altre].filter((c, i, a) => c && c !== cart && a.indexOf(c) === i);
  const k = p.impronta;
  return `<div class="card ar-rv ar-nuovo" id="arn-${k}"><div class="ar-prop"><div class="ar-ntesta"><span class="eyebrow">${esc(p.nome_file)}</span><span class="chip ${p.sicuro ? 'ok' : 'warn'}">${p.sicuro ? 'Sicuro' : 'Da controllare'}</span></div>
  <span class="muted small">In ${esc(corta(p.da))} dal ${esc(giorno(p.arrivato))}${p.motivo ? ' · ' + esc(p.motivo) : ''}</span>
  <div class="ar-form"><label class="ar-f2"><span>Cartella dell'archivio</span><input id="arnc-${k}" list="arn-cart" data-act="ar-nCampo" data-id="${k}" data-k="cartella" value="${esc(cart)}" placeholder="Scrivi una parola e scegli la cartella" autocomplete="off"></label>
  ${altre.length ? `<div class="ar-f2 ar-naltre"><span class="muted small">Oppure:</span>${altre.map(c => `<button type="button" class="btn sm ghost" data-act="ar-nCart" data-id="${k}" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
  <label class="ar-f2"><span>Nome del file</span><input id="arnn-${k}" data-act="ar-nCampo" data-id="${k}" data-k="nome" value="${esc(nome)}" autocomplete="off"></label></div>
  <div class="btns"><button class="btn sm primary" data-act="ar-nSposta" data-id="${k}"${occupato ? ' disabled' : ''}>${ic('check')}Sposta in archivio</button><button class="btn sm" data-act="ar-open" data-id="${k}">${ic('file-text')}Vedi il file</button><span class="sp"></span><button class="btn sm ghost" data-act="ar-nSalta" data-id="${k}" data-v="1">Non proporlo più</button></div></div></div>`;
}

function fatti(d) {
  if (!d.fatti.length) return '';
  return `<section class="card ar-nfatti"><div class="card-h"><h2>Spostati</h2></div>${d.fatti.map(r => `<div class="ar-nriga"><div><b>${esc(corta(r.a))}</b><span class="muted small">Da ${esc(corta(r.da.replace(/[\\/][^\\/]*$/, '')))} («${esc(corta(r.da))}») a ${esc(dove(r.a, d.cartelle))} · ${esc(quando(r.quando))}</span></div>${r.annullato ? '<span class="chip">Annullato</span>' : `<button class="btn sm" data-act="ar-nAnnulla" data-id="${esc(r.id)}"${occupato ? ' disabled' : ''}>Annulla</button>`}</div>`).join('')}</section>`;
}
function gia(d) {
  if (!d.gia.length) return '';
  return `<details class="card ar-ndet"><summary>${d.gia.length === 1 ? '1 file scaricato è già in archivio: non lo sposto' : nf(d.gia.length) + ' file scaricati sono già in archivio: non li sposto'}</summary>${d.gia.slice(0, 100).map(g => `<div class="ar-nriga"><div><b>${esc(g.nome_file)}</b><span class="muted small">C'è già come ${esc(g.dove)}</span></div></div>`).join('')}${d.gia.length > 100 ? `<p class="muted small">Ne vedi 100 di ${nf(d.gia.length)}.</p>` : ''}</details>`;
}
function saltati(L) {
  if (!L.length) return '';
  return `<details class="card ar-ndet"><summary>${nf(L.length)} file che hai scelto di non mettere in archivio</summary>${L.map(p => `<div class="ar-nriga"><div><b>${esc(p.nome_file)}</b></div><button class="btn sm ghost" data-act="ar-nSalta" data-id="${p.impronta}" data-v="0">Proponilo ancora</button></div>`).join('')}</details>`;
}

/* rilegge l'elenco fra un po', solo con la pagina aperta; ridisegna solo se è cambiato (così non disturba chi scrive).
   Se il PC non risponde in tempo si riprova dopo 15 secondi. */
const aperta = () => UI.tab === 'archivio' && UI.sub.archivio === 'nuovi';
function aspetta(ms) {
  if (tieni) return;
  tieni = setTimeout(async () => {
    tieni = 0; if (!aperta()) return;
    const prima = JSON.stringify(P.leggi(ROTTA).dati); let d;
    try { d = await P.rinfresca(ROTTA); } catch (e) { return aspetta(15000); }
    if (JSON.stringify(d) !== prima) return ridisegna();
    if (d.cerco || d.in_corso) aspetta(d.cerco ? 3000 : 15000);
  }, ms);
}
const trova = id => { const e = P.leggi(ROTTA); return e.dati && e.dati.proposte.find(p => p.impronta === id); };

export function campo(t) { const b = bozze.get(t.dataset.id) || {}; b[t.dataset.k] = t.value; bozze.set(t.dataset.id, b); }

async function manda(rotta, corpo, msg) {
  if (occupato) return false;
  occupato = true; let bene = false;
  try { await P.chiamaPonte(ROTTA + rotta, { metodo: 'POST', corpo, tempo: 60000 }); toast(msg); bene = true; }
  catch (e) { toast(e.spento ? 'Il ponte del PC non risponde: guarda sul PC se il file si è spostato' : e.message.charAt(0).toUpperCase() + e.message.slice(1), 'err'); }
  occupato = false;
  try { P.dimentica(); await P.rinfresca(ROTTA); } catch (e) { /* lo dice già l'avviso del ponte */ }
  ridisegna();
  return bene;
}

export async function nAct(a, b, d) {
  switch (a) {
    case 'ar-nCerca': return manda('/cerca', {}, 'Il PC cerca i file nuovi…');
    case 'ar-nAltri': quanti += PER_VOLTA; return ridisegna();
    case 'ar-nCart': { const x = bozze.get(d.id) || {}; x.cartella = d.v; bozze.set(d.id, x); return ridisegna(); }
    case 'ar-nSposta': {
      const p = trova(d.id); if (!p) return toast('File non trovato: premi "Cerca file nuovi"', 'err');
      const x = bozze.get(d.id) || {}; const cartella = (x.cartella ?? p.cartella ?? '').trim(), nome = (x.nome ?? p.nome).trim();
      if (!cartella) return toast('Scegli prima la cartella', 'err');
      if (!nome) return toast('Scrivi il nome del file', 'err');
      if (await manda('/sposta', { impronta: d.id, cartella, nome }, 'Spostato in ' + cartella)) bozze.delete(d.id);
      return;
    }
    case 'ar-nAnnulla': return arm(b, 'Rimetti dov\'era', () => manda('/annulla', { id: d.id }, 'Rimesso dov\'era'));
    case 'ar-nSalta': return manda('/salta', { impronta: d.id, si: d.v === '1' }, d.v === '1' ? 'Non lo propongo più: il file resta dov\'è' : 'Torno a proporlo');
  }
}
