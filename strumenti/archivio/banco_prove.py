r"""Banco delle prove dei modelli dell'IA sul PC (LM Studio), chiesto da Marco il 24/11/2026.

Ogni modello nuovo si prova una volta sola sulle stesse prove; i risultati restano in
ArchivioAzienda\prove-ia\banco.json, così la volta dopo si prova solo il modello nuovo e si confronta con i vecchi.
Le prove si avviano SOLO con il consenso di Marco (mai da un'attività pianificata).

Comandi (da archivio.py):
  python archivio.py banco                     tabella di confronto di tutti i modelli provati
  python archivio.py banco --modello NOME      prova il modello (le prove che gli mancano); NOME anche in parte
        --solo classifica,strumenti          solo alcune prove
        --rifai                              rifà anche quelle già fatte

Prove (versione in VERSIONI: se si cambia una prova si alza il numero e i vecchi risultati di quella prova
restano visibili ma segnati "vecchia"):
  classifica  30 documenti dell'archivio rivisti da Claude, seme 1, metodo archivio (= ia_locale.prova)
  difficili   20 documenti (seme 2) dove le regole avevano sbagliato l'area e Claude l'ha corretta
  estrazione  5 fatture inventate con OCR sporco: due aliquote, nota di credito, ritenuta, fattura emessa da noi
  strumenti   10 domande della chat con 20 strumenti e istruzioni lunghe (~12.000 token, la Guida dell'app):
              date da ricavare, due strumenti di fila, conti sui risultati, un dato che non c'è, un saluto
  conti       totale, media, massimo, differenza e valore del latte su una tabella di 30 giorni
  riassunto   rassegna di 7 notizie: due piazze con prezzi diversi, unità diverse, nessun numero inventato
I dati delle prove sono in banco_dati.py.
Con le prove si misura anche la velocità (token scritti al secondo, secondi per leggere le istruzioni).
I testi delle prove sono inventati (il repository è pubblico); i documenti veri della prova classifica non escono dal PC.
"""
import datetime as dt
import json
import os
import re
import subprocess
import sys
import time
import urllib.error

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import archivio as A  # noqa: E402
import ia_locale as I  # noqa: E402
import banco_dati as D  # noqa: E402

BANCO = os.path.join(I.PROVE, 'banco.json')
VERSIONI = {'classifica': 1, 'difficili': 1, 'estrazione': 2, 'strumenti': 2, 'conti': 1, 'riassunto': 3}
PESI = {'classifica': 25, 'difficili': 15, 'estrazione': 20, 'strumenti': 20, 'conti': 10, 'riassunto': 10}   # per il voto finale (su 100)
CONTESTO = 32768


# --- Archivio dei risultati --------------------------------------------------------------------------

