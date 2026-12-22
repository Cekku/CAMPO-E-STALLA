// Pezzi comuni degli elenchi: filtri dietro un pulsante sul telefono (css .filtri) ed elenchi lunghi a pezzi
import { UI } from './state.js';
import { esc, nf } from './util.js';
import { ic } from './icons.js';

/** Classe della barra: `filtri`, più `aperti` se i filtri sono in vista. f = campo di UI.f che ricorda se è aperta. */
export const barraFiltri = f => `filtri${UI.f[f] ? ' aperti' : ''}`;
/** Pulsante dei filtri con il numero di quelli accesi; sul computer non si vede. Dopo va un <div class="fi-piu"> con i filtri. */
export const bottoneFiltri = (f, n = 0) => `<button class="btn fi-btn" data-act="chip" data-f="${f}" data-v="${UI.f[f] ? '' : '1'}" aria-expanded="${!!UI.f[f]}">${ic('sliders-horizontal')}Filtri${n ? `<span class="n">${n}</span>` : ''}</button>`;

/** Primi elementi di un elenco lungo e pulsante per averne altri. f = campo di UI.f con quanti se ne vedono. */
export function aPezzi(lista, f, passo, nome) {
  const quanti = +UI.f[f] || passo, restano = lista.length - quanti;
  return { vista: lista.slice(0, quanti), altri: restano > 0 ? `<div class="btns center altri"><button class="btn sm" data-act="chip" data-f="${esc(f)}" data-v="${quanti + passo}">Mostra altri ${nf(Math.min(passo, restano))}</button><button class="btn sm ghost" data-act="chip" data-f="${esc(f)}" data-v="${lista.length}">Tutti i ${nf(lista.length)} ${nome}</button></div>` : '' };
}
