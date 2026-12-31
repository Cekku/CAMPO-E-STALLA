"""Prove di strumenti/archivio/smista.py su un archivio finto in una cartella temporanea (nomi e numeri INVENTATI).
Lanciate da prove/smista.test.mjs. Ogni riga stampata: "ok|NO descrizione"."""
import json
import os
import sys
import tempfile
import time

T = tempfile.mkdtemp(prefix='ces-smista-')
os.environ['ARCHIVIO_DATI'] = os.path.join(T, 'dati')
sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1])
import archivio as A  # noqa: E402
import smista as M  # noqa: E402

J = os.path.join
PRINC, GIU, BON, FUORI = J(T, 'ARCHIVIO'), J(T, 'Downloads'), J(T, 'Desktop', 'BONIFICI'), J(T, 'Altro')
NOI = '99999999990'


def t(nome, ok, extra=''):
    print(('ok ' if ok else 'NO ') + nome + ('' if ok else f'  {extra}'))


def rifiuta(nome, fn, arg, parola):
    try:
        t(nome, False, f'non ha rifiutato: {fn(arg)}')
    except M.Rifiuto as e:
        t(nome, parola in str(e), str(e))


def scrivi(p, testo, giorni=2):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as h:
        h.write(testo)
    q = time.time() - giorni * 86400
    os.utime(p, (q, q))
    return p


def acquisto(piva, cf, ditta, num, data, voce='mangime vacche', td='01', cliente=NOI):
    return (f'Cedente/prestatore (fornitore)\nIdentificativo fiscale ai fini IVA: IT{piva}\nCodice fiscale: {cf}\nDenominazione: {ditta}\n'
            f'Regime fiscale: RF01 ordinario\nCessionario/committente (cliente)\nIdentificativo fiscale ai fini IVA: IT{cliente}\n'
            f'Tipologia documento Numero documento Data documento\nTD{td} (fattura) {num} {data}\nDescrizione {voce} quantita prezzo unitario\n')


def bonifico(chi, iban, causale, data):
    return (f'Tipologia\nBonifici 1\nDATI BENEFICIARIO\nBeneficiario {chi}\nIBAN beneficiario {iban}\nCausale bancaria SUPP\n'
            f'Data esecuzione {data}\nImporto - 10,00 € Modalità Ordinaria\nCausale {causale}\nTransaction ID abc\n')


# ---------------------------------------------------------------- letture dei moduli
t('numero con serie', M.numero_pulito('5 / I') == '5-I' and M.numero_pulito('0012') == '12' and M.numero_pulito('2026-FA-0007') == '2026-7-FA')
for c, atteso in [('Saldo fattura n.12/A del 31/12/2025, n.13/A del 31/12/2025', 'Fatture 12-A, 13-A'), ('Saldo DDT 7 del 01/02/2026', 'DDT 7'),
                  ('Saldo nota di addebito n. 46/17', 'Nota di addebito 46-17'), ('Saldo n. avviso 5 del 31/12/2025', 'Avviso 5'),
                  ('Saldo fattura n.12 del 31/12/2025 + nota di credito n. 3', None), ('Biglietto aereo', None), ('Saldo fattura n.1 del 31/01/2026, n.2 del', None)]:
    t('causale: ' + c, M.dettaglio_causale(c) == atteso, M.dettaglio_causale(c))

m = M.Modello.__new__(M.Modello)
R26, B26 = '03 FATTURE/2026/RICEVUTE/', '04 BANCHE E PAGAMENTI/BONIFICI FORNITORI/2026/'
righe = [(R26 + '2026-01-10 - Mangimi Esempio - n 1.pdf', acquisto('11111111111', '11111111111', 'MANGIMI ESEMPIO S.R.L.', '1', '10-01-2026')),
         (R26 + '2026-01-11 - Luce Vendita - n 2.pdf', acquisto('22222222222', '33333333333', 'LUCE VENDITA SPA', '2', '11-01-2026')),
         (R26 + '2026-01-12 - Luce Rete - n 3.pdf', acquisto('22222222222', '44444444444', 'LUCE RETE SPA', '3', '12-01-2026')),
         (B26 + 'Mangimi Esempio - Fattura 1 - 2026-01-20.pdf', bonifico('MANGIMI ESEMPIO SRL', 'IT00X', 'Saldo fattura n.1 del 10/01/2026', '20/01/2026'))]
