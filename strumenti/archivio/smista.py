"""Proposte di cartella e nome per i file appena arrivati (Download, Desktop\\BONIFICI) e spostamento solo su richiesta.

Le proposte si imparano dai file già sistemati nell'archivio principale: i 10 documenti con le parole più simili votano la
cartella; fornitore, cliente e beneficiario prendono il nome già usato nell'archivio. Qui solo codice: nomi e percorsi veri
stanno nel catalogo (ARCHIVIO_DATI), mai nel repository.

  python archivio.py smista      calcola le proposte (lo fa anche "aggiorna" alla fine) e le scrive in smista-proposte.json
  sposta() e annulla()           li chiama il ponte quando Marco preme il pulsante nell'app: qui non si sposta niente da soli

Regole: mai sovrascrivere, mai eliminare un file, il contenuto si ricontrolla (SHA-256) prima di spostarlo, ogni
spostamento resta in smistamenti.jsonl con "da" e "a" e si può annullare.
"""
import collections
import datetime as dt
import json
import math
import os
import re
import threading
import time
import uuid
import zlib

import archivio as A
import classifica as C
import impara as I
import moduli as D
import nomi as N

DIM = 65536
VICINI = 10
ACCORDO, SOMIGLIANZA = .99, .4            # soglie tarate sul 2025 e provate sul 2026 (29/12/2026)
TITOLO = 4                                # quanto conta in più un documento con lo stesso titolo
ANNO = '<ANNO>'
RICEVUTE = '03 FATTURE/<ANNO>/RICEVUTE'
EMESSE = {'03 FATTURE/<ANNO>/EMESSE': '06', '03 FATTURE/<ANNO>/EMESSE/AUTOFATTURE': '03',
          '03 FATTURE/<ANNO>/EMESSE/CONTO TERZI': '10'}
PARMALAT = '03 FATTURE/<ANNO>/EMESSE/PARMALAT'
BONIFICI = '04 BANCHE E PAGAMENTI/BONIFICI FORNITORI/<ANNO>'
STIPENDI = '04 BANCHE E PAGAMENTI/STIPENDI/<ANNO>'
RIBA = '04 BANCHE E PAGAMENTI/RIBA/<ANNO>'
VISURE = '10 TERRENI E FABBRICATI/VISURE E MAPPE'
PAGHE = '05 PERSONALE/BUSTE PAGA/<ANNO>/'
CEDOLINI, BILANCINI, ADDEBITI = PAGHE + 'CEDOLINI', PAGHE + 'BILANCINI', PAGHE + 'AVVISI DI ADDEBITO'
DIGITALI = {VISURE, CEDOLINI, BILANCINI, ADDEBITI}        # sicuri solo se il PDF è quello originale, non una scansione
SERIE = {RICEVUTE, PARMALAT, BONIFICI, STIPENDI, RIBA, VISURE, CEDOLINI, BILANCINI, ADDEBITI, *EMESSE}
TIPI_TD = {'02': 'Fattura di acconto', '04': 'Nota di credito', '05': 'Nota di addebito', '06': 'Parcella'}
FORMA = re.compile(r"[\s,]+(?:s\.?\s?r\.?\s?l\.?\s?s?|s\.?\s?p\.?\s?a|s\.?\s?n\.?\s?c|s\.?\s?a\.?\s?s|s\.\s?s|soc\.?\s?coop"
                   r"|societa.*|unipersonale)\.?(?=[\s,]|$).*", re.I)
VIETATI = re.compile(r'[\\/:*?"<>|\x00-\x1f]')
RISERVATI = re.compile(r'^(con|prn|aux|nul|com\d|lpt\d)(\.|$)', re.I)
_LOCK = threading.Lock()


class Rifiuto(Exception):
    """Lo spostamento non si fa: testo per Marco."""


def _proposte_f():
    return os.path.join(A.DATI, 'smista-proposte.json')


def _diario_f():
    return os.path.join(A.DATI, 'smistamenti.jsonl')


def _saltati_f():
    return os.path.join(A.DATI, 'smista-saltati.json')


def _tipi_f():
    return os.path.join(A.DATI, 'scansioni-tipi.json')


def _leggi(f, vuoto):
    try:
        with open(f, encoding='utf-8') as h:
            return json.load(h)
    except (OSError, ValueError):
        return vuoto


def _np():
    import ocr_modelli
    ocr_modelli.librerie_utente()
    import numpy
    return numpy


# ---------------------------------------------------------------- somiglianza

def _norm(t):
    return re.sub(r'\s+', ' ', (t or '').lower())


def pezzi(testo, nome='', rel=''):
    t = _norm(testo)[:6000]
    w = re.findall(r'[a-zà-ÿ]{3,}|\d{11}|it\d{2}[a-z0-9]{23}', t)
    f = collections.Counter(w)
    f.update(a + '_' + b for a, b in zip(w[:250], w[1:251]))
    f.update('T:' + x for x in re.findall(r'[a-zà-ÿ]{3,}', t[:500]))
    if nome:
        f.update({'N:' + x: 3 for x in re.findall(r'[a-zà-ÿ]{3,}', _norm(os.path.splitext(nome)[0]))})
    if rel:                                      # un documento dell'archivio: le parole di cartella e nome scelti da Marco
        f.update({x: 3 for x in re.findall(r'[a-zà-ÿ]{3,}', _norm(os.path.splitext(rel)[0]))})
    v = collections.defaultdict(float)
    for k, n in f.items():
        v[zlib.crc32(k.encode()) % DIM] += 1 + math.log(n)
    return v


def classe(rel):
    """'03 FATTURE/2026/RICEVUTE/x.pdf' -> '03 FATTURE/<ANNO>/RICEVUTE'"""
    return '/'.join(ANNO if re.fullmatch(r'20\d\d', x) else x for x in rel.replace('\\', '/').split('/')[:-1])


TIPI = ('fattura', 'ddt', 'bonifico', 'stalla', 'personale', 'altro')      # i pulsanti dopo lo scatto


def tipi_di(cl, tipo):
    """A quali pulsanti della scansione appartiene un documento già in archivio: lo dicono la cartella e il tipo scritto nel nome.
    Può stare in due (un bonifico di stipendio); vuoto per tutti gli altri e per le carte private dei soci."""
    cl, tipo = cl.upper(), (tipo or '').lower()
    if re.match(r'\d\d [^/]*PRIVAT', cl):
        return set()
    if re.search(r'\bDDT\b|TRASPORTO', cl) or re.match(r'ddt\b|documento di trasporto|bolla\b', tipo):
        return {'ddt'}
    out = set()
    if cl.startswith('05 ') or 'STIPENDI' in cl:
        out.add('personale')
    if re.search(r'BONIFIC|STIPENDI|\bRIBA\b', cl) or re.match(r'bonific|contabil|quietanza|ricevuta di (?:pagamento|bonifico)', tipo):
        out.add('bonifico')
    if out:
        return out
    if re.match(r'\d\d [^/]*(?:STALLA|ANIMALI|ALLEVAMENTO|BESTIAME)', cl):
        return {'stalla'}
    if cl.startswith('03 FATTURE') or re.search(r'FATTUR|PARCELL|BOLLETT', cl) or re.match(r'fattur|nota di (?:credito|addebito)|parcella|proforma|bolletta', tipo):
        return {'fattura'}
    return set()


