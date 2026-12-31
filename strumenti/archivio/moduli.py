"""Moduli sempre uguali letti per intero, per dare il nome come nell'archivio: visure del catasto, buste paga, bilancini
delle paghe, avvisi di addebito dello studio. Ogni lettura torna None se manca qualcosa. Solo codice: nessun nome vero."""
import re

import classifica as C

MESI = '|'.join(m.lower() for m in C.MESI_NOME)
DOPO = re.compile(r"\s*(?:(?<=\s)\d{1,2}\.? (?=[A-Z])|\(\s*C\.?F|,?\s+(?:con )?sede\b|\bnat[oa] |\bC\.?F\.?:|\bCodice fiscale|\d{11}|[A-Z]{6}\d\d[A-Z]\d\d|\bDiritto|\bProprieta)", re.I)

FOGLIO = re.compile(r'Foglio:?\s*(\d+)\s+Particella:?\s*(\d+(?:/\d+)?)')


def titolo(s):
    """'BIANCHI DI SOPRA Maria' -> 'Bianchi di Sopra Maria'"""
    w = [x if x[1:] != x[1:].upper() and len(x) > 1 else re.sub(r"[^\W\d_]+", lambda m: m[0].capitalize(), x.lower()) for x in s.split()]
    corte = ('di', 'del', 'della', 'dei', 'e', 'in')        # "di Del Bianco": la seconda è del cognome
    return ' '.join(x.lower() if i and x.lower() in corte and w[i - 1].lower() not in corte else x for i, x in enumerate(w))


def intestato(s):
    """Il nome all'inizio del pezzo, senza forma societaria e senza "Azienda agricola". None se non sembra un nome."""
    s = re.sub(r'\s+', ' ', s[:300]).strip()
    m = DOPO.search(s)
    if not m:
        return None
    s = s[:m.start()].strip(' ,.-')
    s = re.sub(r"(?i)\bin forma abbreviata\b.*", '', s).split(';')[0]
    s = re.sub(r"(?i)^(?:(?:societ[aà]'?|azienda|semplice|agricola|az\.? ?agr\.?)\s+)+(?=\w{3})", '', s)
    s = re.sub(r"(?i)\b(?:societ[aà]'?(?: ?(?:agricola|semplice|a responsabilit[aà]' limitata|per azioni|in nome collettivo|in accomandita"
               r"|unipersonale|cooperativa|consortile))*|s\.? ?r\.? ?l\.?(?: ?s\.?)?|s\.? ?p\.? ?a\.?|s\.? ?s\.?|s\.? ?n\.? ?c\.?|s\.? ?a\.? ?s\.?)(?=[\s,.-]|$).*", '', s).strip(' ,.-')
    s = re.sub(r'(?i)\s+(?:&|e) c\.?$', '', s).strip(' ,.-"')
    if not 3 <= len(s) <= 60 or re.search(r'\d', s) or len(s.split()) > 9:
        return None
    return titolo(s)