m._nomi((r, M.classe(r), x) for r, x in righe)
t('noi = il cliente delle fatture ricevute', m.noi == NOI, m.noi)
n = M.nome_serie(m, M.RICEVUTE, acquisto('11111111111', '11111111111', 'MANGIMI ESEMPIO S.R.L.', '0045/B', '03-02-2026'))
t('acquisto', n[0] == '2026-02-03 - Mangimi Esempio - n 45-B' and n[2], n)
n = M.nome_serie(m, M.RICEVUTE, acquisto('22222222222', '44444444444', 'LUCE RETE SPA', '9', '03-02-2026'))
t('stessa partita IVA, due società', n[0] == '2026-02-03 - Luce Rete - n 9' and n[2], n)
n = M.nome_serie(m, M.RICEVUTE, acquisto('55555555555', '55555555555', 'NUOVA DITTA S.P.A.', '8', '03-02-2026', td='04'))
t('fornitore nuovo non è sicuro', n[0] == '2026-02-03 - Nuova Ditta - Nota di credito - n 8' and not n[2], n)
t('fattura per altri: non è nostra', M.nome_serie(m, M.RICEVUTE, acquisto('11111111111', '1', 'X', '1', '03-02-2026', cliente='88888888888')) is None)
n = M.nome_serie(m, M.BONIFICI, bonifico('MANGIMI ESEMPIO SRL', 'IT00X', 'Saldo fattura n.45/B del 03/02/2026', '05/02/2026'))
t('bonifico', n[0] == 'Mangimi Esempio - Fattura 45-B - 2026-02-05' and n[2] and '10' not in n[0], n)
rb = 'Pagamento effetti 2 30,00\nELENCO\nRIFERIMENTO IMPORTO TIPOLOGIA\nMANGIMI ESEMPIO S.R.L. VIA A 1\n1 2026A001 10,00 € Pagamento effetti\n' \
     '1 2026A002 {} 20,00 € Pagamento effetti\n06/02/2026 - 08:00:00 - Pagina\n'
n = M.nome_serie(m, M.RIBA, rb.format('LUCE RETE SPA'))
t('effetti', n[0] == 'Luce Rete, Mangimi Esempio - 2026-02-06' and n[2], n)
n = M.nome_serie(m, M.RIBA, rb.format('MAI VISTA SRL'))
t('effetti con una ditta sconosciuta: non sicuro', n[0] == 'Mangimi Esempio - 2026-02-06' and not n[2], n)

n = M.nome_serie(m, M.RIBA, rb.format('LUCE RETETECNICA SPA'))
t('effetti: un nome che comincia uguale non basta', n[0] == 'Mangimi Esempio - 2026-02-06' and not n[2], n)
m.incerti.add(('ditte', 'LUCERETE'))
t('effetti: nome usato in modi diversi, non sicuro', not M.nome_serie(m, M.RIBA, rb.format('LUCE RETE SPA'))[2])
m.nomi['clienti'] = {'12345678901': 'Cliente Esempio'}
EM = '03 FATTURE/<ANNO>/EMESSE'
v = lambda num, tipo='FATTURA': f'{tipo}\nCLIENTE ESEMPIO\n510 12345678901 {num} 03/02/2026 1\n'
n = M.nome_serie(m, EM, v('5/06'))
t('vendita', n[0] == '5 - Febbraio 03 - Cliente Esempio' and n[2], n)
n = M.nome_serie(m, EM, v('5/06', 'NOTA DI CREDITO'))
t('nota di credito emessa scritta nel nome', n[0] == '5 - Febbraio 03 - Cliente Esempio - Nota di credito', n)
t('serie di un\'altra cartella: non sicura', not M.nome_serie(m, EM, v('5/03'))[2])
n = M.nome_serie(m, M.BONIFICI, bonifico('MANGIMI ESEMPIO SRL', 'IT00X', 'acconto lavori 1.500,00 euro', '05/02/2026'))
t('mai l\'importo nel nome', n[0] == 'Mangimi Esempio - Acconto lavori - 2026-02-05' and not n[2], n)

# ---------------------------------------------------------------- moduli fissi e quello che si impara dall'archivio (1.114.0)
import impara as I  # noqa: E402
import moduli as D  # noqa: E402
vis = lambda corpo, data='05/03/2026': f"Data: {data}\n\nNumero Pratica: T10001/2026\n\nServizi Catastali\n\n{corpo}"
f = D.leggi_visura(vis("Catasto terreni\nVisura attuale per immobile\nDati identificativi: Comune di PAESE DI SOPRA (A001A) (UD) Sezione SEZIONE A\n\n"
                       "Foglio 7 Particella 12\n\nIntestazione attuale dell'immobile - totale intestati: 2\n\n1. BIANCHI Maria\n\n(CF BNCMRA50A41L483X)\n\n2. VERDI Ugo"))
t('visura per immobile', f == {'chi': 'Bianchi Maria', 'cosa': 'Paese di Sopra fg 7 part 12 sez A', 'numero': 'T10001-2026', 'data': '2026-03-05', 'piu': False}, f)
f = D.leggi_visura(vis("Visura attuale per soggetto\nTerreni siti in tutta la provincia di UDINE\nSoggetto richiesto:\n\nSOCIETA' AGRICOLA ESEMPIO S.S. sede PAESE (UD)\n"
                       "(CF: 00000000001)\n\nTotali immobili: di catasto terreni 45\n"))