def _sq(s):
    return re.sub(r'[^A-Z0-9]', '', (s or '').upper())


# ---------------------------------------------------------------- lettura dei moduli

def leggi_acquisto(t):
    """Fattura elettronica completa: chi la fa, chi la riceve, numero, data. None se manca qualcosa."""
    f = re.search(r'Cedente/prestatore[\s\S]{0,200}?IVA:\s*([A-Z]{2}\w+)([\s\S]{0,200})', t)
    c = re.search(r'Cessionario/committente[\s\S]{0,300}?(?:IVA|fiscale):\s*(?:IT)?(\w+)', t)
    m = re.search(r'TD(\d\d)\s*\(.*?\)\s+(.{1,60}?)\s+(\d\d)-(\d\d)-(\d{4})', t, re.S)
    if not (f and c and m):
        return None
    cf = re.search(r'Codice fiscale:\s*(\w+)', f[2])
    den = re.search(r'(?:Denominazione|Cognome nome):\s*(.+?)(?=\s+(?:Regime|Indirizzo)|\n|$)', f[2])
    # la partita IVA di un gruppo vale per più società: insieme va il codice fiscale
    return {'chi': f[1] + '/' + (cf[1] if cf else ''), 'nome': den[1].strip() if den else '', 'cliente': c[1],
            'td': m[1], 'numero': numero_pulito(m[2]), 'data': f'{m[5]}-{m[4]}-{m[3]}'}


def numero_pulito(n):
    n = re.sub(r'\s*-\s*', '-', VIETATI.sub('-', re.sub(r'\s+', ' ', n).strip())).replace(' ', '-').strip('-.')
    n = re.sub(r'^(\d{4})-FA-0*(\d+)$', r'\1-\2-FA', n)
    n = re.sub(r'^SI-(?=\d+$)', '', n)
    return re.sub(r'^0+(?=\d)', '', n)


def leggi_vendita(t):
    m = re.search(r'\b(\w{11,16})\s+(\d{1,4})/(\w{1,12})\s+(\d\d)/(\d\d)/(20\d\d)\s+\d+\b', t)
    return m and {'chi': m[1], 'numero': m[2], 'serie': m[3], 'data': f'{m[6]}-{m[5]}-{m[4]}',
                  'tipo': 'Nota di credito' if re.search(r'NOTA (?:DI )?(?:CREDITO|ACCREDITO)', t[:2500], re.I)
                  else 'Fattura di acconto' if 'FATTURA DI ACCONTO' in t[:2500] else ''}


def leggi_latte(t):
    m = re.search(r'Fattura n\. ?\d+/(\d\d) del (\d\d)/(\d\d)/(20\d\d)\s+Periodo: \d\d/(\d\d)/\d\d', t)
    return m and {'numero': str(int(m[1])), 'data': f'{m[4]}-{m[3]}-{m[2]}', 'mese': int(m[5])}


def leggi_bonifico(t):
    b = re.search(r'\bBeneficiario ([^\n]+)', t)
    i = re.search(r'IBAN beneficiario (\S+)', t)
    d = re.search(r'Data esecuzione (\d\d)/(\d\d)/(20\d\d)', t)
    c = re.search(r'\nCausale (?!bancaria)([\s\S]+?)\n(?:Transaction|\d\d/\d\d/)', t)
    if not (b and d and re.search(r'Bonifici 1\b', t)):
        return None
    return {'nome': b[1].strip(), 'iban': i[1] if i else '', 'data': f'{d[3]}-{d[2]}-{d[1]}',
            'causale': re.sub(r'\s+', ' ', c[1]).strip() if c else ''}


UNO = r'(?:nr?\.?)? ?((?:FPR )?[\w./-]*\d[\w/-]*(?: [A-Z](?= del))?)(?: del \d\d[/.]\d\d[/.](?:\d{4}|\d\d))?'
CAUSALE = re.compile(r'(?:saldo |pagamento |riferimento )?(?:n\. (?=avviso))?(autofattura|not[ae] di addebito'
                     r'|avviso di parcella|avviso|parcella|preventivo|ddt|fattura proforma|fattur[ae]) ?(.*\d.*)', re.I)
PIU = {'Fattura': 'Fatture', 'Nota di addebito': 'Note di addebito', 'Autofattura': 'Autofatture', 'Avviso': 'Avvisi',
       'Avviso di parcella': 'Avvisi di parcella', 'Parcella': 'Parcelle', 'Preventivo': 'Preventivi'}


def dettaglio_causale(caus):
    """'Saldo fattura n.12/A del 31/12/2024, n.13/A del 31/12/2024' -> 'Fatture 12-A, 13-A'. None se c'è altro nella causale."""
    x = CAUSALE.fullmatch(caus)
    if not x:
        return None
    x = [x[0], re.sub(r'(?i)^note ', 'nota ', re.sub(r'(?i)^fatture', 'fattura', x[1])), x[2]]
    tipo = 'DDT' if x[1].upper() == 'DDT' else 'Proforma' if 'proforma' in x[1].lower() else x[1].capitalize()
    pezzi_ = re.split(r', ?| e ', x[2].strip(' ,.'))
    num = [re.fullmatch(UNO, re.sub(r'(?<=\b\d)\.(?=\d{3}/[A-Z])', '', p.strip())) for p in pezzi_]       # 1.019/G -> 1019/G
    if not all(num):
        return None
    return (PIU.get(tipo, tipo) if len(num) > 1 else tipo) + ' ' + ', '.join(re.sub(r'[ /]', '-', n[1]) for n in num)


def leggi_effetti(t):
    n = re.search(r'Pagamento effetti (\d+) [\d.]+,\d\d', t)
    d = re.search(r'\n(\d\d)/(\d\d)/(20\d\d) - \d\d:\d\d:\d\d', t)
    corpo = re.search(r'IMPORTO TIPOLOGIA\s+([\s\S]+)', t[n.end():] if n else '')
    if not (n and d and corpo):
        return None
    voci = re.split(r'€ Pagamento effetti', corpo[1])[:-1]
    return {'voci': voci, 'n': int(n[1]), 'data': f'{d[3]}-{d[2]}-{d[1]}'}


# ---------------------------------------------------------------- quello che si impara dall'archivio

