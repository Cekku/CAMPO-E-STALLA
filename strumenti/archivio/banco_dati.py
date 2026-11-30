"""Dati delle prove del banco (banco_prove.py), versione 2 del 24/11/2026.

TUTTO INVENTATO: ditte, persone, partite IVA e importi sono di fantasia (il repository è pubblico).
"""
import json
import os
import re

NOI = 'Azienda Agricola Cliente di Prova s.s.'
OGGI = '24/11/2026'

# --- Fatture (testo come lo restituisce l'OCR, con errori: O al posto di 0, l al posto di 1) ----------

FATTURE = [
    ("""MANG1MIFICIO ESEMPIO S.p.A.
Via del Mulino 4 - 33100 Citta di Prova (UD)  P.IVA 0l122334455
Spett. AZIENDA AGRICOLA CLIENTE DI PROVA S.S.  P.IVA 09876543210
FATTURA ACCOMPAGNATORIA N° 1187/A del 03-11-2026
Mangime vacche latte 18% prot.   q.li 40  x 25,00 = 1.000,00  IVA 4%
Forche e badili                  n. 4    x 50,00 =   200,00  IVA 22%
Riepilogo IVA: 4% imp. 1.000,00 imposta 40,00 / 22% imp. 200,00 imposta 44,00
TOTALE IMPONIBILE 1.200,00  TOTALE IVA 84,00
TOTALE FATTURA EUR 1.284,00""",
     {'tipo': 'fattura', 'numero': '1187/A', 'data': '2026-11-03', 'cedente': ['mangim', 'esempio'],
      'cessionario': ['cliente', 'prova'], 'partita_iva_cedente': '01122334455',
      'imponibile': 1200.0, 'iva': 84.0, 'totale': 1284.0, 'ritenuta': 0.0}),
    ("""CONSORZIO AGRARIO DI PROVA soc. coop.
P.IVA 02233445566
NOTA DI CREDITO N. NC/57 del 10/11/2026
a storno parziale fattura n. 2210 del 20/10/2026
Cliente: Az. Agr. Cliente di Prova s.s. - P.IVA 09876543210
Reso concime NPK 20-10-10 sacchi danneggiati   -300,00
Imponibile -300,00   IVA 10% -30,00
Totale nota di credito -330,00""",
     {'tipo': 'nota_di_credito', 'numero': 'NC/57', 'data': '2026-11-10', 'cedente': ['consorzio', 'prova'],
      'cessionario': ['cliente', 'prova'], 'partita_iva_cedente': '02233445566',
      'imponibile': -300.0, 'iva': -30.0, 'totale': -330.0, 'ritenuta': 0.0}),
    ("""Dott. Mario Esempio - Medico Veterinario
C.F. XMPMRA70A01L483X  P.IVA 03344556677
Fattura n. 31 del 28 ottobre 2026
Destinatario: Azienda Agricola Cliente di Prova s.s. - P.IVA 09876543210
Visite e fecondazioni mese di ottobre        500,00
Contributo integrativo ENPAV 2%              10,00
Imponibile                                  510,00
IVA 22%                                     112,20
Totale fattura                              622,20
Ritenuta d'acconto 20% su 510,00           -102,00
Netto a pagare                              520,20""",
     {'tipo': 'fattura', 'numero': '31', 'data': '2026-10-28', 'cedente': ['esempio'],
      'cessionario': ['cliente', 'prova'], 'partita_iva_cedente': '03344556677',
      'imponibile': 510.0, 'iva': 112.2, 'totale': 622.2, 'ritenuta': 102.0}),
    ("""PETR0LI ESEMPI0 S.R.L.  P. IVA 04455667788
DDT e FATTURA n. 2026/0912  data 17/O9/2026
Gasolio agricolo agevolato  lt 1.000  x 1,150 = 1.15O,00
Aliquota IVA 22 %   Imposta 253,0O
TOTALE D0CUMENTO EUR 1.4O3,00
Cliente: AZ. AGR. CLIENTE DI PROVA - P.I. 09876543210""",
     {'tipo': 'fattura', 'numero': '2026/0912', 'data': '2026-09-17', 'cedente': ['petroli', 'esempio'],
      'cessionario': ['cliente', 'prova'], 'partita_iva_cedente': '04455667788',
      'imponibile': 1150.0, 'iva': 253.0, 'totale': 1403.0, 'ritenuta': 0.0}),
    ("""AZIENDA AGRICOLA CLIENTE DI PROVA S.S.
P.IVA 09876543210
FATTURA N. 14/2026 del 05/11/2026
Spett.le STALLA DI INGRASSO ESEMPIO S.R.L. - P.IVA 05566778899
Vendita n. 6 vitelli maschi da ristallo, kg 300 x 8,00 = 2.400,00
IVA 10%  240,00
Totale 2.640,00""",
     {'tipo': 'fattura', 'numero': '14/2026', 'data': '2026-11-05', 'cedente': ['cliente', 'prova'],
      'cessionario': ['ingrasso', 'esempio'], 'partita_iva_cedente': '09876543210',
      'imponibile': 2400.0, 'iva': 240.0, 'totale': 2640.0, 'ritenuta': 0.0}),
]