t('visura per soggetto', f and (f['chi'], f['cosa']) == ('Esempio', 'Per soggetto, 45 immobili'), f)
t('visura senza intestato: non si inventa', D.leggi_visura(vis('Catasto terreni\nVisura attuale per immobile\nComune di PAESE (A1) (UD)\nFoglio 7 Particella 12\n')) is None)
for a, b in [("AZIENDA AGRICOLA PROVA SOCIETA' SEMPLICE AGRICOLA IN FORMA ABBREVIATA PROVA sede X", 'Prova'), ("ROSSI UGO E PIO - SOCIETA'SEMPLICE sede X", 'Rossi Ugo e Pio'),
             ('E.S. IMMOBILIARE DI DEL BIANCO UGO & C. S.A.S. sede X', 'E.S. Immobiliare di Del Bianco Ugo'), ('testo qualunque senza fine', None)]:
    t('intestato: ' + a[:30], D.intestato(a) == b, D.intestato(a))
b = lambda titolo, data: f'BILANCINO CONTABILE MESE DI {titolo}\nD i t t a : PROVA Data : {data}\n'
for x, atteso in [(b('Febbraio 2026', '09/03/26'), {'mese': '2026-02', 'piu': ''}), (b('\nDescrizione Oneri\n Marzo - 14^ Mens.op.fissi', '13/04/26'), {'mese': '2026-03', 'piu': 'con quattordicesima'}),
                  (b('Dicembre - 13-esima', '10/01/26'), {'mese': '2025-12', 'piu': 'con tredicesima'}), ('BILANCINO CONTABILE', None)]:
    t('bilancino ' + str(atteso), D.leggi_bilancino(x) == atteso, D.leggi_bilancino(x))
ced = ' 1.0001 Retribuzione ordinaria\n BNCMRA50A41L483X\n 143,00 792 142 {} 9.845,00\n'
t('cedolini di più persone', D.leggi_cedolini(ced.format('Gennaio 2026') + ced.format('Gennaio 2026').replace('BNCMRA', 'VRDUGO')) == {'mese': '2026-01', 'persone': 2})
t('cedolini di due mesi: non si sceglie', D.leggi_cedolini(ced.format('Gennaio 2026') + ced.format('Febbraio 2026')) is None)
av = 'Con la presente si segnala che in data\n{}\neffettueremo come d\'uso l\'addebito telematico'
t('avviso di addebito', D.leggi_addebito(av.format('16 aprile 2026')) == {'giorno': '16 aprile 2026', 'mese': '2026-03'} and D.leggi_addebito(av.format('18 gennaio 2026'))['mese'] == '2025-12')

im0 = I.Impara([], [])
t('parti del nome', I.parti('Contratto - Rossi Ugo - Affitto - n 12-A - 2026-03-01') == {'tipo': 'Contratto', 'chi': 'Rossi Ugo', 'descr': ['Affitto'], 'num': '12-A', 'data': '2026-03-01'})
t('date nel testo', [d for d, _ in I.date_nel_testo('Udine, 3 marzo 2026; 01/02/26 e 2026-05-06, tel 0432/12/99')] == ['2026-03-03', '2026-02-01', '2026-05-06'])
for s in ('Decreto Legislativo 2 Febbraio 2021, n. 32', 'D.Lgs. n. 32 del 02/02/2021', 'L. 27/07/2000', 'D.P.R. 26 ottobre 1999', 'Regolamento (UE) n. 12/2013 del 17/12/2013'):
    t('data di una legge: ' + s, I.date_nel_testo(s) == [] and I.C.trova_date(s) == [])
for s in ('Decreto n. 5 del 05/03/2026', 'Rossi S. R. L. 05/03/2026', 'Rossi S.R.L. 05/03/2026', 'Legge del Friuli, avviso del 05/03/2026'):
    t('data del documento: ' + s, [d for d, _ in I.date_nel_testo(s)] == ['2026-03-05'], I.date_nel_testo(s))
t('la data non è quella della legge in oggetto', str(I.C.scegli_data('Oggetto: Decreto Legislativo 2 Febbraio 2021, n. 32\nUdine, 14/12/2026', 'x.pdf', 2026)[0]) == '2026-12-14')
t('un tipo di documento non è l\'altra parte', not im0._nome_buono('Nota di addebito') and im0._nome_buono('Notari Ugo') and im0._nome_buono('Rossi Ugo'))
DIP = '05 PERSONALE/DIPENDENTI/'
perm = lambda chi, cf, nato, n, d: f'Questura permesso di soggiorno\nCognome e nome {chi}\ncodice fiscale {cf} nato il {nato}\nPermesso numero {n} stampato il 01/01/2020\nvalido dal {d}\n'
es = []
for chi, cf, nato in [('Bianchi Ugo', 'BNCGUO80A01L483X', '01/01/1980'), ('Verdi Pio', 'VRDPIO90B02L483X', '02/02/1990'), ('Verdi Pio Giovane', 'VRDPIO99C03L483X', '03/03/1999')]:
    for k in (1, 2, 3):
        es.append((f'{DIP}{chi.upper()}/PERMESSO/Permesso di soggiorno - {chi} - n A{k}{nato[-2:]} - 202{k}-05-04.pdf', perm(chi.replace(' Giovane', ''), cf, nato, f'A{k}{nato[-2:]}', f'04/05/202{k}')))