class Modello:
    def __init__(self, righe, nostri=()):
        """righe: [(percorso relativo all'archivio, testo)]; nostri: i nomi dell'azienda, che non sono mai l'altra parte"""
        np = self.np = _np()
        self.rel = [r for r, _ in righe]
        cl = [classe(r) for r in self.rel]
        self.classi = sorted(set(cl))
        ix = {c: i for i, c in enumerate(self.classi)}
        self.y = np.array([ix[c] for c in cl], np.int32)
        vet = [pezzi(t, rel=r) for r, t in righe]
        self.riga = np.repeat(np.arange(len(vet)), [len(v) for v in vet])
        self.col = np.fromiter((k for v in vet for k in v), np.int32, len(self.riga))
        val = np.fromiter((x for v in vet for x in v.values()), np.float32, len(self.riga))
        self.idf = (np.log((1 + len(vet)) / (1 + np.bincount(self.col, minlength=DIM))) + 1).astype(np.float32)
        val = val * self.idf[self.col]
        norma = np.sqrt(np.bincount(self.riga, val * val, len(vet))) + 1e-9
        self.val = val / norma[self.riga]
        testi = [t or '' for _, t in righe]
        self._nomi(zip(self.rel, cl, testi))
        self.impara = I.Impara(self.rel, testi, nostri)
        self.tipi = [p['tipo'] for p in self.impara.p]
        tt = [tipi_di(c, x) for c, x in zip(cl, self.tipi)]
        self.pulsante = {k: np.array([k in x for x in tt], bool) for k in set().union(*tt)}      # {pulsante: quali documenti}
        n = collections.Counter(x for x in self.tipi if x)
        self.titoli = sorted((x for x, k in n.items() if k >= 3 and len(x) >= 3 and x not in self.impara.chi and not re.match('Bonific|Contabil', x)), key=len, reverse=True)
        # cartelle con l'anno: o l'anno è quello del documento (fatture), o è quello della pratica e dentro ci stanno date diverse
        pari = collections.defaultdict(list)
        for r, c, p in zip(self.rel, cl, self.impara.p):
            a = re.search(r'(?:^|[\\/])(20\d\d)[\\/]', r)
            if ANNO in c and a and p['data']:
                pari[c].append(p['data'][:4] == a[1])
        self.pratica = {c for c, v in pari.items() if len(v) >= 3 and sum(v) < .7 * len(v)}

    def titolo(self, testo):
        """Il tipo di documento scritto in testa al foglio, fra quelli già usati nell'archivio"""
        t = re.sub(r'(?i)documento di trasporto|\bd\. ?d\. ?t\b\.?', 'DDT', testo[:700])
        t = ' ' + re.sub(r'\W+', ' ', t.lower()) + ' '
        return next((x for x in self.titoli if ' ' + re.sub(r'\W+', ' ', x.lower()).strip() + ' ' in t), None)

    def con_anno(self, c, anno, vicini):
        """Mette l'anno nella cartella: quello del documento, o quello della pratica dei documenti più simili"""
        if ANNO not in c:
            return c
        if c in self.pratica:
            v = collections.Counter()
            for j, s in vicini:
                r = self.rel[j].replace('\\', '/').rpartition('/')[0]
                if classe(r + '/x') == c:
                    v[r] += s ** 4
            if v:
                return v.most_common(1)[0][0]
        return c.replace(ANNO, str(anno)) if anno else None

    def _nomi(self, righe):
        cont = collections.defaultdict(collections.Counter)
        noi = collections.Counter()
        for rel, c, t in righe:
            base = os.path.splitext(re.split(r'[\\/]', rel)[-1])[0]
            if c == RICEVUTE:
                f = leggi_acquisto(t)
                m = re.match(r'\d{4}-\d\d-\d\d - (.+?) - ', base)
                if f and m:
                    noi[f['cliente']] += 1
                    cont['fornitori', f['chi']][m[1]] += 1
                    cont['ditte', _sq(FORMA.sub('', f['nome']))][m[1]] += 1
            elif c in EMESSE:
                f = leggi_vendita(t)
                m = re.match(r'\S+ - \w+ \d\d - (.+?)(?: - |$)', base)
                if f and m:
                    cont['clienti', f['chi']][m[1]] += 1
            elif c in (BONIFICI, STIPENDI):
                f = leggi_bonifico(t)
                if f and ' - ' in base:
                    chi = base.split(' - ')[0]
                    cont['iban', c + f['iban'] + _sq(f['nome'])][chi] += 1
                    if c == BONIFICI:
                        cont['ditte', _sq(FORMA.sub('', f['nome']))][chi] += 1
        self.noi = noi.most_common(1)[0][0] if noi else None
        self.nomi, self.incerti = {}, set()
        for (che, k), v in cont.items():
            nome, n = v.most_common(1)[0]
            if k:
                self.nomi.setdefault(che, {})[k] = nome
                if n / sum(v.values()) < .9:             # usato in modi diversi: si propone, ma non è sicuro
                    self.incerti.add((che, k))

    def nome(self, che, k):
        return self.nomi.get(che, {}).get(k)

    def vota(self, testo, nome='', scelto=''):
        """-> (classe, accordo, somiglianza, altre classi, documenti più simili [(indice, somiglianza)])
        scelto: il tipo toccato da Marco alla scansione; allora votano solo i documenti di quel tipo"""
        np = self.np
        q = np.zeros(DIM, np.float32)
        for k, v in pezzi(testo, nome).items():
            q[k] = v
        q *= self.idf
        n = float(np.sqrt((q * q).sum()))
        if not n or not len(self.y):
            return None, 0.0, 0.0, [], []
        s = np.bincount(self.riga, self.val * (q / n)[self.col], len(self.y))
        classi = self.classi
        if scelto:
            mie = self.pulsante[scelto]
            s = np.where(mie, s, 0)
            classi = [self.classi[i] for i in sorted(set(self.y[mie].tolist()))]
        t = np.argsort(-s)[:200]
        forza = np.maximum(s[t], 0) ** 4
        voti = np.bincount(self.y[t[:VICINI]], forza[:VICINI], len(self.classi))
        if voti.sum() <= 0:
            return None, 0.0, 0.0, [], []
        p = int(voti.argmax())
        certa = self.classi[p] in SERIE and voti[p] >= ACCORDO * voti.sum()
        tit = None if certa and nome_serie(self, self.classi[p], testo) else self.titolo(testo)
        if tit:                                  # in testa c'è scritto che cos'è: contano di più i documenti dello stesso tipo
            forza = forza * np.array([TITOLO if self.tipi[j] == tit else 1 for j in t])
            o = np.argsort(-forza)
            t, forza = t[o], forza[o]
            voti = np.bincount(self.y[t[:VICINI]], forza[:VICINI], len(self.classi))
            p = int(voti.argmax())
        # le altre cartelle: prima quelle dei 25 più simili, poi le successive fino a tre
        larghi = np.bincount(self.y[t[:25]], forza[:25], len(self.classi)) + 1e-6 * np.bincount(self.y[t], forza, len(self.classi))
        altre = [self.classi[int(i)] for i in np.argsort(-larghi)[:4] if larghi[i] > 0 and i != p][:3]
        vicino = float(max(s[j] for j in t[:VICINI] if self.y[j] == p))
        cl = self.classi[p]
        if cl not in SERIE:                      # cartella di un'altra persona: si passa a quella di chi è scritto nel documento
            tutti = np.bincount(self.y[t], forza, len(self.classi))
            giusta = self.impara.cartella(cl, testo, classi, {self.classi[i]: float(tutti[i]) for i in np.nonzero(tutti)[0]})
            if giusta != cl:
                altre = [cl] + [x for x in altre if x != giusta][:2]
                cl = giusta
        stessi = [int(j) for j in t if self.classi[self.y[j]] == cl and s[j] > 0][:12]
        vicini = sorted({*stessi, *(int(j) for j in t[:12] if s[j] > 0)}, key=lambda j: -s[j])
        return cl, min(float(voti[p] / voti.sum()), .98 if tit else 1), vicino, altre, [(j, float(s[j]) * (1 if self.classi[self.y[j]] == cl else .7)) for j in vicini]


