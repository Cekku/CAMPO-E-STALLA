"""Quello che si impara dai nomi e dalle cartelle già scelti da Marco, per i documenti che non hanno un modulo fisso.

Nomi dell'archivio: "Tipo - Chi - descrizione - n numero - data". Dai documenti più simili si imparano il tipo, chi è
l'altra parte, e accanto a quali parole stanno la data e il numero giusti; quelle stesse parole si cercano nel documento
nuovo. Le cartelle che portano il nome di una persona o di una ditta (dipendenti, soci, fornitori) si scelgono da chi è
scritto nel documento. Qui solo codice: esempi e nomi veri restano nel catalogo sul PC.
"""
import collections
import functools
import os
import re

import classifica as C

MESI = {m: i for i, m in enumerate('gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre '
                                   'dicembre'.split(), 1)}
DATA_NOME = re.compile(r'\d{4}(?:-\d\d){0,2}')
DATA = re.compile(r'(?<![\d/.-])(?:(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d\d)|(\d{4})-(\d\d)-(\d\d)'
                  r'|(\d{1,2})[°º]? (' + '|'.join(MESI) + r') (\d{4}))(?![\d/])', re.I)
DATA_SPAZI = re.compile(r'(?m)^([ \t]*\d\d) (\d\d) ((?:19|20)\d\d)(?!\d)')       # sui permessi di soggiorno: "05 06 2019"
# date dei timbri: mese abbreviato ("5 GIU. 2019", "0 5 GIU 2019", "05-Giu-2019"), cifre staccate ("0 5 0 6 2 0 1 9"), cifre lette come lettere ("0S.06.2019")
TIMBRO_MESE = re.compile(r'(?<![\d/.,])(\d ?\d|\d)[ .-]{0,3}(' + '|'.join(m[:3] for m in MESI) + r')t?[ .-]{1,3}(2 ?0 ?\d ?\d)(?!\d)', re.I)
TIMBRO_CIFRE = re.compile(r'(?<![\d.,/])(?<!\d )(\d \d) (\d \d) (2 0 \d \d)(?! ?\d(?!\d))')
TIMBRO_LETTERE = re.compile(r'(?<![^\W_])([0-3OIlS][\dOIlSB])[./-]([01OIl][\dOIlSB])[./-](20\d\d)(?!\d)')
MESI_CORTI = {m[:3]: n for m, n in MESI.items()}
CIFRA = str.maketrans('OIlSB', '01158')
EMISSIONE = re.compile(r'EMISSIONE\W{0,3}[A-Z]{0,8}[^\d]{0,40}(\d\d)[./ ](\d\d)[./ ](20\d\d)')              # carta d'identità
SOTTOSCRITTO = re.compile(r'(?i)sottoscritt[oa/]{1,3}([^\d]{4,70})')
NUMERO = re.compile(r'(?<![\w/.,-])(?=[\w/.-]*\d)[A-Za-z0-9][\w/.-]{0,28}\w|(?<![\w/.,-])\d(?![\w/.,-])')
PAROLA = re.compile(r'[^\W\d_]{2,}')
# "Avviso di pagamento - Nota di addebito - ...": il secondo pezzo è un documento, non l'altra parte
DOCUMENTO = re.compile(r'(?:not[ae]|fattur[ae]|avvis[oi]|contratto|bolletta|preventivo|ricevuta|dichiarazione|comunicazione|domanda|verbale|visura|ddt|proforma'
                       r'|parcella|polizza|estratto|bonifico|quietanza|permesso|allegato)\b', re.I)


def _sq(s):
    return re.sub(r'[\W_]+', '', (s or '').lower())


def parti(base):
    """'Contratto - Rossi - Affitto - n 12 - 2024-03-01' -> tipo, chi, descrizione (elenco), numero, data"""
    s = [x.strip() for x in base.split(' - ') if x.strip()]
    data = next((x for x in reversed(s) if DATA_NOME.fullmatch(x)), None)
    num = next((x[2:] for x in s if re.match(r'n \S*\d', x)), None)
    r = [x for x in s if x != data and not re.match(r'n \S*\d', x) and x.lower() != 'copia']
    return {'tipo': r[0] if r else None, 'chi': r[1] if len(r) > 1 else None, 'descr': r[2:], 'num': num, 'data': data}


