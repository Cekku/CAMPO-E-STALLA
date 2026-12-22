// Impostazioni: azienda, account e sincronizzazione, installazione, dati
import { sezioneBlocco } from '../lock.js';
import { S, azienda } from '../state.js';
import { esc, fd, nf, okD, today, diff, byName, lsGet } from '../util.js';
import { fitoMeta } from '../fitodb.js';
import { aiConfig } from '../nlp.js';
import { ic } from '../icons.js';
import { sync, cloudConfig, soloLettura, protezione, ultimaCopia, copiaDaFare, conflitti } from '../store.js';

// Permessi delle persone (dalla 1.26.0): li sceglie il titolare, le regole vere sono nel database
const PERMESSI = { collaboratore: 'Collaboratore', senzaAllegati: 'Collaboratore senza allegati', lettore: 'Solo lettura' };
const sceltaDi = m => m.role === 'lettore' ? 'lettore' : m.allegati === false ? 'senzaAllegati' : 'collaboratore';
const ruoloTxt = m => m.role === 'titolare' ? 'Titolare' : PERMESSI[sceltaDi(m)];
import { canInstall, isStandalone } from '../install.js';
import { VERSION } from '../version.js';
import { contiVisibili } from './conti.js';
import { RISERVATE } from '../conti/dati.js';
import { avvisiSection } from '../avvisi.js';

export const authUI = { tab: 'login' };