# ---------------------------------------------------------------- nomi

def _bello(s):
    s = FORMA.sub('', s or '').strip(' ,-.') or (s or '')
    return re.sub(r'[^\W\d_]+', lambda m: m[0].capitalize(), s) if s.isupper() else s


def _davanti(d, n):
    return f'{n} - {C.MESI_NOME[int(d[5:7]) - 1]} {d[8:]}'


def nome_serie(m, cl, t):
    """-> (nome senza estensione, data, sicuro, motivo) per i tipi con un modulo sempre uguale; None se non si legge."""
    if cl == RICEVUTE:
        f = leggi_acquisto(t)
        if not f or f['cliente'] != m.noi or m.noi in f['chi']:
            return None
        noto = m.nome('fornitori', f['chi'])
        pezzi_ = [f['data'], noto or _bello(f['nome']), TIPI_TD.get(f['td']), 'n ' + f['numero']]
        ok = bool(noto) and ('fornitori', f['chi']) not in m.incerti
        return ' - '.join(x for x in pezzi_ if x), f['data'], ok, '' if ok else 'fornitore nuovo: controlla il nome'
    if cl in EMESSE:
        f = leggi_vendita(t)
        if not f:
            return None
        noto = m.nome('clienti', f['chi'])
        if not noto:
            return None
        n = f['numero'] + ('' if f['serie'].zfill(2) == EMESSE[cl] else '-' + f['serie'].lstrip('0'))
        coda = ' - Autofattura' if cl.endswith('AUTOFATTURE') else ' - ' + f['tipo'] if f['tipo'] else ''
        serie = f['serie'].zfill(2)
        if serie != EMESSE[cl] and serie in EMESSE.values():     # la serie di un'altra cartella
            return _davanti(f['data'], n) + ' - ' + noto + coda, f['data'], False, 'la serie del numero è di un\'altra cartella'
        return _davanti(f['data'], n) + ' - ' + noto + coda, f['data'], ('clienti', f['chi']) not in m.incerti, ''
    if cl == PARMALAT:
        f = leggi_latte(t)
        if not f:
            return None
        anno = int(f['data'][:4]) - (f['mese'] > int(f['data'][5:7]))
        return (f"{_davanti(f['data'], f['numero'])} - Parmalat - latte {C.MESI_NOME[f['mese'] - 1].lower()} {anno}",
                f['data'], True, '')
    if cl == VISURE:
        f = D.leggi_visura(t)
        return f and (' - '.join(x for x in ('Visura catastale', f['chi'], f['cosa'], 'n ' + f['numero'], f['data']) if x), f['data'], not f['piu'],
                      'nella visura ci sono più particelle: il nome ne dice una sola' if f['piu'] else '')
    if cl == BILANCINI:
        f = D.leggi_bilancino(t)
        return f and (' - '.join(x for x in ('Bilancino paghe', f['piu'], f['mese']) if x), f['mese'], True, '')
    if cl == CEDOLINI:
        f = D.leggi_cedolini(t)                  # di una persona sola: il nome lo si impara dall'archivio, e lo guarda Marco
        return ('Cedolini - ' + f['mese'], f['mese'], True, '') if f and f['persone'] > 1 else None
    if cl == ADDEBITI:
        f = D.leggi_addebito(t)
        return f and (f"Avviso di addebito - {f['giorno']} - {f['mese']}", f['mese'], True, '')
    if cl == RIBA:
        f = leggi_effetti(t)
        if not f:
            return None
        ditte = m.nomi.get('ditte', {})
        chi = []
        for voce in f['voci']:                  # le prime parole della voce, intere: dalla ditta più lunga alla più corta
            w = re.sub(r'\d+ \d{4}A\d+', ' ', voce).split()[:9]
            k = next((k for k in (_sq(''.join(w[:n])) for n in range(len(w), 0, -1)) if len(k) >= 3 and k in ditte), None)
            chi.append(ditte[k] if k and ('ditte', k) not in m.incerti else None)
        tutti = len(chi) == f['n'] and all(chi)
        noti = sorted({x for x in chi if x}, key=str.lower)
        return ((', '.join(noti) or 'Effetti') + ' - ' + f['data'], f['data'], tutti,
                '' if tutti else 'non ho riconosciuto tutte le ditte: controlla il nome')
    if cl in (BONIFICI, STIPENDI):
        f = leggi_bonifico(t)
        if not f:
            return None
        k = cl + f['iban'] + _sq(f['nome'])
        noto = m.nome('iban', k)
        chi, caus, sicuro = noto or _bello(f['nome']), f['causale'], bool(noto) and ('iban', k) not in m.incerti
        if cl == STIPENDI:
            x = re.fullmatch(r'(?:accredito |saldo )?stipendio (?:del )?(?:mese (?:di )?)?([a-z]+) (20\d\d)', caus.lower())
            if x and x[1] in C.MESI:
                det = f'Stipendio {x[1]} {x[2]}'
            else:
                det, sicuro = caus[:60], False
        else:
            x = dettaglio_causale(caus)
            det, sicuro = x or caus[:60], sicuro and bool(x)
        det = re.sub(r'(?i)(?:€ ?|euro )?\b\d[\d.]*,\d\d\b(?: ?€| ?euro)?|(?:€ ?|euro )\d[\d.]*|\b\d[\d.]* ?(?:€|euro\b)', '', det)     # mai l'importo
        det = re.sub(r'\s+', ' ', VIETATI.sub('-', det)).strip(' .-')
        return (' - '.join(p for p in (chi, det[:1].upper() + det[1:], f['data']) if p), f['data'], sicuro,
                '' if sicuro else 'controlla il nome')
    return None


def imparato(x, tipo):
    """Nome composto come quelli dell'archivio con quello che si è imparato. Se i documenti simili non bastano per il tipo vale
    quello delle regole ("tipo"); '' se non c'è nemmeno quello."""
    if x and x['forza'] >= .3:
        tipo = x['tipo']
    if not x or not tipo:
        return ''
    chi = x['chi'] if x['chi'] != tipo else None
    d = x['descr'] if x['descr'] not in (chi, tipo) else None
    return ' - '.join(p for p in (tipo.replace('-', ' '), chi, d, x['num'] and 'n ' + x['num'], x['data']) if p)