def timbri(t):
    """[(AAAA-MM-GG, inizio)]: le date scritte come nei timbri, che il lettore normale non vede"""
    c = lambda x: int(x.replace(' ', '').translate(CIFRA))
    tutte = [(c(m[3]), MESI_CORTI[m[2].lower()], c(m[1]), m.start()) for m in TIMBRO_MESE.finditer(t)]
    for rx in (TIMBRO_CIFRE, TIMBRO_LETTERE):
        tutte += [(c(m[3]), c(m[2]), c(m[1]), m.start()) for m in rx.finditer(t) if rx is TIMBRO_CIFRE or not (m[1] + m[2]).isdigit()]
    return [(f'{a}-{b:02d}-{g:02d}', i) for a, b, g, i in tutte if 1990 <= a <= 2060 and 1 <= b <= 12 and 1 <= g <= 31 and not C.di_legge(t, i)]


def date_nel_testo(t):
    """[(AAAA-MM-GG, inizio)] nell'ordine del testo"""
    t = DATA_SPAZI.sub(r'\1.\2.\3', t)          # stessa lunghezza: i posti nel testo non cambiano
    out = []
    for m in DATA.finditer(t):
        if m[1]:
            a, b, g = m[3], m[2], m[1]
        elif m[4]:
            a, b, g = m[4], m[5], m[6]
        else:
            a, b, g = m[9], MESI[m[8].lower()], m[7]
        a, b, g = int(a), int(b), int(g)
        a += 2000 if a < 100 else 0
        if 1950 <= a <= 2060 and 1 <= b <= 12 and 1 <= g <= 31 and not C.di_legge(t, m.start()):
            out.append((f'{a}-{b:02d}-{g:02d}', m.start()))
    return sorted(out + timbri(t), key=lambda x: x[1])


def _attorno(t, i):
    """Le ultime due parole prima del punto i: 'Data documento', 'Udine lì', 'Fattura n'"""
    w = PAROLA.findall(t[max(0, i - 60):i].lower())
    return ' '.join(w[-2:]), (w[-1] if w else '')


def intestatari(t):
    """Le persone a cui è intestato un documento d'identità o un modulo: righe COGNOME e NOME, codice a lettori ottici"""
    out = [m[1] + ' ' + m[2] for m in re.finditer(r'\n([A-Z<]{3,})<<([A-Z<]{3,})', '\n' + t[:4000])]
    c = re.search(r'(?i)\bcogno[mv]e\b[^\n]{0,14}\s+([A-Z]{3,}(?: [A-Z]{3,})?)', t[:4000])
    n = c and re.search(r'(?i)\bnome\b[^\n]{0,10}\s+([A-Z]{3,}(?: [A-Z]{3,})?)', t[c.end():c.end() + 200])
    if n:
        out.append(c[1] + ' ' + n[1])
    return [{_sq(x) for x in PAROLA.findall(s.replace('<', ' ')) if len(x) >= 3} for s in out]


def _num(s):
    return re.sub(r'^0+(?=\d)', '', re.sub(r'[\W_]+', '-', s).strip('-').lower())


@functools.lru_cache(maxsize=4000)
def _esempio(t, data, num):
    """Per un documento già sistemato: parole accanto alla data e al numero giusti, e accanto a quelli sbagliati."""
    t = t[:12000]
    d = [(x, _attorno(t, i), n) for n, (x, i) in enumerate(date_nel_testo(t))]
    buone = [n for x, _, n in d if data and x.startswith(data)]
    dd = [(a, bool(data) and x.startswith(data), n == 0) for x, a, n in d] if buone else []
    nn = []
    if num:
        vero = _num(num)
        c = [(_num(m[0]), _attorno(t, m.start())) for m in NUMERO.finditer(t)]
        if any(x == vero for x, _ in c):
            nn = [(a, x == vero) for x, a in c]
    return dd, nn


ETICHETTA_NUM = re.compile(r'(?:\b(?:fattura|preventivo|offerta|ordine|verbale|ordinanza|decreto|polizza|mutuo|sinistro|documento|protocollo|prot|ddt|d\. ?d\. ?t\.?)\b'
                           r'(?: di (?:trasporto|prelievo|vendita|spesa))?[ .:]{0,3}(?:n(?:r|um|umero)?\b[ .°º:]*)?|(\b(?:n[°º]|nr\b|n\.|numero\b)))[ .°º:]*'
                           r'((?=[\w/.-]*\d)[A-Za-z0-9][\w/.-]*\w)(?![\w/])', re.I)


