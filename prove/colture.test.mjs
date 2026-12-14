// Prove della copia e della modifica di più colture (js/colture.js) e dell'analisi del suolo (js/suolo.js), dati INVENTATI.
// L'orologio di avvio.mjs è fermo al 25/11/2026. Uso: npm test
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
const ROOT = new URL('../js', import.meta.url).href;
const { S } = await import(ROOT + '/state.js');
const K = await import(ROOT + '/colture.js');
const D = await import(ROOT + '/domain.js');
const T = await import(ROOT + '/suolo.js');
const riga = (c, a) => (c.colture || []).find(x => +x.anno === a);

const mais = { id: 'a', nome: 'A', superficie: 2, coltura: 'Mais da granella', colture: [{ anno: 2026, coltura: 'Mais da granella', varieta: 'P1', resa: 12, resaUnita: 't/ha', semina: '2026-04-10', destinazione: 'Stalla', pcg: true, secondo: { coltura: 'Loiessa', semina: '2026-10-01', uso: 'Coltura di copertura' } }] };
const medica = { id: 'b', nome: 'B', superficie: 3, coltura: 'Erba medica', colture: [{ anno: 2025, coltura: 'Erba medica', pluri: true, semina: '2025-03-20', estirpo: '2027-09-30' }] };
const occupato = { id: 'c', nome: 'C', superficie: 1, coltura: 'Soia', colture: [{ anno: 2027, coltura: 'Orzo', varieta: 'O1' }, { anno: 2026, coltura: 'Soia' }] };
const vecchio = { id: 'd', nome: 'D', superficie: 1, coltura: 'Sorgo', varieta: 'S1' };

sezione('1. Copia');
let r = K.conCopia(mais, 2026, [{ anno: 2027, coltura: 'mais da granella ' }, { anno: 2028, coltura: 'Soia' }]);
t('due colture nuove, nessuna sostituita', r.nuove === 2 && r.sostituite === 0, r);
t('stessa coltura: varietà, resa e destinazione copiate', riga(r.campo, 2027).varieta === 'P1' && riga(r.campo, 2027).resa === 12 && riga(r.campo, 2027).destinazione === 'Stalla');
t("nome scritto come l'origine", riga(r.campo, 2027).coltura === 'Mais da granella');
t('data di semina e segno del piano grafico non copiati', riga(r.campo, 2027).semina === undefined && riga(r.campo, 2027).pcg === undefined);
t('seconda coltura copiata senza data', riga(r.campo, 2027).secondo.coltura === 'Loiessa' && riga(r.campo, 2027).secondo.semina === '');
t('coltura diversa: solo il nome', JSON.stringify(riga(r.campo, 2028)) === '{"anno":2028,"coltura":"Soia"}', riga(r.campo, 2028));
t('il campo di partenza non cambia', mais.colture.length === 1);
t('coltura di adesso invariata', r.campo.coltura === 'Mais da granella');
t('senza seconda coltura se non voluta', !riga(K.conCopia(mais, 2026, [{ anno: 2027, coltura: 'Mais da granella' }], { seconda: false }).campo, 2027).secondo);
t('casella vuota saltata', K.conCopia(mais, 2026, [{ anno: 2027, coltura: ' ' }]).campo === mais);
t('anno di partenza mai riscritto', K.conCopia(mais, 2026, [{ anno: 2026, coltura: 'Soia' }], { sostituisci: true }).sostituite === 0);