def proposta(m, r, persone=(), az=()):
    """r: dict con testo, nome_file, genere, metodo, pagine, modificato. Non legge e non tocca nessun file."""
    t, nome = r['testo'] or '', r['nome_file']
    est = os.path.splitext(nome)[1].lower()
    cl, acc, som, altre, vicini = m.vota(t, nome)
    certa = bool(cl) and cl in SERIE and acc >= ACCORDO and som >= SOMIGLIANZA
    scelto = r.get('tipo_scelto') or ''
    ristretto = scelto in m.pulsante
    if ristretto:                                 # il tipo scelto restringe le cartelle, ma da solo non rende mai sicura una proposta
        prima = cl
        cl, acc, som, altre, vicini = m.vota(t, nome, scelto)
        certa = certa and cl == prima
    letto = nome_serie(m, cl, t) if cl in SERIE else None
    if letto:
        base, data, sicuro, motivo = letto
        anno = int(data[:4])
        if len(base) > LUNGO:
            sicuro, motivo = False, 'il nome è troppo lungo ed è stato accorciato'
        if not certa:
            sicuro, motivo = False, 'non sono sicuro della cartella'
        elif cl in DIGITALI and (r.get('metodo') or '').startswith('ocr'):
            sicuro, motivo = False, 'è una scansione: controlla che nome e date siano letti giusti'
    else:
        c = C.classifica({'testo': t, 'esito': 'ok', 'genere': r['genere'], 'percorsi': [nome],
                          'modificato': r['modificato']}, lambda p: None, persone, list(az))
        c.update(classificato_da='regole', pagine=r.get('pagine'), metodo=r.get('metodo'), stato='proposto', percorso_scelto=nome)
        nostri = [n.replace(' ', '') for n in az]
        c.update(N.migliora(c, t, lambda s: any(n in (s or '').upper().replace(' ', '') for n in nostri), persone,
                            {w for n in az for w in re.split(r'\W+', n) if len(w) >= 4}))
        chi = c['persona'] if (c['area'] or '').startswith('05') and c['persona'] else c['controparte']
        base = N.componi(c['data_doc'], c['anno'], c['tipo'], chi, c['descrizione'], est) or os.path.splitext(nome)[0]
        x = m.impara.nome(t, vicini, cl, c['data_doc']) if len(t) >= 50 else {}
        anno = int((x.get('data') or c['data_doc'] or '0')[:4]) or c['anno']           # per la cartella basta l'anno più probabile
        vuota = bool(x.get('data')) and not x['data_certa'] and data_debole(t, x['data'], r.get('metodo'), nome)
        if vuota:
            x['data'] = None
        base = imparato(x, c['tipo']) or base
        data, sicuro = x.get('data') or (None if vuota else c['data_doc']), False
        v = nome_serie(m, VISURE, t)             # una visura si legge bene anche quando va in un'altra cartella (una pratica)
        if v:
            base, data = v[:2]
            vuota, anno = False, int(data[:4])
        motivo = 'non è fra i documenti che riconosco con certezza' if cl else 'non riesco a leggerne il contenuto'
        if certa:
            motivo = 'la cartella è chiara, ma il nome va controllato'
        if vuota:
            motivo += '; la data non si legge: scrivila tu'
    # anno non letto: la cartella si mostra lo stesso con l'anno di arrivo, e anno_letto dice all'app di farlo scegliere (non va mai da sola)
    ac = anno or (dt.datetime.fromtimestamp(r['modificato']).year if r['modificato'] else None)
    cart = m.con_anno(cl, ac, vicini) if cl else None
    messo = lambda k: not anno and bool(ac) and m.con_anno(k, None, vicini) is None        # l'anno in questa cartella è quello di arrivo
    anno_letto = not any(map(messo, ([cl] if cl else []) + altre))
    if cl and messo(cl):
        motivo += '; l\'anno non si legge: controlla quello della cartella'
    altre = [x for x in dict.fromkeys(m.con_anno(k, ac, vicini) for k in altre) if x and x != cart]
    return {'cartella': cart, 'altre': altre, 'tipo': scelto, 'anno_letto': anno_letto, 'nome': pulisci(base) + est,
            'data': data, 'sicuro': bool(sicuro and certa and anno), 'motivo': motivo, 'accordo': round(acc, 3)}


FORTE = re.compile(r"(?i)(?:data (?:del |di )?(?:documento|fattura|emissione|rilascio|stampa)|emess[oa] il|rilasciat[oa] il|\b[a-zà-ù']{4,},? l[iì]'?|(?-i:\b[A-Z][\w']{3,}),)\W*$")


def data_debole(t, data, metodo, nome=''):
    """Una data che le parole vicine imparate non confermano: meglio vuota che sbagliata. Contato su 800 documenti: con un "del" o
    "in data" davanti è giusta una volta su tre (è spesso quella di un altro documento citato); la prima data senza etichetta di
    una scansione è giusta 7 volte su 10, e si tiene."""
    if str(C.data_dal_nome(nome) or '')[:len(data)] == data:         # l'ha scritta chi ha dato il nome al file
        return False
    mie = [(i, e) for i, d, e in C.trova_date(t) if str(d)[:len(data)] == data]
    if any(FORTE.search(t[max(0, i - 40):i]) for i, _ in mie):       # "Data documento", "Emesso il", "Udine, lì"
        return False
    et = [e for _, e in mie]
    return not et or any(et) or not (metodo or '').startswith('ocr')


LUNGO = 120


def pulisci(base):
    return re.sub(r'\s+', ' ', VIETATI.sub('-', base)).strip(' .')[:LUNGO].strip(' .')


# ---------------------------------------------------------------- proposte per i file arrivati

def arrivi(cfg):
    """Cartelle dove arrivano i file: "arrivi" in config.json, altrimenti le sorgenti Downloads e Desktop\\BONIFICI."""
    if cfg.get('arrivi'):
        return [os.path.normpath(p) for p in cfg['arrivi']]
    out = []
    for s in cfg['sorgenti']:
        p = os.path.normpath(s['percorso'])
        n = os.path.basename(p).lower()
        if n in ('downloads', 'download'):
            out.append(p)
        elif n == 'desktop':
            out.append(os.path.join(p, 'BONIFICI'))
    return out


def principale(cfg):
    p = cfg.get('archivio_principale')
    if not p:
        raise Rifiuto("manca la cartella dell'archivio nelle impostazioni")
    return os.path.normpath(p)


