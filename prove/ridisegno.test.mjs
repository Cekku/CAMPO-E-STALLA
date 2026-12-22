// Prove del ridisegno della pagina senza perdere quello che si sta scrivendo (js/ridisegno.js), dati INVENTATI. Uso: npm test
// Difetto corretto nella 1.98.2: la sincronizzazione ridisegnava la pagina ogni 90 secondi e il testo non salvato spariva.
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
import { readFileSync, readdirSync } from 'node:fs';
const js = new URL('../js/', import.meta.url);
const R = await import(new URL('ridisegno.js', js).href), { testoSu } = await import(new URL('util.js', js).href), { ic } = await import(new URL('icons.js', js).href);

// Caselle e pagina finte, con il minimo che serve a ridisegno.js
const casella = (o = {}) => ({ tagName: 'INPUT', type: 'text', name: '', id: '', dataset: {}, defaultValue: '', value: o.defaultValue || '', fuoco: 0, focus() { this.fuoco++; }, isConnected: true, closest() { return this.riga || null; }, setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }, ...o });
const riquadro = (titolo, open = false) => ({ open, querySelector: () => ({ textContent: titolo }) });
const pagina = (caselle, riquadri = [], tabelle = []) => ({ querySelectorAll: s => s === 'details' ? riquadri : s === '[data-modificata]' ? tabelle.filter(x => x.dataset.modificata) : caselle, querySelector: () => null, contains: e => caselle.includes(e) });
const scrivi = (el, v) => { el.value = v; R.segna(el); };

sezione('1. Quando la sincronizzazione ridisegna');
const s = { mode: 'cloud', user: { id: 'u1', email: 'prova@example.com' }, farm: { id: 'f1' }, perm: {}, members: [], error: null, status: 'ok', pending: 0, lastSync: '2026-12-01T10:00:00Z' };
t('un giro senza novità non cambia la pagina', R.firmaSync(s) === R.firmaSync({ ...s, status: 'syncing', pending: 3, lastSync: '2026-12-01T10:01:30Z' }));
t('utente, permessi, persone ed errori la cambiano', [{ user: null }, { perm: { scrivi: false } }, { members: [{ user_id: 'u2' }] }, { error: 'rete' }, { conflitti: 1 }].every(x => R.firmaSync(s) !== R.firmaSync({ ...s, ...x })));

sezione('2. Testo scritto e non salvato');
const nome = casella({ id: 'az_nome', defaultValue: 'Azienda' }), via = casella({ id: 'az_via' });
scrivi(nome, 'Azienda di prova');
t('casella scritta da proteggere, casella vuota no', R.daSalvare(nome) && !R.daSalvare(via));
let foto = R.prendi(pagina([nome, via]), null);
const nome2 = casella({ id: 'az_nome', defaultValue: 'Azienda' }), via2 = casella({ id: 'az_via' });
R.rimetti(pagina([nome2, via2]), foto);
t('dopo il ridisegno il testo torna e resta protetto', nome2.value === 'Azienda di prova' && via2.value === '' && R.daSalvare(nome2), nome2.value);
const altrove = casella({ id: 'az_nome', defaultValue: 'Nome cambiato altrove' });
R.rimetti(pagina([altrove]), foto);
t('valore cambiato da un altro dispositivo: vince quello nuovo', altrove.value === 'Nome cambiato altrove', altrove.value);
const filtro = casella({ dataset: { filter: 'q' } }), spunta = casella({ type: 'checkbox' });
scrivi(filtro, 'mais'); scrivi(spunta, 'on');
t('ricerche e spunte non fermano il ridisegno', !R.daSalvare(filtro) && !R.daSalvare(spunta));
scrivi(via, 'Via di prova'); R.salvata(via); t('casella salvata: non è più da proteggere', !R.daSalvare(via));
scrivi(via, 'Via nuova'); R.dimentica(pagina([nome, via])); t('modulo inviato: niente da rimettere', !R.daSalvare(nome) && !R.daSalvare(via) && !R.prendi(pagina([nome, via]), null).caselle.length);

