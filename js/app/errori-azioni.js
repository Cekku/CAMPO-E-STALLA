// Azione non riuscita: messaggio per l'utente e, se è un guasto vero, registro degli errori
import { registra as registraErrore, sembraGuasto } from '../errori.js';
import { toast } from '../ui.js';

// Pulsante non riuscito: il guasto vero (TypeError, errore del database…) va nel registro degli errori (js/errori.js, 1.77.0);
// gli avvisi scritti apposta per l'utente con new Error('…') no
export function nonRiuscita(err, testo = 'Operazione non riuscita') { console.warn(err); if (sembraGuasto(err)) registraErrore(err, 'azione'); toast((err && err.message) || testo, 'err'); }
// File sbagliato dato dall'utente (importazioni): non è un guasto dell'app, non va nel registro degli errori
export function fileNonValido(err) { console.warn(err); toast((err && err.message) || 'File non valido', 'err'); }

export function traduci(err) {
  const m = (err && err.message) || String(err);
  if (/Invalid login credentials/i.test(m)) return 'Email o password non corretti.';
  if (/Email not confirmed/i.test(m)) return 'Conferma prima l\'indirizzo email dalla mail ricevuta.';
  if (/already registered/i.test(m)) return 'Esiste già un account con questa email: accedi.';
  if (/Password should be/i.test(m)) return 'La password deve avere almeno 6 caratteri.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Nessuna connessione con il server.';
  return m;
}
/** Azione con await dentro: se non riesce, stesso messaggio delle altre. Quelle senza await le controlla clic.js */
export const attesa = f => (b, d) => f(b, d).catch(err => nonRiuscita(err));
