// Prove della classificazione delle righe di fattura (js/conti/regole.js) con descrizioni INVENTATE: regole
// predefinite, parole intere, precedenze, memoria delle scelte, esempi per l'IA. La categoria attesa è quella che
// sceglierebbe il titolare, scritta a mano; non è copiata da quello che il codice restituisce.
// Uso: npm test   oppure   node prove/conti-regole.test.mjs  (PROVE_TUTTE=1 per vedere anche quelle che passano)
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
const ROOT = new URL('../js', import.meta.url).href;
const R = await import(ROOT + '/conti/regole.js');
const REG = R.REGOLE_PREDEFINITE, DC = R.DA_CLASSIFICARE;

/* ---------------------------------------------------------------- */
sezione('1. Acquisti: una descrizione tipica per ogni categoria');
const ACQUISTI = [
  ['Spesa per la materia energia', 'Energia elettrica, acqua e gas'],
  ['Codice POD IT001E00000000', 'Energia elettrica, acqua e gas'],
  ['Canone di affitto fondo rustico', 'Affitti di terreni'],
  ['Rete per rotopresse 1,23x3000', 'Teli, film e reti'],
  ['Trebbiatura orzo', 'Contoterzisti'],
  ['Trinciatura mais ceroso', 'Contoterzisti'],
  ['Semina su sodo soia', 'Contoterzisti'],
  ['Seme mais classe 600', 'Sementi'],
  ['Conf. seme soia 150.000 semi', 'Sementi'],
  ['Elaborazione paghe marzo', 'Consulenze e servizi professionali'],
  ['Impianto fotovoltaico 20 kWp', 'Investimenti: fabbricati e impianti'],
  ['Visita medica periodica', 'Sicurezza sul lavoro e formazione'],
  ['Ritiro rifiuti agricoli', 'Smaltimento rifiuti'],
  ['Marche auricolari bovini', 'Controlli funzionali e anagrafe bovina'],
  ['Pedaggio autostradale', 'Trasporti e pedaggi'],
  ['Spese di incasso', 'Spese accessorie e contributi'],
  ['Guanti in nitrile', 'Vestiario e DPI'],
  ['Azoto liquido', 'Azoto e fecondazione'],
  ['Crocchette 20 kg', 'Animali domestici'],
  ['Vaccino IBR', 'Farmaci e prodotti veterinari'],
  ['Detergente acido per impianto di mungitura', 'Igiene e mungitura'],
  ['Gasolio agricolo agevolato', 'Carburanti e lubrificanti'],
  ['Lievito vivo in sacchi', 'Integratori e additivi'],
  ['Mangime vacche in lattazione', 'Mangimi e materie prime'],
  ['Farina di mais', 'Mangimi e materie prime'],
  ['Urea agricola 46%', 'Concimi'],
  ['Diserbante di post emergenza', 'Fitofarmaci'],
  ['Riparazione pompa', 'Lavori e riparazioni'],
  ['Calcestruzzo preconfezionato', 'Materiali edili e calcestruzzo'],
  ['Cuscinetto a sfere', 'Ricambi e manutenzione'],
  ['Tubo zincato 2 pollici', 'Tubi e materiale idraulico'],
  ['Collare di attivita', 'Attrezzature ed elettronica'],
  ['Ritiro carcassa', 'Smaltimento carcasse'],
  ['Manza gravida', 'Acquisto bestiame'],
];
for (const [d, atteso] of ACQUISTI) { const c = R.classifica(d, 'DITTA PROVA SRL', REG, 'Acquisto'); t(`acquisto "${d}" → ${atteso}`, c === atteso, c); }

sezione('2. Vendite');
for (const [d, atteso] of [
  ['Latte crudo bovino', 'Latte'], ['Premio qualita latte', 'Premi e trattenute latte'], ['Trattenuta latte', 'Premi e trattenute latte'],
  ['Vitello baliotto', 'Vitelli'], ['Vacca da macello', 'Bovini'], ['Granella di mais', 'Cereali e foraggi'], ['Fieno di medica', 'Cereali e foraggi'],
  ['Lavorazione conto terzi', 'Servizi e contoterzi'], ['Cessione energia', 'Energia'], ['Liquame bovino', 'Altri prodotti'],
]) { const c = R.classifica(d, 'CLIENTE PROVA', REG, 'Vendita'); if (d === 'Liquame bovino') t('vendita di liquame bovino: vince la regola che viene prima (BOVIN)', c === 'Bovini', c); else t(`vendita "${d}" → ${atteso}`, c === atteso, c); }
t('la stessa parola cambia categoria fra acquisto e vendita (mais)', R.classifica('Mais', '', REG, 'Acquisto') === 'Mangimi e materie prime' && R.classifica('Mais', '', REG, 'Vendita') === 'Cereali e foraggi');

