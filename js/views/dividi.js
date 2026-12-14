// "Dividi il campo" (1.92.0): linee di taglio sulla mappa con anteprima, scheda con nomi ed ettari, annullamento.
// Il confine si taglia in ../taglio.js, i dati si preparano in ../dividi.js; la mappa chiama avvia() da startDividi (map.js).
// Qui i pulsanti hanno `data-dv` e li ascoltano la barra della mappa e la finestra, non app.js.
import { S, get } from '../state.js';
import { $, esc, nf, N, fd, today, uid, plural } from '../util.js';
import { ic } from '../icons.js';
import * as store from '../store.js';
import { openSheet, closeSheet, toast } from '../ui.js';
import { campoHa, coltureNote, colturaOf, cropColorName } from '../domain.js';
import { areaHa, pointInGeom, insidePoint } from '../geo.js';
import { taglia, riunisci, gruppiProposti, rinumera, tagliaPerHa, aSinistra } from '../taglio.js';
import { superfici, dividi, errorePezzi, collegati, annataProposta, annulla, divisioneDi } from '../dividi.js';
import { particelleDi, testoUguale } from '../particelle.js';
import { stabile } from '../unione.js';

const COL = ['#F5D547', '#5BC0EB', '#F28482', '#9BC53D', '#C77DFF', '#FF9F1C', '#2EC4B6', '#E9C9AA'];
const colore = i => COL[i % COL.length];
const ha4 = v => nf(v, 4), LETT = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const puoi = () => { if (store.soloLettura()) { toast('Hai il permesso di sola lettura: non puoi dividere i campi.', 'err'); return false; } return true; };
// "Pradone A", "Pradone B"…, saltando i nomi già usati da un altro campo
function nomi(c, n) {
  const usati = new Set(S.campi.filter(x => x.id !== c.id).map(x => (x.nome || '').trim().toLowerCase())), out = [];
  for (let i = 0; out.length < n; i++) { const k = `${c.nome} ${i < 26 ? LETT[i] : i + 1}`; if (!usati.has(k.toLowerCase())) out.push(k); }
  return out;
}

