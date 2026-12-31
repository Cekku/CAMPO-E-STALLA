"""Documenti scansionati con il telefono (1.112.0): l'app aperta sul PC li prende dallo spazio online e li consegna al ponte
(POST /scansione), che li mette fra i file arrivati (Download). Da lì li leggono e li propongono i programmi che ci sono già
(archivio.py aggiorna, smista.py): qui non si legge, non si dà un nome e non si sposta niente.

Regole: mai sovrascrivere, mai eliminare; la stessa scansione consegnata due volte resta una sola.
"""
import base64
import binascii
import hashlib
import os
import re
import time

import archivio as A
import smista as SM

MASSIMO = 15 * 1024 * 1024                       # come lo spazio online (supabase/aggiornamento-allegati.sql)


def _pieno(p, imp):
    try:
        return A.impronta_di(p) == imp
    except OSError:
        return False


def ricevi(corpo):
    """{"id", "dati": PDF in base64, "tipo" facoltativo} -> {"impronta", "nome_file", "gia"}"""
    with SM._LOCK:                               # due finestre dell'app che consegnano insieme, o uno spostamento in corso
        r = _ricevi(corpo)
        if corpo.get('tipo') in SM.TIPI:         # un tipo che non si conosce non ferma la consegna
            SM.segna_tipo(r['impronta'], corpo['tipo'])
        return r


def tipo(corpo):
    """{"impronta", "tipo"}: il tipo scelto o corretto dopo la consegna ('' lo toglie). Si salva e basta: vale dalla prossima ricerca."""
    if not isinstance(corpo, dict) or not isinstance(corpo.get('tipo'), str):
        raise SM.Rifiuto('richiesta non valida')
    with SM._LOCK:
        SM.segna_tipo(corpo.get('impronta'), corpo['tipo'])
    return {'impronta': corpo['impronta'], 'tipo': corpo['tipo']}


def _ricevi(corpo):
    if not isinstance(corpo, dict) or not re.fullmatch(r'[0-9A-Za-z-]{8,64}', str(corpo.get('id') or '')):
        raise SM.Rifiuto('richiesta non valida')
    try:
        dati = base64.b64decode(corpo.get('dati') or '', validate=True)
    except (binascii.Error, ValueError, TypeError):
        raise SM.Rifiuto('la scansione è arrivata rovinata') from None
    if not dati.startswith(b'%PDF-'):
        raise SM.Rifiuto('la scansione non è un PDF')
    if len(dati) > MASSIMO:
        raise SM.Rifiuto('la scansione è troppo grande')
    arrivi = [p for p in SM.arrivi(A.carica_config()) if os.path.isdir(p)]
    # Download, se c'è: la cartella dei bonifici è per i bonifici
    cart = next((p for p in arrivi if os.path.basename(p).lower() in ('downloads', 'download')), arrivi[0] if arrivi else None)
    if not cart:
        raise SM.Rifiuto('non trovo la cartella Download del PC')
    imp = hashlib.sha256(dati).hexdigest()
    # niente date nel nome: la lettura le prenderebbe per la data del documento
    nome = f"Scansione {re.sub('[^0-9A-Za-z]', '', corpo['id'])[:12]}.pdf"
    a = os.path.join(cart, nome)
    if os.path.lexists(a):
        if _pieno(a, imp):
            return {'impronta': imp, 'nome_file': nome, 'gia': True}
        raise SM.Rifiuto(f'in Download c\'è già un altro file che si chiama "{nome}"')
    # consegnata prima e già portata in archivio (o altrove): non se ne fa una seconda copia
    db = A.apri_db()
    copie = [r[0] for r in db.execute('SELECT percorso FROM file WHERE impronta=? AND presente=1', (imp,))]
    db.close()
    copie += [r['a'] for r in SM.fatti(10 ** 6) if r['impronta'] == imp and not r['annullato']]
    if any(_pieno(p, imp) for p in copie):
        return {'impronta': imp, 'nome_file': nome, 'gia': True}
    tmp = a + '.tmp'
    try:
        with open(tmp, 'wb') as h:
            h.write(dati)
            h.flush()
            os.fsync(h.fileno())
        # il file è completo: la ricerca dei file nuovi salta quelli toccati da meno di un minuto (scaricamenti a metà)
        q = time.time() - 120
        os.utime(tmp, (q, q))
        SM._muovi(tmp, a)
    except OSError as e:
        raise SM.Rifiuto(f'il PC non riesce a salvare la scansione ({e.strerror or e})') from None
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    return {'impronta': imp, 'nome_file': nome, 'gia': False}
