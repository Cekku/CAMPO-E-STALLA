/* Nomi proposti dall'archivio del PC (strumenti/archivio/nomi.py): fatture di acquisto con la data davanti, di vendita con numero, mese e giorno, gli altri con la data in fondo, mai l'importo. Dati inventati. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { puntiFattura, trovaNelCatalogo } from '../js/conti/originali.js';

const CASI = [
  [['2024-06-25', 2024, 'Fattura-elettronica', 'Ditta-Prova', 'n-24AB-05210-Gasolio-auto-1.450,20EUR'], '2024-06-25 - Ditta Prova - n 24AB-05210'],
  [['2024-06-25', 2024, 'Nota-di-credito', 'Ditta-Prova', 'n-1596-150EUR'], '2024-06-25 - Ditta Prova - Nota di credito - n 1596'],
  [['2024-06-25', 2024, 'Fattura', 'Ditta-Prova', 'Gasolio-auto-150EUR'], '2024-06-25 - Ditta Prova - Gasolio auto'],
  [['2024-06-25', 2024, 'Fattura', 'Cliente-Prova', 'n-13-06-Letame-150EUR', true], '13 - Giugno 25 - Cliente Prova - Letame'],
  [['2024-06-25', 2024, 'Fattura', 'Cliente-Prova', '150EUR', true], 'Giugno 25 - Cliente Prova'],
  [['2024-06', 2024, 'Fattura', 'Ditta-Prova', 'n-12'], 'Ditta Prova - n 12 - 2024-06'],
  [['2022-06-13', 2022, 'Bonifico', 'Mario-Rossi', 'Stipendio-maggio-2022-1.400EUR'], 'Stipendio maggio 2022 - Mario Rossi - bonifico - 2022-06-13'],
  [['2023-09', 2023, 'Busta-paga', 'Mario-Rossi', 'settembre-2023'], 'Busta paga - Mario Rossi - Settembre 2023 - 2023-09'],
  [[null, 2024, 'F24', null, 'IMU-acconto-300EUR'], 'F24 - IMU acconto - 2024'],
  [['2024-06-25', 2024, null, null, null], null],
];

test('archivio: nomi proposti: acquisti con la data davanti, vendite con numero, mese e giorno, gli altri con la data in fondo', () => {
  const dir = fileURLToPath(new URL('../strumenti/archivio', import.meta.url));
  const py = 'import sys,json; sys.path.insert(0,sys.argv[1]); import nomi; print(json.dumps([nomi.componi(*c[:5],".pdf",*c[5:]) for c in json.loads(sys.argv[2])]))';
  let r;
  for (const p of process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python']) { r = spawnSync(p, ['-B', '-c', py, dir, JSON.stringify(CASI.map(c => c[0]))], { encoding: 'utf8' }); if (!r.error) break; }
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), CASI.map(c => c[1]));
});

test('conti: con i nomi "Aprile 27 - Ditta" il giorno non vale come numero e l\'anno diverso non si abbina', () => {
  const d = { impronta: 'a', codice: '03.1', tipo: 'Fattura', controparte: 'Ditta-Prova', data: '2024-04-27', nome_file: 'Aprile 27 - Ditta Prova.pdf', nome_proposto: 'Aprile 27 - Ditta Prova - n 512.pdf' };
  assert.ok(!puntiFattura({ numero: '27', controparte: 'Ditta Prova', data: '2024-04-27' }, d).perche.includes('numero'));
  assert.ok(puntiFattura({ numero: '512', controparte: 'Ditta Prova', data: '2024-04-27' }, d).perche.includes('numero'));
  const v = { ...d, controparte: 'Cliente-Prova', nome_file: '16 - Agosto 31 - Cliente Prova.pdf', nome_proposto: '16 - Agosto 31 - Cliente Prova.pdf', data: '2024-08-31' };
  const num = (numero, data) => puntiFattura({ numero, controparte: 'Cliente Prova', data }, v).perche.includes('numero');
  assert.ok(num('16/06', '2024-08-31')); assert.ok(num('16', '2024-08-31'));
  assert.ok(!num('16/06', '2023-08-31')); assert.ok(!num('31/06', '2024-08-31'));
  const g = data => ({ file: 'Aprile 27 - Ditta Prova.pdf', regs: [{ fatt: { numero: '9', controparte: 'Ditta Prova', data } }] });
  assert.equal(trovaNelCatalogo(g('2024-04-27'), [d]).d, d);
  assert.equal(trovaNelCatalogo(g('2021-04-27'), [d]), null);
});

test('archivio: vendite uguali di anni diversi non sono doppioni, nello stesso anno sì', () => {
  const dir = fileURLToPath(new URL('../strumenti/archivio', import.meta.url));
  const py = 'import sys,json; sys.path.insert(0,sys.argv[1]); import nomi; n="8 - Aprile 30 - Cliente"; print(json.dumps(list(nomi.numera({1:(n,".pdf",False,2024),2:(n,".pdf",False,2025),3:(n,".pdf",False,2025),4:("a",".pdf",False)}).values())))';
  let r;
  for (const p of process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python']) { r = spawnSync(p, ['-B', '-c', py, dir], { encoding: 'utf8' }); if (!r.error) break; }
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), ['8 - Aprile 30 - Cliente.pdf', '8 - Aprile 30 - Cliente.pdf', '8 - Aprile 30 - Cliente (2).pdf', 'a.pdf']);
});