def numero_con_etichetta(t):
    """Il primo numero scritto dopo "Offerta n." o "Prot.", quando gli esempi non bastano a riconoscerlo. Dopo un semplice "n."
    vale solo se segue la data ("n. 12/A del 3/5/2024"): da solo può essere una legge, un civico o una pagina."""
    for m in ETICHETTA_NUM.finditer(t[:2500]):
        x = m[2]
        if m[1] and not re.match(r'\s*(?:del|dd|in data)\.? \d', t[m.end():], re.I):
            continue
        if re.match(r'\s*(?:€|euro\b|eur\b|,\d)', t[m.end():], re.I) or re.search(r'(?:€|\beuro?)\s*$', t[:m.start(2)][-8:], re.I) or re.fullmatch(r'\d{1,3}(?:\.\d{3})+', x):
            continue                                # un importo
        if len(_sq(x)) < 3 or len(_sq(x)) > 24 or DATA.fullmatch(x) or re.fullmatch(r'\d{11}|(?:19|20)\d\d', x) or C.di_legge(t, m.end(2)) \
                or C.di_legge(t, m.start(2)) or re.search(r'(?i)\b(?:ai sensi|articolo|art|legge|regolamento|direttiva|d\. ?lgs|d\. ?p\. ?r|via|albo|rea)\b[^\n]{0,30}$', t[max(0, m.start() - 34):m.start()]):
            continue
        return re.sub(r'[\W_]+', '-', x).strip('-')
    return None


def _punti(esempi, attorno):
    """Quanto le parole accanto fanno pensare al valore giusto: fra -1 e 1"""
    due, una = attorno
    p = n = 0.0
    for peso, a, ok in esempi:
        v = 1.0 if a[0] == due and due else .35 if a[1] == una and una else 0
        if ok:
            p += peso * v
        else:
            n += peso * v
    return p / (p + n + .15) if p else 0