// Stesso dato cambiato da due dispositivi senza rete (store.js → unione.js, dalla 1.82.0): cosa è stato unito e cosa no
const RACCOLTA = { campi: 'campo', operazioni: 'attività', prodotti: 'prodotto', movimenti: 'movimento di magazzino', mezzi: 'mezzo', manutenzioni: 'manutenzione', capi: 'capo', eventi: 'evento della stalla', latte: 'latte', razioni: 'razione', note: 'nota', operatori: 'persona', strutture: 'struttura', silos: 'silo', misure: 'misura', tracciabilita: 'registro del caseificio', carichi: 'carico', suolo: 'analisi del suolo', config: 'impostazione', fatture: 'fattura', bilanci: 'bilancio', econfig: 'impostazione dei conti', paghe: 'cedolino', pagamenti: 'pagamento' };
const valTxt = v => { if (v === undefined || v === null || v === '') return '(vuoto)'; const t = typeof v === 'object' ? JSON.stringify(v) : String(v); return t.length > 60 ? t.slice(0, 57) + '…' : t; };
function avvisiUnione() {
  const cs = conflitti().filter(c => contiVisibili() || !RISERVATE.includes(c.col)); if (!cs.length) return '';
  const nome = c => { const r = (S[c.col] || []).find(x => x.id === c.id) || {}; return r.nome || r.titolo || r.descrizione || r.prodotto || r.numero || r.tipo || c.id; };
  const riga = c => c.tipo === 'tenuto' ? "l'avevi cancellato qui, ma un altro dispositivo l'aveva cambiato: l'ho tenuto, con i suoi dati"
    : c.tipo === 'rimesso' ? "un altro dispositivo l'aveva cancellato, ma qui l'avevi cambiato: l'ho rimesso, con i tuoi dati"
    : c.conflitti.map(x => `<b>${esc(x.campo)}</b>: tenuto il tuo «${esc(valTxt(x.mio))}», l'altro aveva «${esc(valTxt(x.altro))}»`).join(' · ');
  return `<section class="card note">${ic('triangle-alert')}<div><b>${cs.length === 1 ? 'Un dato cambiato' : cs.length + ' dati cambiati'} da due dispositivi insieme.</b> Le modifiche diverse le ho unite da solo; qui sotto quelle sulla stessa casella. Se serve, correggi il dato a mano.
    <ul class="small">${cs.map(c => `<li>${fd(c.quando.slice(0, 10))} · ${esc(RACCOLTA[c.col] || c.col)} «${esc(String(nome(c)))}»: ${riga(c)}</li>`).join('')}</ul>
    <button class="btn sm" data-act="conflittiVisti">${ic('check')}Ho visto</button></div></section>`;
}
// Quanto sono al sicuro i dati di questo dispositivo: ultima copia di sicurezza scaricata e archiviazione permanente del browser (store.js)
function statoDati() {
  const u = ultimaCopia(), c = copiaDaFare(), gg = u ? diff(u, today()) : null;
  const copia = u ? `<div class="note-box${c ? ' warn' : ''}">${ic(c ? 'triangle-alert' : 'circle-check')}<span>Ultima copia scaricata il <b>${fd(u)}</b> (${gg <= 0 ? 'oggi' : gg === 1 ? 'ieri' : gg + ' giorni fa'}).${c ? ' È ora di farne una nuova.' : ''}</span></div>`
    : `<div class="note-box${c ? ' warn' : ''}">${ic(c ? 'triangle-alert' : 'info')}<span>Non hai ancora scaricato una copia di sicurezza${sync.farm ? '' : ' da questo dispositivo'}.</span></div>`;
  const prot = protezione.stato === true ? `<div class="note-box">${ic('shield-check')}<span>Il browser conserva questi dati in modo permanente: non li cancella da solo.</span></div>`
    : protezione.stato === false ? `<div class="note-box${sync.farm ? '' : ' warn'}">${ic('shield-alert')}<span>Se sul dispositivo manca spazio, il browser può cancellare da solo i dati salvati qui. Per proteggerli ${isStandalone() ? '' : "installa l'app, "}${sync.farm ? '' : 'attiva la sincronizzazione, '}tieni una copia di sicurezza recente.</span></div>` : '';
  return copia + copiaPC() + prot;
}
// Copia settimanale sul PC e prova di ripristino mensile (1.80.0, js/copia-pc.js): solo il titolare
const quandoTxt = g => { const n = diff(g, today()); return fd(g) + ' (' + (n <= 0 ? 'oggi' : n === 1 ? 'ieri' : n + ' giorni fa') + ')'; };
function copiaPC() {
  if (!contiVisibili()) return '';
  const st = S.econfig.find(x => x.id === 'copia-pc') || {}, r = st.ripristino;
  const vecchia = st.giorno && diff(st.giorno, today()) > 10;
  const c = st.giorno ? `<div class="note-box${vecchia ? ' warn' : ''}">${ic(vecchia ? 'triangle-alert' : 'database')}<span>Copia sul PC (fuori da internet): l'ultima il <b>${quandoTxt(st.giorno)}</b>, ${nf(st.registrazioni || 0)} registrazioni e ${nf(st.allegati || 0)} allegati${st.mancati ? `, ${st.mancati} allegati non trovati` : ''}.${vecchia ? " Apri l'app sul PC con il ponte acceso: la copia si fa da sola." : ''}</span></div>`
    : `<div class="note-box">${ic('database')}<span>Copia sul PC: non ancora fatta. Si fa da sola una volta alla settimana quando apri l'app sul PC con il ponte dell'archivio acceso.</span></div>`;
  const p = r ? `<div class="note-box${r.esito === 'ok' ? '' : ' warn'}">${ic(r.esito === 'ok' ? 'circle-check' : 'triangle-alert')}<span>Prova di ripristino ${r.esito === 'ok' ? 'riuscita' : '<b>non riuscita</b>'} il <b>${quandoTxt(r.giorno)}</b>${r.esito === 'ok' ? `: ${nf(r.trovate || 0)} registrazioni e ${nf((r.allegati && r.allegati.trovati) || 0)} allegati tornati tutti.` : ': ' + esc(r.errore || ('registrazioni diverse in ' + (r.diverse || []).join(', '))) + '.'}</span></div>`
    : st.giorno ? `<div class="note-box">${ic('info')}<span>Prova di ripristino: ${st.provaChiesta ? 'in corso sul PC.' : st.provaErrore ? 'non è partita: ' + esc(st.provaErrore) + '.' : 'non ancora fatta (una al mese, dopo la copia).'}</span></div>` : '';
  const errProva = r && st.provaErrore ? `<div class="note-box warn">${ic('triangle-alert')}<span>L'ultima prova di ripristino non è partita: ${esc(st.provaErrore)}.</span></div>` : '';
  return c + p + errProva + `<div class="btns"><button class="btn" data-act="copiaPC">${ic('database')}Copia sul PC ora</button></div>`;
}