/* ---------- sulla mappa ---------- */
/** api: { map, barra(html), fine() } → { chiudi() } */
export function avvia(api, c) {
  const { map } = api, L = window.L, geom = c.geom, rapp = campoHa(c) / areaHa(geom);   // superficie scritta a mano: ettari in proporzione
  const st = { linee: [], punti: [], disegna: false, spezzata: false, taglio: null, gruppi: [], aperta: false };
  const strato = L.featureGroup().addTo(map), bar = $('#mapBar'), doppio = map.doubleClickZoom.enabled();
  map.doubleClickZoom.disable(); map.getContainer().classList.add('dividi');

  const nGruppi = () => new Set(st.gruppi).size;
  const areeGruppi = () => Array.from({ length: nGruppi() }, (_, g) => st.taglio.pezzi.reduce((t, p, i) => t + (st.gruppi[i] === g ? p.ha : 0), 0));
  const ettari = () => superfici(c, areeGruppi());
  function ricalcola(gruppi) {
    st.taglio = taglia(geom, st.linee); st.gruppi = gruppi && gruppi.length === st.taglio.pezzi.length ? gruppi : gruppiProposti(geom, st.linee, st.taglio);
    disegna(); barra();
  }
  // punto della linea trascinato: le parti messe insieme a mano restano insieme (ognuna prende il pezzo di chi c'era lì prima)
  function trascinata() {
    const t0 = st.taglio, g0 = st.gruppi, t1 = taglia(geom, st.linee);
    const g1 = t1.pezzi.map(p => { const o = insidePoint(p.geom), k = t0.pezzi.findIndex(q => pointInGeom(o, q.geom)); return k < 0 ? -1 : g0[k]; });
    ricalcola(t1.pezzi.length === t0.pezzi.length && !g1.includes(-1) && new Set(g1).size === new Set(g0).size ? rinumera(g1) : null);
  }
  function disegna() {
    strato.clearLayers();
    const sup = ettari(), grandi = new Map(); st.taglio.pezzi.forEach((p, i) => { const g = st.gruppi[i]; if (!grandi.has(g) || st.taglio.pezzi[grandi.get(g)].ha < p.ha) grandi.set(g, i); });
    const solo = nGruppi() < 2;
    st.taglio.pezzi.forEach((p, i) => {
      const g = st.gruppi[i], col = solo ? '#FFFFFF' : colore(g);
      L.geoJSON(p.geom, { interactive: false, pmIgnore: true, style: { color: col, weight: 2.5, fillColor: col, fillOpacity: solo ? .08 : .34, lineJoin: 'round' } }).addTo(strato);
      const o = insidePoint(p.geom);
      if (!solo) L.marker([o[1], o[0]], { interactive: false, pmIgnore: true, icon: L.divIcon({ className: 'dv-et', iconSize: null, html: `<b>${g + 1}</b>${grandi.get(g) === i ? `<span>${nf(sup[g], 2)} ha</span>` : ''}` }) }).addTo(strato);
    });
    st.linee.forEach((l, n) => {
      const pl = L.polyline(l.map(p => [p[1], p[0]]), { color: '#FFFFFF', weight: 3, dashArray: '8 6', interactive: false, pmIgnore: true }).addTo(strato);
      l.forEach((p, i) => maniglia(p, q => { l[i] = q; pl.setLatLngs(l.map(x => [x[1], x[0]])); }, trascinata, `Punto ${i + 1} della linea ${n + 1}`));
    });
    if (st.punti.length) {
      if (st.punti.length > 1) L.polyline(st.punti.map(p => [p[1], p[0]]), { color: '#F5D547', weight: 3, interactive: false, pmIgnore: true }).addTo(strato);
      st.punti.forEach((p, i) => maniglia(p, q => { st.punti[i] = q; }, disegna, 'Punto ' + (i + 1)));
    }
  }
  // punto trascinabile della linea
  function maniglia(p, muovi, fine, titolo) {
    const m = L.marker([p[1], p[0]], { draggable: true, pmIgnore: true, title: titolo, zIndexOffset: 900, icon: L.divIcon({ className: 'dv-pt', iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(strato);
    m.on('drag', () => { const q = m.getLatLng(); muovi([q.lng, q.lat]); }); m.on('dragend', () => setTimeout(fine, 0));
  }
  const btn = (k, t, cls = '', extra = '') => `<button type="button" class="btn sm ${cls}" data-dv="${k}"${extra}>${t}</button>`;
  function barra() {
    const n = nGruppi(), sup = ettari(), una = st.linee.length === 1 && n === 2 && st.taglio.usate[0], male = st.taglio.usate.some(x => !x);
    if (st.disegna) {
      api.barra(`<div class="mb-text"><b>Dividi ${esc(c.nome)}</b><span>${st.spezzata ? 'Tocca i punti della linea uno dopo l\'altro (per esempio lungo un fosso), poi «Fine linea».' : 'Tocca due punti: la linea che li unisce taglia il campo. Puoi toccare anche fuori dal confine.'}</span></div>
        <div class="mb-actions">${btn('tipo', st.spezzata ? 'Linea dritta' : 'Linea a più punti', 'ghost')}${st.punti.length ? btn('punto', ic('undo-2') + 'Punto', 'ghost') : ''}${st.spezzata ? btn('fineLinea', ic('check') + 'Fine linea', 'primary', st.punti.length < 2 ? ' disabled' : '') : ''}${btn(st.linee.length ? 'nonPiu' : 'esci', st.linee.length ? 'Indietro' : 'Annulla')}</div>`);
    } else {
      const righe = una ? `<div class="dv-ha">${sup.map((h, i) => `<label><i style="background:${colore(i)}"></i><span>Pezzo ${i + 1}</span><input class="inp sm" inputmode="decimal" data-dvha="${i}" value="${ha4(h)}" aria-label="Ettari del pezzo ${i + 1}"><em>ha</em></label>`).join('')}<small class="muted">Scrivi gli ettari che vuoi e premi Invio: la linea si sposta da sola. Puoi anche trascinare i suoi punti.</small></div>`
        : n > 1 ? `<div class="dv-ha">${sup.map((h, i) => `<span class="dv-v"><i style="background:${colore(i)}"></i>Pezzo ${i + 1} <b class="num">${nf(h, 2)} ha</b></span>`).join('')}${st.taglio.pezzi.length > 2 ? '<small class="muted">Tocca una parte sulla mappa per metterla insieme a un altro pezzo.</small>' : ''}</div>` : '';
      api.barra(`<div class="mb-text"><b>${n > 1 ? `${esc(c.nome)}: ${n} pezzi` : 'Dividi ' + esc(c.nome)}</b>${male ? '<span class="t-bad">Una linea non attraversa tutto il campo: trascina i suoi punti fuori dal confine.</span>' : `<span>In tutto ${ha4(campoHa(c))} ha, come prima.</span>`}</div>${righe}
        <div class="mb-actions">${btn('altra', ic('plus') + 'Altra linea', 'ghost')}${st.linee.length ? btn('togli', ic('undo-2') + 'Togli linea', 'ghost') : ''}${btn('esci', 'Annulla')}${btn('avanti', 'Avanti', 'primary', n < 2 || male ? ' disabled' : '')}</div>`);
    }
    bar.classList.add('dv-bar');
  }
  function nuovaLinea() { st.disegna = true; st.punti = []; disegna(); barra(); }
  function chiudiLinea() {
    const l = st.punti.filter((p, i, a) => !i || stabile(p) !== stabile(a[i - 1])); if (l.length < 2) return;
    const prova = taglia(geom, [...st.linee, l]); st.punti = [];
    if (!prova.usate[st.linee.length]) { toast(!prova.intero ? 'Il confine di questo campo ha un errore (si incrocia da solo): sistemalo con «Modifica confine», poi dividilo.' : 'La linea non attraversa tutto il campo: tocca due punti da una parte e dall\'altra del confine.', 'err'); disegna(); barra(); return; }
    st.linee.push(l); st.disegna = false; ricalcola(); inquadra();
  }
  // con gli ettari la barra cresce: se copre il campo o i punti della linea la mappa si sposta sopra
  function inquadra() {
    const b = L.geoJSON(geom).getBounds(); st.linee.forEach(l => l.forEach(p => { if (b.pad(.4).contains([p[1], p[0]])) b.extend([p[1], p[0]]); }));
    const m = map.getContainer().getBoundingClientRect(), alto = m.bottom - bar.getBoundingClientRect().top;
    if (map.latLngToContainerPoint(b.getSouthWest()).y > m.height - alto - 14) map.fitBounds(b, { paddingTopLeft: [30, 20], paddingBottomRight: [60, Math.min(alto + 16, m.height * .7)], maxZoom: 19 });
  }
  const suMappa = e => {
    if (st.aperta) return; const p = [e.latlng.lng, e.latlng.lat];
    if (st.disegna) { st.punti.push(p); if (!st.spezzata && st.punti.length === 2) return chiudiLinea(); disegna(); barra(); return; }
    // parte toccata: passa al pezzo dopo (o da sola), solo quando ce ne sono più di due
    if (st.taglio.pezzi.length < 3) return; const i = st.taglio.pezzi.findIndex(x => pointInGeom(p, x.geom)); if (i < 0) return;
    const g = st.gruppi[i], sola = st.gruppi.filter(x => x === g).length === 1, altri = [...new Set(st.gruppi)].filter(x => x !== g).sort((a, b) => a - b);
    const giro = altri.filter(x => x > g).concat(sola ? [] : [99], altri.filter(x => x < g)); if (!giro.length) return;
    const nuovi = st.gruppi.slice(); nuovi[i] = giro[0]; if (new Set(nuovi).size < 2) { toast('Servono almeno due pezzi.'); return; }
    ricalcola(rinumera(nuovi));
  };
  function perEttari(inp) {
    const g = +inp.dataset.dvha, v = N(inp.value), tot = campoHa(c); if (Math.abs(v - ettari()[g]) < 5e-5) return;
    const r = v > 0 && v < tot ? tagliaPerHa(geom, st.linee[0], v / rapp, aSinistra(geom, st.linee[0], st.taglio, st.gruppi, g)) : null;
    if (!r) { toast(v > 0 && v < tot ? 'Con questa linea non riesco a ottenere quegli ettari: prova a disegnarla in un altro verso.' : `Scrivi un numero fra 0 e ${ha4(tot)}.`, 'err'); barra(); return; }
    // la linea torna corta, appena fuori dal campo: le maniglie restano sullo schermo
    st.linee[0] = accorcia(r.linea, geom); let fatto = taglia(geom, st.linee);
    if (fatto.pezzi.length !== r.taglio.pezzi.length || !fatto.usate[0]) { st.linee[0] = r.linea; fatto = taglia(geom, st.linee); }
    const sx = fatto.pezzi.map(p => { const o = insidePoint(p.geom), k = r.taglio.pezzi.findIndex(q => pointInGeom(o, q.geom)); return k < 0 ? 0 : (r.gruppi[k] === 0 ? g : 1 - g); });
    ricalcola(new Set(sx).size === 2 ? sx : null);
  }
  const suBarra = e => {
    const b = e.target.closest('[data-dv]'); if (!b || b.disabled) return; const k = b.dataset.dv;
    if (k === 'esci') return api.fine();
    if (k === 'tipo') { st.spezzata = !st.spezzata; return barra(); }
    if (k === 'punto') { st.punti.pop(); disegna(); return barra(); }
    if (k === 'fineLinea') return chiudiLinea();
    if (k === 'nonPiu') { st.disegna = false; st.punti = []; disegna(); return barra(); }
    if (k === 'altra') return nuovaLinea();
    if (k === 'togli') { st.linee.pop(); ricalcola(); if (!st.linee.length && nGruppi() < 2) nuovaLinea(); return; }
    if (k === 'avanti') {
      // ettari scritti e non ancora confermati con Invio: prima si sposta la linea
      const inp = [...bar.querySelectorAll('[data-dvha]')].find(x => Math.abs(N(x.value) - ettari()[+x.dataset.dvha]) >= 5e-5); if (inp) return perEttari(inp);
      const geoms = Array.from({ length: nGruppi() }, (_, g) => riunisci(st.taglio.pezzi.filter((_, i) => st.gruppi[i] === g), st.taglio.rete));
      st.aperta = true; scheda(c, geoms.map((g, i) => ({ geom: g, superficie: ettari()[i] })), () => { st.aperta = false; }, api.fine);
    }
  };
  const suCambio = e => { if (e.target.dataset.dvha !== undefined) perEttari(e.target); };
  const suTasto = e => { if (e.key === 'Enter' && e.target.dataset.dvha !== undefined) { e.preventDefault(); e.target.blur(); } };
  map.on('click', suMappa); bar.addEventListener('click', suBarra); bar.addEventListener('change', suCambio); bar.addEventListener('keydown', suTasto);
  st.taglio = taglia(geom, []); st.gruppi = gruppiProposti(geom, [], st.taglio);
  if (nGruppi() > 1) { disegna(); barra(); } else nuovaLinea();   // campo già in più parti: si può dividere anche senza linee
  return { chiudi() { map.off('click', suMappa); bar.removeEventListener('click', suBarra); bar.removeEventListener('change', suCambio); bar.removeEventListener('keydown', suTasto); bar.classList.remove('dv-bar'); map.removeLayer(strato); if (doppio) map.doubleClickZoom.enable(); map.getContainer().classList.remove('dividi'); } };
}
// I capi di una linea lunghissima tornano vicino al campo (5% oltre il riquadro), sulla stessa retta
function accorcia(l, geom) {
  const pp = geom.type === 'Polygon' ? geom.coordinates[0] : geom.coordinates.flatMap(p => p[0]), xs = pp.map(p => p[0]), ys = pp.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), mx = (x1 - x0) * .05, my = (y1 - y0) * .05, out = l.map(p => p.slice()), n = l.length - 1;
  const dentro = p => p[0] >= x0 - mx && p[0] <= x1 + mx && p[1] >= y0 - my && p[1] <= y1 + my;
  // dal capo verso il punto accanto: il primo punto che entra nel riquadro
  const capo = (a, b) => { if (dentro(a)) return a; for (let i = 1; i <= 4000; i++) { const p = [a[0] + (b[0] - a[0]) * i / 4000, a[1] + (b[1] - a[1]) * i / 4000]; if (dentro(p)) return [a[0] + (b[0] - a[0]) * (i - 1) / 4000, a[1] + (b[1] - a[1]) * (i - 1) / 4000]; } return a; };
  out[0] = capo(l[0], l[1]); out[n] = capo(l[n], l[n - 1]); return out;
}

/* ---------- nomi, ettari e colture prima di salvare ---------- */
/** pezzi = [{ geom, superficie }] dal taglio, oppure null per un campo senza confine (gli ettari si scrivono) */
export function scheda(c, pezzi, chiusa, fatto) {
  if (!puoi()) { if (chiusa) chiusa(); return; }
  const senza = !pezzi, tot = campoHa(c), pp = particelleDi(c), conPart = pp.length > 1 && (Array.isArray(c.particelle) && c.particelle.length > 0 || testoUguale(c.catasto, pp));
  if (senza && !(tot > 0)) { toast('Scrivi prima la superficie del campo (Modifica), oppure disegna il confine.', 'err'); return; }
  const oggi = today(), Y = +oggi.slice(0, 4), st = { anno: annataProposta(oggi), col: [], salva: false };
  const R = (senza ? superfici(c, [1, 1]).map(s => ({ superficie: s })) : pezzi).map(p => Object.assign({ part: pp.map(() => true) }, p)); nomi(c, R.length).forEach((n, i) => { R[i].nome = n; });
  const attuale = a => (colturaOf(c, a) || {}).coltura || '';
  R.forEach((p, i) => { st.col[i] = null; });   // null = quella che c'è già
  const body = openSheet('Dividi ' + c.nome, '', { wide: R.length > 2, sub: `${ha4(tot)} ha${c.comune ? ' · ' + c.comune : ''}`, onClose: () => { if (chiusa && !st.salva) chiusa(); } });
  let q = collegati(S, c.id, st.anno); const storia = [q.op ? plural(q.op, 'attività', 'attività') : '', q.carichi ? plural(q.carichi, 'pesata', 'pesate') : ''].filter(Boolean).join(' e ');
  function disegna() {
    const e = colturaOf(c, st.anno), k = attuale(st.anno);
    body.innerHTML = `<div class="dv-top"><label class="fl-sel"><span>Colture diverse dall'annata</span><select class="inp sm" data-dv="anno">${[Y, Y + 1, Y + 2].map(a => `<option value="${a}"${a === st.anno ? ' selected' : ''}>${a}</option>`).join('')}</select></label></div>
      <div class="dv-pezzi">${R.map((p, i) => `<fieldset class="dv-p" style="--c:${colore(i)}"><legend>Pezzo ${i + 1}</legend>
        <label class="fld"><span class="flabel">Nome</span><input class="inp" data-dv="nome" data-i="${i}" value="${esc(p.nome)}" autocomplete="off"></label>
        <label class="fld"><span class="flabel">Superficie (ha)</span>${senza ? `<input class="inp" inputmode="decimal" data-dv="ha" data-i="${i}" value="${ha4(p.superficie)}">` : `<output class="dv-sup num">${ha4(p.superficie)}</output>`}</label>
        <label class="fld"><span class="flabel">Coltura ${st.anno}</span><input class="inp" list="dv-colt" data-dv="col" data-i="${i}" value="${esc(st.col[i] === null ? k : st.col[i])}" placeholder="da decidere" autocomplete="off"></label>
        ${conPart ? `<div class="dv-part"><span class="flabel">Particelle</span>${pp.map((r, j) => `<label class="ck"><input type="checkbox" data-dv="part" data-i="${i}" data-j="${j}"${p.part[j] ? ' checked' : ''}><span>Fg. ${esc(r.foglio || '—')} mapp. ${esc(r.particella || '—')}</span></label>`).join('')}</div>` : ''}
        ${senza && R.length > 2 ? `<button type="button" class="btn xs ghost" data-dv="via" data-i="${i}">${ic('trash-2')}Togli</button>` : ''}</fieldset>`).join('')}</div>
      ${senza ? `<div class="btns"><button type="button" class="btn sm ghost" data-dv="piu">${ic('plus')}Altro pezzo</button><span class="muted small">Il campo non ha il confine sulla mappa: scrivi gli ettari di ogni pezzo.</span></div>` : ''}
      ${conPart ? '<p class="muted small">Togli la spunta alle particelle che non stanno in un pezzo. Una particella su più pezzi si divide in proporzione.</p>' : ''}
      ${e && e.pluri && e.daAnno ? `<p class="muted small">${esc(k)} è pluriennale: dove scrivi un'altra coltura finisce il 31/12/${st.anno - 1}.</p>` : ''}
      <div class="dv-storia"><b>${ic('history')}Cosa succede allo storico</b><ul>
        <li>Le colture fino al ${st.anno - 1} restano uguali su tutti i pezzi.</li>
        ${storia ? `<li>${storia}: ogni pezzo ne prende la sua parte in proporzione agli ettari (superficie trattata, quantità, ore, costi, raccolto). I totali del quaderno di campagna, dell'azoto, dei costi e del magazzino non cambiano; nelle liste una riga diventa ${R.length} righe.</li>` : ''}
        ${q.suolo ? '<li>Le analisi del suolo valgono per tutti i pezzi.</li>' : ''}${q.note ? '<li>Le note con una posizione vanno nel pezzo giusto, le altre restano al più grande.</li>' : ''}
        <li>Puoi tornare indietro quando vuoi: «Annulla la divisione» nella scheda di uno dei pezzi.</li></ul></div>
      <p class="dv-avv dv-lav" hidden>${ic('triangle-alert')}<span></span></p>
      <datalist id="dv-colt">${coltureNote().map(x => `<option value="${esc(x)}">`).join('')}</datalist>
      <div class="factions"><button type="button" class="btn primary" data-dv="salva">${ic('check')}Dividi in ${R.length} campi</button><button type="button" class="btn ghost" data-act="close">Indietro</button><span class="dv-err small t-bad" role="status"></span></div>`;
    conta();
  }
  function conta() {
    const gia = R.map(p => S.campi.find(x => x.id !== c.id && (x.nome || '').trim().toLowerCase() === p.nome.trim().toLowerCase())).find(Boolean), e = errorePezzi(c, R) || (gia ? `C’è già un campo «${gia.nome}»: cambia nome al pezzo.` : null); body.querySelector('.dv-err').textContent = e || ''; body.querySelector('[data-dv=salva]').disabled = !!e;
    // lavori già registrati dall'annata scelta: sul pezzo che cambia coltura risultano fatti su quella nuova
    const k = attuale(st.anno).trim().toLowerCase(), cambia = st.col.some(x => x !== null && x.trim().toLowerCase() !== k), w = body.querySelector('.dv-lav');
    w.hidden = !(cambia && q.nuove); if (!w.hidden) w.querySelector('span').textContent = `Su questo campo ${q.nuove === 1 ? 'c’è già un’attività' : 'ci sono già ' + q.nuove + ' attività'} dal ${st.anno} in poi: dove cambi la coltura risulteranno fatte sulla coltura nuova, anche nel quaderno e nell’azoto. Se non è giusto scegli l’annata ${st.anno + 1}.`;
  }
  body.oninput = e => {
    const x = e.target, i = +x.dataset.i, k = x.dataset.dv;
    if (k === 'nome') R[i].nome = x.value; else if (k === 'col') st.col[i] = x.value;
    else if (k === 'ha') {   // l'ultimo pezzo (o il primo, se si scrive l'ultimo) prende quello che resta
      R[i].superficie = N(x.value); const j = i === R.length - 1 ? 0 : R.length - 1, resto = tot - R.reduce((t, p, z) => t + (z === j ? 0 : N(p.superficie)), 0);
      R[j].superficie = Math.max(0, Math.round(resto * 1e6) / 1e6); const y = body.querySelector(`[data-dv=ha][data-i="${j}"]`); if (y) y.value = ha4(R[j].superficie);
    } else return; conta();
  };
  body.onchange = e => { const x = e.target; if (x.dataset.dv === 'anno') { st.anno = +x.value; q = collegati(S, c.id, st.anno); disegna(); } else if (x.dataset.dv === 'part') R[+x.dataset.i].part[+x.dataset.j] = x.checked; };
  body.onclick = async e => {
    const b = e.target.closest('button[data-dv]'); if (!b || b.disabled) return; const k = b.dataset.dv;
    if (k === 'piu') { R.push({ superficie: 0, part: pp.map(() => true), nome: '' }); st.col.push(null); const nn = nomi(c, R.length), gia = new Set(R.map(p => p.nome)); R[R.length - 1].nome = nn.find(n => !gia.has(n)) || ''; const g = R.reduce((m, p) => (N(p.superficie) > N(m.superficie) ? p : m)), meta = Math.round(N(g.superficie) * 5000) / 10000; R[R.length - 1].superficie = meta; g.superficie = Math.round((N(g.superficie) - meta) * 1e6) / 1e6; return disegna(); }   // metà del pezzo più grande: gli altri ettari scritti restano
    if (k === 'via') { const [x] = R.splice(+b.dataset.i, 1); st.col.splice(+b.dataset.i, 1); const u = R[R.length - 1]; u.superficie = Math.round((N(u.superficie) + N(x.superficie)) * 1e6) / 1e6; return disegna(); }
    if (k !== 'salva') return;
    const ora = get('campi', c.id);
    if (!ora || stabile(ora.geom || null) !== stabile(c.geom || null) || campoHa(ora) !== tot) { toast('Intanto il campo è cambiato (da un altro dispositivo?): ricomincia la divisione.', 'err'); st.salva = true; closeSheet(); if (fatto) fatto(); return; }
    b.disabled = true;
    try {
      const r = dividi(S, c.id, R.map((p, i) => ({ nome: p.nome, superficie: N(p.superficie), geom: p.geom || null, coltura: st.col[i] === null ? undefined : st.col[i], particelle: conPart ? p.part.map((x, j) => (x ? j : -1)).filter(j => j >= 0) : null })), { anno: st.anno, oggi, uid });
      await store.scriviInsieme(r.righe); st.salva = true; closeSheet(); if (fatto) fatto(r.ids[0]);
      toast(`${c.nome} diviso in ${R.length} campi. Per tornare indietro: «Annulla la divisione» nella scheda del campo.`);
    } catch (err) { console.warn(err); toast(err.message || 'Divisione non riuscita', 'err'); b.disabled = false; }
  };
  disegna();
}

/* ---------- nella scheda del campo ---------- */
export function cartaDivisione(c) {
  const v = divisioneDi(S, c); if (!v) return c.origine ? `<p class="muted small dv-ex">Parte di «${esc(c.origine.nome)}», diviso il ${fd(c.origine.data)}.</p>` : '';
  const altri = v.pezzi.filter(id => id !== c.id).map(id => get('campi', id)).filter(Boolean);
  return `<section class="card"><div class="card-h"><h2>${ic('scissors')}Campo diviso</h2>${store.soloLettura() ? '' : `<button class="btn sm ghost" data-act="campoRiunisci" data-id="${c.id}">${ic('undo-2')}Annulla la divisione</button>`}</div>
    <p class="muted small pad-x">Il ${fd(v.data)} «${esc(v.nome)}» (${ha4(v.ha)} ha) è stato diviso in ${plural(v.pezzi.length, 'campo', 'campi')}. Attività e costi di prima sono ripartiti in proporzione agli ettari.</p>
    <div class="list">${altri.map(x => { const k = (colturaOf(x) || {}).coltura || ''; return `<button class="row" data-act="open" data-type="campo" data-id="${x.id}"><span class="r-main"><b>${esc(x.nome)}</b><span><i class="dot" style="background:${cropColorName(k)}"></i> ${esc(k || 'Nessuna coltura')}</span></span><span class="chip ha num">${nf(campoHa(x), 2)} ha</span></button>`; }).join('')}</div></section>`;
}
export function chiediAnnulla(id, dopo) {
  const c = get('campi', id), v = divisioneDi(S, c); if (!v || !puoi()) return;
  const a = annulla(S, v.id); if (a.errore) { toast(a.errore, 'err'); return; }
  const body = openSheet('Annulla la divisione', `<p>«${esc(v.nome)}» torna un campo solo di <b>${ha4(v.ha)} ha</b>, con il confine e le colture di prima.</p>
    <ul class="dv-li">${v.pezzi.map(x => get('campi', x)).filter(Boolean).map(x => `<li>${esc(x.nome)} · ${nf(campoHa(x), 2)} ha</li>`).join('')}</ul>
    <p class="muted small">Le attività divise tornano intere; i totali non cambiano.</p>
    ${a.avvisi.map(t => `<p class="dv-avv">${ic('triangle-alert')}<span>${esc(t)}</span></p>`).join('')}
    <div class="factions"><button type="button" class="btn primary" data-dv="riunisci">${ic('undo-2')}Riunisci il campo</button><button type="button" class="btn ghost" data-act="close">Lascia diviso</button></div>`);
  body.onclick = async e => {
    const b = e.target.closest('[data-dv=riunisci]'); if (!b || b.disabled) return; b.disabled = true;
    try { const r = annulla(S, v.id, today()); if (r.errore) throw new Error(r.errore); await store.scriviInsieme(r.righe); closeSheet(); toast(`${v.nome} è di nuovo un campo solo.`); dopo(v.campoId); }
    catch (err) { console.warn(err); toast(err.message || 'Non riuscito', 'err'); b.disabled = false; }
  };
}
