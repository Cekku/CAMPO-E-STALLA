// L'unica lettura dei numeri italiani (js/numeri.js, 1.98.3) e le piccole funzioni comuni di js/util.js.
// I risultati attesi sono scritti a mano: è il numero che leggerebbe una persona.
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
const ROOT = new URL('..', import.meta.url).href;
const { leggiNumero: L, r1, r2, r3, r4, mediana } = await import(ROOT + 'js/numeri.js');
const U = await import(ROOT + 'js/util.js');
const caso = (s, atteso, o) => t(`${JSON.stringify(s)}${o ? ' ' + JSON.stringify(o) : ''} = ${atteso}`, Object.is(L(s, o), atteso), L(s, o));

sezione('Numeri scritti all\'italiana');
for (const [s, n] of [['1.234,56', 1234.56], ['1234,56', 1234.56], ['12,5', 12.5], ['1.234', 1234], ['1.234.567', 1234567], ['1.234.567,89', 1234567.89], ['12.50', 12.5], ['1234.567', 1234.567],
  ['0.500', 0.5], ['0,500', 0.5], [',70', 0.7], ['30,', 30], ['1.234.50', 1234.5], ['1,234.56', 1234.56], ['1,234,567', 1234567], ['€ 1.234,56', 1234.56], ['1.500 EUR', 1500], [' 7 ', 7], ['0', 0]]) caso(s, n);
sezione('Segno');
for (const [s, n] of [['-12', -12], ['1.177,16-', -1177.16], ['(12,00)', -12], ['+5,00', 5], ['-0.056', -0.056]]) caso(s, n);
sezione('Vuoti, testi e numeri già pronti');
for (const [s, n] of [['', null], [null, null], [undefined, null], ['abc', null], ['-', null], [',', null], ['12 ha', null], ['N4', null], ['25-11-2026', null], [12.345, 12.345], [NaN, null]]) caso(s, n);
sezione('Prezzi per unità ed ettari (un punto è la virgola), testo dopo il numero');
caso('1.250', 1.25, { decimali: true }); caso('1.250,5', 1250.5, { decimali: true }); caso('1.234.567', 1234567, { decimali: true });
caso('12 ha', 12, { resto: true }); caso('5%', 5, { resto: true }); caso('1.500 € circa', 1500, { resto: true }); caso('ha 12', null, { resto: true }); caso('12-14', 12, { resto: true });

sezione('Lettori che tengono il loro controllo');
const IVA = await import(ROOT + 'js/conti/iva-parse.js'), MR = await import(ROOT + 'js/magriconosci.js');
t('IVA: "1,234" è all\'inglese, 1234', IVA.num('1,234') === 1234, IVA.num('1,234'));
t('IVA: "1.234,5" = 1234,5 e "12,345" non vale come decimali', IVA.num('1.234,5') === 1234.5 && IVA.num('12,345') === 12345);
t('IVA: ",00" da solo non è un importo', IVA.num(',00') === null);
t('confezione "0.500 KG" = mezzo chilo', MR.confezione('SACCHETTO 0.500 KG')?.v === 0.5, MR.confezione('SACCHETTO 0.500 KG'));
t('confezione "1.000 KG" = mille chili', MR.confezione('SACCONE 1.000 KG')?.v === 1000);

sezione('Arrotondamenti e testi');
t('r1-r4', r1(1.26) === 1.3 && r2(1.236) === 1.24 && r3(1.2346) === 1.235 && r4(1.23456) === 1.2346);
t('mediana', mediana([3, 1, 2]) === 2 && mediana([4, 1, 3, 2]) === 2.5);
t('senza accenti', U.minuscolo('Però SÌ') === 'pero si' && U.maiuscolo('Però sì') === 'PERO SI' && U.soloParole(' Soc. Agr. Però ') === 'soc agr pero' && U.compatto('Soc. Agr.') === 'socagr');
t('parole maiuscole con la %', U.paroleMaiuscole('Urea 46%, sacco').join('|') === 'UREA|46%|SACCO');
t('numero di registrazione senza zeri davanti', U.numeroReg('n. 001234') === '1234' && U.numeroReg('000') === '0' && U.numeroReg('') === '');
t('mese prima, anche a gennaio', U.mesePrima('2026-01') === '2025-12' && U.mesePrima('2026-11') === '2026-10');
t('mesi', U.MESI_MIN[0] === 'gennaio' && U.MESI_NOMI[11] === 'Dicembre' && U.MESI_ABBR[7] === 'Ago');
t('data intera, due decimali, euro', U.dataIntera('2026-12-22') === '22/12/2026' && U.due(1234.5) === (1234.5).toLocaleString('it-IT', { minimumFractionDigits: 2 }) && U.euroDue(null) === '—');
// hash FNV-1a a 32 bit: valori ufficiali di "" (811c9dc5) e "a" (e40c292c). Entra negli id salvati, non deve cambiare.
t('hash', U.hash('') === (0x811c9dc5).toString(36) && U.hash('a') === (0xe40c292c).toString(36));
t('senza id', JSON.stringify(U.senzaId({ id: 'x', a: 1 })) === '{"a":1}');
fine('numeri');