sezione('3. Casi che in passato hanno sbagliato');
for (const [d, atteso] of [
  ['Visura catastale', 'Consulenze e servizi professionali'],          // non "CAT" = animali domestici
  ['Catrame per tetto', DC],
  ['Premio unico aziendale pratica', 'Consulenze e servizi professionali'], // non l'integratore "PREMIO"
  ['Linea vita', DC],                                                   // non "LIN" (seme di lino)
  ['Mangime bovini da latte', 'Mangimi e materie prime'],               // non "acquisto bestiame"
  ['Vaccino bovini', 'Farmaci e prodotti veterinari'],
  ['Farina di estrazione prod. da seme di soia', 'Mangimi e materie prime'],
  ['Insilato raccolta in campo', 'Mangimi e materie prime'],            // foraggio comprato, non terzista
  ['Canestro', DC],                                                     // non "CANE"
  ['Contributo cassa previdenziale TC09 2%', 'Spese accessorie e contributi'],
]) { const c = R.classifica(d, '', REG, 'Acquisto'); t(`"${d}" → ${atteso}`, c === atteso, c); }

sezione('4. Come si leggono le regole');
const MIE = [['OLIO', 'ROSSI', 'A', 'Acquisto'], ['OLIO', '', 'B', 'Acquisto'], ['"SALE"', '', 'C', ''], ['', 'BIANCHI', 'D', 'Acquisto'], ['', '', 'E', 'Acquisto'], ['1.5', '', 'F', 'Acquisto']];
const c = (d, f, tipo = 'Acquisto') => R.classifica(d, f, MIE, tipo);
t('parola e fornitore insieme', c('olio motore', 'Officina Rossi') === 'A');
t('vince la prima regola che corrisponde', c('olio motore', 'altri') === 'B');
t('la parola vale solo all\'inizio di una parola', c('petrOLIO', 'altri') === DC);
t('fra virgolette vale solo la parola intera', c('sale pastorizzato', '') === 'C' && c('salento', '') === DC);
t('regola senza tipo: vale per acquisti e vendite', c('sale', '', 'Vendita') === 'C');
t('regola di acquisto ignorata nelle vendite', c('olio', '', 'Vendita') === DC);
t('solo fornitore', c('qualsiasi cosa', 'ditta bianchi snc') === 'D');
t('regola vuota mai usata', c('qualsiasi cosa', 'nessuno') === DC);
t('il punto nella parola è un punto, non "qualsiasi carattere"', c('vite 1.5', '') === 'F' && c('vite 1x5', '') === DC);
t('descrizione mancante: da classificare', c(null, null) === DC);