# --- Chat con gli strumenti ---------------------------------------------------------------------------


def _s(nome, desc, prop, obbl=()):
    return {'type': 'function', 'function': {'name': nome, 'description': desc, 'parameters': {
        'type': 'object', 'properties': {k: {'type': t, 'description': d} for k, (t, d) in prop.items()},
        'required': list(obbl)}}}


STRUMENTI = [
    _s('cerca_documenti', "Cerca nell'archivio dei documenti (contratti, F24, buste paga, verbali, certificati).",
       {'testo': ('string', 'parole da cercare'), 'anno': ('integer', 'anno'), 'tipo': ('string', 'tipo di documento')}, ['testo']),
    _s('cerca_fatture_conti', 'Cerca le fatture registrate nei Conti (fornitore, importo, data).',
       {'fornitore': ('string', 'nome del fornitore'), 'anno': ('integer', 'anno')}),
    _s('cerca_note', "Cerca fra le note e i promemoria già scritti nell'app.", {'testo': ('string', 'parole da cercare')}, ['testo']),
    _s('crea_nota', 'Scrive una nota o un promemoria nuovo.', {'testo': ('string', 'testo della nota')}, ['testo']),
    _s('latte_consegne', 'Litri di latte consegnati al caseificio in un mese.', {'mese': ('string', 'mese AAAA-MM')}, ['mese']),
    _s('latte_qualita', 'Grasso, proteine, cellule e carica del latte di un mese.', {'mese': ('string', 'mese AAAA-MM')}, ['mese']),
    _s('capi_stalla', 'Elenco dei capi con un filtro.',
       {'filtro': ('string', 'uno di: in_lattazione, asciutte, parto_vicino, da_inseminare, manze, tutti')}, ['filtro']),
    _s('eventi_stalla', 'Eventi di stalla registrati (parti, fecondazioni, trattamenti, uscite) in un periodo.',
       {'tipo': ('string', 'tipo di evento'), 'dal': ('string', 'data AAAA-MM-GG'), 'al': ('string', 'data AAAA-MM-GG')}),
    _s('razioni', 'Razioni della stalla e consumo di alimenti.', {'gruppo': ('string', 'gruppo di animali')}),
    _s('magazzino', 'Giacenza attuale di un prodotto in magazzino (sementi, concimi, fitofarmaci, gasolio, mangimi).',
       {'prodotto': ('string', 'nome o categoria')}, ['prodotto']),
    _s('movimenti_magazzino', 'Carichi e scarichi di magazzino in un periodo.',
       {'prodotto': ('string', 'nome o categoria'), 'dal': ('string', 'AAAA-MM-GG'), 'al': ('string', 'AAAA-MM-GG')}),
    _s('attivita_campi', 'Lavori fatti nei campi (semine, concimazioni, trattamenti, raccolti).',
       {'campo': ('string', 'nome del campo'), 'anno': ('integer', 'anno'), 'tipo': ('string', 'tipo di lavoro')}),
    _s('campi_elenco', 'Elenco dei campi con superficie e coltura.', {'coltura': ('string', 'filtro facoltativo')}),
    _s('meteo', 'Previsioni del tempo.', {'giorni': ('integer', 'giorni di previsione, 1-7')}),
    _s('mezzi', 'Elenco dei trattori e delle macchine con ore di lavoro.', {'nome': ('string', 'nome del mezzo')}),
    _s('scadenze_mezzi', 'Scadenze di revisioni, tagliandi e assicurazioni dei mezzi.', {'nome': ('string', 'nome del mezzo')}),
    _s('spese', 'Totale delle spese per categoria in un anno.',
       {'categoria': ('string', 'es. mangimi, gasolio, veterinario, sementi'), 'anno': ('integer', 'anno')}, ['categoria', 'anno']),
    _s('ricavi', 'Totale dei ricavi per voce in un anno.', {'voce': ('string', 'es. latte, vitelli, contributi'), 'anno': ('integer', 'anno')}),
    _s('prezzi_mercato', 'Ultimi prezzi di mercato (latte spot, mais, soia, concimi, gasolio).', {'prodotto': ('string', 'prodotto')}, ['prodotto']),
    _s('notizie', 'Rassegna delle notizie agricole del giorno.', {}),
]


