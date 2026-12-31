// Archivio → Scansioni (1.112.0): fotografare un documento, vedere dov'è arrivato e confermare cartella e nome dal telefono.
// Il percorso della scansione è in js/scansioni.js.
import { bus, UI } from '../state.js';
import { esc, nf, dataOra } from '../util.js';
import { ic } from '../icons.js';
import { toast, arm, openSheet, closeSheet } from '../ui.js';
import * as S from '../scansioni.js';
import { scannerTelefono, scansiona, allaRiapertura, salvaFile } from '../nativo.js';
import { pdfDaFoto, paginaDaFoto } from '../pdf-foto.js';

const bozze = new Map();        // id → { cartella, nome } scritti e non ancora confermati
const PER_VOLTA = 20;
let quante = PER_VOLTA, foto = [];
const ridisegna = () => { if (bus.render) bus.render(); };

const PASSO = {
  telefono: ['smartphone', 'Ancora sul telefono: la sto mandando'],
  online: ['refresh-cw', 'Inviata: la prende il PC appena è acceso con Cecutti Hub aperto'],
  sulpc: ['refresh-cw', 'Il PC la sta leggendo'],
};

export function pagina() {
  const no = S.impedimento(), L = S.tutte();
  const testa = `<header class="pagehead"><h1>Scansioni</h1><div class="btns">${no ? '' : `<button class="btn primary" data-act="sn-nuova">${ic('camera')}Scansiona un documento</button>`}</div></header>`;
  if (no) return testa + `<div class="note-box">${ic('info')}<span>${esc(no)}</span></div>`;
  const conf = L.filter(r => r.stato === 'proposta' && !r.scelta), giro = L.filter(r => S.inCorso(r) && !conf.includes(r)), fatte = L.filter(r => !S.inCorso(r));
  if (!L.length) return testa + `<section class="card"><div class="empty">${ic('camera', 'big')}<b>Nessuna scansione</b><p>Fotografa un documento: il PC lo legge, propone cartella e nome e lo mette in archivio.</p></div></section>`;
  const dl = conf.length ? `<datalist id="sn-cart">${S.cartelle().map(c => `<option value="${esc(c)}">`).join('')}</datalist>` : '';
  return testa + dl
    + (conf.length ? `<p class="muted small">${conf.length === 1 ? '1 scansione aspetta' : nf(conf.length) + ' scansioni aspettano'} la tua conferma.</p><div class="ar-rvs">${conf.map(scheda).join('')}</div>` : '')
    + (giro.length ? `<section class="card ar-nfatti"><div class="card-h"><h2>In arrivo</h2></div>${giro.map(riga).join('')}</section>` : '')
    + (fatte.length ? `<section class="card ar-nfatti"><div class="card-h"><h2>In archivio</h2></div>${fatte.slice(0, quante).map(fatta).join('')}${fatte.length > quante ? `<div class="btns sn-altre"><button class="btn sm ghost" data-act="sn-altre">Mostra altre (${nf(fatte.length - quante)})</button></div>` : ''}</section>` : '');
}
const quando = r => 'Scansione del ' + dataOra(r.quando) + (r.pagine ? ' · ' + (r.pagine === 1 ? '1 pagina' : nf(r.pagine) + ' pagine') : '');
const sbaglio = r => (r.errore ? `<span class="t-bad small">${esc(r.errore)}</span>` : '');
const vedi = r => r.senzaCopia ? '' : `<button class="btn sm" data-act="sn-vedi" data-id="${esc(r.id)}">${ic('file-text')}Vedi</button>`;
const tipo = r => `<button type="button" class="btn sm" data-act="sn-chiedi" data-id="${esc(r.id)}">${r.genere ? 'Tipo: ' + esc(S.nomeTipo(r.genere)) : 'Che documento è?'}</button>`;
const via = r => `<button class="iconbtn sm" data-act="sn-togli" data-id="${esc(r.id)}" aria-label="Togli la scansione">${ic('x')}</button>`;