/* ---------------------------------------------------------------- */
sezione('5. Memoria delle scelte già fatte');
const riga = (descrizione, categoria, o = {}) => ({ descrizione, categoria, importo: 10, ...o });
const fatt = (controparte, righe, tipo = 'Acquisto') => ({ tipo, controparte, righe });
t('confezioni, misure e numeri non contano nel confronto', R.chiaveSimile('KAPPA ZETOR FUSTO 20L') === R.chiaveSimile('Zetor kappa tanica 5 lt') && R.chiaveSimile('KAPPA ZETOR 20L') === 'KAPPA ZETOR', R.chiaveSimile('KAPPA ZETOR 20L'));
t('descrizione generica: meno di due parole utili', R.generica('Totale a corpo') && R.generica('Assistenza zetor') && !R.generica('kappa zetor'));
let mem = R.impara([fatt('ALFA', [riga('Kappa zetor fusto', 'Uno', { catManuale: true }), riga('Saldo', 'Due', { catManuale: true })])], REG);
const cm = (d, f, m = mem, tipo = 'Acquisto') => R.classificaConMemoria(d, f, REG, tipo, m);
let x = cm('KAPPA  zetor FUSTO', 'ALTRA'); t('stessa descrizione, anche di un altro fornitore', x.categoria === 'Uno' && x.auto === 'descrizione', x);
x = cm('Zetor kappa 5 lt', 'ALTRA'); t('descrizione quasi uguale', x.categoria === 'Uno' && x.auto === 'simile', x);
x = cm('Saldo', 'ALFA'); t('descrizione generica: vale per lo stesso fornitore', x.categoria === 'Due' && x.auto === 'descrizione', x);
x = cm('Saldo', 'ALTRA'); t('descrizione generica: non vale per un altro fornitore', x.categoria === DC && x.auto === '', x);
x = cm('Kappa zetor fusto', 'ALFA', mem, 'Vendita'); t('la memoria degli acquisti non vale per le vendite', x.categoria === DC, x);
x = cm('Gasolio kappa zetor', 'ALFA'); t('le regole vincono sulla memoria', x.categoria === 'Carburanti e lubrificanti' && x.auto === '', x);
// a mano = peso 3, regola = peso 1. Tre contro uno: 75% ≥ 60% → vince la scelta a mano
mem = R.impara([fatt('A', [riga('kappa zetor', 'Uno', { catManuale: true }), riga('kappa zetor', 'Due')])]);
t('la scelta a mano pesa tre volte quella automatica', cm('kappa zetor', 'Z').categoria === 'Uno', cm('kappa zetor', 'Z'));
// una a mano per parte: 50% < 60% → nessuna memoria sulla descrizione, 50% < 75% nemmeno sulle simili
mem = R.impara([fatt('A', [riga('kappa zetor', 'Uno', { catManuale: true }), riga('kappa zetor', 'Due', { catManuale: true })])]);
t('scelte in disaccordo: resta da classificare', cm('kappa zetor', 'Z').categoria === DC, cm('kappa zetor', 'Z'));
// fornitore: servono almeno 3 righe e l'80% nella stessa categoria
const forn = (n, m) => R.impara([fatt('BETA', [...Array(n)].map((_, i) => riga('parola' + 'abcdefgh'[i].repeat(4) + ' zeta' + 'abcdefgh'[i].repeat(4), 'Uno', { catManuale: true })).concat([...Array(m)].map((_, i) => riga('voce' + 'mnop'[i].repeat(4) + ' teta' + 'mnop'[i].repeat(4), 'Due', { catManuale: true }))))]);
x = cm('nuovissimo pezzo', 'beta', forn(3, 0)); t('fornitore con tre righe tutte uguali: propone la stessa categoria', x.categoria === 'Uno' && x.auto === 'fornitore', x);
t('fornitore con due righe sole: troppo poche', cm('nuovissimo pezzo', 'beta', forn(2, 0)).categoria === DC);
t('fornitore con 4 righe su 5 uguali (80%): basta', cm('nuovissimo pezzo', 'beta', forn(4, 1)).categoria === 'Uno');
t('fornitore con 3 righe su 4 uguali (75%): non basta', cm('nuovissimo pezzo', 'beta', forn(3, 1)).categoria === DC);

sezione('6. Da che cosa si impara');
t('riga decisa in automatico: non si impara', !R.daImparare(riga('kappa', 'Uno', { catAuto: 'simile' })));
t('riga da classificare: non si impara', !R.daImparare(riga('kappa', DC, { catManuale: true })) && !R.daImparare(riga('kappa', '')));
t('scelta a mano: si impara anche se le regole dicono altro', R.daImparare(riga('gasolio', 'Uno', { catManuale: true }), REG, 'Acquisto', ''));
t('categoria di una regola vecchia che oggi non vale più: non si impara', !R.daImparare(riga('Visura catastale', 'Animali domestici'), REG, 'Acquisto', '') && R.daImparare(riga('Visura catastale', 'Consulenze e servizi professionali'), REG, 'Acquisto', ''));

sezione('7. Esempi per l\'IA ed elenco delle categorie');
const F = [fatt('ALFA', [riga('kappa zetor', 'Uno'), riga('kappa zetor', 'Due', { catManuale: true }), riga('omega sigma', 'Tre')]), fatt('ALFA', [riga('kappa zetor', 'Quattro')], 'Vendita')];
const ric = R.ricordi(F, 'Acquisto');
t('un esempio per fornitore e descrizione, vince quello scelto a mano, solo dello stesso tipo', ric.length === 2 && ric.find(e => e.d === 'kappa zetor').cat === 'Due', ric);
const idx = R.indiceRicordi(ric);
let es = R.esempiPer([{ c: 'ALFA', d: 'zetor nuovo' }], idx);
t('per primo l\'esempio con la parola in comune', es.length === 2 && es[0].d === 'kappa zetor', es);
es = R.esempiPer([{ c: 'ALFA', d: 'zetor nuovo' }], idx, 30, new Set([ric.find(e => e.d === 'kappa zetor').k]));
t('gli esempi esclusi non escono', es.length === 1 && es[0].d === 'omega sigma', es);
t('elenco delle categorie: senza doppioni, in ordine e del tipo giusto', JSON.stringify(R.categorie(MIE, 'Acquisto')) === '["A","B","C","D","E","F"]' && JSON.stringify(R.categorie(MIE, 'Vendita')) === '["C"]');
fine('conti-regole');