def leggi_visura(t):
    """Visura del catasto (terreni o fabbricati, per immobile o per soggetto). -> chi, cosa, numero, data"""
    testa = t[:1500]
    if not re.search(r'catast', testa, re.I) or not re.search(r'\bVisura\b', testa, re.I):
        return None
    d = re.search(r'\bData:\s*(\d\d)/(\d\d)/(20\d\d)', testa)
    n = re.search(r'(?:Numero Pratica:|Visura n\.:)\s*(T\d+)(?:/(\d{4}))?', testa)
    if not (d and n):
        return None
    s = re.search(r'Soggetto (?:richiesto:?|individuato)\s+([\s\S]{3,300})', t[:3000])
    tipo = 'Storica' if re.search(r'storica', testa, re.I) else ''
    piu = False                  # più particelle nella stessa visura: il nome ne dice una sola, lo guarda Marco
    if s:
        chi = intestato(s[1])
        tot = re.search(r'Totali immobili:([^\n]+)', t[:4000])
        q = sum(int(x.replace('.', '')) for x in re.findall(r'\d[\d.]*', tot[1])) if tot else 0
        cosa = 'Per soggetto' + (f", {q} immobil{'e' if q == 1 else 'i'}" if q else '')
    else:
        i = re.search(r"(?:Intestazione attuale dell'immobile[^\n]*|Intestati catastali|INTESTAT[OI])\s+1\.?\s+([\s\S]{3,300})", t)
        chi = intestato(i[1]) if i else None
        k = re.search(r"Comune di ([A-Z' ]+?)\s*\([^)]*\)", t)
        f = re.search(r'Foglio:?\s*(\d+)\s+Particella:?\s*(\d+(?:/\d+)?)(?:\s+Sub(?:alterno|\.)?:?\s*(\d+))?', t)
        if not (k and f):
            return None
        piu = len(set(FOGLIO.findall(t))) > 1
        sez = re.search(r'Sezione(?: SEZIONE)? ([A-Z])\b', t[:f.start() + 5])
        cosa = f"{titolo(k[1])} fg {f[1]} part {f[2].replace('/', '-')}" + (f' sub {f[3]}' if f[3] else '') + (f' sez {sez[1]}' if sez else '')
        if re.search(r'ENTE URBANO', t[:2500]) and not chi:
            chi, cosa = cosa + ' ente urbano', ''
    if not chi:
        return None
    return {'chi': chi, 'cosa': ' '.join(x for x in (tipo, cosa) if x), 'numero': n[1] + ('-' + n[2] if n[2] else ''),
            'data': f'{d[3]}-{d[2]}-{d[1]}', 'piu': piu}


def _mese(m, a):
    return f'{a}-{C.MESI[m.lower()]:02d}'


def leggi_bilancino(t):
    m = re.search(r'BILANCINO CONTABILE MESE DI[\s\S]{0,120}?\b(' + MESI + r')\b([^\n]*)', t, re.I)
    d = re.search(r'Data\s*:\s*(\d\d)/(\d\d)/(\d\d)\b', t[:900])
    if not m or not d:
        return None
    coda, mese = m[2], C.MESI[m[1].lower()]
    a = re.search(r'\b(20\d\d)', coda)
    # senza anno nel titolo (mese con la quattordicesima): è quello della stampa, o il prima se il mese deve ancora venire
    anno = int(a[1]) if a else 2000 + int(d[3]) - (mese > int(d[2]))
    piu = 'con tredicesima' if re.search(r'\b13\s*(?:\^|ma\b|\W?esima)|\btredic', coda, re.I) else 'con quattordicesima' if re.search(r'\b14\s*(?:\^|ma\b|\W?esima)|quattord', coda, re.I) else ''
    return {'mese': f'{anno}-{mese:02d}', 'piu': piu}


def leggi_cedolini(t):
    """Un PDF di buste paga dello studio: il mese e di quante persone. Mesi diversi nello stesso PDF: None."""
    mesi = set(re.findall(r'^ ?[\d., ]*\b(' + MESI + r') (20\d\d) +-?[\d.]*,\d\d\s*$', t, re.I | re.M))
    if len({(m.lower(), a) for m, a in mesi}) != 1 or re.search(r"\b1[34](?:\^|ma|\W?esima)", t, re.I):
        return None
    m, a = next(iter(mesi))
    return {'mese': _mese(m, a), 'persone': len(set(re.findall(r'\b[A-Z]{6}\d\d[A-Z]\d\d[A-Z]\d{3}[A-Z]\b', t)))}


def leggi_addebito(t):
    """Avviso dello studio: 'in data 16 aprile effettueremo l'addebito telematico'. Il mese pagato è quello prima."""
    m = re.search(r'segnala che in data\s+(\d{1,2}) (' + MESI + r') (20\d\d)\s+effettueremo[\s\S]{0,40}addebito', t, re.I)
    if not m:
        return None
    k, a = C.MESI[m[2].lower()] - 1, int(m[3])
    return {'giorno': f'{int(m[1])} {m[2].lower()} {a}', 'mese': f'{a}-{k:02d}' if k else f'{a - 1}-12'}