im = I.Impara([r for r, _ in es], [x for _, x in es], ['Azienda Finta'])
classi = sorted({r.rpartition('/')[0] for r, _ in es})
nuovo = perm('VERDI PIO', 'VRDPIO99C03L483X', '03/03/1999', 'B77', '06/07/2026')
t('cartelle con il nome di una persona', set(im.dedicate) == {DIP + x for x in ('BIANCHI UGO', 'VERDI PIO', 'VERDI PIO GIOVANE')}, im.dedicate)
t('omonimi: decide il codice fiscale', im.cartella(DIP + 'VERDI PIO/PERMESSO', nuovo, classi, {}) == DIP + 'VERDI PIO GIOVANE/PERMESSO')
t('la cartella di un altro si corregge', im.cartella(DIP + 'BIANCHI UGO/PERMESSO', nuovo, classi, {}) == DIP + 'VERDI PIO GIOVANE/PERMESSO')
t('chi è scritto nel documento non si tocca', im.cartella(DIP + 'BIANCHI UGO/PERMESSO', perm('Bianchi Ugo', '', '', 'x1', '01/01/2026'), classi, {}) == DIP + 'BIANCHI UGO/PERMESSO')
t('nessun nome: resta com\'era', im.cartella(DIP + 'BIANCHI UGO/PERMESSO', 'permesso di soggiorno', classi, {}) == DIP + 'BIANCHI UGO/PERMESSO')
n = im.nome(nuovo, [(i, .8) for i in range(9)], DIP + 'VERDI PIO GIOVANE/PERMESSO', '2020-01-01')
t('nome imparato: numero e data accanto alle parole giuste', (n['tipo'], n['chi'], n['num'], n['data']) == ('Permesso di soggiorno', 'Verdi Pio Giovane', 'B77', '2026-07-06'), n)
t('nome composto', M.imparato(n, 'Altro') == 'Permesso di soggiorno - Verdi Pio Giovane - n B77 - 2026-07-06', M.imparato(n, 'Altro'))
t('documenti simili troppo diversi: vale il tipo delle regole', M.imparato({**n, 'forza': .1}, 'Documento-identita').startswith('Documento identita - Verdi') and M.imparato({**n, 'forza': .1}, None) == '')

class Finto:                                    # un modello che vota sempre le visure
    impara, pulsante = I.Impara([], []), {}
    def vota(self, testo, nome='', scelto=''): return M.VISURE, 1.0, .9, [], []
    con_anno = lambda self, c, anno, vicini: c


v1 = vis("Catasto terreni\nVisura attuale per immobile\nComune di PAESE (A1) (UD)\nFoglio 7 Particella 12\nIntestati catastali\n1. BIANCHI Maria (CF X)")
pv = lambda metodo: M.proposta(Finto(), {'testo': v1, 'nome_file': 'x.pdf', 'metodo': metodo, 'pagine': 1, 'genere': 'documento', 'modificato': 0})
t('visura digitale: sicura', pv('pdf')['sicuro'] and pv('pdf')['nome'] == 'Visura catastale - Bianchi Maria - Paese fg 7 part 12 - n T10001-2026 - 2026-03-05.pdf', pv('pdf'))
t('primo intestato senza codice fiscale', M.D.leggi_visura(v1.replace('Maria (CF X)', 'Maria\n2. VERDI Ugo (CF X)'))['chi'] == 'Bianchi Maria')
t('particella con la barra', 'part 12-3' in M.D.leggi_visura(v1.replace('Particella 12', 'Particella 12/3'))['cosa'])
v2 = dict(testo=v1 + '\nFoglio 7 Particella 13', nome_file='x.pdf', metodo='pdf', pagine=1, genere='documento', modificato=0)
t('più particelle: da controllare', not M.proposta(Finto(), v2)['sicuro'])
v2['testo'] = v1.replace('PAESE', 'PAESE MOLTO LUNGO DI SOPRA E DI SOTTO SUL FIUME').replace('BIANCHI Maria', 'IMMOBILIARE BIANCHI VERDI NERI E GIALLI')
t('nome accorciato: da controllare', not M.proposta(Finto(), v2)['sicuro'], M.proposta(Finto(), v2))
t('bilancino di dicembre 2013: non è la tredicesima', M.D.leggi_bilancino('BILANCINO CONTABILE MESE DI\nDicembre 2013\nData : 13/01/14')['piu'] == '')
t('numero col punto: si toglie solo con la serie dopo', M.dettaglio_causale('Saldo fattura n. 1.019/G') == 'Fattura 1019-G' and '3120' not in (M.dettaglio_causale('Saldo fattura n. 3.120') or ''))
t('la stessa visura scansionata: da controllare', not pv('ocr-pdf')['sicuro'] and 'scansione' in pv('ocr-pdf')['motivo'], pv('ocr-pdf'))

