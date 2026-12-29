// File nuovi dell'archivio (strumenti/archivio/smista.py, 1.110.0): nomi letti dai moduli, spostamento e annulla su una
// cartella finta. Le prove vere sono in Python (prova_smista.py); qui si leggono i risultati.
import './avvio.mjs';
import { t, sezione, fine } from './aiuto.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const qui = p => fileURLToPath(new URL(p, import.meta.url));

sezione('Proposte, spostamento e annulla');
let r;
for (const p of process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python']) {
  r = spawnSync(p, ['-B', qui('./prova_smista.py'), qui('../strumenti/archivio')], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' } });
  if (!r.error) break;
}
const righe = String(r.stdout || '').split(/\r?\n/);
for (const l of righe) if (/^(ok|NO) /.test(l)) t(l.slice(3), l.startsWith('ok '));
t('arrivate in fondo', righe.includes('fine') && r.status === 0, String(r.stderr || r.error || '').slice(-600));

fine();