/** Stato della sincronizzazione: app.js lo aggiorna da solo a ogni giro, senza ridisegnare la pagina. */
export function statoSync() {
  const st = { ok: ['circle-check', 'Sincronizzato'], syncing: ['refresh-cw', 'Sincronizzazione…'], offline: ['wifi-off', 'Offline: le modifiche partiranno al ritorno della rete'], error: ['triangle-alert', 'Errore di sincronizzazione'], idle: ['cloud', 'In attesa'] }[sync.status] || ['cloud', ''];
  return `<div class="syncbox ${sync.status}" id="syncStato">${ic(st[0])}<div><b>${st[1]}</b><span>${sync.pending ? sync.pending + ' modifiche da inviare · ' : ''}${sync.lastSync ? 'ultimo aggiornamento ' + new Date(sync.lastSync).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }) : 'mai sincronizzato'}${sync.error && sync.status === 'error' ? ' · ' + esc(sync.error) : ''}</span></div><button class="btn sm" data-act="syncNow">${ic('refresh-cw')}Ora</button></div>`;
}
function cloudSection() {
  const cfg = cloudConfig();
  if (!cfg) return `<section class="card set"><div class="set-h">${ic('cloud-off')}<div><h2>Sincronizzazione</h2><p>Ora i dati restano solo su questo dispositivo. Collega un progetto Supabase gratuito per averli su telefono, computer e collaboratori, sempre allineati.</p></div></div>
    <form class="fgrid" data-form-act="cloudCfg"><label class="fld"><span class="flabel">Project URL</span><div class="inwrap"><input id="cfg_url" placeholder="https://xxxx.supabase.co" autocomplete="off" inputmode="url"></div></label><label class="fld"><span class="flabel">Chiave anon public</span><div class="inwrap"><input id="cfg_key" placeholder="eyJhbGciOi…" autocomplete="off"></div><small>Supabase → Project Settings → API. Vedi la guida nel file LEGGIMI.</small></label><div class="fld"><button class="btn primary" type="submit">${ic('cloud')}Collega</button></div></form></section>`;
  if (!window.supabase) return `<section class="card set"><div class="set-h">${ic('wifi-off')}<div><h2>Sincronizzazione</h2><p>Il modulo cloud non è stato caricato. Controlla la connessione e ricarica l'app.</p></div></div></section>`;
  if (!sync.user) {
    const t = authUI.tab;
    return `<section class="card set"><div class="set-h">${ic('user')}<div><h2>Accedi per sincronizzare</h2><p>Un account per ogni persona. Il titolare crea l'azienda, i collaboratori entrano con il codice di invito.</p></div></div>
    <div class="seg wide"><label><input type="radio" name="authTab" value="login" data-act="authTab"${t === 'login' ? ' checked' : ''}><span>Accedi</span></label><label><input type="radio" name="authTab" value="signup" data-act="authTab"${t === 'signup' ? ' checked' : ''}><span>Crea account</span></label></div>
    <form class="fgrid" data-form-act="${t === 'signup' ? 'signup' : 'login'}"><label class="fld"><span class="flabel">Email</span><div class="inwrap"><input id="au_email" type="email" autocomplete="email" required></div></label><label class="fld"><span class="flabel">Password</span><div class="inwrap"><input id="au_pw" type="password" autocomplete="${t === 'signup' ? 'new-password' : 'current-password'}" minlength="6" required></div>${t === 'signup' ? '<small>Almeno 6 caratteri. Riceverai una mail di conferma.</small>' : ''}</label>
    <div class="fld row-btns"><button class="btn primary" type="submit">${t === 'signup' ? 'Crea account' : 'Accedi'}</button>${t === 'login' ? '<button class="btn ghost" type="button" data-act="resetPw">Password dimenticata</button>' : ''}</div></form>
    <p class="muted small">Collegato a ${esc(cfg.url.replace(/^https?:\/\//, ''))}${cfg.fromConfig ? '' : ' · <button class="linkbtn" data-act="cloudForget">cambia</button>'}</p></section>`;
  }
  if (!sync.farm) {
    const head = `<section class="card set"><div class="set-h">${ic('building-2')}<div><h2>Collega un'azienda</h2><p>Accesso eseguito come <b>${esc(sync.user.email)}</b>.</p></div></div>`;
    const crea = `<form class="subcard" data-form-act="createFarm"><b>Crea la tua azienda</b><p class="muted small">I dati già presenti su questo dispositivo verranno caricati online.</p><div class="inwrap"><input id="farm_name" placeholder="Nome dell'azienda" value="${esc(azienda().nome || '')}"></div><button class="btn primary" type="submit">Crea azienda</button></form>`;
    const entra = `<form class="subcard" data-form-act="joinFarm"><b>Entra con un codice</b><p class="muted small">Chiedi al titolare il codice di 8 caratteri. I dati di questo dispositivo verranno sostituiti da quelli dell'azienda.</p><div class="inwrap"><input id="farm_code" placeholder="Es. 7F3A9C21" autocapitalize="characters" class="mono"></div><button class="btn" type="submit">Entra</button></form>`;
    const esci = `<p><button class="linkbtn" data-act="signOut">Esci dall'account</button></p></section>`;
    if (sync.found === 'cerco') return `${head}<div class="syncbox syncing">${ic('refresh-cw')}<div><b>Cerco la tua azienda…</b><span>Se hai già un'azienda con questo account, la collego da sola.</span></div></div>${esci}`;
    const fs = Array.isArray(sync.found) ? sync.found : [];
    if (!fs.length) return `${head}${sync.found === null && sync.error ? `<p class="muted small">Non sono riuscito a cercare le tue aziende (${esc(sync.error)}). <button class="linkbtn" data-act="findFarms">Riprova</button></p>` : ''}
    <div class="grid-2 tight">${crea}${entra}</div>${esci}`;
    const n = sync.locali;
    return `${head}
    <p>${fs.length === 1 ? 'Questo account fa già parte di un\'azienda:' : 'Questo account fa parte di ' + fs.length + ' aziende: scegli quella da usare su questo dispositivo.'}</p>
    ${n ? `<div class="syncbox warn">${ic('triangle-alert')}<div><b>Su questo dispositivo ${n === 1 ? 'c\'è 1 registrazione' : 'ci sono ' + nf(n) + ' registrazioni'} non ancora online</b><span>Unisci per aggiungerle all'azienda, oppure usa solo i dati dell'azienda e queste verranno tolte dal dispositivo. Se hai dubbi, prima <button class="linkbtn" data-act="backup">scarica una copia</button>.</span></div></div>` : ''}
    <div class="list">${fs.map(f => `<div class="row static farm-found"><span class="avatar">${ic('building-2')}</span><span class="r-main"><b>${esc(f.name)}</b><span>${ruoloTxt(f)}</span></span><span class="btns">${n ? `<button class="btn sm primary" data-act="attachFarm" data-id="${f.id}" data-modo="unisci">Collega e unisci</button><button class="btn sm ghost" data-act="attachFarm" data-id="${f.id}" data-modo="sostituisci">Usa solo i dati dell'azienda</button>` : `<button class="btn sm primary" data-act="attachFarm" data-id="${f.id}" data-modo="sostituisci">Collega</button>`}</span></div>`).join('')}</div>
    <details class="farm-altro"><summary>Altre possibilità</summary><div class="grid-2 tight">${entra}<form class="subcard" data-form-act="createFarm"><b>Crea un'altra azienda</b><p class="muted small">Hai già un'azienda: creane un'altra solo se è davvero un'azienda diversa, altrimenti avresti i dati divisi in due.</p><div class="inwrap"><input id="farm_name" placeholder="Nome della nuova azienda"></div><button class="btn" type="submit">Crea un'altra azienda</button></form></div></details>${esci}`;
  }
  const me = sync.members.find(m => m.user_id === sync.user.id); const owner = me && me.role === 'titolare';
  return `<section class="card set"><div class="set-h">${ic('cloud')}<div><h2>${esc(sync.farm.name)}</h2><p>Dati condivisi in tempo reale. Accesso come <b>${esc(sync.user.email)}</b>${owner ? ' · titolare' : ''}.</p></div></div>
    ${statoSync()}
    ${owner ? `<div class="invite"><div><span class="eyebrow">Codice di invito</span><div class="code mono">${esc(sync.farm.join_code || '…')}</div><p class="muted small">Il collaboratore installa l'app, crea il suo account e inserisce questo codice. Lo vedi solo tu: quando una persona lascia l'azienda, crea un nuovo codice.</p></div><div class="btns"><button class="btn sm" data-act="copy" data-txt="${esc(sync.farm.join_code || '')}">${ic('copy')}Copia</button><button class="btn sm ghost" data-act="newCode">${ic('refresh-cw')}Nuovo codice</button></div></div>` : ''}
    ${sync.scartate ? `<section class="card note">${ic('triangle-alert')}<div><b>${sync.scartate} ${sync.scartate === 1 ? 'modifica non inviata' : 'modifiche non inviate'}.</b> Il titolare ti ha messo in sola lettura prima che partissero: se ti servono, chiedigli di registrarle.</div></section>` : ''}
    ${avvisiUnione()}
    <div class="card-h"><h3>Persone</h3><span class="count">${sync.members.length}</span></div>
    <div class="list">${sync.members.map(m => `<div class="row static"><span class="avatar">${esc((m.email || '?')[0].toUpperCase())}</span><span class="r-main"><b>${esc(m.email || 'utente')}${m.user_id === sync.user.id ? ' <span class="muted">(tu)</span>' : ''}</b><span>${ruoloTxt(m)} · dal ${fd((m.joined_at || '').slice(0, 10))}</span></span>${owner && m.role !== 'titolare' ? `<span class="btns"><select class="inp sm" data-act="memberRole" data-id="${m.user_id}" aria-label="Permessi di ${esc(m.email || 'utente')}">${Object.entries(PERMESSI).map(([k, l]) => `<option value="${k}"${sceltaDi(m) === k ? ' selected' : ''}>${l}</option>`).join('')}</select><button class="btn sm ghost danger" data-act="removeMember" data-id="${m.user_id}">Rimuovi</button></span>` : ''}</div>`).join('')}</div>
    ${owner ? `<p class="muted small">Permessi: <b>Collaboratore</b> registra e vede fattura e foto degli interventi; <b>senza allegati</b> registra ma non vede fattura e foto; <b>Solo lettura</b> guarda campagna e stalla e non registra niente. I conti li vedi solo tu. Chi ha permessi ridotti non può togliersi da solo: lo togli tu.</p>` : soloLettura() ? `<p class="muted small">${ic('shield-check')} Sei in <b>sola lettura</b>: puoi guardare i dati ma non registrare.</p>` : ''}
    <div class="btns"><button class="btn sm ghost" data-act="signOut">${ic('log-out')}Esci</button><button class="btn sm ghost danger" data-act="leaveFarm">Scollega dall'azienda</button></div></section>`;
}