foglio = 'Avviso n. 171717 protocollo 0304050/2026 del 14/12/2026 importo 1.234,56 scadenza 13/01/2027 conto 99887766'
S_ = M.Simili({'orig': foglio, 'scan': foglio.replace('171717', '17I717') + ' timbro', 'altro': 'Avviso n. 171999 del 02/02/2026 importo 55,10 conto 99887766 rif 123456 789012 345678', 'vuoto': '',
                'altri': foglio}, {'orig': 'Avviso - Ente Finto.pdf', 'scan': 'Avviso - Ente Finto - n 0304050 - 2026-12-14.pdf',
                'altro': 'Avviso - Ente Finto - 2026-02-02.pdf', 'vuoto': 'Avviso - Ente Finto.pdf', 'altri': 'Avviso - Altro Ente.pdf'})
t('scansione e originale: lo stesso foglio', S_.di('scan') == 'orig' and S_.di('orig') == 'scan')
t('stessi numeri ma altra ditta (comproprietari): no', S_.di('altri') is None)
nom = lambda a, b: M.Simili({'a': foglio, 'b': foglio}, {'a': a, 'b': b}).di('a')
t('stesso foglio ma numeri o date in contrasto: no', nom('Visura - Rossi - n 11.pdf', 'Visura - Rossi - n 22.pdf') is None and nom('Avviso - Ente - 2026-01-02.pdf', 'Avviso - Ente - 2026-02-02.pdf') is None and nom('Avviso - Ente.pdf', 'Avviso - Ente - n 22.pdf') == 'b')
n_ = I.numero_con_etichetta
t('numero dopo la parola', n_('Offerta n. 123/A del 3/5/2026') == '123-A' and n_('Prot. n. 0304050') == '0304050')
t('numero: non una legge, un civico, una partita IVA', n_('ai sensi del decreto n. 445 del 28/12/2000') != '445' and n_('Via Roma n. 125') is None and n_('documento n. 01234567890') is None)
t('numero: non un importo', all(n_(x) is None for x in ('Totale fattura 1.234,56 euro', 'Importo polizza 350,00', 'Mutuo 50.000,00 euro', 'fattura € 1500')))
t('data con una prova forte: resta', not any(M.data_debole(*x) for x in [('Paese 05/03/2026', '2026-03-05', 'pdf', 'Contratto 2026-03-05.pdf'), ('Data documento: 05/03/2026', '2026-03-05', 'pdf'), ('Povoletto, 05/03/2026', '2026-03-05', 'pdf')]))
t('data senza conferma', M.data_debole('Rif. offerta del 03/05/2026', '2026-05-03', 'pdf') and not M.data_debole('Paese 03/05/2026', '2026-05-03', 'ocr-pdf'))
t('intestatario dalla riga a lettori ottici', {'ROSSI', 'MARIO'} in [{x.upper() for x in s} for s in I.intestatari('XY123<<<<\nROSSI<<MARIO<<<<<')])
dt = lambda x: [d for d, _ in I.date_nel_testo(x)]
t('timbri: mese abbreviato', all(dt(x) == ['2019-06-05'] for x in ('0 5 GIU. 2019', '05-Giu-2019', 'creata il 5 giu 2019, Cod', 'Data -5 GIU. 2019')))
t('timbri: cifre staccate o lette come lettere', dt('200 00\n0 5 0 6 2 0 1 9\n') == ['2019-06-05'] and dt('PAESE-0S.06.2019 firma') == ['2019-06-05'] and dt('\n 05 06 2019 ROSSI') == ['2019-06-05'])
t('timbri: niente date inventate', dt('5 marzo 2019') == ['2019-03-05'] and dt('decreto legislativo 5 giu 2019') == [] and dt('conto 1 2 3 4 5 6 7 8 9 0') == [] and dt('45 GIU 2019') == [])
t('un altro avviso dello stesso ente no', S_.di('altro') is None and S_.di('vuoto') is None)

# ---------------------------------------------------------------- tipo scelto da Marco alla scansione (1.117.0)
for c, x, atteso in [('03 FATTURE/<ANNO>/RICEVUTE', 'Mangimi Esempio', 'fattura'), ('03 FATTURE/DDT', 'Mangimi Esempio', 'ddt'), ('01 SOCIETA', 'DDT', 'ddt'),
                     (M.BONIFICI, 'Mangimi Esempio', 'bonifico'), ('10 TERRENI E FABBRICATI/DEMANIO', 'Bonifico', 'bonifico'), (M.CEDOLINI, 'Cedolini', 'personale'), (M.STIPENDI, 'Rossi Ugo', 'bonifico personale'),
                     ('16 PRIVATO SOCI/ESEMPIO', 'Bonifico', ''), ('08 FISCO/PARCELLE', 'Studio Esempio', 'fattura'),
                     ('11 STALLA E ANIMALI/ANALISI', 'Rapporto di prova', 'stalla'), ('10 TERRENI E FABBRICATI', 'Contratto', ''), ('01 SOCIETA', None, '')]:
    t(f'pulsante di {c} {x}', M.tipi_di(c, x) == set(atteso.split()), M.tipi_di(c, x))