sezione('3. Righe con lo stesso nome');
// una riga: numero d'ordine, nome da associare, tendina con il dipendente (vuota in più righe)
const riga = (nome, dip = '', num = '') => { const r = { textContent: num + nome, cells: [{ textContent: num || nome }] }; const c = [casella({ name: 'nome', defaultValue: nome, riga: r }), casella({ name: 'dip', defaultValue: dip, riga: r })]; r.querySelectorAll = () => c; return c; };
const tab = (...x) => x.flatMap(v => riga(...[].concat(v))), dip = x => x.filter(c => c.name === 'dip').map(c => c.value).join();
const ridisegna = (prima, i, dopo) => { scrivi(prima.filter(c => c.name === 'dip')[i], 'K'); const f = R.prendi(pagina(prima), null); R.rimetti(pagina(dopo), f); return dip(dopo); };
t('il testo torna nella sua riga', ridisegna(tab('A', 'B', 'C'), 1, tab('A', 'B', 'C')) === ',K,');
t('riga nuova sopra: la scelta segue il suo nome', ridisegna(tab('A', 'B', 'C'), 1, tab('NUOVA', 'A', 'B', 'C')) === ',,K,');
t('riga tolta sopra: idem', ridisegna(tab('A', 'B', 'C'), 1, tab('B', 'C')) === 'K,');
t('riga sparita: la scelta non passa a un\'altra', ridisegna(tab('A', 'B', 'C'), 1, tab('A', 'C')) === ',');
t('cambia solo il numero d\'ordine: resta la sua riga', ridisegna(tab(['A', '', '1'], ['B', '', '2']), 1, tab(['Z', '', '1'], ['A', '', '2'], ['B', '', '3'])) === ',,K');
t('righe uguali fra loro e una in più: non si rimette niente', ridisegna(tab('A', 'A'), 1, tab('A', 'A', 'A')) === ',,');

sezione('4. Pulsante premuto');
const camp = casella({ id: 'x', defaultValue: 'a' }), form = { dataset: { modificata: '1' }, isConnected: true }; scrivi(camp, 'b');
const tolto = R.dimentica(pagina([camp], [], [form]));
t('il pulsante si prende il testo e le righe toccate', !R.daSalvare(camp) && !form.dataset.modificata);
R.ricorda(tolto); t('azione non riuscita: tornano protetti', R.daSalvare(camp) && form.dataset.modificata === '1');
R.dimentica(pagina([camp], [], [form])); camp.isConnected = false; R.ricorda(tolto); t('pagina già ridisegnata: niente da riproteggere', !R.daSalvare(camp));

sezione('5. Cursore e riquadri aperti');
const q = casella({ id: 'q', value: 'mais', selectionStart: 2, selectionEnd: 2 });
foto = R.prendi(pagina([q], [riquadro('Persone 3', true), riquadro('Dati')]), q);
const q2 = casella({ id: 'q', value: 'mais' }), aperto = riquadro('Persone 4'), altro = riquadro('Dati'); R.rimetti(pagina([q2], [aperto, altro]), foto);
t('il cursore torna dov\'era', q2.fuoco === 1 && q2.selectionStart === 2);
t('il riquadro aperto resta aperto anche se cambia il numero nel titolo', aperto.open && !altro.open);
const diverso = riquadro('Un altro riquadro'); R.rimetti(pagina([q2], [diverso]), foto); t('un riquadro diverso non si apre', !diverso.open);

sezione('6. Scritte e icone');
t('scritta scura sui colori chiari, bianca su quelli scuri', testoSu('#B8C92B') === '#1C2530' && testoSu('#24507A') === '#fff' && testoSu('') === '#fff');
const vuota = ic('icona-che-non-esiste'), mancano = new Set();
const cerca = d => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = new URL(e.name + (e.isDirectory() ? '/' : ''), d); if (e.isDirectory()) cerca(f); else if (e.name.endsWith('.js') && e.name !== 'icons.js') for (const m of readFileSync(f, 'utf8').matchAll(/\bic\('([a-z0-9-]+)'|\bicona: *'([a-z0-9-]+)'/g)) if (ic(m[1] || m[2]) === vuota) mancano.add((m[1] || m[2]) + ' in ' + e.name); } };
cerca(js); t('nessuna pagina usa un\'icona che non c\'è', !mancano.size, [...mancano]);
fine('ridisegno della pagina');