sezione('2. Colture già scritte e pluriennali');
t('casella occupata riconosciuta', K.casella(occupato, 2026, 2027).stato === 'occupata' && K.casella(occupato, 2026, 2027).attuale === 'Orzo');
t("occupata: resta com'è", K.conCopia(occupato, 2026, [{ anno: 2027, coltura: 'Soia' }]).campo === occupato);
r = K.conCopia(occupato, 2026, [{ anno: 2027, coltura: 'Soia' }], { sostituisci: true });
t('occupata: sostituita solo se chiesto', r.sostituite === 1 && riga(r.campo, 2027).coltura === 'Soia' && !riga(r.campo, 2027).varieta);
t('pluriennale: bloccata anche con sostituisci', K.casella(medica, 2026, 2027).stato === 'bloccata' && K.conCopia(medica, 2026, [{ anno: 2027, coltura: 'Mais' }], { sostituisci: true }).campo === medica);
t('anno di impianto bloccato', K.casella(medica, 2026, 2025).stato === 'bloccata');
t("dopo l'estirpazione: libera e senza proposta", K.casella(medica, 2026, 2028).stato === 'nuova' && K.casella(medica, 2026, 2028).proposta === '');
r = K.conCopia(occupato, 2027, [{ anno: 2026, coltura: 'Orzo' }], { sostituisci: true });
t("sostituita quella di quest'anno: cambia la coltura di adesso", r.campo.coltura === 'Orzo' && r.campo.varieta === 'O1');
r = K.conCopia(vecchio, 2026, [{ anno: 2027, coltura: 'Sorgo' }]);
t('campo senza storico: si copia la coltura di adesso', riga(r.campo, 2027).varieta === 'S1' && r.campo.coltura === 'Sorgo');

// a gennaio: ultima riga 2025, coltura "di adesso" senza riga 2026 → la casella 2026 è libera
const gennaio = { id: 'e', nome: 'E', superficie: 1, coltura: 'Mais', varieta: 'M1', colture: [{ anno: 2025, coltura: 'Mais', resa: 11 }] };
t("anno in corso senza riga: casella libera", K.casella(gennaio, 2025, 2026).stato === 'nuova');
r = K.conCopia(gennaio, 2025, [{ anno: 2026, coltura: 'Mais' }]);
t('copiata, con la varietà di adesso', r.nuove === 1 && riga(r.campo, 2026).resa === 11 && riga(r.campo, 2026).varieta === 'M1');
t('coltura di adesso diversa: si propone lei', K.casella({ ...gennaio, coltura: 'Soia' }, 2025, 2026).proposta === 'Soia');
const pieno = { id: 'f', nome: 'F', superficie: 1, colture: [{ anno: 2026, coltura: 'Mais', resa: 12 }, { anno: 2027, coltura: 'Mais', resa: 9, semina: '2027-04-01', pcg: true, secondo: { coltura: 'Loiessa' } }] };
r = K.conCopia(pieno, 2026, [{ anno: 2027, coltura: 'Mais' }], { sostituisci: true });
t('stessa coltura già scritta: semina, seconda e pcg restano', riga(r.campo, 2027).resa === 12 && riga(r.campo, 2027).semina === '2027-04-01' && riga(r.campo, 2027).pcg && riga(r.campo, 2027).secondo.coltura === 'Loiessa');
r = K.conCopia(pieno, 2026, [{ anno: 2027, coltura: 'Orzo' }], { sostituisci: true });
t('coltura diversa: niente semina o seconda di prima', JSON.stringify(riga(r.campo, 2027)) === '{"anno":2027,"coltura":"Orzo"}');

sezione('3. Ristoppio');
r = K.conCopia(mais, 2026, [{ anno: 2027, coltura: 'Mais da granella' }]);
t('mais dopo mais segnalato', K.ristoppi(r.campo, [2027]).length === 1 && K.ristoppi(r.campo, [2027])[0].anno === 2027);
r = K.conCopia(occupato, 2026, [{ anno: 2025, coltura: 'Soia' }]);
t("segnalato anche con l'anno dopo già scritto", K.ristoppi(r.campo, [2025]).some(x => x.anno === 2026));