export function render() {
  const a = azienda(); const nEx = Object.keys(S).reduce((t, c) => t + S[c].filter(x => x.esempio).length, 0);
  const html = `<header class="pagehead"><h1>Impostazioni</h1></header>
  <section class="card set"><div class="set-h">${ic('house')}<div><h2>La mia azienda</h2><p>Compare nel menu, nella dashboard e nei file esportati. La posizione serve al meteo.</p></div></div>
    <form class="fgrid" data-form-act="azienda"><label class="fld"><span class="flabel">Nome dell'azienda</span><div class="inwrap"><input id="az_nome" value="${esc(a.nome || '')}" placeholder="Azienda agricola…"></div></label>
    <label class="fld half"><span class="flabel">Codice aziendale ASL</span><div class="inwrap"><input id="az_asl" value="${esc(a.asl || '')}" class="mono"></div></label><label class="fld half"><span class="flabel">Partita IVA o CUAA</span><div class="inwrap"><input id="az_iva" value="${esc(a.iva || '')}" class="mono"></div></label>
    <label class="fld"><span class="flabel">Sede aziendale</span><div class="inwrap"><input id="az_ind" value="${esc(a.indirizzo || '')}" placeholder="Via, numero, comune"></div></label>
    <label class="fld half"><span class="flabel">Superficie aziendale totale</span><div class="inwrap"><input id="az_ha" value="${esc(a.ettari ? String(a.ettari).replace('.', ',') : '')}" inputmode="decimal" placeholder="Es. 250"><span class="unit">ha</span></div><small>Serve a mostrare quanti ettari hai già mappato.</small></label><span></span>
    <label class="fld half"><span class="flabel">Latitudine</span><div class="inwrap"><input id="az_lat" value="${esc(a.lat || '')}" inputmode="decimal" placeholder="dai campi"></div></label><label class="fld half"><span class="flabel">Longitudine</span><div class="inwrap"><input id="az_lon" value="${esc(a.lon || '')}" inputmode="decimal" placeholder="dai campi"></div></label>
    <div class="fld row-btns"><button class="btn primary" type="submit">Salva</button><button class="btn ghost" type="button" data-act="gpsAzienda">${ic('locate-fixed')}Usa la mia posizione</button></div></form></section>
  ${sezioneBlocco()}
  ${operatoriSection()}
  ${fitoSection()}
  ${aiSection()}${llmSection()}
  ${temaSection()}
  ${avvisiSection()}
  <section class="card set"><div class="set-h">${ic('map')}<div><h2>Mappe</h2><p>In Friuli Venezia Giulia lo sfondo è l'ortofoto ufficiale della Regione, la più nitida, con i colori ritoccati per somigliare a Google Maps. Fuori regione sotto c'è il satellite Esri. In Livelli mappa puoi scegliere anche Stradale e Rilievo.</p></div></div></section>
  ${catastoSection()}
  ${cloudSection()}
  <section class="card set"><div class="set-h">${ic('smartphone')}<div><h2>App sul telefono</h2><p>${isStandalone() ? 'Stai usando l\'app installata. Funziona anche senza rete: le modifiche si sincronizzano al ritorno della connessione.' : 'Installala sulla schermata Home: si apre a schermo intero e funziona anche in campagna senza rete.'}</p></div></div>${canInstall() ? `<button class="btn primary" data-act="install">${ic('download')}Installa l'app</button>` : ''}<div class="btns"><button class="btn" data-act="cercaAgg">${ic('refresh-cw')}Cerca aggiornamenti</button></div><p class="muted small">Versione ${VERSION}</p></section>
  <section class="card set" id="datiSez"><div class="set-h">${ic('history')}<div><h2>Dati</h2><p>Copia di sicurezza completa in un file, da conservare o da caricare su un altro dispositivo.</p></div></div>
    ${statoDati()}
    <div class="btns"><button class="btn" data-act="backup">${ic('download')}Scarica copia</button><label class="btn">${ic('file-up')}Carica copia<input type="file" accept=".json,application/json" data-act="restore" hidden></label></div>
    <div class="divider"></div>
    ${nEx ? `<p><b>Dati di esempio</b><br><span class="muted small">${nEx} registrazioni contrassegnate "Esempio".</span></p><button class="btn danger" data-act="delExamples">${ic('trash-2')}Elimina i dati di esempio</button>` : `<p><b>Dati di esempio</b><br><span class="muted small">Carica un'azienda di prova per vedere l'app al lavoro. Si eliminano con un tocco.</span></p><button class="btn" data-act="loadExamples">Carica dati di esempio</button>`}
    <div class="divider"></div><button class="btn ghost danger" data-act="wipe">Cancella tutti i dati da questo dispositivo</button></section>
  <section class="card set credits"><div class="set-h">${ic('info')}<div><h2>Fonti</h2><p>Immagini satellitari Esri World Imagery. Mappa stradale © contributori OpenStreetMap. Rilievo OpenTopoMap. Cartografia catastale © Agenzia delle Entrate, licenza CC BY 4.0. Meteo Open-Meteo.com (CC BY 4.0). Ricerca luoghi Nominatim.</p></div></div></section>`;
  return { title: 'Impostazioni', html };
}

export function renderAltro() {
  const items = [['magazzino', 'package', 'Magazzino', S.prodotti.length + ' prodotti'], ['mezzi', 'tractor', 'Mezzi', S.mezzi.length + ' mezzi e attrezzi'], ['impostazioni', 'settings', 'Impostazioni', sync.farm ? sync.farm.name : 'Azienda, sincronizzazione, dati']];
  return { title: 'Altro', html: `<header class="pagehead"><h1>Altro</h1></header><section class="card"><div class="list">${items.map(([t, i, l, s]) => `<button class="row" data-act="tab" data-tab="${t}"><span class="r-icon">${ic(i)}</span><span class="r-main"><b>${l}</b><span>${esc(s)}</span></span>${ic('chevron-right', 'chev')}</button>`).join('')}</div></section>${canInstall() ? `<section class="card set"><div class="set-h">${ic('smartphone')}<div><h2>Installa l'app</h2><p>Aggiungila alla schermata Home per aprirla a schermo intero, anche senza rete.</p></div></div><button class="btn primary" data-act="install">Installa</button></section>` : ''}` };
}

function operatoriSection() {
  const T = today(); const list = [...S.operatori].sort(byName);
  const st = o => !okD(o.scadenzaPatentino) ? ['warn', o.patentino ? 'scadenza non indicata' : 'patentino da inserire'] : o.scadenzaPatentino < T ? ['bad', 'scaduto il ' + fd(o.scadenzaPatentino)] : diff(T, o.scadenzaPatentino) <= 90 ? ['warn', 'scade il ' + fd(o.scadenzaPatentino)] : ['ok', 'valido fino al ' + fd(o.scadenzaPatentino)];
  return `<section class="card set" id="operatori"><div class="set-h">${ic('id-card')}<div><h2>Operatori</h2><p>Chi lavora in azienda, con il patentino per i prodotti fitosanitari. I trattamenti fatti da chi ha il patentino scaduto vengono segnalati.</p></div></div>
  <div class="list">${list.length ? list.map(o => { const [lv, t] = st(o); return `<button class="row" data-act="edit" data-form="operatori" data-id="${o.id}"><span class="avatar">${esc((o.nome || '?')[0].toUpperCase())}</span><span class="r-main"><b>${esc(o.nome)}</b><span>${esc(o.ruolo || '')}${o.patentino ? ' · ' + esc(o.patentino) : ''}</span></span><span class="chip ${lv}">${esc(t)}</span></button>`; }).join('') : '<div class="empty slim">Nessun operatore: aggiungi te stesso e i collaboratori.</div>'}</div>
  <div class="btns"><button class="btn sm" data-act="new" data-form="operatori">${ic('plus')}Aggiungi operatore</button></div></section>`;
}
function fitoSection() {
  return `<section class="card set" id="fitodb"><div class="set-h">${ic('flask-conical')}<div><h2>Banca dati fitofarmaci</h2><p>Tutti i prodotti fitosanitari del Ministero della Salute, con il collegamento all'ultima etichetta autorizzata. Arrivano da soli con gli aggiornamenti dell'app: le schede prodotto si compilano da sole e l'app avvisa se un prodotto è revocato o non più autorizzato.</p></div></div>
  ${fitoMeta.n ? `<div class="syncbox ok">${ic('circle-check')}<div><b>${nf(fitoMeta.n, 0)} ${fitoMeta.n === 1 ? 'prodotto' : 'prodotti'} in banca dati</b><span>elenco del ${fitoMeta.versione ? new Date(fitoMeta.versione).toLocaleDateString('it-IT') : '—'}, caricato il ${fitoMeta.at ? new Date(fitoMeta.at).toLocaleDateString('it-IT') : '—'}</span></div></div>` : ''}
  <p class="muted small">Se serve un elenco più nuovo: scarica il file CSV da <a href="https://www.dati.salute.gov.it/it/dataset/fitosanitari/" target="_blank" rel="noopener">dati.salute.gov.it → Fitosanitari</a> e caricalo qui sotto (le etichette già collegate restano).</p>
  <div class="btns"><label class="btn ${fitoMeta.n ? '' : 'primary'}">${ic('file-up')}${fitoMeta.n ? 'Aggiorna banca dati' : 'Carica file CSV'}<input type="file" accept=".csv,.txt,text/csv" data-act="fitoImport" hidden></label>${fitoMeta.n ? `<button class="btn ghost danger" data-act="fitoClear">Rimuovi</button>` : ''}<a class="btn ghost" href="https://www.fitosanitari.salute.gov.it/fitosanitariws_new/FitosanitariServlet" target="_blank" rel="noopener">${ic('search')}Etichette sul sito del Ministero</a></div></section>`;
}

function llmSection() {
  const c = lsGet('ces.llm', null) || {};
  return `<section class="card set" id="llm"><div class="set-h">${ic('sparkles')}<div><h2>Modello di intelligenza artificiale sul PC</h2><p>Gratis e privato: se sul computer hai LM Studio (o Ollama) con un modello caricato, l'app lo usa per classificare le righe delle fatture nei Conti. I dati non escono dal computer. Funziona solo su questo PC, con LM Studio aperto.</p>
  <p class="muted small">Serve il <b>ponte</b>: premi <b>Accendi l'IA sul PC</b> qui sotto (accende LM Studio, carica il modello e apre il ponte, senza finestre; funziona sul computer dell'azienda, dove il ponte dell'archivio è sempre acceso). In alternativa, nella cartella del progetto, in <i>strumenti</i>, fai doppio clic su <b>Avvia ponte LM Studio</b> e lascia aperta la finestra. Il ponte fa entrare solo questa app: LM Studio resta chiuso agli altri siti (non serve "Enable CORS"). Se il browser chiede di "accedere ai dispositivi della rete locale", rispondi Consenti.</p></div></div>
  <form class="fgrid" data-form-act="llmSave"><label class="fld half"><span class="flabel">Indirizzo</span><div class="inwrap"><input id="llm_url" value="${esc(c.url || 'http://localhost:1235')}" class="mono" autocomplete="off"></div><small>Ponte: http://localhost:1235</small></label>
  <label class="fld half"><span class="flabel">Modello</span><div class="inwrap"><input id="llm_model" value="${esc(c.model || '')}" placeholder="vuoto = quello caricato" class="mono" autocomplete="off"></div></label>
  <div class="fld row-btns"><button class="btn primary" type="button" data-act="llmAccendi">${ic('zap')}Accendi l'IA sul PC</button><button class="btn" type="submit">${c.model ? 'Ricollega' : 'Collega e prova'}</button>${c.model ? `<span class="muted small">${ic('circle-check')}Collegato a ${esc(c.model)}</span><button class="btn ghost danger" type="button" data-act="llmForget">Scollega</button>` : ''}</div></form></section>`;
}
function aiSection() {
  const c = aiConfig() || {};
  return `<section class="card set" id="ai"><div class="set-h">${ic('sparkles')}<div><h2>Registrazione a voce e con testo libero</h2><p>Dal pulsante Registra puoi scrivere o dettare frasi come "ieri diserbo su Pradone 1,5 l/ha". Funziona già senza configurare nulla. Facoltativo: con una chiave API di Anthropic le frasi vengono interpretate da Claude, che capisce anche i modi di dire più liberi (costo di pochi centesimi al mese). La stessa chiave serve per classificare in automatico le righe delle fatture nei Conti.</p></div></div>
  <form class="fgrid" data-form-act="aiKey"><label class="fld"><span class="flabel">Chiave API Anthropic</span><div class="inwrap"><input id="ai_key" type="password" value="${esc(c.key || '')}" placeholder="sk-ant-…" autocomplete="off" class="mono"></div><small>Si crea su console.anthropic.com → API keys. Resta solo su questo dispositivo e non viene sincronizzata.</small></label>
  <label class="fld half"><span class="flabel">Modello</span><div class="inwrap"><input id="ai_model" value="${esc(c.model || 'claude-haiku-5-5')}" class="mono" autocomplete="off"></div></label><span></span>
  <div class="fld row-btns"><button class="btn" type="submit">Salva</button>${c.key ? '<button class="btn ghost danger" type="button" data-act="aiForget">Rimuovi chiave</button>' : ''}</div></form></section>`;
}