class Impara:
    """Costruito dai documenti dell'archivio: [(cartella/nome, testo)]"""

    def __init__(self, rel, testi, nostri=()):
        self.t = testi
        self.p = [parti(os.path.splitext(re.split(r'[\\/]', r)[-1])[0]) for r in rel]
        self._ordine()
        self.cart = [r.replace('\\', '/').rpartition('/')[0] for r in rel]
        self.nostri = [_sq(x) for x in nostri if x]
        # nomi delle altre parti usati nell'archivio; le parole servono a ritrovarli nel testo
        self.chi = collections.Counter(p['chi'] for p in self.p if p['chi'] and self._nome_buono(p['chi']))
        serve = {_sq(x) for n in self.chi for x in PAROLA.findall(n)}
        self.dove, self._fid = collections.defaultdict(set), {}
        for i, t in enumerate(testi):
            for x in {_sq(y) for y in PAROLA.findall(t[:6000])} & serve:
                self.dove[x].add(i)
        # cartelle con il nome di una persona o di una ditta
        n = collections.Counter()
        for c, p in zip(self.cart, self.p):
            x = c.split('/')
            for i in range(1, len(x)):
                if p['chi'] and _sq(p['chi']) == _sq(x[i]):
                    n['/'.join(x[:i + 1])] += 1
        self.dedicate = {d: d.rpartition('/')[2] for d, k in n.items() if k >= 2}
        self._codici()

    def _ordine(self):
        """Certi nomi hanno prima chi e poi il tipo ("Rossi - Contratto"): si rimettono tutti nello stesso ordine."""
        self.primo = collections.Counter(p['tipo'] for p in self.p if p['tipo'])
        self.secondo = collections.Counter(p['chi'] for p in self.p if p['chi'])
        for p in self.p:
            self.ordina(p)

    def ordina(self, p):
        a, b = p['tipo'], p['chi']
        if a and b and self.secondo[a] > self.primo[a] - 1 and self.primo[b] >= self.secondo[b] and self.primo[b]:
            p['tipo'], p['chi'] = b, a
        return p

    def _fiducia(self, nome):
        """Quando il nome è scritto in un documento, quante volte è davvero l'altra parte (i soci sono scritti ovunque)"""
        if nome not in self._fid:
            p = [_sq(x) for x in PAROLA.findall(nome) if len(x) >= 3]
            dove = set.intersection(*(self.dove[x] for x in p)) if p else set()
            si = sum(self.p[i]['chi'] == nome for i in dove)
            self._fid[nome] = (si + .5) / (len(dove) + 2)
        return self._fid[nome]

    def _nome_buono(self, s):
        w = PAROLA.findall(s)
        return bool(w) and len(w) <= 5 and not DOCUMENTO.match(s) and not re.search(r'\d', s) and len(_sq(s)) >= 4 and _sq(s) not in self.nostri

    def _codici(self):
        """Codici (codice fiscale, passaporto, data di nascita...) che stanno solo nei documenti di una cartella dedicata."""
        dove = collections.defaultdict(collections.Counter)
        for c, t in zip(self.cart, self.t):
            d = self.dedicata(c)
            k = _sq(self.dedicate[d]) if d else ''
            for x in codici(t):
                dove[x][k] += 1
        self.codice = {}
        for x, c in dove.items():
            k, n = c.most_common(1)[0]
            tot = sum(c.values()) - (c[''] if k else 0)
            if k and n >= 2 and n / tot >= .9:
                self.codice[x] = k

    def dedicata(self, cart):
        x = cart.split('/')
        return next((d for d in ('/'.join(x[:i]) for i in range(len(x), 1, -1)) if d in self.dedicate), None)

    # -------------------------------------------------------- chi

    def di_chi(self, testo):
        """Punti per ogni cartella dedicata di cui si legge il nome o un codice: {nome attaccato: punti}"""
        out = collections.Counter()
        for x in codici(testo):
            if x in self.codice:
                out[self.codice[x]] += 3
        w = [_sq(x) for x in PAROLA.findall(testo[:8000])]
        coppie = collections.Counter(zip(w, w[1:]))
        intest = intestatari(testo)
        for nome in set(self.dedicate.values()):
            p = [_sq(x) for x in PAROLA.findall(nome)]
            if len(p) >= 2 and any(set(p) <= s for s in intest):
                out[_sq(nome)] += 2
                continue
            if len(p) >= 2:
                n = coppie[p[0], p[1]] + coppie[p[1], p[0]]
                if n and all(x in w for x in p):
                    out[_sq(nome)] += min(2, 1 + .1 * n) + .5 * (len(p) - 2)
        return out

    def cartella(self, classe, testo, classi, punti):
        """Se la cartella votata porta il nome di qualcun altro, la stessa cartella di chi è scritto nel documento."""
        d = self.dedicata(classe)
        if not d:
            return classe
        mio, cima, coda, su = _sq(self.dedicate[d]), classe.split('/')[0], classe[len(d):], d.rpartition('/')[0]
        chi = self.di_chi(testo)
        # per ogni nome letto la sua cartella uguale a quella votata: chi non ne ha una (i soci, scritti ovunque) non conta
        dove = {}
        for c in classi:
            e = self.dedicata(c)
            k = _sq(self.dedicate[e]) if e else None
            if k in chi and k != mio and c.startswith(cima + '/') and c[len(e):] == coda:
                dove[k] = max(dove.get(k, ((),)), ((e.startswith(su + '/'), punti.get(c, 0)), c))
        if not dove and not chi[mio] and re.search(r'(?i)carta d\W*identit|identity card|passaport', testo[:1500]):
            for c in classi:                     # documento d'identità di una persona che ha la sua cartella in un'altra area
                e = self.dedicata(c)
                k = _sq(self.dedicate[e]) if e else None
                if chi.get(k, 0) >= 2 and c.endswith('/DOCUMENTI PERSONALI'):
                    dove[k] = ((), c)
        chi = collections.Counter({k: n for k, n in chi.items() if k == mio or k in dove})
        if not chi:
            return classe
        (k, n), *resto = chi.most_common(2)
        if k == mio or n <= chi[mio] or (resto and resto[0][1] == n):
            return classe
        # il nome della cartella votata c'è: si cambia solo se un codice dice che è un'altra persona (omonimi)
        w = {_sq(x) for x in PAROLA.findall(testo[:20000])}
        if n < 3 and all(_sq(x) in w for x in PAROLA.findall(self.dedicate[d])):
            return classe
        return dove[k][1]

    def _trova_chi(self, testo, vicini, cart):
        d = self.dedicata(cart or '')
        testa = testo[:6000]
        w = {}
        for i, m in enumerate(PAROLA.finditer(testa)):
            w.setdefault(_sq(m[0]), i)
        voti = collections.Counter()
        for i, s in vicini:
            if self.p[i]['chi'] in self.chi:
                voti[self.p[i]['chi']] += s
        out = {}
        for nome in self.chi:
            p = [_sq(x) for x in PAROLA.findall(nome) if len(x) >= 3]
            if not p or not all(x in w for x in p):
                continue
            lungo = sum(map(len, p))
            out[nome] = 2 * voti[nome] + 2.5 * self._fiducia(nome) + min(lungo, 16) / 40 + .3 / (1 + min(w[x] for x in p) / 40)
        if not (cart or '').startswith('05'):    # chi firma una dichiarazione o una delega (nei fascicoli del personale è il datore di lavoro)
            s = SOTTOSCRITTO.search(testo[:3000])
            firma = {_sq(x) for x in PAROLA.findall(s[1])} if s else set()
            for nome in out:
                p = {_sq(x) for x in PAROLA.findall(nome) if len(x) >= 3}
                out[nome] += 1.5 * (len(p) >= 2 and p <= firma)
        if d and _sq(self.dedicate[d]) in {_sq(x) for x in self.chi}:
            q = next(x for x in self.chi if _sq(x) == _sq(self.dedicate[d]))
            punti = self.di_chi(testo)
            if punti and punti[_sq(q)] == max(punti.values()):       # è la cartella di chi è scritto nel documento
                return q, 9
            out[q] = out.get(q, 0) + 1
        if out and max(out.values()) >= 1:         # sotto, sui documenti di prova, sbagliava 19 volte su 20: meglio niente
            return max(out.items(), key=lambda x: (x[1], x[0]))
        # chi c'è in quasi tutti i documenti uguali a questo (moduli dove il nome è un logo)
        if voti and voti.most_common(1)[0][1] >= .8:
            return voti.most_common(1)[0]
        return None, 0

    # -------------------------------------------------------- nome

    def nome(self, testo, vicini, cart=None, data=None):
        """vicini: [(indice, somiglianza)] dal più simile. -> dict con tipo, chi, descr, num, data (None se non si sa)"""
        if not vicini:
            return {}
        tot = sum(s ** 3 for _, s in vicini) or 1
        v = [(i, s ** 3 / tot) for i, s in vicini]
        tipi = collections.Counter()
        for i, s in v:
            if self.p[i]['tipo']:
                tipi[self.p[i]['tipo']] += s
        tipo, forza = tipi.most_common(1)[0] if tipi else (None, 0)
        # più peso ai documenti dello stesso tipo
        v2 = [(i, s if self.p[i]['tipo'] == tipo else s * .2) for i, s in v]
        chi, _ = self._trova_chi(testo, v, cart)
        es_d, es_n, con_num, lung = [], [], 0.0, collections.Counter()
        for i, s in v2:
            p = self.p[i]
            dd, nn = _esempio(self.t[i], p['data'], p['num'])
            es_d += [(s, a, ok) for a, ok, _ in dd]
            es_n += [(s, a, ok) for a, ok in nn]
            con_num += s * bool(p['num'])
            lung[len(p['data'] or '')] += s
        t = testo[:12000]
        voti = collections.Counter()
        for n, (x, i) in enumerate(date_nel_testo(t)):
            voti[x] = max(voti[x], _punti(es_d, _attorno(t, i)) + (.05 if x == data else 0) - n * 1e-4)
        certa = bool(voti) and voti.most_common(1)[0][1] > .3
        if certa:
            data = voti.most_common(1)[0][0]
        e = EMISSIONE.search(t[:3000])
        if e and tipo and 'identit' in tipo and 1 <= int(e[1]) <= 31 and 1 <= int(e[2]) <= 12:
            data, certa = f'{e[3]}-{e[2]}-{e[1]}', True
        num = None
        if con_num > .4 * sum(s for _, s in v2):
            c = collections.Counter()
            for n, m in enumerate(NUMERO.finditer(t)):
                if not DATA.fullmatch(m[0]) and len(_sq(m[0])) <= 24:
                    c[m[0]] = max(c[m[0]], _punti(es_n, _attorno(t, m.start())) - n * 1e-4)
            if c and c.most_common(1)[0][1] > .4:
                num = re.sub(r'[\W_]+', '-', c.most_common(1)[0][0]).strip('-')
            num = num or numero_con_etichetta(t)
        lun = lung.most_common(1)[0][0]
        if data and lun in (4, 7):
            data = data[:lun]
        w = {_sq(x) for x in re.findall(r'\w+', testo)}
        descr = collections.Counter()
        for i, s in v2:
            for x in (x for x in self.p[i]['descr'][:1] if not re.search(r'\d', x)):       # i numeri sono di quell'altro documento
                p = [_sq(y) for y in re.findall(r'\w+', x)]
                if p and all(y in w for y in p if len(y) > 2 or y.isdigit()):
                    descr[x] += s
        d = descr.most_common(1)[0] if descr else (None, 0)
        return {'tipo': tipo, 'forza': forza, 'chi': chi, 'descr': d[0] if d[1] > .15 else None, 'num': num, 'data': data, 'data_certa': certa}


def codici(t):
    """Codici personali e date di nascita: quello che distingue due persone con lo stesso nome"""
    t = t[:20000].upper()
    out = set(re.findall(r'\b[A-Z]{6}\d\d[A-Z]\d\d[A-Z]\d{3}[A-Z]\b', t)) | set(re.findall(r'\b[A-Z]{1,2}\d{6,8}\b', t))
    return out | {d for d, _ in date_nel_testo(t) if d < '2012'}