def calcola():
    """Scrive smista-proposte.json: un file per contenuto, solo quelli arrivati che non sono già in archivio."""
    t0 = time.time()
    cfg = A.carica_config()
    princ = principale(cfg)
    db = A.apri_db()
    dentro = A.chiave(princ) + os.sep
    porte = {A.chiave(p) for p in arrivi(cfg)}
    arch, nuovi, gia, adesso = {}, {}, [], time.time()
    for r in db.execute('SELECT f.impronta, f.percorso, f.modificato, f.dimensione, c.stato, c.genere FROM file f JOIN contenuti c USING(impronta) '
                        'WHERE f.presente=1'):
        k = A.chiave(r['percorso'])
        if k.startswith(dentro):
            arch[r['impronta']] = os.path.relpath(r['percorso'], princ)
        elif os.path.dirname(k) in porte and r['stato'] != 'riservato' and r['genere'] in ('documento', 'immagine') \
                and _finito(r, adesso):
            nuovi.setdefault(r['impronta'], r)
    for i in [i for i in nuovi if i in arch]:
        gia.append({'percorso': nuovi.pop(i)['percorso'], 'dove': arch[i].replace('\\', '/')})
    out = []
    if nuovi and arch:
        testi = {r['impronta']: r for r in db.execute('SELECT impronta, testo, metodo, pagine FROM testi')}
        m = Modello([(rel, (testi[i]['testo'] if i in testi else '') or '') for i, rel in arch.items()], cfg.get('nomi_azienda', []))
        _, persone = A.carica_mappa(cfg)
        az = [n.upper() for n in cfg.get('nomi_azienda', [])]
        occupati = collections.defaultdict(set)
        for rel in arch.values():
            c, _, n = rel.replace('\\', '/').rpartition('/')
            occupati[c.lower()].add(n.lower())
        scelti = tipi_scelti()
        fatte = {}
        for i, r in nuovi.items():
            x = testi.get(i)
            try:
                p = proposta(m, {'testo': x['testo'] if x else '', 'metodo': x['metodo'] if x else '', 'pagine': x['pagine'] if x else 0,
                                 'nome_file': os.path.basename(r['percorso']), 'genere': r['genere'], 'modificato': r['modificato'],
                                 'tipo_scelto': scelti.get(i)}, persone, az)
            except Exception as e:                  # un documento strano non ferma gli altri
                print(f'  senza proposta: {type(e).__name__}')
                continue
            # stesso nome già in quella cartella (magari con un altro formato): la scelta è di Marco
            if p['cartella'] and p['nome'].lower() in occupati.get(p['cartella'].lower(), ()):
                p.update(sicuro=False, motivo='in quella cartella c\'è già un documento con questo nome: guarda se è lo stesso')
            fatte[i] = p
        # il confronto si fa alla fine: serve il nome proposto di tutti
        simili = Simili({i: (testi[i]['testo'] if i in testi else '') or '' for i in [*arch, *nuovi]},
                        {**{i: os.path.basename(rel.replace('\\', '/')) for i, rel in arch.items()}, **{i: p['nome'] for i, p in fatte.items()}})
        for i, p in fatte.items():
            r = nuovi[i]
            s = simili.di(i)
            if s:                                   # scansione e originale digitale dello stesso foglio, o già archiviato
                dove = arch[s].replace('\\', '/') if s in arch else nuovi[s]['percorso']
                p['simile'] = {'nome': re.split(r'[\\/]', dove)[-1], 'dove': re.sub(r'[\\/][^\\/]*$', '', dove), 'archivio': s in arch, 'impronta': s,
                               'originale': scansito(testi.get(i)) and not scansito(testi.get(s))}      # l'altro è il file vero, questo la sua scansione
                p.update(sicuro=False, motivo=f"potrebbe essere lo stesso documento di «{p['simile']['nome']}», " + ('già in archivio' if s in arch else 'fra i file arrivati')
                         + ('; timbri, firme e appunti a penna sono solo sulla scansione' if p['simile']['originale'] else ''))
            out.append({'impronta': i, 'percorso': r['percorso'], 'arrivato': r['modificato'], **p})
    db.close()
    out.sort(key=lambda p: (not p['sicuro'], -p['arrivato']))
    _scrivi(_proposte_f(), {'quando': A.adesso(), 'gia': gia, 'proposte': out})
    print(f"Proposte: {len(out)} ({sum(p['sicuro'] for p in out)} sicure), già in archivio {len(gia)}, {time.time() - t0:.0f} s")
    return len(out)


def scansito(x):
    """Letto con la lettura ottica, o senza testo: non è il file originale. x: riga di testi, None se non letto"""
    return not x or not x['testo'] or (x['metodo'] or '').startswith('ocr')


class Simili:
    """Lo stesso foglio arrivato due volte (scansione e originale digitale, copia firmata). I soli numeri in comune ingannano: le visure
    di due comproprietari o due fatture dello stesso fornitore ne hanno tanti uguali. Servono anche lo stesso tipo e la stessa ditta
    nel nome, nessun numero o data in contrasto e un testo che si somigli."""
    PARTE, PAROLE, RARO = .5, .4, 3              # numeri rari in comune, parole in comune, in quanti documenti un numero è ancora raro

    def __init__(self, testi, nomi):
        """nomi: {impronta: nome del file in archivio, o nome proposto}"""
        self.testi = testi
        self.nomi = {i: I.parti(os.path.splitext(n)[0]) for i, n in nomi.items() if n}
        self.num = {i: {_solo_cifre(x) for x in re.findall(r'\d[\d./,-]{2,}\d', t[:12000])} - {''} for i, t in testi.items()}
        self.dove = collections.defaultdict(list)
        for i, s in self.num.items():
            for x in s:
                self.dove[x].append(i)

    def _rari(self, i):
        return {x for x in self.num.get(i, ()) if len(self.dove[x]) <= self.RARO}

    def _parole(self, i):
        return set(re.findall(r'\w{3,}', self.testi[i][:12000].lower()))

    def _nome(self, i, j):
        p, q = self.nomi.get(i), self.nomi.get(j)
        if not p or not q or not p['tipo'] or not p['chi']:
            return False
        a, b = ([re.sub(r'\W', '', x[k] or '').lower() for k in ('tipo', 'chi', 'num', 'data')] for x in (p, q))
        return a[:2] == b[:2] and all(not x or not y or x.startswith(y) or y.startswith(x) for x, y in zip(a[2:], b[2:]))

    def di(self, i):
        rari = self._rari(i)
        c = collections.Counter(j for x in rari for j in self.dove[x] if j != i)
        ok = []
        for j, n in c.items():
            if n >= self.PARTE * min(len(rari), len(self._rari(j))) and self._nome(i, j):
                p, q = self._parole(i), self._parole(j)
                if len(p & q) >= self.PAROLE * len(p | q):
                    ok.append((n, j))
        return max(ok)[1] if ok else None


def _solo_cifre(x):
    x = re.sub(r'\D', '', x)
    return x if len(x) >= 4 and not re.fullmatch(r'(?:19|20)\d\d', x) else ''


def _finito(r, adesso):
    """Scaricamento finito: il file non è vuoto, è fermo da un minuto e grande come quando è stato letto."""
    try:
        st = os.stat(r['percorso'])
    except OSError:
        return False
    return st.st_size > 0 and st.st_size == r['dimensione'] and adesso - st.st_mtime > 60


def _scrivi(f, dati):
    with open(f + '.tmp', 'w', encoding='utf-8') as h:
        json.dump(dati, h, ensure_ascii=False)
    os.replace(f + '.tmp', f)