/* ---------- collegamento al catasto ---------- */
import { cfgCatasto, collegamento, statoCollegamento } from '../catasto.js';
function catastoSection() {
  const c = cfgCatasto(); const col = collegamento(); const st = statoCollegamento();
  const stato = !col ? `<span class="esito wa">${ic('circle-alert')}Non impostato</span>` : st === true ? `<span class="esito ok">${ic('circle-check')}Funziona</span>` : st === false ? `<span class="esito ko">${ic('circle-x')}Non risponde</span>` : `<span class="esito muted">${ic('info')}${col.tipo === 'supabase' ? 'Funzione "catasto" del tuo progetto Supabase' : 'Indirizzo personale'}: premi Prova</span>`;
  return `<section class="card set" id="catastoSez"><div class="set-h">${ic('grid-2x2')}<div><h2>Catasto: ricerca delle particelle</h2><p>Serve a cercare una particella per comune, foglio e mappale, a vedere il confine della particella toccata sulla mappa e a crearne un campo. I servizi dell'Agenzia delle Entrate non si possono interrogare direttamente da una pagina web: passano da un piccolo collegamento tuo, gratuito, da installare una volta sola.</p></div></div>
  <div class="fgrid"><div class="fld"><span class="flabel">Stato</span><div>${stato}</div></div>
  <label class="fld"><span class="flabel">Indirizzo del collegamento</span><div class="inwrap"><input id="cat_url" value="${esc(c.url || '')}" placeholder="${col && col.tipo === 'supabase' ? esc(col.url) : 'https://catasto.tuo-account.workers.dev'}" autocomplete="off" class="mono"></div><small>Vuoto = la funzione "catasto" del progetto Supabase collegato (se usi la sincronizzazione).</small></label>
  <div class="fld row-btns"><button class="btn primary" type="button" data-act="catSalva">${ic('check')}Salva</button><button class="btn" type="button" data-act="catProva">${ic('refresh-cw')}Prova</button><button class="btn ghost" type="button" data-act="catCopia" data-f="cloudflare-worker.js">${ic('copy')}Copia il codice per Cloudflare</button><button class="btn ghost" type="button" data-act="catCopia" data-f="index.ts">${ic('copy')}Copia il codice per Supabase</button></div>
  <details class="fld"><summary><b>Come si installa (5 minuti)</b></summary><div class="muted small" style="margin-top:8px">
  <p><b>Con Supabase</b> (se usi già la sincronizzazione): apri il progetto su supabase.com → <i>Edge Functions</i> → <i>Deploy a new function</i> → <i>Via Editor</i>. Nome: <b>catasto</b>. Incolla il contenuto del file <i>supabase/functions/catasto/index.ts</i> del progetto e premi <i>Deploy</i>. Lascia vuoto l'indirizzo qui sopra e premi Prova.</p>
  <p><b>Con Cloudflare</b> (gratis, senza Supabase): su dash.cloudflare.com → <i>Workers &amp; Pages</i> → <i>Create</i> → <i>Create Worker</i> → <i>Deploy</i> → <i>Edit code</i>. Incolla il file <i>supabase/functions/catasto/cloudflare-worker.js</i> e premi <i>Deploy</i>. Copia qui l'indirizzo del worker (finisce con .workers.dev) e premi Salva, poi Prova.</p>
  <p>Dal collegamento passano solo le richieste di mappe catastali pubbliche (licenza CC BY 4.0), nessun dato dell'azienda.</p></div></details></div></section>`;
}