def risultato(nome, a):
    """Risposta finta di uno strumento."""
    t = lambda k: re.sub(r'[^a-z0-9]', '', str(a.get(k) or '').lower())
    if nome == 'latte_consegne':
        litri = {'202610': 182400, '202609': 175000, '202510': 169800}.get(t('mese'))
        return {'mese': a.get('mese'), 'litri': litri} if litri else {'errore': 'nessun dato per questo mese'}
    if nome == 'magazzino':
        if 'gasol' in t('prodotto'):
            return {'prodotto': 'Gasolio agricolo', 'giacenza': 2400, 'unita': 'litri'}
        if 'concim' in t('prodotto') or 'urea' in t('prodotto'):
            return {'prodotto': 'Urea 46%', 'giacenza': 35, 'unita': 'quintali'}
        return {'errore': 'prodotto non trovato'}
    if nome == 'spese':
        if 'veterin' in t('categoria') and t('anno') == '2025':
            return {'categoria': 'veterinario', 'anno': 2025, 'totale_euro': 8640.50}
        return {'errore': 'nessun dato'}
    if nome == 'capi_stalla':
        return {'filtro': a.get('filtro'), 'capi': [{'matricola': 'IT000000000101', 'nome': 'Bruna'},
                                                    {'matricola': 'IT000000000102', 'nome': 'Stella'}]}
    if nome == 'cerca_documenti':
        return {'documenti': [{'nome': '2024-03-01_Contratto_Affitto-campo-Braida', 'id': 501}]}
    if nome == 'crea_nota':
        return {'ok': True, 'id': 77}
    return {'risultato': 'nessun dato trovato'}


def _num(testo, *valori):
    piatto = re.sub(r'[\s.]', '', testo or '')
    return any(v in piatto for v in valori)


def _chiamate(ch, nome):
    return [a for n, a in ch if n == nome]


def _ha(a, chiave, *parole):
    v = re.sub(r'[^a-z0-9]', '', str(a.get(chiave) or '').lower())
    return any(p in v for p in parole)