try:
    M._np()
    con_numpy = True
except ImportError:
    con_numpy = False                           # i conti veri si provano solo dove c'è numpy
if con_numpy:
    parole = 'mangime vacche crusca mais soia trasporto consegna quintali'
    L = [(f'03 FATTURE/2026/RICEVUTE/2026-01-1{i} - Mangimi Esempio - n {i}.pdf', f'fattura {parole} imponibile totale rata {i}') for i in range(6)]
    L += [(f'03 FATTURE/DDT/DDT - Mangimi Esempio - n {i}.pdf', f'documento {parole} vettore colli firma {i}') for i in range(3)]
    L += [(f'11 STALLA E ANIMALI/{s}/Analisi - Laboratorio - 2026-02-0{i + 1}.pdf', f'analisi latte campione {s} {i}') for s in ('LATTE', 'SANGUE', 'ACQUA', 'FORAGGI', 'FECI') for i in range(3)]
    mo = M.Modello(L)
    pr = lambda testo, scelto=None: M.proposta(mo, {'testo': testo, 'nome_file': 'Scansione x.pdf', 'metodo': 'ocr-pdf', 'pagine': 1, 'genere': 'documento',
                                                   'modificato': 1780000000, 'tipo_scelto': scelto})
    T_ = f'fattura {parole} imponibile totale'
    a, b, c, d = pr(T_), pr(T_, 'ddt'), pr(T_, 'altro'), pr(T_, 'personale')
    t('senza tipo: come prima', a['tipo'] == '' and a['cartella'] == '03 FATTURE/2026/RICEVUTE', a)
    t('tipo scelto: solo le cartelle adatte', b['cartella'] == '03 FATTURE/DDT' and b['altre'] == [] and b['tipo'] == 'ddt' and not b['sicuro'], b)
    t('"altro" non restringe, ma torna indietro', {**c, 'tipo': ''} == a and c['tipo'] == 'altro', c)
    t('nessun documento di quel tipo in archivio: non restringe', {**d, 'tipo': ''} == a and d['tipo'] == 'personale', d)
    e = pr(T_, 'fattura')
    t('anno non letto: quello di arrivo, e lo si dice', e['cartella'] == '03 FATTURE/2026/RICEVUTE' and not e['anno_letto'] and not e['sicuro'] and 'anno' in e['motivo'], e)
    t('cartella senza anno: niente da chiedere', b['anno_letto'] and "l'anno" not in b['motivo'], b)
    mz = M.Modello(L[6:9] + L[:6])
    z = M.proposta(mz, {'testo': f'documento {parole} vettore colli firma', 'nome_file': 'x.pdf', 'metodo': 'ocr-pdf', 'pagine': 1, 'genere': 'documento', 'modificato': 1780000000})
    t('anno messo solo in un\'altra cartella: si chiede lo stesso', z['cartella'] == '03 FATTURE/DDT' and z['altre'] == ['03 FATTURE/2026/RICEVUTE'] and not z['anno_letto'] and "l'anno" not in z['motivo'], z)
    e = pr(T_ + ' Udine, 05/03/2025', 'fattura')
    t('anno letto', e['anno_letto'] and e['cartella'] == '03 FATTURE/2025/RICEVUTE', e)
    s4 = pr('analisi latte campione', 'stalla')
    t('quattro cartelle, senza doppioni', len({s4['cartella'], *s4['altre']}) == 4 and all(x.startswith('11 ') for x in [s4['cartella'], *s4['altre']]), s4)
R_ = lambda testo, metodo: {'testo': testo, 'metodo': metodo}
t('originale o scansione', M.scansito(R_('x', 'ocr-pdf')) and M.scansito(None) and M.scansito(R_('', 'pdf')) and not M.scansito(R_('x', 'pdf')))

# ---------------------------------------------------------------- spostare e annullare
for a in ('2025', '2026'):
    os.makedirs(J(PRINC, '03 FATTURE', a, 'RICEVUTE'))
os.makedirs(J(PRINC, '01 SOCIETA')); os.makedirs(FUORI); os.makedirs(A.DATI)
with open(A.CONFIG, 'w', encoding='utf-8') as h:
    json.dump({'sorgenti': [{'nome': 'Desktop', 'percorso': J(T, 'Desktop')}, {'nome': 'Downloads', 'percorso': GIU}, {'nome': 'Archivio', 'percorso': PRINC}],
               'archivio_principale': PRINC, 'nomi_azienda': ['AZIENDA FINTA'], 'escludi_percorsi': []}, h)
f1, f2 = scrivi(J(GIU, 'scarico (1).txt'), 'uno'), scrivi(J(BON, 'due.txt'), 'due')
f3 = scrivi(J(FUORI, 'tre.txt'), 'tre')
gia = scrivi(J(PRINC, '01 SOCIETA', 'gia.txt'), 'gia qui')
copia = scrivi(J(GIU, 'copia.txt'), 'gia qui')
A.scansiona(); print('---')
db = A.apri_db(); A.aggiorna_schema(db); db.commit(); db.close()