const leQuattro = (p, b) => [p.cartella, ...(p.altre || [])].map(c => S.conAnno(c, b.anno)).filter((c, i, a) => c && a.indexOf(c) === i).slice(0, 4);
// l'anno del documento non si legge: la cartella proposta ha quello di arrivo, quindi l'anno lo tocca Marco
const chiedeAnno = p => p.annoLetto === false && [p.cartella, ...(p.altre || [])].some(S.haAnno);
const anni = () => { const a = new Date().getFullYear(); return [a, a - 1, a - 2, a - 3]; };
function scheda(r) {
  const p = r.proposta || {}, b = bozze.get(r.id) || {}, cart = b.cartella ?? S.conAnno(p.cartella, b.anno), nome = b.nome ?? p.nome ?? '';
  const quattro = leQuattro(p, b), k = esc(r.id), s = p.simile;
  return `<div class="card ar-rv ar-nuovo"><div class="ar-prop"><div class="ar-ntesta"><span class="eyebrow">${esc(quando(r))}</span><span class="chip warn">Da confermare</span></div>
  ${p.motivo ? `<span class="muted small">${esc(p.motivo[0].toUpperCase() + p.motivo.slice(1))}</span>` : ''}${sbaglio(r)}
  ${s ? `<div class="note-box">${ic('file-text')}<span><b>${s.archivio ? 'C\'è già l\'originale in archivio' : 'L\'originale è già sul PC'}</b><br>«${esc(s.nome)}»${s.archivio ? ' in ' + esc(s.dove) : ', fra i file arrivati'}. Si legge meglio della scansione. Se però sul foglio ci sono timbri, firme o appunti, stanno solo sulla scansione: in quel caso archivia quella.</span></div>` : ''}
  <div class="sn-riga">${tipo(r)}${S.attendeTipo(r) ? '<span class="muted small">Il PC sta cercando le cartelle giuste…</span>' : ''}</div>
  <div class="ar-form">${chiedeAnno(p) ? `<div class="ar-f2 sn-riga" role="group" aria-label="Anno del documento"><span class="muted small">L'anno non si legge: tocca quello giusto</span>${anni().map(a => `<button type="button" class="btn sm" data-act="sn-anno" data-id="${k}" data-v="${a}" aria-pressed="${b.anno === a}">${a}</button>`).join('')}</div>` : ''}${quattro.length ? `<div class="ar-f2 sn-cartelle" role="group" aria-label="Cartelle più probabili"><span class="muted small">Tocca la cartella giusta</span>${quattro.map(c => `<button type="button" class="btn sm" data-act="sn-cart" data-id="${k}" data-v="${esc(c)}" aria-pressed="${c === cart}">${ic(c === cart ? 'check' : 'folder-open')}<span>${esc(c)}</span></button>`).join('')}</div>` : ''}
  <label class="ar-f2"><span>${quattro.length ? 'Oppure un\'altra cartella' : 'Cartella dell\'archivio'}</span><input id="snc-${k}" list="sn-cart" data-act="sn-campo" data-id="${k}" data-k="cartella" value="${esc(cart)}" placeholder="Scrivi una parola e scegli la cartella" autocomplete="off"></label>
  <label class="ar-f2"><span>Nome del file</span><input id="snn-${k}" data-act="sn-campo" data-id="${k}" data-k="nome" value="${esc(nome)}" autocomplete="off"></label></div>
  <div class="btns">${s ? `<button class="btn sm primary" data-act="sn-orig" data-id="${k}">${ic('check')}${s.archivio ? 'Tieni l\'originale' : 'Archivia l\'originale'}</button>` : ''}<button class="btn sm${s ? '' : ' primary'}" data-act="sn-ok" data-id="${k}">${s ? 'Archivia la scansione' : ic('check') + 'Metti in archivio'}</button>${vedi(r)}<span class="sp"></span>${via(r)}</div></div></div>`;
}
function riga(r) {
  const qui = S.daMandare(r);
  const [i, t] = r.scelta && r.scelta.originale ? ['refresh-cw', 'Il PC tiene l\'originale al posto della scansione'] : r.scelta ? ['refresh-cw', 'Confermata: il PC la mette in archivio come «' + r.scelta.nome + '»'] : r.stato === 'telefono' && (r.errore || !qui) ? ['smartphone', qui ? 'Ancora su questo telefono' : 'Ancora sul telefono che l\'ha fatta. Se è questo, il file non c\'è più: rifai la scansione'] : PASSO[r.stato] || ['refresh-cw', ''];
  return `<div class="ar-nriga"><div><b>${esc(quando(r))}</b><span class="muted small">${ic(i)} ${esc(t)}</span>${sbaglio(r)}${r.scelta ? '' : `<span>${tipo(r)}</span>`}</div><span class="btns">${qui ? `<button class="btn sm primary" data-act="sn-riprova">${ic('refresh-cw')}Riprova ora</button>` : ''}${vedi(r)}${r.scelta ? '' : via(r)}</span></div>`;
}
function fatta(r) {
  const t = r.stato === 'gia' ? ['C\'era già in archivio', r.dove] : r.stato === 'aparte' ? ['Rimasta in Download sul PC', 'Il PC non riesce a proporla: il file è «' + (r.nomeFile || '') + '»'] : [r.nome, r.dove];
  const azione = r.stato !== 'archiviata' ? via(r) : r.annulla ? '<span class="chip">Annullo sul PC…</span>' : `<button class="btn sm" data-act="sn-annulla" data-id="${esc(r.id)}">Annulla</button>`;
  return `<div class="ar-nriga"><div><b>${esc(t[0] || '')}</b><span class="muted small">${esc(t[1] || '')} · ${esc(quando(r))}</span>${sbaglio(r)}</div>${azione}</div>`;
}

export function campo(t) { const b = bozze.get(t.dataset.id) || {}; b[t.dataset.k] = t.value; bozze.set(t.dataset.id, b);
  if (t.dataset.k === 'cartella') document.querySelectorAll('.sn-cartelle [data-act="sn-cart"]').forEach(x => { if (x.dataset.id === t.dataset.id) x.setAttribute('aria-pressed', x.dataset.v === t.value.trim()); });
}

/* ---------------- fotografare ---------------- */
async function salva({ bytes, pagine }) {
  const id = await S.aggiungi(bytes, pagine); foto = [];
  toast('Scansione salvata: la mando al PC'); vaiAllaPagina();
  return id;
}
/* facoltativo: la scansione è già salvata e parte lo stesso, chiudere la finestra non cambia niente */
function chiediTipo(id) {
  const r = S.tutte().find(x => x.id === id); if (!r) return;
  openSheet('Che documento è?', `<p class="muted">Se lo tocchi, il PC cerca solo fra le cartelle adatte. Se non lo sai, chiudi pure.</p>
  <div class="sn-tipi">${S.TIPI.map(([k, t, i]) => `<button class="btn" data-act="sn-tipo" data-id="${esc(id)}" data-v="${k}" aria-pressed="${r.genere === k}">${ic(i)}${esc(t)}</button>`).join('')}</div>
  ${r.genere ? `<div class="btns"><button class="btn ghost" data-act="sn-tipo" data-id="${esc(id)}" data-v="">Togli il tipo</button></div>` : ''}`);
}
function vaiAllaPagina() {
  UI.area = 'archivio'; UI.tab = 'archivio'; UI.sub.archivio = 'scansioni'; UI.detail = null; ridisegna(); window.scrollTo(0, 0);
}
/* la scansione dello scanner non si butta mai: se l'app non riesce a tenerla resta nei Documenti del telefono */
async function daScanner(r) {
  try { chiediTipo(await salva(r)); }
  catch (e) { await salvaFile(`Scansione ${Date.now()}.pdf`, new Blob([r.bytes], { type: 'application/pdf' })); toast(e.message + ' Il PDF è nei Documenti del telefono.', 'err'); }
}
async function nuova() {
  const no = S.impedimento(); if (no) return toast(no, 'err');
  if (scannerTelefono()) {
    let r, partito = true;
    try { r = await scansiona(); } catch (e) { partito = false; console.warn('scanner', e); toast('Lo scanner del telefono non è partito: usa la fotocamera', 'err'); }
    if (partito) { if (r) { closeSheet(); await daScanner(r); } return; }
  }
  foto = []; foglio();
}
/* senza scanner (sito, telefono con l'app vecchia): una foto per pagina, poi diventano un PDF */
function foglio() {
  const el = openSheet('Scansiona un documento', '<div id="snFogli"></div>', { onClose: () => { foto = []; } });
  el.onchange = async e => {
    const t = e.target; if (t.type !== 'file') return; const F = [...t.files]; t.value = '';
    disegnaFogli(true); let pdf = 0;
    for (const f of F) {
      try {
        if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) { await S.aggiungi(new Uint8Array(await f.arrayBuffer())); pdf++; }
        else foto.push(await paginaDaFoto(f));
      } catch (err) { console.warn(err); toast(/MB|telefono|azienda/.test(err.message) ? err.message : 'Non riesco a leggere questa foto', 'err'); }
    }
    if (pdf && !foto.length) { closeSheet(); vaiAllaPagina(); }
    if (pdf) toast(pdf === 1 ? 'Documento salvato: lo mando al PC' : pdf + ' documenti salvati: li mando al PC');
    disegnaFogli();
  };
  disegnaFogli();
}
function disegnaFogli(carico) {
  const el = document.getElementById('snFogli'); if (!el) return;
  const scatta = `<label class="btn${foto.length ? '' : ' primary'}">${ic('camera')}${foto.length ? 'Altra pagina' : 'Fotografa'}<input type="file" accept="image/*" capture="environment" hidden></label>`;
  el.innerHTML = `<p class="muted">${foto.length ? (foto.length === 1 ? '1 pagina pronta.' : nf(foto.length) + ' pagine pronte.') : 'Metti il foglio su un piano, con buona luce, e riempi l\'inquadratura.'}</p>${carico ? '<div class="loading"><span class="spinner"></span>Preparo la foto…</div>' : ''}
  <div class="btns">${scatta}${foto.length ? '' : `<label class="btn">${ic('paperclip')}Scegli un file<input type="file" accept="image/*,application/pdf,.pdf" multiple hidden></label>`}${foto.length ? `<button class="btn ghost" data-act="sn-rifai">Togli l'ultima</button><button class="btn primary" data-act="sn-fatto"${carico ? ' disabled' : ''}>${ic('check')}Fatto</button>` : ''}</div>`;
}
// Android ha chiuso l'app con lo scanner aperto: alla riapertura si aspettano i dati e il collegamento, poi si salva
allaRiapertura(async r => {
  for (let i = 0; i < 60 && (!UI.loaded || S.impedimento()); i++) await new Promise(ok => setTimeout(ok, 1000));
  return daScanner(r);
});

export async function snAct(a, b, d) {
  const r = S.tutte().find(x => x.id === d.id);
  switch (a) {
    case 'sn-nuova': return nuova();
    case 'sn-rifai': foto.pop(); return disegnaFogli();
    case 'sn-fatto': {
      if (!foto.length) return; b.disabled = true;
      try { const x = { bytes: pdfDaFoto(foto), pagine: foto.length }; const id = await salva(x); closeSheet(); chiediTipo(id); } catch (e) { toast(e.message, 'err'); if (b.isConnected) b.disabled = false; }
      return;
    }
    case 'sn-riprova': {
      b.disabled = true; let ok = false; try { ok = await S.riprova(); } catch (e) { console.warn('scansioni', e); }
      toast(ok ? 'Inviata' : 'Non è ancora partita: il motivo è scritto sotto la scansione', ok ? undefined : 'err'); return ridisegna();
    }
    case 'sn-chiedi': return r && chiediTipo(r.id);
    case 'sn-tipo': { closeSheet(); if (!r) return; await S.scegliTipo(r.id, d.v); if (d.v) toast('Tipo: ' + S.nomeTipo(d.v)); return ridisegna(); }
    case 'sn-altre': quante += PER_VOLTA; return ridisegna();
    case 'sn-cart': { const x = bozze.get(d.id) || {}; x.cartella = d.v; bozze.set(d.id, x); return ridisegna(); }
    case 'sn-anno': { const x = bozze.get(d.id) || {}; x.anno = +d.v; if (x.cartella) x.cartella = S.conAnno(x.cartella, x.anno); bozze.set(d.id, x); return ridisegna(); }
    case 'sn-orig':
    case 'sn-ok': {
      if (!r) return;
      const orig = a === 'sn-orig' && (r.proposta || {}).simile; if (a === 'sn-orig' && !orig) return ridisegna();
      if (orig && orig.archivio) { await S.tieniOriginale(r.id, orig.impronta, '', ''); bozze.delete(r.id); toast('Tengo l\'originale: la scansione non va in archivio'); return ridisegna(); }
      const x = bozze.get(d.id) || {}, p = r.proposta || {}, cartella = (x.cartella ?? S.conAnno(p.cartella, x.anno)).trim(), quattro = leQuattro(p, x), nome = (x.nome ?? p.nome ?? '').trim();
      if (!cartella) return toast('Scegli prima la cartella', 'err');
      if (S.cartelle().length && !S.cartelle().includes(cartella) && !quattro.includes(cartella)) return toast('Questa cartella non c\'è: scegline una dall\'elenco', 'err');
      if (chiedeAnno(p) && !x.anno && quattro.includes(cartella) && S.haAnno(cartella)) return toast('Tocca prima l\'anno del documento', 'err');
      if (!nome) return toast('Scrivi il nome del file', 'err');
      await (orig ? S.tieniOriginale(r.id, orig.impronta, cartella, nome) : S.conferma(r.id, cartella, p.simile ? nome.replace(/\.(jpe?g|png|tiff?|docx?|xlsx?)$/i, '.pdf') : nome)); bozze.delete(r.id); toast(orig ? 'Il PC mette in archivio l\'originale' : 'Confermata: la mette in archivio il PC'); return ridisegna();
    }
    case 'sn-annulla': return r && arm(b, 'Rimetti in Download', async () => { await S.annulla(r.id); toast('Il PC la toglie dall\'archivio'); ridisegna(); });
    case 'sn-togli': return r && arm(b, ['sulpc', 'proposta'].includes(r.stato) ? 'Togli: il file resta in Download' : S.inCorso(r) ? 'Elimina la scansione' : 'Togli dall\'elenco', async () => { await S.togli(r.id); bozze.delete(r.id); ridisegna(); });
    case 'sn-vedi': {
      if (!r) return; const el = openSheet('Scansione', '<div class="loading"><span class="spinner"></span>Apro…</div>', { wide: true });
      try { const A = await import('../allegati.js'); await A.mostra({ id: S.fileDi(r), nome: (r.proposta && r.proposta.nome) || 'Scansione.pdf', tipo: 'application/pdf' }, el); }
      catch (e) { el.innerHTML = `<div class="note-box bad">${ic('triangle-alert')}<span>${esc(e.message)}</span></div>`; }
    }
  }
}