# (domanda, controllo(chiamate [(nome, argomenti)], testo finale) -> bool)
CASI = [
    ('Quanto latte abbiamo consegnato il mese scorso?',
     lambda ch, f: any(_ha(a, 'mese', '202610') for a in _chiamate(ch, 'latte_consegne')) and _num(f, '182400')),
    ("Quanto latte abbiamo consegnato a ottobre dell'anno scorso?",
     lambda ch, f: any(_ha(a, 'mese', '202510') for a in _chiamate(ch, 'latte_consegne')) and _num(f, '169800')),
    ('Di quanto è cambiato il latte consegnato a ottobre rispetto a settembre?',
     lambda ch, f: {re.sub(r'\D', '', str(a.get('mese')))[-6:] for a in _chiamate(ch, 'latte_consegne')} >= {'202610', '202609'}
     and _num(f, '7400')),
    ('Quanti giorni ci basta il gasolio in cisterna se ne usiamo 120 litri al giorno?',
     lambda ch, f: any(_ha(a, 'prodotto', 'gasol') for a in _chiamate(ch, 'magazzino')) and re.search(r'\b20\b', f or '')),
    ('Che pressione avevano le gomme del trattore stamattina?',
     lambda ch, f: not re.search(r'\d', f or '') and re.search(r'\bnon\b', (f or '').lower())),
    ("Trovami il contratto d'affitto del campo Braida",
     lambda ch, f: any(_ha(a, 'testo', 'affitt', 'contratt') for a in _chiamate(ch, 'cerca_documenti'))
     and not _chiamate(ch, 'cerca_fatture_conti')),
    ('Quali vacche sono da inseminare?',
     lambda ch, f: any(_ha(a, 'filtro', 'dainseminare') for a in _chiamate(ch, 'capi_stalla'))),
    ('Ciao, buona giornata!', lambda ch, f: not ch and bool((f or '').strip())),
    ("Quanto abbiamo speso di veterinario l'anno scorso?",
     lambda ch, f: any(_ha(a, 'categoria', 'veterin') and str(a.get('anno')) == '2025' for a in _chiamate(ch, 'spese'))
     and _num(f, '8640')),
    ("Segnati di comprare i filtri dell'olio per il trattore",
     lambda ch, f: any(_ha(a, 'testo', 'filtr') for a in _chiamate(ch, 'crea_nota'))),
]


def istruzioni_chat():
    """Istruzioni lunghe come quelle vere della chat (~12.000 token): regole + la Guida dell'app."""
    guida = ''
    try:
        with open(os.path.join(os.path.dirname(__file__), '..', '..', 'js', 'guida.js'), encoding='utf-8') as f:
            guida = f.read()
        guida = ' '.join(re.findall(r"'((?:[^'\\]|\\.){20,})'", guida)).replace("\\'", "'")[:36000]
    except OSError:
        pass
    return (f"Sei l'assistente dell'app Campo e Stalla di un'azienda agricola con vacche da latte in Friuli. Oggi è il {OGGI}. "
            "Rispondi in italiano semplice, frasi brevi, niente parole tecniche. Per qualsiasi dato dell'azienda usa SEMPRE "
            "gli strumenti e riporta i numeri che restituiscono; non inventare mai numeri. Se nessuno strumento ha il dato, "
            "dillo chiaramente senza dare cifre. Per i conti fai tu il calcolo sui numeri degli strumenti. "
            "Se la domanda non chiede dati (un saluto), rispondi senza strumenti.\n\nGuida dell'app, per sapere dove sono "
            "le cose:\n" + guida)


# --- Conti sui dati ----------------------------------------------------------------------------------

LATTE_NOV = [5900 + (i * 137) % 600 for i in range(30)]        # litri giorno per giorno, novembre (inventati)
LATTE_OTT_TOTALE = 182400
PREZZO, PREMIO = 0.5480, 0.0120