def prop(p, cart='03 FATTURE/2026/RICEVUTE', nome='x.txt', data='2026-02-03'):
    return {'impronta': A.impronta_di(p), 'percorso': p, 'cartella': cart, 'altre': [], 'nome': nome, 'data': data, 'sicuro': True, 'motivo': '', 'accordo': 1, 'arrivato': 1}


P1, P2, P3, P4 = prop(f1, nome='Prova - n 1.txt'), prop(f2), prop(f3), prop(copia)
M._scrivi(M._proposte_f(), {'quando': 'x', 'gia': [], 'proposte': [P1, P2, P3, P4]})
ch = lambda p, cart='03 FATTURE/2026/RICEVUTE', nome='Prova - n 1.txt': {'impronta': p['impronta'], 'cartella': cart, 'nome': nome}
t('arrivi: Downloads e BONIFICI', M.arrivi(A.carica_config()) == [BON, GIU], M.arrivi(A.carica_config()))
rifiuta('file fuori dalle cartelle di arrivo', M.sposta, ch(P3), 'cartella di arrivo')
rifiuta('file non proposto', M.sposta, {'impronta': 'f' * 64, 'cartella': '01 SOCIETA', 'nome': 'a.txt'}, 'non è fra quelli proposti')
rifiuta('già in archivio', M.sposta, ch(P4), 'già in archivio')
for c in ('../Altro', '01 SOCIETA/../../Altro', 'C:/Windows', '', '99 INVENTATA', '01 SOCIETA/2026', '03 FATTURE/2031/RICEVUTE', '03 FATTURE/2024/ALTRO', '01 SOCIETA. '):
    rifiuta(f'cartella {c!r}', M.sposta, ch(P1, c), 'cartella')
for x in ('a/b.txt', 'a:b.txt', '..txt', '', 'con.txt', 'x' * 200):
    rifiuta(f'nome {x[:12]!r}', M.sposta, ch(P1, nome=x), 'nome')
rifiuta('richiesta vuota', M.sposta, None, 'non valida')
t('dopo i rifiuti è tutto al suo posto', all(os.path.isfile(p) for p in (f1, f2, f3, gia, copia)) and M.fatti() == [])

mt = os.stat(f1).st_mtime
r = M.sposta(ch(P1))['fatto']
dove = J(PRINC, '03 FATTURE', '2026', 'RICEVUTE', 'Prova - n 1.txt')
t('spostato', os.path.isfile(dove) and not os.path.exists(f1) and open(dove, encoding='utf-8').read() == 'uno' and r['a'] == dove, r)
t('data del file = data del documento', time.strftime('%Y-%m-%d', time.localtime(os.stat(dove).st_mtime)) == '2026-02-03')
db = A.apri_db()
q = db.execute('SELECT percorso, presente FROM file WHERE impronta=?', (P1['impronta'],)).fetchall(); db.close()
t('il catalogo segue il file', [tuple(x) for x in q] == [(dove, 1)], [tuple(x) for x in q])
with open(M._diario_f(), 'a', encoding='utf-8') as h:
    h.write('{"id": "rotta", "da": "x')                # corrente mancata a metà riga
t('una riga rovinata non blocca l\'elenco', [x['id'] for x in M.fatti()] == [r['id']])
M._segna({**r, 'id': 'interrotto', 'da': f2, 'a': J(PRINC, 'mai arrivato.txt')})
t('spostamento interrotto prima di partire: non compare', [x['id'] for x in M.fatti()] == [r['id']], M.fatti())
vero = os.rename


def aperto(*a):
    raise PermissionError(13, 'in uso')


os.rename = aperto
rifiuta('file aperto in un altro programma', M.sposta, ch(P2, '03 FATTURE/2024/RICEVUTE'), 'aperto')
os.rename = vero
t('rifiutato: niente cartelle vuote, niente nell\'elenco', not os.path.exists(J(PRINC, '03 FATTURE', '2024')) and os.path.isfile(f2) and len(M.fatti()) == 1)
rifiuta('mai sovrascrivere', M.sposta, ch(P2), "c'è già in quella cartella")
t('quello di prima è intatto', open(dove, encoding='utf-8').read() == 'uno' and os.path.isfile(f2))
rifiuta('due volte lo stesso file', M.sposta, ch(P1), 'non c')
r2 = M.sposta(ch(P2, '03 FATTURE/2024/RICEVUTE', 'senza estensione'))['fatto']
t('anno nuovo come gli altri, estensione rimessa', os.path.isfile(J(PRINC, '03 FATTURE', '2024', 'RICEVUTE', 'senza estensione.txt')), r2)
e = M.elenco()
t('elenco', len(e['fatti']) == 2 and e['fatti'][0]['id'] == r2['id'] and '03 FATTURE/2024/RICEVUTE' in e['cartelle'] and len(e['proposte']) == 2, e)