def _cartelle(princ):
    """Cartelle dell'archivio, relative, con la barra /."""
    return sorted(os.path.relpath(c, princ).replace('\\', '/') for c, _, _ in os.walk(princ) if c != princ)


def elenco():
    cfg = A.carica_config()
    princ = principale(cfg)
    d = _leggi(_proposte_f(), {'quando': None, 'gia': [], 'proposte': []})
    saltati = set(_leggi(_saltati_f(), []))
    # quello che nel frattempo è stato spostato o tolto non si mostra
    vivi = [dict(p, nome_file=os.path.basename(p['percorso']), da=os.path.dirname(p['percorso']),
                 saltato=p['impronta'] in saltati) for p in d['proposte'] if os.path.isfile(p['percorso'])]
    d['proposte'] = vivi
    d['gia'] = [dict(g, nome_file=os.path.basename(g['percorso'])) for g in d['gia'] if os.path.isfile(g['percorso'])]
    return {**d, 'in_corso': in_corso(), 'cartelle': _cartelle(princ), 'fatti': fatti(30), 'conteggio': conteggio()}


def in_corso():
    """Un giro dell'archivio (scansione, lettura) sta lavorando adesso."""
    f = os.path.join(A.DATI, 'aggiorna.lock')
    try:
        return time.time() - os.path.getmtime(f) < 6 * 3600
    except OSError:
        return False


def salta(corpo):
    """{"impronta", "si"}: non proporre più questo file (o torna a proporlo). Il file resta dov'è."""
    if not isinstance(corpo, dict) or not re.fullmatch(r'[0-9a-f]{64}', str(corpo.get('impronta') or '')):
        raise Rifiuto('richiesta non valida')
    with _LOCK:
        s = set(_leggi(_saltati_f(), []))
        (s.add if corpo.get('si', True) else s.discard)(corpo['impronta'])
        _scrivi(_saltati_f(), sorted(s))
    return {'saltati': len(s)}


def tipi_scelti():
    """{impronta: tipo} dei documenti scansionati con il telefono"""
    d = _leggi(_tipi_f(), {})
    return {k: v for k, v in d.items() if v in TIPI} if isinstance(d, dict) else {}


def segna_tipo(imp, tipo):
    """Il tipo toccato da Marco per una scansione ('' lo toglie). Chi chiama tiene _LOCK. Vale dalla prossima ricerca."""
    if not re.fullmatch(r'[0-9a-f]{64}', str(imp or '')) or tipo not in ('', *TIPI):
        raise Rifiuto('richiesta non valida')
    d = tipi_scelti()
    if d.get(imp, '') != tipo:
        d.pop(imp, None)
        _scrivi(_tipi_f(), {**d, imp: tipo} if tipo else d)


# ---------------------------------------------------------------- spostare e annullare

def _righe():
    try:
        with open(_diario_f(), encoding='utf-8', errors='replace') as h:
            righe = h.read().splitlines()
    except OSError:
        return []
    out = []
    for r in righe:
        try:
            x = json.loads(r)
        except ValueError:                      # riga interrotta (corrente mancata, disco pieno): le altre valgono
            continue
        if isinstance(x, dict):
            out.append(x)
    return out


def fatti(n=30):
    righe = _righe()
    annullati = {r['annulla'] for r in righe if r.get('annulla')}
    falliti = {r['fallito'] for r in righe if r.get('fallito')}
    out = [dict(r, annullato=r['id'] in annullati) for r in righe if r.get('id') and r['id'] not in falliti]
    # la riga si scrive prima di spostare: se il PC si è spento nel mezzo il file non è mai arrivato e non conta
    # (e non si può annullare uno spostamento se poi il file è stato portato altrove)
    out = [r for r in out if r['annullato'] or os.path.lexists(r['a'])]
    return out[::-1][:n]


def conteggio():
    """Per ogni mese: quanti documenti archiviati dalle proposte, e in quanti cartella e nome erano già giusti. Solo numeri."""
    out = {}
    for r in fatti(10 ** 6):
        p = r.get('proposta') or {}
        if r['annullato'] or not p.get('nome'):
            continue
        tipo = 'scansioni' if os.path.basename(r['da']).startswith('Scansione ') else 'file'
        c = out.setdefault(str(r['quando'])[:7], {}).setdefault(tipo, {'n': 0, 'cartella': 0, 'nome': 0, 'tutto': 0})
        pari = lambda a: a.replace('\\', '/').strip('/').lower()
        cart = pari(os.path.dirname(r['a'])).endswith('/' + pari(p.get('cartella') or '?'))
        nome = os.path.basename(r['a']).lower() == p['nome'].lower()
        c['n'] += 1
        c['cartella'] += cart
        c['nome'] += nome
        c['tutto'] += cart and nome
    return out


def _segna(r):
    with open(_diario_f(), 'a', encoding='utf-8') as h:
        h.write('\n' + json.dumps(r, ensure_ascii=False) + '\n')     # a capo anche prima: una riga interrotta resta da sola
        h.flush()
        os.fsync(h.fileno())


def _controlla_cartella(princ, rel):
    """La cartella scelta deve esistere già; si crea solo quella dell'anno accanto ad altre cartelle di anni."""
    parti = [x for x in str(rel or '').replace('\\', '/').split('/') if x]
    if not parti or any(x in ('.', '..') or VIETATI.search(x) or x != x.strip(' .') for x in parti):
        raise Rifiuto('cartella non valida')
    p = princ
    for i, x in enumerate(parti):
        su = p
        p = os.path.join(p, x)
        if os.path.isdir(p):
            continue
        fratelli = [d for d in os.listdir(su) if re.fullmatch(r'20\d\d', d)] if os.path.isdir(su) else []
        if re.fullmatch(r'20\d\d', x) and fratelli and int(x) <= dt.date.today().year + 1:
            resto = parti[i + 1:]
            # dentro l'anno nuovo solo le sottocartelle che hanno anche gli altri anni
            if not resto or any(os.path.isdir(os.path.join(su, a, *resto)) for a in fratelli):
                p = os.path.join(p, *resto)
                break
        raise Rifiuto(f'la cartella "{"/".join(parti)}" non c\'è nell\'archivio')
    vero, base = A.chiave(os.path.realpath(p)), A.chiave(os.path.realpath(princ))
    if not vero.startswith(base + os.sep):
        raise Rifiuto('la cartella è fuori dall\'archivio')
    return p


def _controlla_nome(nome, est):
    nome = str(nome or '').strip()
    if os.path.splitext(nome)[1].lower() != est:
        nome += est
    base = nome[:len(nome) - len(est)] if est else nome
    if not base.strip(' .') or VIETATI.search(nome) or RISERVATI.match(nome) or base != base.strip(' .'):
        raise Rifiuto('il nome non va bene: togli i simboli \\ / : * ? " < > |')
    if len(nome) > 150:
        raise Rifiuto('il nome è troppo lungo')
    return nome


