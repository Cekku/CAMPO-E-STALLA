/* Nomi proposti dall'archivio del PC (strumenti/archivio/nomi.py): contenuto davanti, data in fondo, mai l'importo. Dati inventati. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CASI = [
  [['2024-06-25', 2024, 'Fattura-elettronica', 'Ditta-Prova', 'n-24AB-05210-Gasolio-auto-1.450,20EUR'], 'Ditta Prova - Gasolio auto - n 24AB-05210 - 2024-06-25'],
  [['2024-06-25', 2024, 'Nota-di-credito', 'Ditta-Prova', 'n-1596-150EUR'], 'Ditta Prova - Nota di credito - n 1596 - 2024-06-25'],
  [['2022-06-13', 2022, 'Bonifico', 'Mario-Rossi', 'Stipendio-maggio-2022-1.400EUR'], 'Stipendio maggio 2022 - Mario Rossi - bonifico - 2022-06-13'],
  [['2023-09', 2023, 'Busta-paga', 'Mario-Rossi', 'settembre-2023'], 'Busta paga - Mario Rossi - Settembre 2023 - 2023-09'],
  [[null, 2024, 'F24', null, 'IMU-acconto-300EUR'], 'F24 - IMU acconto - 2024'],
  [['2024-06-25', 2024, null, null, null], null],
];

test('archivio: i nomi proposti hanno il contenuto davanti e la data in fondo', () => {
  const dir = fileURLToPath(new URL('../strumenti/archivio', import.meta.url));
  const py = 'import sys,json; sys.path.insert(0,sys.argv[1]); import nomi; print(json.dumps([nomi.componi(*c,".pdf") for c in json.loads(sys.argv[2])]))';
  let r;
  for (const p of process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python']) { r = spawnSync(p, ['-B', '-c', py, dir, JSON.stringify(CASI.map(c => c[0]))], { encoding: 'utf8' }); if (!r.error) break; }
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), CASI.map(c => c[1]));
});