c = [x for m in M.conteggio().values() for x in m.values()]
t('conteggio: una proposta accettata, una corretta', len(c) == 1 and c[0]['n'] == 2 and c[0]['tutto'] == 1 and set(c[0]) == {'n', 'cartella', 'nome', 'tutto'}, c)
M.annulla({'id': r2['id']})
t('annullato: rimesso dov\'era e cartelle nuove tolte', os.path.isfile(f2) and not os.path.exists(J(PRINC, '03 FATTURE', '2024')))
rifiuta('annullare due volte', M.annulla, {'id': r2['id']}, 'già stato annullato')
rifiuta('annullare uno sconosciuto', M.annulla, {'id': 'boh'}, 'non trovato')
scrivi(f1, 'un altro file con lo stesso nome')
rifiuta('annulla non sovrascrive', M.annulla, {'id': r['id']}, "c'è già")
os.remove(f1)
M.annulla({'id': r['id']})
t('annullato con la data di prima', os.path.isfile(f1) and abs(os.stat(f1).st_mtime - mt) < 1 and not os.path.exists(dove))
r = M.sposta(ch(P1))['fatto']
t('dopo un annulla si può spostare di nuovo', os.path.isfile(dove))
scrivi(dove, 'modificato da Marco')
rifiuta('annulla non tocca un file modificato', M.annulla, {'id': r['id']}, 'modificato')
scrivi(f2, 'due cambiato')
rifiuta('contenuto cambiato dopo la proposta', M.sposta, ch(P2, nome='z.txt'), 'cambiato')

M.salta({'impronta': P4['impronta']})
t('non proporre più', [x['saltato'] for x in M.elenco()['proposte'] if x['impronta'] == P4['impronta']] == [True] and os.path.isfile(copia))
M.salta({'impronta': P4['impronta'], 'si': False})
t('tornare a proporlo', not any(x['saltato'] for x in M.elenco()['proposte']))
t('scaricamento non finito', not M._finito({'percorso': scrivi(J(GIU, 'a.txt'), 'x', 0), 'dimensione': 1}, time.time())
  and M._finito({'percorso': f2, 'dimensione': os.path.getsize(f2)}, time.time()))

# ---------------------------------------------------------------- giro intero (serve numpy: sul PC c'è, su GitHub no)
try:
    M._np()
except ImportError:
    print('-- numpy non c\'è: salto il giro intero')
else:
    for i in range(12):
        scrivi(J(PRINC, '03 FATTURE', '2026', 'RICEVUTE', f'2026-01-{i + 10} - Mangimi Esempio - n {i}.txt'),
               acquisto('11111111111', '11111111111', 'MANGIMI ESEMPIO S.R.L.', str(i), f'{i + 10}-01-2026'))
        scrivi(J(PRINC, '01 SOCIETA', f'Verbale - Studio Esempio - Assemblea - 2026-02-{i + 10}.txt'),
               f'verbale assemblea dei soci numero {i} ordine del giorno approvazione rendiconto\nStudio Esempio\nPovoletto, lì {i + 10}/02/2026')
    nuovo = scrivi(J(GIU, 'documento.txt'), acquisto('11111111111', '11111111111', 'MANGIMI ESEMPIO S.R.L.', '77', '15-02-2026'))
    scrivi(J(GIU, 'verb.txt'), 'verbale assemblea dei soci ordine del giorno approvazione rendiconto e delega\nStudio Esempio\nPovoletto, lì 05/03/2026')
    boh = scrivi(J(GIU, 'ricetta.txt'), 'torta di mele con farina zucchero uova burro cannella forno')
    A.scansiona()
    db = A.apri_db()                       # il testo si mette a mano: A.leggi apre altri processi
    for x in db.execute('SELECT impronta, percorso FROM file WHERE presente=1').fetchall():
        with open(x[1], encoding='utf-8') as h:
            db.execute("INSERT OR REPLACE INTO testi (impronta, esito, metodo, pagine, caratteri, testo, letto) VALUES (?,'ok','testo',1,1,?,'x')", (x[0], h.read()))
    db.commit(); db.close()
    M.calcola()
    d = {x['nome_file']: x for x in M.elenco()['proposte']}
    p = d['documento.txt']
    t('fattura nuova riconosciuta', p['cartella'] == '03 FATTURE/2026/RICEVUTE' and p['nome'] == '2026-02-15 - Mangimi Esempio - n 77.txt' and p['sicuro'], p)
    p = d['verb.txt']
    t('verbale: nome imparato dagli altri, mai sicuro', p['nome'] == 'Verbale - Studio Esempio - Assemblea - 2026-03-05.txt' and p['cartella'] == '01 SOCIETA' and not p['sicuro'], p)
    t('file estraneo non è sicuro', not d['ricetta.txt']['sicuro'], d['ricetta.txt'])
    t('la copia è segnata come già in archivio', 'copia.txt' not in d and any(g['nome_file'] == 'copia.txt' for g in M.elenco()['gia']))
    t('calcolare non sposta niente', os.path.isfile(nuovo) and os.path.isfile(boh) and os.path.isfile(copia))

import shutil  # noqa: E402
shutil.rmtree(T, ignore_errors=True)
print('fine')
