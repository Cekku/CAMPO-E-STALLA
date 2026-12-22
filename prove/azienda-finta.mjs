// Azienda finta grande come quella vera (circa 22.000 registrazioni), TUTTA INVENTATA: ditte, persone, capi, campi e importi.
// Serve a due prove: i totali dei Conti confrontati prima e dopo una modifica (prove/totali-conti.test.mjs) e il giro di
// tutte le pagine con i tempi (strumenti/prove/giro-pagine.mjs --azienda).
// Nessun import: gira uguale in Node e dentro la pagina. Sempre gli stessi dati (seme fisso, giorno di oggi passato da
// chi la usa): se cambia un numero, è cambiato il codice dell'app oppure questo file.
// Partita IVA, codici fiscali e matricole sono volutamente impossibili (niente cifra di controllo, mese inesistente).

export const OGGI = '2026-11-25';   // lo stesso giorno dell'orologio fermo delle prove (avvio.mjs)

export function aziendaFinta(oggi = OGGI) {
  let s = 20261125;
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const fra = (a, b) => a + rnd() * (b - a), int = (a, b) => Math.floor(fra(a, b + 1)), uno = a => a[Math.floor(rnd() * a.length)];
  const r2 = v => Math.round(v * 100) / 100;
  const hex = n => { let o = ''; while (o.length < n) o += Math.floor(rnd() * 16).toString(16); return o; };
  const due = n => String(n).padStart(2, '0');
  const T = Date.parse(oggi + 'T00:00:00Z'), giorno = n => new Date(T - n * 864e5).toISOString().slice(0, 10);
  const Y = +oggi.slice(0, 4), M = +oggi.slice(5, 7);
  const rows = []; const add = (col, id, data) => { rows.push({ col, id, data }); return id; };

  /* ---------------- campagna ---------------- */
  const COLT = ['Mais trinciato', 'Soia', 'Erba medica', 'Frumento tenero', 'Orzo', 'Mais da granella'];
  const campi = [];
  for (let i = 0; i < 158; i++) {
    const x = 9.47 + (i % 13) * 0.004, y = 45.27 + Math.floor(i / 13) * 0.004, k = Math.cos(45.27 * Math.PI / 180);
    const g = [...Array(15)].map((_, j) => { const a = (j % 14) / 14 * 2 * Math.PI; return [+(x + Math.cos(a) * 0.0015).toFixed(7), +(y + Math.sin(a) * 0.0015 * k).toFixed(7)]; });
    campi.push(add('campi', 'cx' + i, { nome: 'Campo di prova ' + (i + 1), geom: { type: 'Polygon', coordinates: [g] }, superficie: r2(fra(0.5, 4)), coltura: COLT[i % 6], colture: [0, 1, 2].map(n => ({ anno: Y - n, coltura: COLT[(i + n) % 6] })), irriguo: i % 3 ? 'No' : 'Sì', conduzione: i % 4 ? 'Proprietà' : 'Affitto', comune: 'Comune di prova', zvn: i % 2 ? 'Sì' : 'No' }));
  }
  const prodotti = [];
  for (let i = 0; i < 100; i++) {
    const [categoria, unita, prezzo] = [['Concime', 'q', 55], ['Seme', 'kg', 3], ['Mangime', 'kg', 0.4], ['Diserbante', 'l', 24], ['Foraggio', 'kg', 0.05]][i % 5];
    prodotti.push(add('prodotti', 'px' + i, { nome: `${categoria} di prova ${i + 1}`, categoria, unita, prezzo: r2(prezzo * fra(0.8, 1.2)), giacenzaIniziale: 5000, scortaMin: 50, ...(categoria === 'Concime' ? { titN: 46, titP: 0, titK: 0 } : {}), ...(categoria === 'Diserbante' ? { nReg: '0000' + i, carenza: 30, sostanze: 'Sostanza di prova 100 g/l' } : {}) }));
  }
  for (let i = 0; i < 80; i++) {
    const tipo = uno(['Semina', 'Concimazione', 'Diserbo', 'Sfalcio', 'Raccolta', 'Lavorazione terreno']);
    const k = { Semina: 1, Concimazione: 0, Diserbo: 3 }[tipo], pid = k === undefined ? null : prodotti[k + 5 * int(0, 19)];
    add('operazioni', 'ox' + i, { data: giorno(int(1, 700)), campoId: uno(campi), tipo, operatore: 'Operatore di prova', ore: int(1, 9), ...(pid ? { prodottoId: pid, dose: 2, quantita: int(2, 20) } : {}), ...(tipo === 'Raccolta' || tipo === 'Sfalcio' ? { raccolto: int(20, 600), prezzoVendita: 20 } : {}) });
  }
  for (let i = 0; i < 495; i++) add('movimenti', 'mx' + i, { data: giorno(int(1, 700)), prodottoId: uno(prodotti), tipo: rnd() > 0.3 ? 'Carico' : 'Scarico', quantita: int(1, 300), prezzo: r2(fra(0.5, 60)), note: 'Movimento di prova' });

  /* ---------------- stalla ---------------- */
  const capi = [];
  for (let i = 0; i < 326; i++) {
    const vacca = i < 190, nascita = giorno(vacca ? int(900, 2800) : int(20, 800));
    const id = add('capi', 'kx' + i, { matricola: 'IT000990' + String(100000 + i), numero: String(i + 1), nome: 'Capo ' + (i + 1), razza: i % 9 ? 'Frisona' : 'Bruna', sesso: 'F', nascita, gruppo: vacca ? uno(['Alta produzione', 'Media produzione', 'Asciutta']) : 'Manze', ...(vacca ? { lattazioniPrecedenti: int(0, 3) } : {}) });
    capi.push(id); if (!vacca) continue;
    const parto = int(20, 380);
    add('eventi', `ep${i}`, { capoId: id, data: giorno(parto), tipo: 'Parto', facilita: 'Normale', vitelloSesso: i % 2 ? 'F' : 'M' });
    if (parto > 70) add('eventi', `ef${i}`, { capoId: id, data: giorno(parto - 65), tipo: 'Fecondazione', metodoFec: 'Inseminazione artificiale', toro: 'Toro di prova' });
    add('eventi', `ec${i}`, { capoId: id, data: giorno(int(1, 30)), tipo: 'Controllo funzionale', kg: r2(fra(20, 45)), grasso: r2(fra(3.4, 4.2)), proteine: r2(fra(3.1, 3.6)), cellule: int(50, 500) });
    if (i % 3 === 0) add('eventi', `ed${i}`, { capoId: id, data: giorno(int(31, 60)), tipo: 'Controllo funzionale', kg: r2(fra(20, 45)), grasso: 3.8, proteine: 3.3, cellule: 180 });
  }
  for (let i = 1; i <= 3165; i++) { const litri = 4300 + Math.round(Math.sin(i / 58) * 300) + int(-60, 60); add('latte', giorno(i), { data: giorno(i), vacche: 150, litri, conferiti: litri - 100 }); }
  add('config', 'aia', { tipo: 'parametri', storia: [...Array(36)].map((_, i) => ({ data: giorno(20 + (35 - i) * 33), presenti: 178 + i % 7, asciutte: 24 + i % 4, controllate: 153 + i % 5, latte: r2(27 + (i % 6) * 0.4), interparto: 412 - i % 9, partoConcepimento: 131 + i % 6, etaPrimoParto: r2(24.5 + (i % 5) * 0.2) })) });

  /* ---------------- fatture ---------------- */
  // [descrizione, categoria, importo da, a, unità, prezzo, aliquota, peso]
  const ACQ = [
    ['MANGIME COMPLEMENTARE VACCHE', 'Mangimi e materie prime', 900, 6500, 'kg', 0.38, 10, 14], ['FARINA DI ESTRAZIONE DI SOIA', 'Mangimi e materie prime', 1500, 9000, 'kg', 0.42, 10, 8],
    ['INTEGRATORE MINERALE', 'Integratori e additivi', 200, 1800, 'kg', 1.4, 10, 8], ['FARMACO VETERINARIO', 'Farmaci e prodotti veterinari', 40, 700, 'pz', 22, 10, 8],
    ['SEME BOVINO FRISONA', 'Azoto e fecondazione', 100, 900, 'pz', 18, 10, 4], ['DETERGENTE ACIDO MUNGITURA', 'Igiene e mungitura', 80, 600, 'kg', 2.1, 22, 6],
    ['GASOLIO AGRICOLO AGEVOLATO', 'Carburanti e lubrificanti', 900, 4200, 'l', 0.95, 10, 5], ['FILTRO OLIO RICAMBIO', 'Ricambi e manutenzione', 15, 420, 'pz', 24, 22, 14],
    ['TUBO IN GOMMA 2 POLLICI', 'Tubi e materiale idraulico', 10, 260, 'm', 7, 22, 5], ['RIPARAZIONE POMPA', 'Lavori e riparazioni', 150, 2400, 'ore', 42, 22, 5],
    ['TRINCIATURA MAIS', 'Contoterzisti', 800, 7000, 'ha', 260, 10, 3], ['TREBBIATURA', 'Contoterzisti', 500, 4000, 'ha', 150, 10, 2],
    ['SEME MAIS CLASSE 600', 'Sementi', 600, 5200, 'dose', 190, 10, 2], ['UREA AGRICOLA 46', 'Concimi', 700, 5600, 'q', 55, 4, 2], ['DISERBANTE POST EMERGENZA', 'Fitofarmaci', 200, 2600, 'l', 31, 10, 2],
    ['TELO SILO BIANCO NERO', 'Teli, film e reti', 120, 900, 'mq', 0.6, 22, 2], ['MATERIA ENERGIA', 'Energia elettrica, acqua e gas', 900, 3600, 'kWh', 0.21, 22, 3], ['CONSULENZA', 'Consulenze e servizi professionali', 150, 1600, 'n', 150, 22, 3],
    ['CANONE DI AFFITTO TERRENI', 'Affitti di terreni', 500, 5200, 'ha', 450, 0, 1], ['MANZA GRAVIDA', 'Acquisto bestiame', 1500, 9000, 'n', 1600, 10, 1], ['CALCESTRUZZO PRECONFEZIONATO', 'Materiali edili e calcestruzzo', 600, 9000, 'mc', 105, 22, 1],
    ['IMPIANTO FOTOVOLTAICO ACCONTO', 'Investimenti: fabbricati e impianti', 3000, 16000, 'n', 5000, 22, 1], ['SPESE DI TRASPORTO', 'Spese accessorie e contributi', 5, 60, '', 0, 22, 9], ['CODICE 00X', 'Da classificare', 10, 300, 'pz', 9, 22, 7],
    ['GUANTI IN NITRILE', 'Vestiario e DPI', 10, 120, 'pz', 9, 22, 3], ['RITIRO CARCASSA', 'Smaltimento carcasse', 60, 260, 'n', 110, 22, 1], ['RITIRO RIFIUTI AGRICOLI', 'Smaltimento rifiuti', 80, 400, 'n', 140, 22, 1],
  ];
  const VEN = [['VITELLO BALIOTTO', 'Vitelli', 200, 1500, 'n', 170, 10, 6], ['VACCA DA MACELLO', 'Bovini', 900, 5200, 'n', 1050, 10, 4], ['SOIA GRANELLA', 'Cereali e foraggi', 3000, 24000, 'q', 42, 4, 1], ['LAVORAZIONE CONTO TERZI', 'Servizi e contoterzi', 300, 3000, 'ha', 90, 22, 2], ['CESSIONE ENERGIA', 'Energia', 200, 1800, 'kWh', 0.1, 22, 2], ['RIMBORSO', 'Rimborsi', 50, 900, 'n', 100, 0, 1]];
  const pesati = A => A.flatMap(x => Array(x[7]).fill(x)); const pA = pesati(ACQ), pV = pesati(VEN);
  // quanto = parte dell'importo: gli acquisti ridotti perché le spese stiano in proporzione con le vendite, come in un'azienda vera
  const riga = (d, i, quanto) => { const [descrizione, categoria, a, b, um, prezzo, aliquota] = d; const importo = r2(fra(a, b) * quanto); return { codice: 'P' + (i % 90), descrizione: `${descrizione} ${1 + i % 12}`, categoria, um, prezzo: prezzo || null, quantita: prezzo ? r2(importo / prezzo) : null, sconto: '', aliquota: String(aliquota), importo, ddt: '' }; };
  const inizio = 6 * 365 + 330;   // da gennaio di sei anni prima: sette anni di fatture
  const fids = []; let nf = 0;
  const fattura = (tipo, data, ditta, righe, o = {}) => {
    const i = nf++, imponibile = r2(righe.reduce((t, r) => t + r.importo, 0) + (o.scarto || 0)), iva = r2(righe.reduce((t, r) => t + r.importo * r.aliquota / 100, 0)), totale = r2(imponibile + iva);
    const piva = String(99000000000 + ditta), id = 'fx' + i, imp = hex(64), scade = new Date(Date.parse(data) + 60 * 864e5).toISOString().slice(0, 10);
    const pag = i % 5 === 0 || scade > oggi ? {} : { pagamentiBanca: [{ mov: 'mv' + i, data: scade, importo: i % 37 === 0 ? r2(totale / 2) : totale, descrizione: 'BONIFICO DI PROVA', fonte: 'estratto-di-prova.pdf' }] };
    add('fatture', id, { tipo, tipoDoc: o.tipoDoc || 'TD01', data, numero: String(1 + i), controparte: `DITTA DI PROVA ${ditta} SRL`, piva, imponibile, iva, totale, righe, chiave: `${piva}|${1 + i}|${data}`, controllo: o.controllo || 'OK', scadenza: scade, pagamento: i % 11 === 0 ? 'MP12 RiBa' : 'MP05 bonifico', fonte: 'xml', file: `fattura-di-prova-${i}.xml`, ...(i % 50 ? { imp } : {}), caricata: giorno(10), ...pag });
    fids.push({ id, imp, data, tipo, numero: String(1 + i), piva, totale, ditta });
  };
  // latte: una fattura al mese, con premi e trattenute
  for (let y = Y - 6; y <= Y; y++) for (let m = 1; m <= (y === Y ? M - 1 : 12); m++) {
    const litri = int(118000, 134000), prezzo = r2(0.40 + (y - Y + 6) * 0.018 + (m % 4) * 0.01);
    fattura('Vendita', `${y}-${due(m)}-28`, 900, [{ codice: 'L1', descrizione: 'LATTE CRUDO BOVINO', categoria: 'Latte', um: 'l', prezzo, quantita: litri, sconto: '', aliquota: '10', importo: r2(litri * prezzo), ddt: '' }, { codice: '', descrizione: 'PREMIO QUALITA', categoria: 'Premi e trattenute latte', um: '', prezzo: null, quantita: null, sconto: '', aliquota: '10', importo: r2(litri * 0.012), ddt: '' }, { codice: '', descrizione: 'TRATTENUTA', categoria: 'Premi e trattenute latte', um: '', prezzo: null, quantita: null, sconto: '', aliquota: '10', importo: -r2(litri * 0.003), ddt: '' }]);
  }
  while (nf < 3461) {
    const v = nf % 11 === 0, nr = v ? int(1, 2) : int(1, 8), righe = [...Array(nr)].map(() => riga(uno(v ? pV : pA), int(0, 999), v ? 1 : 0.25));
    const nota = !v && nf % 60 === 7; if (nota) righe.forEach(r => { r.importo = -r2(r.importo / 5); if (r.quantita) r.quantita = -r2(r.quantita / 5); });
    // una ogni 45: imponibile più alto delle righe lette (diventa la riga "Differenze non dettagliate")
    const manca = nf % 45 === 3;
    fattura(v ? 'Vendita' : 'Acquisto', giorno(int(1, inizio)), v ? int(901, 920) : int(1, 220), righe, { ...(nota ? { tipoDoc: 'TD04' } : {}), ...(manca ? { scarto: 12.5, controllo: 'righe ≠ imponibile' } : {}) });
  }

  /* ---------------- conto economico dai bilancini, stato patrimoniale, IVA ---------------- */
  for (let y = Y - 6; y < Y; y++) {
    const k = 1 + (y - Y + 6) * 0.05, c = (sezione, conto, descrizione, importo, riga) => ({ sezione, conto, descrizione, importo: r2(importo * k), riga });
    const conti = [
      c('RICAVI', '58/60/001', 'VENDITA LATTE', 730000, 8), c('RICAVI', '58/60/002', 'VENDITA BOVINI E VITELLI', 62000, 9), c('RICAVI', '58/52/001', 'VENDITA CEREALI', 41000, 10), c('RICAVI', '58/62/001', 'PRESTAZIONI DI SERVIZI', 16000, 12), c('RICAVI', '64/01/001', 'CONTRIBUTI PAC', 52000, 20),
      c('COSTI', '66/54/001', 'MANGIMI', 190000, 30), c('COSTI', '66/55/003', 'SEMENTI', 21000, 31), c('COSTI', '66/99/001', 'ACQUISTI VARI ZOOTECNIA', 95000, 37), c('COSTI', '66/25/010', 'CARBURANTI', 38000, 34), c('COSTI', '66/30/015', 'MATERIALI DI CONSUMO', 26000, 36),
      c('COSTI', '68/05/025', 'ENERGIA ELETTRICA', 31000, 42), c('COSTI', '68/05/055', 'MANUTENZIONI', 33000, 41), c('COSTI', '68/05/110', 'ASSICURAZIONI', 9000, 43), c('COSTI', '68/05/261', 'CONSULENZE', 12000, 44), c('COSTI', '68/05/407', 'ALTRI SERVIZI', 47000, 50),
      c('COSTI', '70/05/010', 'FITTI PASSIVI', 24000, 52), c('COSTI', '84/05/090', 'IMPOSTE E TASSE', 4000, 73), c('COSTI', '86/01/001', 'INTERESSI PASS. SU MUTUI', 6500, 87), c('COSTI', '68/05/601', 'COMMISSIONI BANCARIE', 900, 48),
    ];
    const ce = {}; conti.forEach(x => { ce[x.riga] = r2((ce[x.riga] || 0) + x.importo); });
    if (y % 2) ce[65] = 42000;   // un anno sì e uno no con gli ammortamenti del commercialista: negli altri valgono quelli del registro dei beni
    add('bilanci', String(y), {
      ce, sp: { 24: 7500, 29: 48000, 32: 61000, 35: 88000, 36: 9000, 44: 74000, 52: 600000, 59: 120000, 71: 190000, 75: 97000, 80: 6000 },
      ...(y % 2 ? { cespiti: { 13: { c: 400000 }, 14: { c: 520000, f: 210000 }, 16: { c: 390000, f: 260000, a: 24000 }, 19: { c: 150000, f: 60000 } } } : {}),
      bilancino: { file: `bilancino-di-prova-${y}.pdf`, dati: { anno: y, ditta: 'AZIENDA DI PROVA', blocchi: [{ chiave: '|', numero: null, attivita: null, totali: {}, utile: null }], avvisi: [], conti: conti.map(x => ({ blocco: 0, sezione: x.sezione, conto: x.conto, descrizione: x.descrizione, valori: { progressivo: x.importo }, dubbi: 0, dettagli: [] })) } },
      iva: { file: `iva-di-prova-${y}.pdf`, voci: { vl1: r2(88000 * k), vl2: r2(71000 * k) } }, dim: { ula: 4.5 }, rls: { corrisp: 1200, affitti: 5000, capitale: 2500000 }, ...(y === Y - 1 ? { cdc: { qComuni: 0.7, qPers: 0.8, trasf: 90000 } } : {}),
    });
  }

  /* ---------------- personale ---------------- */
  const nomi = [...Array(10)].map((_, i) => ({ cf: `PRVPRV00Z99Z00${i}X`, nome: `PROVA DIPENDENTE ${'ABCDEFGHIJ'[i]}` }));
  const pagati = [];
  for (let y = Y - 6; y <= Y; y++) for (let m = 1; m <= 11; m++) nomi.forEach((d, i) => {
    if (y === Y && m >= M) return;
    const lordo = 1700 + i * 60 + (y - Y + 6) * 25, irpef = r2(lordo * 0.12), ritPrev = r2(lordo * 0.09), netto = r2(lordo - irpef - ritPrev);
    add('paghe', `ced-${i}-${y}-${m}`, { tipo: 'cedolino', cf: d.cf, dip: d.cf, nome: d.nome, anno: y, mese: m, netto, lordo, ore: 169, giorni: 26, irpef, ritPrev, totComp: lordo, totTratt: r2(irpef + ritPrev), tfrFondo: r2(lordo * 0.069), qualifica: 'OPERAIO', ferie: { residuo: 40 }, permessi: {}, voci: [...Array(11)].map((_, k) => ({ codice: `1.00${10 + k}`, descrizione: 'VOCE DI PROVA', competenza: r2(lordo / 11), tempo: 10, unitario: 9 })), controlli: [{ d: 'Somma delle voci', esito: 'OK' }], file: `cedolini-di-prova-${y}-${m}.pdf`, caricato: giorno(20) });
    const mm = m === 12 ? 1 : m + 1, yy = m === 12 ? y + 1 : y; const data = `${yy}-${due(mm)}-10`;
    if (data <= oggi) pagati.push({ tipo: 'stipendio', dip: d.cf, beneficiario: d.nome, data, importo: pagati.length % 40 === 0 ? r2(netto - 100) : netto, modalita: 'bonifico', causale: 'STIPENDIO DI PROVA', comp: `${y}-${due(m)}`, fonte: 'estratto-di-prova.pdf', descrizione: 'BONIFICO DI PROVA' });
  });
  pagati.slice(-481).forEach((p, i) => add('pagamenti', 'pg' + i, p));   // solo gli ultimi, come se gli estratti vecchi non fossero caricati

  /* ---------------- econfig: impostazioni, beni, elenchi e appunti di servizio ---------------- */
  add('econfig', 'cfg', { piva: '99999999999', rlsCat: { 'Acquisto|Vestiario e DPI': 'no' }, cdcCat: { 'Acquisto|Energia elettrica, acqua e gas': 'stalla' }, ricaCat: { 'Acquisto|Smaltimento carcasse': 'veterin' } });
  [['Stalla di prova', 'fabbricati', 310000, 33], ['Fotovoltaico di prova', 'impianti', 90000, 20], ['Trattore di prova', 'macchine', 98000, 10], ['Carro di prova', 'macchine', 61000, 10], ['Furgone di prova', 'automezzi', 24000, 5], ['Terreno di prova', 'terreni', 150000, 0]].forEach(([nome, cat, costo, anni], i) => add('econfig', 'be-' + i, { tipo: 'bene', nome, cat, data: `${Y - 5 + i % 5}-0${1 + i}-15`, costo, anni, residuo: 0, fatture: [], ...(i === 3 ? { fine: `${Y - 1}-06-30` } : {}) }));
  // elenchi annuali: una fattura ogni 30 manca fra quelle caricate, una ogni 41 ha un totale diverso
  for (const y of [Y - 1, Y - 2]) add('econfig', 'el-Acquisto-' + y, { tipo: 'Acquisto', anno: y, file: `passive_${y}.xlsx`, caricato: giorno(15), righe: fids.filter(f => f.tipo === 'Acquisto' && f.data.startsWith(y + '-')).map((f, i) => ({ riga: i + 2, tipologia: 'TD01', nc: false, numero: i % 30 === 5 ? 'M' + i : f.numero, data: i % 30 === 5 ? `${y}-12-30` : f.data, piva: f.piva, cf: '', nome: `DITTA DI PROVA ${f.ditta} SRL`, totale: i % 41 === 8 ? r2(f.totale + 7) : f.totale, imponibile: null })) });
  add('econfig', 'pv-prova', { tipo: 'confronto', titolo: 'Mangime di prova', genere: 'mangimi', anno: Y, stato: 'aperto', creato: giorno(9), voci: [{ id: 'v1', nome: 'Mangime vacche', um: 'q', qta: 900, parole: 'mangime' }], offerte: [1, 2].map(i => ({ id: 'o' + i, ditta: `DITTA DI PROVA ${i} SRL`, contratto: i === 1, data: giorno(30), fine: giorno(-20), preavviso: 10, pagamento: 30 * i, trasporto: 'incluso', sconto: 0, prezzi: { v1: { prezzo: 36 + i, um: 'q', pg: 18 } } })) });
  const VB = ['commissioni', 'bollo', 'interessi', 'attivi', 'rata', 'leasing'];
  for (let i = 0; i < 806; i++) add('econfig', 'bk-' + i, { tipo: 'banca', voce: VB[i % 6], data: giorno(1 + i * 3), importo: r2([4, 25, 180, 3, 1400, 420][i % 6] * fra(0.8, 1.2)), entrata: i % 6 === 3, descrizione: 'MOVIMENTO DI PROVA', fonte: 'estratto-di-prova.pdf', imp: '' });
  for (let i = 0; i < 3825; i++) { const f = fids[i], imp = f && i % 50 ? f.imp : hex(64); add('econfig', 'do-' + imp, { tipo: 'originale', impronta: imp, nome: f ? `fattura-di-prova-${i}.xml` : `documento-di-prova-${i}.pdf`, kb: int(20, 400), mime: f ? 'text/xml' : 'application/pdf', caricato: giorno(int(1, 300)), copia: false, archivio: i + 1 }); }
  for (let i = 0; i < 3607; i++) { const imp = i < fids.length ? fids[i].imp : hex(64); add('econfig', 'au-' + imp, { tipo: 'automatico', impronta: imp, docId: i + 1, nome: `documento-di-prova-${i}.pdf`, tipoDoc: 'Fattura', data: giorno(int(1, 900)), stato: i % 400 === 9 ? 'nonletto' : 'fatto', msg: 'Documento di prova letto e salvato', quando: giorno(5) }); }
  for (let i = 0; i < 3400; i++) { const f = fids[i]; add('econfig', 'ar-' + f.imp, { impronta: f.imp, docId: i + 1, nome: `Fattura-di-prova-${i}`, nomeFile: `fattura-di-prova-${i}.xml`, data: f.data, tipo: 'Fattura', controparte: `DITTA-DI-PROVA-${f.ditta}`, persona: '', descrizione: 'Documento inventato per le prove', estensione: '.xml', codice: '02', link: [{ col: 'fatture', id: f.id, quando: giorno(5) }], scad: [] }); }
  return rows;
}
