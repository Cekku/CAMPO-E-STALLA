"""Prove di strumenti/archivio/scansioni.py su cartelle finte (lanciate da prove/scansioni.test.mjs)."""
import base64
import json
import os
import shutil
import sys
import tempfile
import time

T = tempfile.mkdtemp(prefix='ces-scan-')
os.environ['ARCHIVIO_DATI'] = os.path.join(T, 'dati')
sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1])
import archivio as A  # noqa: E402
import scansioni as SC  # noqa: E402
import smista as M  # noqa: E402

J = os.path.join
PRINC, GIU, BON = J(T, 'ARCHIVIO'), J(T, 'Downloads'), J(T, 'Desktop', 'BONIFICI')


def t(nome, ok, extra=''):
    print(('ok ' if ok else 'NO ') + nome + ('' if ok else f'  {extra}'))


def rifiuta(nome, corpo, parola):
    try:
        t(nome, False, SC.ricevi(corpo))
    except M.Rifiuto as e:
        t(nome, parola in str(e), str(e))


for c in (J(PRINC, '01 SOCIETA'), GIU, BON, A.DATI):
    os.makedirs(c)
with open(A.CONFIG, 'w', encoding='utf-8') as h:
    json.dump({'sorgenti': [{'nome': 'Desktop', 'percorso': J(T, 'Desktop')}, {'nome': 'Downloads', 'percorso': GIU}, {'nome': 'Archivio', 'percorso': PRINC}],
               'archivio_principale': PRINC, 'nomi_azienda': [], 'escludi_percorsi': []}, h)
A.scansiona(); print('---')
db = A.apri_db(); A.aggiorna_schema(db); db.commit(); db.close()
b64 = lambda x: base64.b64encode(x).decode()
PDF = b'%PDF-1.4 scansione finta'
ID = '1a2b3c4d-0000-4000-8000-000000000001'
rifiuta('id con un percorso', {'id': '../../fuori', 'dati': b64(PDF)}, 'non valida')
rifiuta('non un PDF', {'id': ID, 'dati': b64(b'MZ programma')}, 'non è un PDF')
rifiuta('rovinata', {'id': ID, 'dati': '%%%'}, 'rovinata')
rifiuta('vuota', None, 'non valida')
t('dopo i rifiuti non c\'è niente', os.listdir(GIU) == [])
r = SC.ricevi({'id': ID, 'dati': b64(PDF)})
f = J(GIU, r['nome_file'])
t('arriva in Download, non fra i bonifici', os.path.isfile(f) and os.listdir(BON) == [] and open(f, 'rb').read() == PDF and not r['gia'], r)
t('senza tipo non si scrive niente', M.tipi_scelti() == {})
SC.ricevi({'id': ID, 'dati': b64(PDF), 'tipo': 'ddt'})
t('tipo scelto alla scansione', M.tipi_scelti() == {r['impronta']: 'ddt'}, M.tipi_scelti())
SC.tipo({'impronta': r['impronta'], 'tipo': 'fattura'})
t('tipo corretto dopo la consegna', M.tipi_scelti() == {r['impronta']: 'fattura'}, M.tipi_scelti())
SC.ricevi({'id': ID, 'dati': b64(PDF), 'tipo': 'inventato'})
t('un tipo sconosciuto non ferma la consegna e non cambia niente', M.tipi_scelti() == {r['impronta']: 'fattura'})
for x in (None, {'impronta': r['impronta'], 'tipo': 'inventato'}, {'impronta': '../x', 'tipo': 'ddt'}, {'impronta': r['impronta']}):
    try:
        SC.tipo(x); t('tipo non valido', False, x)
    except M.Rifiuto:
        t('tipo non valido', True)
SC.tipo({'impronta': r['impronta'], 'tipo': ''})
t('tipo tolto', M.tipi_scelti() == {})
t('niente date nel nome', r['nome_file'] == 'Scansione 1a2b3c4d0000.pdf', r)
t('subito pronta per la ricerca', M._finito({'percorso': f, 'dimensione': len(PDF)}, time.time()))
t('consegnata due volte: una sola', SC.ricevi({'id': ID, 'dati': b64(PDF)})['gia'] and len(os.listdir(GIU)) == 1)
rifiuta('mai sovrascrivere', {'id': ID, 'dati': b64(PDF + b'altro')}, "c'è già un altro file")
t('quella di prima è intatta', open(f, 'rb').read() == PDF and len(os.listdir(GIU)) == 1)
M._scrivi(M._proposte_f(), {'quando': 'x', 'gia': [], 'proposte': [{'impronta': r['impronta'], 'percorso': f, 'cartella': '01 SOCIETA', 'altre': [], 'nome': 'Atto.pdf', 'data': None, 'sicuro': False}]})
M.sposta({'impronta': r['impronta'], 'cartella': '01 SOCIETA', 'nome': 'Atto.pdf'})
t('già in archivio: non torna in Download', SC.ricevi({'id': ID, 'dati': b64(PDF)})['gia'] and os.listdir(GIU) == [])
shutil.rmtree(T, ignore_errors=True)
print('fine')
