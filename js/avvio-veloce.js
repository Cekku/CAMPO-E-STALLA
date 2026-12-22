// Apertura più veloce (1.100.0, fase 4 del piano): prima si leggono campagna e stalla e si mostra la pagina, subito dopo i Conti.
// L'interruttore sta sul singolo dispositivo (La mia azienda → App sul telefono); spento = tutto come prima.
// Finché i Conti non ci sono (UI.parziale) chi li legge li crederebbe vuoti e potrebbe registrare due volte la stessa cosa.
// Quindi: store.js non scrive e non sincronizza, le automazioni aspettano (automazioni.pronto), e da qui passano solo la
// navigazione e i filtri: ogni altro pulsante, casella o modulo aspetta e si ripete da solo appena i dati sono completi.
import { UI } from './state.js';
import { lsGet, lsSet } from './util.js';

const CHIAVE = 'ces.avvioVeloce';   // true = acceso, 'guasto' = spento da solo dopo una lettura non riuscita
export const avvioVeloce = () => lsGet(CHIAVE, false) === true;
export const avvioGuasto = () => lsGet(CHIAVE, false) === 'guasto';
export const setAvvioVeloce = si => lsSet(CHIAVE, !!si);
/** Dopo una lettura non riuscita: spegne e dice se si può ricaricare (con localStorage pieno la scrittura non riesce: si toglie la chiave). */
export function spegniPerGuasto() {
  lsSet(CHIAVE, 'guasto');
  if (avvioVeloce()) try { localStorage.removeItem(CHIAVE); } catch (e) { }
  return !avvioVeloce();
}

// Pagine che si possono mostrare senza i Conti: non li leggono (lo controlla strumenti/prove/avvio-veloce.mjs)
const PRIME = new Set(['oggi', 'campi', 'mappa', 'attivita', 'carichi', 'note', 'meteo', 'guida']);
const PRIME_STALLA = new Set(['mandria', 'stalle', 'riproduzione', 'sanitario']);
export const mostrabile = () => UI.loaded && (!UI.parziale || (!UI.detail && (PRIME.has(UI.tab) || (UI.tab === 'stalla' && PRIME_STALLA.has(UI.sub.stalla)))));

const LIBERI = new Set(['nav', 'area', 'menu', 'drawerClose', 'temaGiro', 'close']);
const daFermare = e => {
  const t = e.target; if (!t || !t.closest) return false;
  if (e.type === 'click') { const b = t.closest('[data-act]'); return !!b && !LIBERI.has(b.dataset.act); }
  if (e.type === 'change') return !!t.dataset.act;
  if (e.type === 'submit') return !!t.dataset.formAct;
  if (e.type === 'drop') return true;
  // scorciatoie da tastiera: Ctrl+K e / (cerca), n (registra)
  return !t.closest('input,textarea,select,[contenteditable="true"]') && !document.documentElement.classList.contains('app-locked') && (/^[/nN]$/.test(e.key) || ((e.ctrlKey || e.metaKey) && /^k$/i.test(e.key)));
};

/** Mette il cancello: `tutto` è la promessa di store.js, `avvisa` mostra un messaggio breve. */
export function cancello(tutto, avvisa) {
  let coda = [], avviso = 0;   // azioni ferme, in ordine; si dimenticano cambiando pagina
  const ferma = e => {
    if (!UI.parziale) return;
    if (!daFermare(e)) { const b = e.type === 'click' && e.target.closest && e.target.closest('[data-act]'); if (b && ['nav', 'area'].includes(b.dataset.act)) coda = []; return; }
    e.stopImmediatePropagation(); e.preventDefault();
    if (e.type === 'drop') { avvisa('Un momento: sto finendo di caricare i dati. Riprova.'); return; }
    const x = e.type === 'click' ? { el: e.target.closest('[data-act]'), fai: el => el.click() }
      : e.type === 'submit' ? { el: e.target, fai: el => el.requestSubmit() }
        : e.type === 'change' ? { el: e.target, fai: el => el.dispatchEvent(new Event('change', { bubbles: true })) }
          : { el: document.body, fai: el => el.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, bubbles: true, cancelable: true })) };
    if (!coda.some(y => y.el === x.el)) coda.push(x);   // lo stesso pulsante premuto due volte vale una
    if (!avviso) avviso = setTimeout(() => { if (UI.parziale) avvisa('Finisco di caricare i dati…'); }, 400);
  };
  const EV = ['click', 'change', 'submit', 'drop', 'keydown'];
  EV.forEach(ev => window.addEventListener(ev, ferma, true));
  tutto.then(() => {
    EV.forEach(ev => window.removeEventListener(ev, ferma, true)); clearTimeout(avviso);
    // prima del ridisegno con i dati completi: i pulsanti premuti ci sono ancora
    coda.forEach(x => { if (x.el.isConnected) x.fai(x.el); });
  }, () => { });
}