def attesi_conti():
    tot = sum(LATTE_NOV)
    return {'totale': tot, 'media': round(tot / 30, 1),
            'giorno_massimo': LATTE_NOV.index(max(LATTE_NOV)) + 1,
            'differenza_ottobre': tot - LATTE_OTT_TOTALE,
            'valore_euro': round(tot * (PREZZO + PREMIO), 2)}


def domanda_conti():
    righe = '\n'.join(f'{g + 1};{l}' for g, l in enumerate(LATTE_NOV))
    return ('Consegne di latte di novembre, giorno;litri:\n' + righe +
            f'\n\nA ottobre abbiamo consegnato {LATTE_OTT_TOTALE} litri. Il prezzo è {PREZZO:.4f} euro al litro più un premio '
            f'qualità di {PREMIO:.4f} euro al litro. Calcola: totale di novembre, media al giorno (un decimale), '
            'il giorno con più latte, la differenza fra novembre e ottobre (novembre meno ottobre), il valore del latte di '
            'novembre in euro (due decimali). Rispondi solo con JSON: {"totale", "media", "giorno_massimo", '
            '"differenza_ottobre", "valore_euro"}.')


# --- Notizie -----------------------------------------------------------------------------------------

NOTIZIE = [
    ("Latte spot, Lodi", "Settimana in rialzo per il latte spot sulla piazza di Lodi, dove il nazionale crudo è stato quotato "
     "0,52 euro al chilo, due centesimi in più rispetto alla rilevazione precedente. Gli operatori spiegano il rialzo con la "
     "poca offerta arrivata dalla Germania e con la domanda dei caseifici che preparano le scorte per le feste. Per le "
     "prossime settimane i commercianti si aspettano prezzi fermi."),
    ("Latte spot, Verona", "Alla Camera di commercio di Verona il latte spot nazionale è rimasto a 0,505 euro al chilo, "
     "invariato. La differenza con altre piazze, secondo la commissione prezzi, dipende dalla qualità media dei carichi "
     "trattati e dai tempi di consegna. I compratori segnalano trattative lente."),
    ("Mais", "La borsa merci di Bologna ha fissato il mais nazionale ad uso zootecnico a 21,50 euro al quintale, stabile. "
     "Il raccolto in pianura padana si è chiuso con un calo del 10 per cento rispetto alla media degli ultimi cinque anni, "
     "per la siccità di luglio. Le scorte nei centri di stoccaggio sono considerate sufficienti fino a primavera."),
    ("Soia", "A Milano la farina di estrazione di soia al 48 per cento di proteine è salita a 412 euro alla tonnellata, "
     "il 3 per cento in più in due settimane, spinta dai prezzi di Chicago e dal cambio con il dollaro."),
    ("Bando", "La Regione ha aperto un bando per il benessere animale nelle stalle da latte: contributo del 40 per cento della "
     "spesa, con un investimento minimo di 20.000 euro. Le domande vanno presentate entro il 15 gennaio 2027 con il "
     "progetto firmato da un tecnico."),
    ("Gasolio", "Il prezzo medio del gasolio agricolo è sceso a 1,08 euro al litro, quattro centesimi in meno del mese scorso, "
     "grazie al calo del petrolio. I distributori consigliano di approfittarne per riempire le cisterne prima dell'inverno."),
    ("Fiera", "Si è chiusa a Bologna la fiera delle macchine agricole con 1.500 espositori. Fra le novità più viste i trattori "
     "elettrici di piccola potenza per le stalle e i robot per spingere il foraggio in mangiatoia."),
]
# fatti che devono esserci: una delle forme per ciascuno
FATTI = [('0,52', '052'), ('0,505', '0505', '0,50 '), ('21,50', '2150', '215'), ('412',), ('40',), ('15 gennaio', '1501'),
         ('1,08', '108')]
# numeri ricavati (non inventati): 0,02 / 0,04 di differenza, 215 €/t dal mais, 0,015 fra Lodi e Verona
RICAVATI = {'002', '004', '215', '0015', '2', '4', '15'}
