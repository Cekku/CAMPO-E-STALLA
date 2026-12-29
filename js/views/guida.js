// Guida d'uso: una scheda per pagina (testi in js/guida.js), barra di ricerca e scelta dell'area.
// La ricerca ignora maiuscole e accenti e guarda titolo, testi e parole chiave; con una ricerca le schede si aprono da sole.
import { UI } from '../state.js';
import { esc, minuscolo as norm } from '../util.js';
import { ic } from '../icons.js';
import { GUIDA, AREE_GUIDA } from '../guida.js';
import { contiVisibili } from '../conti/visibili.js';
import { scarica } from '../conti/tabelle.js';
import { indirizzoPubblico } from '../nativo.js';

// La scheda che spiega la pagina aperta (pulsante ? in alto): prima quella della stessa sottopagina, poi quella della pagina nell'area giusta
export function schedaDi(tab, sub, area) {
  const c = GUIDA.filter(g => g.vai && g.vai[0] === tab && (contiVisibili() || (g.area !== 'conti' && g.area !== 'archivio' && !g.titolare)));
  const qui = g => g.area === area || g.area === 'generale';
  return c.find(g => g.vai[1] && g.vai[1] === sub && qui(g)) || c.find(g => g.vai[1] === sub) || c.find(g => !g.vai[1] && qui(g)) || c.find(qui) || c[0] || null;
}
const testo = g => norm([g.titolo, g.cosa, ...(g.passi || []), ...(g.consigli || []), g.parole].join(' '));

/** Manuale PDF completo: lo rifà GitHub a ogni pubblicazione (strumenti/manuale/). Si scarica come gli altri file, così va anche nell'app Android. */
export async function scaricaManuale() {
  let r; try { r = await fetch(indirizzoPubblico().replace(/[^/]*$/, '') + 'manuale/Cecutti-Hub-manuale.pdf', { cache: 'no-cache' }); } catch (e) { throw new Error('Per scaricare il manuale serve la rete.'); }
  if (!r.ok) throw new Error('Il manuale non è disponibile su questo indirizzo.');
  scarica('Cecutti-Hub-manuale.pdf', await r.blob());
}

function scheda(g, aperta) {
  const vai = g.vai ? `<button class="btn sm" data-act="guVai" data-area="${g.area === 'generale' ? UI.area : g.area}" data-tab="${g.vai[0]}"${g.vai[1] ? ` data-sub="${g.vai[1]}"` : ''}>Apri la pagina ${ic('chevron-right')}</button>` : '';
  return `<details class="card gu-s${UI.guApri === g.id ? ' gu-qui' : ''}" id="gu-${esc(g.id)}"${aperta || UI.guApri === g.id ? ' open' : ''}><summary>${ic(g.icona || 'info')}<b>${esc(g.titolo)}</b><span class="gu-cosa">${esc(g.cosa)}</span>${ic('chevron-down', 'gu-chev')}</summary>
  <div class="gu-b">${g.passi && g.passi.length ? `<ol>${g.passi.map(p => `<li>${esc(p)}</li>`).join('')}</ol>` : ''}
  ${g.consigli && g.consigli.length ? `<ul class="gu-tip">${g.consigli.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}${vai}</div></details>`;
}

export function render() {
  const aree = AREE_GUIDA.filter(([k]) => contiVisibili() || (k !== 'conti' && k !== 'archivio'));
  const ok = new Set(aree.map(a => a[0]));
  const ar = ok.has(UI.sub.guida) ? UI.sub.guida : 'tutte';
  if (UI.f.guq || (UI.sub.guida && UI.sub.guida !== 'tutte')) UI.guApri = null;   // cercando o filtrando non resta aperta la scheda di prima
  const parole = norm(UI.f.guq).split(/\s+/).filter(Boolean);
  const lista = GUIDA.filter(g => ok.has(g.area) && (!g.titolare || contiVisibili()) && (ar === 'tutte' || g.area === ar) && (!parole.length || parole.every(p => testo(g).includes(p))));
  const gruppi = aree.map(([k, nome, i]) => [nome, i, lista.filter(g => g.area === k)]).filter(x => x[2].length);
  const chip = (k, l) => `<button data-act="sub" data-tab="guida" data-sec="guida" data-sub="${k}" aria-pressed="${ar === k}">${esc(l)}</button>`;
  return {
    title: 'Guida', html: `<div class="toolbar gu-bar"><div class="search">${ic('search')}<input class="inp" id="guq" data-filter="guq" type="search" placeholder="Cerca nella guida: fatture, latte, mappa…" value="${esc(UI.f.guq || '')}" autocomplete="off" aria-label="Cerca nella guida"></div>
  <div class="chipbar">${chip('tutte', 'Tutte')}${aree.map(([k, l]) => chip(k, l)).join('')}</div></div>
  ${parole.length || ar !== 'tutte' ? '' : `<p class="gu-n">Vuoi tutto in un documento solo, con le automazioni e l'infrastruttura? <button class="btn sm" data-act="guManuale">${ic('download')}Scarica il manuale (PDF)</button></p>`}
  ${parole.length ? `<p class="gu-n">${lista.length ? lista.length + (lista.length === 1 ? ' scheda trovata' : ' schede trovate') : 'Nessuna scheda trovata: prova con un\'altra parola.'}</p>` : ''}
  ${gruppi.map(([nome, i, gs]) => `<h2 class="gu-h">${ic(i)}${esc(nome)}</h2>${gs.map(g => scheda(g, parole.length > 0 && lista.length <= 6)).join('')}`).join('')}`
  };
}