def _muovi(da, a):
    """Sposta senza mai sovrascrivere: su Windows os.rename si ferma se la destinazione c'è già."""
    if os.path.lexists(a):
        raise Rifiuto(f'"{os.path.basename(a)}" c\'è già in quella cartella: cambia il nome')
    try:
        os.rename(da, a)
    except FileExistsError:
        raise Rifiuto(f'"{os.path.basename(a)}" c\'è già in quella cartella: cambia il nome') from None
    except PermissionError:
        raise Rifiuto('il file è aperto in un altro programma: chiudilo e riprova') from None
    except OSError as e:
        raise Rifiuto(f'Windows non ha spostato il file ({e.strerror or e})') from None


def _togli_vuote(cartelle):
    """Solo le cartelle create da uno spostamento, e solo se vuote (rmdir non toglie quelle piene)."""
    for c in cartelle:
        try:
            os.rmdir(c)
        except OSError:
            pass


def _catalogo(imp, da, a):
    """Il catalogo segue il file. Se non riesce, lo rimette a posto la prossima scansione."""
    if in_corso():                              # non si tocca il catalogo mentre una scansione lo sta rifacendo
        return
    try:
        db = A.apri_db()
        db.execute('PRAGMA busy_timeout=15000')
        with db:
            db.execute('DELETE FROM file WHERE percorso=? AND presente=0', (a,))
            r = db.execute('SELECT stato FROM contenuti WHERE impronta=?', (imp,)).fetchone()
            db.execute('UPDATE file SET percorso=?, modificato=?, visto=? WHERE percorso=? AND impronta=?',
                       (a, os.stat(a).st_mtime, A.adesso(), da, imp))
            db.execute('UPDATE contenuti SET percorso_scelto=? WHERE impronta=?', (a, imp))
            A.registra(db, 'smistato', imp, a, chi='utente', da=da)
            A.nomi_ricerca(db, {imp})
        db.close()
        if r and r['stato'] in ('proposto', 'da_rivedere'):
            A.classifica_tutto(solo={imp})      # ora la cartella dice che cos'è
    except Exception as e:                      # il file è già spostato e segnato: qui niente può fermare la risposta
        print(f'ERRORE catalogo dopo lo spostamento: {type(e).__name__}: {e}')


def sposta(corpo):
    """{"impronta", "cartella", "nome"}: sposta UN file fra quelli proposti. Chiamata solo dal pulsante dell'app."""
    if not isinstance(corpo, dict):
        raise Rifiuto('richiesta non valida')
    with _LOCK:
        cfg = A.carica_config()
        princ = principale(cfg)
        p = next((x for x in _leggi(_proposte_f(), {'proposte': []})['proposte'] if x['impronta'] == corpo.get('impronta')), None)
        if not p:
            raise Rifiuto('questo file non è fra quelli proposti: premi "Cerca file nuovi"')
        da = p['percorso']
        if A.chiave(os.path.dirname(da)) not in {A.chiave(x) for x in arrivi(cfg)}:
            raise Rifiuto('il file non è in una cartella di arrivo')
        if not os.path.isfile(da) or os.path.islink(da):
            raise Rifiuto("il file non c'è più dove l'avevo trovato")
        cart = _controlla_cartella(princ, corpo.get('cartella'))
        nome = _controlla_nome(corpo.get('nome'), os.path.splitext(da)[1].lower())
        a = os.path.join(cart, nome)
        if len(a) > 250:
            raise Rifiuto('il percorso è troppo lungo: accorcia il nome')
        if A.impronta_di(da) != p['impronta']:
            raise Rifiuto('il file è cambiato: premi "Cerca file nuovi"')
        db = A.apri_db()
        copie = [r[0] for r in db.execute('SELECT percorso FROM file WHERE impronta=? AND presente=1', (p['impronta'],))]
        db.close()
        copie += [r['a'] for r in fatti(10 ** 6) if r['impronta'] == p['impronta'] and not r['annullato']]
        doppio = next((c for c in copie if A.chiave(c).startswith(A.chiave(princ) + os.sep) and os.path.isfile(c)), None)
        if doppio:
            raise Rifiuto('questo documento è già in archivio: ' + os.path.relpath(doppio, princ))
        prima = os.stat(da).st_mtime
        nuova = [c for c in (cart, os.path.dirname(cart)) if not os.path.isdir(c)]
        app = corpo.get('proposta') if isinstance(corpo.get('proposta'), dict) else {}      # la proposta mostrata a Marco, se l'app l'ha migliorata
        riga = {'id': uuid.uuid4().hex[:12], 'quando': A.adesso(), 'impronta': p['impronta'], 'da': da, 'a': a,
                'modificato': prima, 'nuove': nuova, 'proposta': {'cartella': p['cartella'], 'nome': str(app.get('nome') or p['nome'])[:200], 'sicuro': p['sicuro']}}
        try:
            _segna(riga)                        # prima la riga, poi il file: uno spostamento non resta mai senza traccia
        except OSError:
            raise Rifiuto("non riesco a scrivere l'elenco degli spostamenti: il file è rimasto dov'era") from None
        try:
            os.makedirs(cart, exist_ok=True)
            _muovi(da, a)
        except (Rifiuto, OSError) as e:
            _togli_vuote(nuova)
            try:
                _segna({'fallito': riga['id'], 'quando': A.adesso()})
            except OSError:
                pass
            raise e if isinstance(e, Rifiuto) else Rifiuto(f'Windows non ha creato la cartella ({e.strerror or e})')
        # data del file = data del documento, come nel resto dell'archivio
        if re.fullmatch(r'\d{4}-\d\d-\d\d', p.get('data') or ''):
            try:
                q = dt.datetime.fromisoformat(p['data'] + 'T12:00').timestamp()
                os.utime(a, (q, q))
            except (OSError, ValueError):
                pass
        _catalogo(p['impronta'], da, a)
        return {'fatto': riga}


def annulla(corpo):
    """{"id"}: rimette il file dov'era, con il nome e la data di prima."""
    if not isinstance(corpo, dict):
        raise Rifiuto('richiesta non valida')
    with _LOCK:
        r = next((x for x in fatti(10 ** 6) if x['id'] == corpo.get('id')), None)
        if not r:
            raise Rifiuto('spostamento non trovato')
        if r['annullato']:
            raise Rifiuto('è già stato annullato')
        if not os.path.isfile(r['a']):
            raise Rifiuto("il file non è più dove l'avevo messo: non lo tocco")
        if A.impronta_di(r['a']) != r['impronta']:
            raise Rifiuto('il file è stato modificato dopo lo spostamento: non lo tocco')
        os.makedirs(os.path.dirname(r['da']), exist_ok=True)
        _muovi(r['a'], r['da'])
        _segna({'annulla': r['id'], 'quando': A.adesso()})
        try:
            os.utime(r['da'], (r['modificato'], r['modificato']))
        except OSError:
            pass
        _togli_vuote(r.get('nuove', []))
        _catalogo(r['impronta'], r['a'], r['da'])
        return {'annullato': r['id']}