/* Aspetto: chiaro (Quaderno), scuro (notturno) o come il telefono/computer. Salvato in localStorage ces.tema; lo applica anche lo script in testa a index.html. */
export const temaAtt = () => { try { const t = localStorage.getItem('ces.tema'); return t === 'light' || t === 'dark' ? t : 'auto'; } catch (e) { return 'auto'; } };
export function setTema(t) {
  try { if (t === 'light' || t === 'dark') localStorage.setItem('ces.tema', t); else localStorage.removeItem('ces.tema'); } catch (e) { }
  const r = document.documentElement;
  if (t === 'light' || t === 'dark') r.dataset.theme = t; else delete r.dataset.theme;
  document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = t === 'dark' ? '#15191E' : t === 'light' ? '#F3EFE4' : (m.media.includes('dark') ? '#15191E' : '#F3EFE4'); });
  temaBtn();
  document.querySelectorAll('input[name=tema]').forEach(i => { i.checked = i.value === temaAtt(); });
}
/* Pulsante in alto (1.72.1): mostra la scelta attuale; a ogni tocco Chiaro → Scuro → Come il dispositivo. */
export const TEMI = { light: ['sun', 'Chiaro'], dark: ['moon', 'Scuro'], auto: ['monitor', 'Come il dispositivo'] };
export function temaBtn() {
  const b = document.getElementById('temaBtn'); if (!b) return;
  const [i, l] = TEMI[temaAtt()]; b.innerHTML = ic(i); b.title = 'Aspetto: ' + l + ' (tocca per cambiare)'; b.setAttribute('aria-label', b.title);
}
function temaSection() {
  const t = temaAtt(), o = [['light', 'sun', 'Chiaro'], ['dark', 'moon', 'Scuro'], ['auto', 'monitor', 'Come il dispositivo']];
  return `<section class="card set" id="temaSez"><div class="set-h">${ic('palette')}<div><h2>Aspetto</h2><p>Chiaro è la carta a righe del quaderno, scuro è comodo di sera. "Come il dispositivo" segue il tema del telefono o del computer. La scelta vale solo su questo dispositivo.</p></div></div>
    <div class="seg wide">${o.map(([v, i, l]) => `<label><input type="radio" name="tema" value="${v}" data-act="tema"${t === v ? ' checked' : ''}><span>${ic(i)}${l}</span></label>`).join('')}</div></section>`;
}