sezione('4. Modifica di più colture');
S.campi = [mais, medica, occupato];
const g = K.coltureDi(S.campi, 2026);
t("colture dell'anno per superficie", g.length === 3 && g[0].coltura === 'Erba medica' && g[0].ha === 3);
t('valori diversi riassunti', K.valoriDi(S.campi, 2026, 'varieta').testo === 'vuoto (2), P1 (1)', K.valoriDi(S.campi, 2026, 'varieta'));
r = K.conVoci(mais, 2026, { varieta: 'P9', destinazione: null });
t('cambiano solo le voci date', riga(r, 2026).varieta === 'P9' && riga(r, 2026).resa === 12 && !('destinazione' in riga(r, 2026)) && riga(r, 2026).secondo.coltura === 'Loiessa');
t('la varietà di adesso segue', r.varieta === 'P9');
r = K.conVoci(medica, 2026, { uso: 'Fieno' });
t("pluriennale: cambia la riga dell'impianto", r.colture.length === 1 && riga(r, 2025).uso === 'Fieno' && D.colturaOf(r, 2027).uso === 'Fieno' && !('daAnno' in riga(r, 2025)));
r = K.conVoci(vecchio, 2026, { lotta: 'Biologico' });
t('campo senza storico: nasce la riga', riga(r, 2026).coltura === 'Sorgo' && riga(r, 2026).varieta === 'S1' && riga(r, 2026).lotta === 'Biologico');
t("senza coltura in quell'anno: niente", K.conVoci(vecchio, 2024, { uso: 'x' }) === null);

sezione('5. Prima coltura di un campo nuovo');
t("annuale: riga di quest'anno con la semina", JSON.stringify(K.primaColtura({ coltura: ' Soia ', varieta: 'V', semina: '2026-05-01', pluri: 'No' })) === '{"anno":2026,"coltura":"Soia","varieta":"V","resaUnita":"t/ha","semina":"2026-05-01"}');
const p = K.primaColtura({ coltura: 'Erba medica', pluri: 'Sì', impianto: '2024-03-01' });
t("pluriennale: riga dell'impianto", p.anno === 2024 && p.pluri === true && D.cropOf({ id: 'x', colture: [p] }, 2026) === 'Erba medica');

t('semina di ottobre = annata dopo, di agosto e aprile = stessa', K.annataSemina('2026-10-20') === 2027 && K.annataSemina('2026-08-31') === 2026 && K.annataSemina('2026-04-10') === 2026);
t('annata scelta nel modulo', K.primaColtura({ coltura: 'Orzo', annata: '2027', semina: '2026-10-20' }).anno === 2027);

sezione('6. Suolo');
const tx = (sabbia, limo, argilla) => T.tessitura({ sabbia, limo, argilla });
// un punto dentro ogni classe del triangolo USDA
[['Sabbiosa', 92, 5, 3], ['Sabbioso-franca', 82, 12, 6], ['Franco-sabbiosa', 65, 25, 10], ['Franca', 40, 40, 20], ['Franco-limosa', 20, 65, 15], ['Limosa', 6, 88, 6], ['Franco-sabbioso-argillosa', 60, 13, 27], ['Franco-argillosa', 33, 33, 34], ['Franco-limoso-argillosa', 10, 56, 34], ['Argilloso-sabbiosa', 52, 6, 42], ['Argilloso-limosa', 6, 47, 47], ['Argillosa', 20, 20, 60]].forEach(([n, a, b, c]) => t('tessitura ' + n, tx(a, b, c) === n, tx(a, b, c)));
t('somma diversa da 100: niente classe', tx(40, 40, 40) === null && tx(null, 40, 60) === null);
t('pH 8 debolmente alcalino, 7 neutro, vuoto niente', T.reazione(8) === 'debolmente alcalino' && T.reazione(7) === 'neutro' && T.reazione('') === null);
t('C/N: 2% di sostanza organica e 1,2 g/kg di azoto = 9,7', T.rapportoCN({ so: 2, n: 1.2 }) === 9.7);
t('errori: una sola frazione, somma sbagliata, niente valori', !!T.erroreSuolo({ sabbia: 30 }) && !!T.erroreSuolo({ sabbia: 30, limo: 30, argilla: 30 }) && !!T.erroreSuolo({}));
t('pH 72 fermato, dati giusti passano', !!T.erroreSuolo({ ph: 72 }) && T.erroreSuolo({ ph: 7.2, so: 2 }) === null);
S.suolo = [{ id: '1', campoId: 'a', data: '2020-01-01' }, { id: '2', campoId: 'a', data: '2025-01-01' }, { id: '3', campoId: 'b', data: '2026-01-01' }];
t('analisi del campo dalla più recente', T.analisiDi('a').map(x => x.id).join() === '2,1');
fine('colture e suolo');