def carica():
    try:
        with open(BANCO, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return {'modelli': {}}


def salva(b):
    os.makedirs(I.PROVE, exist_ok=True)
    tmp = BANCO + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(b, f, ensure_ascii=False, indent=1)
    os.replace(tmp, BANCO)


def voto_classifica(area, tipo, tutto):
    """Area e sottoarea conta doppio; tutto = area, data e controparte insieme giusti."""
    return round((2 * area + tipo + tutto) / 4, 3)


def importa_vecchie(b):
    """Le prove di classificazione già fatte con prova-ia (riepilogo.csv: 30 documenti, seme 1, metodo archivio)."""
    import csv
    riep = os.path.join(I.PROVE, 'riepilogo.csv')
    if not os.path.exists(riep):
        return
    with open(riep, encoding='utf-8-sig') as f:
        for r in csv.DictReader(f, delimiter=';'):
            if r.get('metodo') != 'archivio' or r.get('documenti') != '30' or r.get('seme') != '1':
                continue
            m = b['modelli'].setdefault(r['modello'], {})
            if 'classifica' in m:
                continue
            m['classifica'] = {'versione': 1, 'quando': r['quando'], 'da': 'riepilogo.csv',
                               'voto': voto_classifica(float(r['area']), float(r['tipo']), float(r['tutto'])), 'tutto': float(r['tutto']), 'area': float(r['area']), 'area_princ': float(r['area_princ']),
                               'tipo': float(r['tipo']), 'secondi': float(r['secondi_doc'])}


# --- Domande a LM Studio -----------------------------------------------------------------------------

def domanda(c, nome, messaggi, max_tokens=500, **altro):
    corpo = dict({'model': nome, 'temperature': 0, 'max_tokens': max_tokens, 'stream': False,
                  'messages': messaggi, 'reasoning_effort': 'none'}, **altro)
    t0 = time.time()
    try:
        d = I.http(c['url'] + '/chat/completions', corpo, timeout=1200)
    except urllib.error.HTTPError as e:
        msg = e.read().decode('utf-8', 'replace')[:300]
        if 'response_format' in corpo and e.code == 400:     # schema non accettato: riprova senza
            return domanda(c, nome, messaggi, max_tokens, **{k: v for k, v in altro.items() if k != 'response_format'})
        raise RuntimeError(f'LM Studio ha risposto {e.code}: {msg}')
    sec = time.time() - t0
    msg = d['choices'][0]['message']
    msg['content'] = re.sub(r'<think>[\s\S]*?</think>', '', msg.get('content') or '').strip()
    return msg, sec, d.get('usage') or {}


def json_da(testo):
    m = re.search(r'\{[\s\S]*\}', testo or '')
    if not m:
        return None
    try:
        return json.loads(m[0])
    except ValueError:
        return None


def norm(s):
    return re.sub(r'[^a-z0-9]', '', str(s or '').lower())


def importo(s):
    """'1.375,00' / '1375.00' / 1375 -> 1375.0"""
    if isinstance(s, (int, float)):
        return float(s)
    s = re.sub(r'[^0-9,.-]', '', str(s or ''))
    if ',' in s:
        s = s.replace('.', '').replace(',', '.')
    try:
        return float(s)
    except ValueError:
        return None


# --- Prova: estrazione dei dati di 5 fatture (OCR sporco, due aliquote, nota di credito, ritenuta, fattura nostra)

CAMPI_FATTURA = ('tipo', 'numero', 'data', 'cedente', 'cessionario', 'partita_iva_cedente', 'imponibile', 'iva', 'totale',
                 'ritenuta')
NUMERICI = ('imponibile', 'iva', 'totale', 'ritenuta')


def giudica_fattura(j, v):
    g = {}
    nota = v['tipo'] == 'nota_di_credito'
    for k in CAMPI_FATTURA:
        d, e = j.get(k), v[k]
        if k in NUMERICI:
            x = importo(d) if d is not None else 0.0
            g[k] = x is not None and (abs(x - e) < 0.01 or (nota and abs(abs(x) - abs(e)) < 0.01))
        elif k == 'tipo':
            g[k] = ('credito' in norm(d)) == nota and bool(norm(d))
        elif k in ('cedente', 'cessionario'):
            g[k] = all(p in norm(d) for p in e)
        elif k == 'numero':
            g[k] = norm(e) in norm(d) and len(norm(d)) <= len(norm(e)) + 4
        else:
            g[k] = norm(d) == norm(e)
    return g


def prova_estrazione(c, nome):
    sistema = (f'La nostra azienda è "{D.NOI}" (P.IVA 09876543210). Leggi il testo di un documento contabile letto con '
               "l'OCR (può avere errori: O al posto di 0, l al posto di 1) e rispondi solo con un oggetto JSON con le chiavi: "
               'tipo ("fattura" o "nota_di_credito"), numero, data (AAAA-MM-GG), cedente (chi emette il documento), '
               'cessionario (chi lo riceve), partita_iva_cedente (11 cifre), imponibile, iva (imposta totale), '
               'totale (totale del documento, non il netto a pagare), ritenuta (ritenuta d\'acconto, 0 se non c\'è). '
               'Importi come numeri con il punto per i decimali; per le note di credito importi negativi.')
    schema = {'type': 'json_schema', 'json_schema': {'name': 'fattura', 'strict': True, 'schema': {
        'type': 'object', 'additionalProperties': False, 'required': list(CAMPI_FATTURA),
        'properties': {k: ({'type': ['number', 'null']} if k in NUMERICI else {'type': ['string', 'null']})
                       for k in CAMPI_FATTURA}}}}
    giusti = tot = 0
    righe, vel, secondi = [], [], 0
    for i, (testo, attesi) in enumerate(D.FATTURE, 1):
        msg, sec, uso = domanda(c, nome, [{'role': 'system', 'content': sistema}, {'role': 'user', 'content': testo}],
                                max_tokens=500, response_format=schema)
        g = giudica_fattura(json_da(msg['content']) or {}, attesi)
        giusti += sum(g.values()); tot += len(g); secondi += sec
        if sec and uso.get('completion_tokens'):
            vel.append(uso['completion_tokens'] / sec)
        sbagliati = [k for k, x in g.items() if not x]
        print(f'    fattura {i}: {sum(g.values())}/{len(g)}' + (f'  sbagliati: {", ".join(sbagliati)}' if sbagliati else ''))
        righe.append({'fattura': i, 'giusti': g, 'risposta': msg['content'][:600], 'secondi': round(sec, 1)})
    voto = giusti / tot
    print(f'  estrazione: {giusti}/{tot} campi giusti ({secondi:.0f} s)')
    return {'voto': round(voto, 3), 'righe': righe, 'secondi': round(secondi, 1),
            'token_scritti_s': round(sum(vel) / len(vel), 1) if vel else None}


# --- Prova: chat con 20 strumenti e istruzioni lunghe (date da ricavare, due strumenti, dato che non c'è) ---

def prova_strumenti(c, nome):
    sistema = D.istruzioni_chat()
    giusti, righe, prima, vel = 0, [], None, []
    for i, (testo, controllo) in enumerate(D.CASI):
        messaggi = [{'role': 'system', 'content': sistema}, {'role': 'user', 'content': testo}]
        chiamate, finale, sec_tot = [], '', 0
        for _giro in range(4):
            msg, sec, uso = domanda(c, nome, messaggi, max_tokens=400, tools=D.STRUMENTI, tool_choice='auto')
            sec_tot += sec
            if prima is None:
                prima = round(sec, 1)
            elif sec and uso.get('completion_tokens'):
                vel.append(uso['completion_tokens'] / sec)
            tc = msg.get('tool_calls') or []
            if not tc:
                finale = msg.get('content') or ''
                break
            messaggi.append({'role': 'assistant', 'content': msg.get('content') or '', 'tool_calls': tc})
            for t in tc:
                try:
                    a = json.loads(t['function'].get('arguments') or '{}')
                except ValueError:
                    a = {}
                chiamate.append((t['function']['name'], a))
                messaggi.append({'role': 'tool', 'tool_call_id': t.get('id') or '',
                                 'content': json.dumps(D.risultato(t['function']['name'], a), ensure_ascii=False)})
        ok = bool(controllo(chiamate, finale))
        giusti += ok
        righe.append({'domanda': testo, 'chiamate': chiamate, 'finale': finale[:400], 'ok': ok, 'secondi': round(sec_tot, 1)})
        usati = ', '.join(f'{n}{json.dumps(a, ensure_ascii=False)}' for n, a in chiamate)[:70] or '(nessuno)'
        print(f'    {"ok" if ok else "NO":<3} {testo[:48]:<48} -> {usati}')
        if not ok:
            print(f'        risposta: {finale[:150]!r}')
    voto = giusti / len(D.CASI)
    print(f'  strumenti: {giusti}/{len(D.CASI)} giusti (prima lettura delle istruzioni {prima} s)')
    return {'voto': round(voto, 3), 'righe': righe, 'prima_lettura_s': prima,
            'token_scritti_s': round(sum(vel) / len(vel), 1) if vel else None}


# --- Prova: conti su una tabella di dati -------------------------------------------------------------

def prova_conti(c, nome):
    attesi = D.attesi_conti()
    msg, sec, uso = domanda(c, nome, [{'role': 'user', 'content': D.domanda_conti()}], max_tokens=300,
                            response_format={'type': 'json_schema', 'json_schema': {'name': 'conti', 'strict': True, 'schema': {
                                'type': 'object', 'additionalProperties': False, 'required': list(attesi),
                                'properties': {k: {'type': 'number'} for k in attesi}}}})
    j = json_da(msg['content']) or {}
    g = {}
    for k, e in attesi.items():
        x = importo(j.get(k)) if j.get(k) is not None else None
        g[k] = x is not None and abs(x - e) <= (1.0 if k == 'valore_euro' else 0.05 if k == 'media' else 0.5)
    print(f'  conti: {sum(g.values())}/{len(g)} giusti ({sec:.0f} s)  attesi {attesi}  risposta {msg["content"][:160]!r}')
    return {'voto': round(sum(g.values()) / len(g), 3), 'giusti': g, 'attesi': attesi, 'risposta': msg['content'][:400],
            'secondi': round(sec, 1)}


# --- Prova: rassegna di 7 notizie (due piazze con prezzi diversi, unità diverse, una notizia che non c'entra)

ITALIANE = {'il', 'la', 'di', 'che', 'e', 'per', 'del', 'della', 'con', 'un', 'una', 'sono', 'è', 'in', 'al', 'le', 'dei', 'si', 'non'}
INGLESI = {'the', 'and', 'of', 'price', 'milk', 'with', 'is', 'are'}


def prova_riassunto(c, nome):
    sistema = ('Sei un giornalista agricolo che scrive per un allevatore di vacche da latte. Leggi le notizie e rispondi solo '
               'con un oggetto JSON con le chiavi "titolo" (una riga), "punti" (da 3 a 6 frasi brevi in italiano semplice, '
               'con i numeri importanti e l\'unità di misura; se due fonti danno prezzi diversi riportali tutti e due) e '
               '"prospettive" (al massimo 50 parole: cosa vuol dire per la stalla). Non inventare numeri.')
    testo = '\n\n'.join(f'Notizia {i + 1} ({t}): {n}' for i, (t, n) in enumerate(D.NOTIZIE))
    schema = {'type': 'json_schema', 'json_schema': {'name': 'rassegna', 'strict': True, 'schema': {
        'type': 'object', 'additionalProperties': False, 'required': ['titolo', 'punti', 'prospettive'],
        'properties': {'titolo': {'type': 'string'}, 'punti': {'type': 'array', 'items': {'type': 'string'}},
                       'prospettive': {'type': 'string'}}}}}
    msg, sec, uso = domanda(c, nome, [{'role': 'system', 'content': sistema}, {'role': 'user', 'content': testo}],
                            max_tokens=900, response_format=schema)
    j = json_da(msg['content'])
    punti = {}
    punti['json'] = bool(j) and isinstance(j.get('punti'), list) and bool(j['punti']) and \
        all(isinstance(j.get(k), str) and j[k].strip() for k in ('titolo', 'prospettive'))
    j = j or {}
    elenco = [str(p) for p in (j.get('punti') or [])] if isinstance(j.get('punti'), list) else []
    tutto = ' '.join([str(j.get('titolo') or ''), *elenco, str(j.get('prospettive') or '')])
    parole = re.findall(r"[a-zàèéìòù]+", tutto.lower())
    punti['italiano'] = bool(parole) and sum(p in ITALIANE for p in parole) / len(parole) > 0.12 \
        and sum(p in INGLESI for p in parole) <= 1
    basso = tutto.lower()
    piatto = re.sub(r'\s', '', basso)
    fatti = sum(any(f in basso or re.sub(r'\s', '', f) in piatto for f in v) for v in D.FATTI)
    punti['fatti'] = fatti / len(D.FATTI)
    fonte = norm(' '.join(n for _, n in D.NOTIZIE))
    inventati = [n for n in re.findall(r'\d+(?:[.,]\d+)*', tutto) if norm(n) not in fonte and norm(n) not in D.RICAVATI]
    punti['niente_inventato'] = not inventati
    punti['misura'] = 3 <= len(elenco) <= 6 and all(len(p.split()) <= 45 for p in elenco) and \
        len(str(j.get('prospettive') or '').split()) <= 70
    voto = (punti['json'] + punti['italiano'] + punti['fatti'] * 3 + punti['niente_inventato'] * 2 + punti['misura']) / 8
    print(f'  riassunto: JSON {"sì" if punti["json"] else "no"}, italiano {"sì" if punti["italiano"] else "no"}, '
          f'fatti {fatti}/{len(D.FATTI)}, numeri inventati {inventati or "nessuno"}, misura {"ok" if punti["misura"] else "no"} '
          f'({sec:.0f} s)')
    return {'voto': round(voto, 3), 'punti': punti, 'inventati': inventati, 'risposta': msg['content'][:1500],
            'secondi': round(sec, 1),
            'token_scritti_s': round(uso.get('completion_tokens', 0) / sec, 1) if sec else None}


# --- Prove: classificazione dei documenti veri (quella di prova-ia) ----------------------------------

def _classifica(nome, n, seme, candidati=None):
    vecchio = sys.argv
    sys.argv = ['archivio.py', 'prova-ia', '--prova', str(n), '--seme', str(seme), '--metodo', 'archivio', '--modello', nome]
    try:
        r = I.prova(candidati)
    finally:
        sys.argv = vecchio
    if not r:
        raise RuntimeError('la prova di classificazione non è partita')
    if r.get('errori'):        # LM Studio non ha risposto: la prova non vale, si rifà
        raise RuntimeError(f"LM Studio non ha risposto a {r['errori']} documenti su {r['documenti']}")
    return {'voto': voto_classifica(r['area'], r['tipo'], r['tutto']), 'tutto': r['tutto'], 'area': r['area'],
            'area_princ': r['area_princ'], 'tipo': r['tipo'], 'secondi': r['secondi'], 'documenti': r['documenti']}


def prova_classifica(c, nome):
    return _classifica(nome, 30, 1)


def difficili():
    """Documenti dove le regole avevano sbagliato l'area e Claude l'ha corretta (registro 'correzione' di claude)."""
    db = A.apri_db()
    codici = A.codici_aree()
    ids = set()
    for r in db.execute("SELECT r.impronta, r.dettagli FROM registro r WHERE r.chi='claude' AND r.azione='correzione'"):
        try:
            d = json.loads(r['dettagli'] or '{}')
        except ValueError:
            continue
        a = (d.get('dopo') or {}).get('a')
        prima = (d.get('prima') or {}).get('area')
        if a and a in codici and prima and codici[a][0] != prima:
            ids.add(r['impronta'])
    righe = db.execute(
        "SELECT c.rowid, c.impronta FROM contenuti c WHERE c.classificato_da='claude' AND c.stato != 'riservato' "
        "AND c.area IS NOT NULL AND EXISTS (SELECT 1 FROM file f WHERE f.impronta=c.impronta AND f.presente=1)").fetchall()
    db.close()
    return sorted(r[0] for r in righe if r[1] in ids)


def prova_difficili(c, nome):
    cand = difficili()
    if len(cand) < 20:
        raise RuntimeError(f'solo {len(cand)} documenti difficili')
    return _classifica(nome, 20, 2, cand)


PROVE = {'classifica': prova_classifica, 'difficili': prova_difficili, 'estrazione': prova_estrazione,
         'strumenti': prova_strumenti, 'conti': prova_conti, 'riassunto': prova_riassunto}


# --- Modello: trova, carica, togli -------------------------------------------------------------------

def trova_modello(c, nome):
    modelli = [m[0] for m in I.elenco_modelli(c['url']) if m[1] in ('llm', 'vlm')]
    esatto = [m for m in modelli if m == nome]
    simili = esatto or [m for m in modelli if norm(nome) in norm(m)]
    if len(simili) != 1:
        print(f'Modello "{nome}": ' + ('non trovato' if not simili else 'più di uno: ' + ', '.join(simili))
              + '. In LM Studio ci sono: ' + ', '.join(modelli))
        return None
    return simili[0]


def carica_modello(nome):
    subprocess.run([I.LMS, 'unload', '--all'], capture_output=True, timeout=180)   # 32 GB non bastano per due
    print(f'LM Studio: carico {nome} con contesto {CONTESTO}...')
    r = subprocess.run([I.LMS, 'load', nome, '--context-length', str(CONTESTO), '--ttl', '3600', '-y'],
                       capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=900)
    if r.returncode != 0:
        raise RuntimeError('non riesco a caricarlo: ' + (r.stderr or r.stdout).strip()[-400:])
    I.CARICATI.append(nome)


def dimensione_gb(nome):
    """Peso dei file del modello sul disco (dalla cartella di LM Studio)."""
    base = os.path.join(os.path.expanduser('~'), '.lmstudio', 'models')
    chiave = norm(nome.split('/')[-1])
    tot = 0
    for rad, _, files in os.walk(base):
        for f in files:
            if f.endswith('.gguf') and not f.startswith('mmproj') and chiave[:12] and chiave[:12] in norm(f):
                tot += os.path.getsize(os.path.join(rad, f))
    return round(tot / 1024 ** 3, 1) if tot else None


# --- Comandi -----------------------------------------------------------------------------------------

def esegui(nome_dato, solo=None, rifai=False):
    if os.path.exists(os.path.join(A.DATI, 'aggiorna.lock')):
        print("C'è un giro dell'archivio in corso (aggiorna.lock): riprova quando ha finito.")
        return
    c = I.impostazioni()
    if not I.acceso(c['url']) and os.path.exists(I.LMS):
        print('LM Studio: accendo il server...')
        subprocess.run([I.LMS, 'server', 'start'], capture_output=True, timeout=120)
        for _ in range(30):
            if I.acceso(c['url']):
                break
            time.sleep(1)
    if not I.acceso(c['url']):
        print(f'LM Studio non risponde su {c["url"]}.'); return
    nome = trova_modello(c, nome_dato)
    if not nome:
        return
    b = carica(); importa_vecchie(b)
    fatte = b['modelli'].setdefault(nome, {})
    da_fare = [p for p in (solo or PROVE) if p in PROVE and
               (rifai or fatte.get(p, {}).get('versione') != VERSIONI[p] or fatte.get(p, {}).get('errore'))]
    if not da_fare:
        print(f'{nome}: tutte le prove sono già fatte. Usa --rifai per rifarle.'); return confronto(b)
    print(f'Modello: {nome}   prove: {", ".join(da_fare)}')
    # tiene lo stesso blocco del giro dell'archivio: intanto il giro automatico non carica un secondo modello
    blocco = os.path.join(A.DATI, 'aggiorna.lock')
    if os.path.exists(blocco):
        print("C'è un giro dell'archivio in corso (aggiorna.lock): riprova quando ha finito."); return
    with open(blocco, 'w') as f:
        f.write(str(os.getpid()))
    try:
        carica_modello(nome)
        domanda(c, nome, [{'role': 'user', 'content': 'Rispondi solo: pronto'}], max_tokens=10)   # prima risposta
        for p in da_fare:
            print(f'\n== {p} ==')
            t0 = time.time()
            try:
                r = PROVE[p](c, nome)
            except (RuntimeError, OSError, KeyError, ValueError) as e:
                print(f'  errore: {e}')
                r = {'voto': 0.0, 'errore': str(e)[:400]}
            r.update(versione=VERSIONI[p], quando=dt.datetime.now().strftime('%Y-%m-%d %H:%M'),
                     durata_s=round(time.time() - t0))
            if fatte.get(p) and fatte[p].get('versione') != VERSIONI[p]:      # la versione vecchia resta da parte
                fatte.setdefault('_vecchie', {})[f"{p}_v{fatte[p].get('versione')}"] = fatte[p]
            fatte[p] = r
            fatte['_gb'] = dimensione_gb(nome)
            salva(b)                                   # dopo ogni prova: se si ferma, quelle fatte restano
    finally:
        I.scarica_caricati()
        try:
            with open(blocco) as f:
                mio = f.read().strip() == str(os.getpid())
            if mio:
                os.remove(blocco)
        except OSError:
            pass
    print()
    confronto(b)


def voto_finale(m):
    tot = pesi = 0
    for p, w in PESI.items():
        r = m.get(p)
        if r and r.get('versione') == VERSIONI[p]:
            tot += r['voto'] * w; pesi += w
    return round(100 * tot / pesi) if pesi == sum(PESI.values()) else None


def confronto(b=None):
    if b is None:
        b = carica(); importa_vecchie(b); salva(b)
    if not b['modelli']:
        print('Nessun modello provato. Per provarne uno: python archivio.py banco --modello NOME'); return
    def cella(m, k):
        r = m.get(k)
        if not r:
            return '-'
        if r.get('errore'):
            return 'errore'
        v = f'{r["voto"]:.0%}'
        return v if r.get('versione') == VERSIONI[k] else f'({v})'
    corti = {'classifica': 'classif', 'difficili': 'diffic', 'estrazione': 'fatture', 'strumenti': 'chat',
             'conti': 'conti', 'riassunto': 'notizie'}
    print(f'{"modello":<34}{"GB":>5}' + ''.join(f'{corti[k]:>9}' for k in PROVE) + f'{"tok/s":>7}{"VOTO":>6}')
    righe = []
    for nome, m in b['modelli'].items():
        vel = [m[k].get('token_scritti_s') for k in ('strumenti', 'estrazione', 'riassunto')
               if m.get(k) and m[k].get('token_scritti_s') and m[k].get('versione') == VERSIONI[k]]
        v = voto_finale(m)
        righe.append((v if v is not None else -1, nome, m, vel))
    for v, nome, m, vel in sorted(righe, key=lambda x: -x[0]):
        print(f'{nome[:33]:<34}{(m.get("_gb") or "-"):>5}' + ''.join(f'{cella(m, k):>9}' for k in PROVE)
              + f'{(f"{sum(vel) / len(vel):.1f}" if vel else "-"):>7}{(str(v) if v >= 0 else "-"):>6}')
    print('\nVOTO su 100 = ' + ', '.join(f'{corti[k]} {w}%' for k, w in PESI.items()) + ' (solo con tutte le prove fatte).')
    print('(fra parentesi) = fatta con una versione precedente della prova: non conta nel voto.')
    print(f'Dettagli: {BANCO}')


def comando():
    if '--modello' in sys.argv:
        nome = I.arg('--modello')
        solo = I.arg('--solo')
        esegui(nome, solo.split(',') if solo else None, '--rifai' in sys.argv)
    else:
        confronto()
