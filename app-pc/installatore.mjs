// Crea l'installatore di Windows (dist/Campo-e-Stalla-PC-Setup.exe e latest.yml per gli aggiornamenti)
// con la versione dell'app (js/version.js): programma e pagine hanno sempre lo stesso numero.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const qui = dirname(fileURLToPath(import.meta.url));
const v = (readFileSync(join(qui, '..', 'js', 'version.js'), 'utf8').match(/VERSION = '([\d.]+)'/) || [])[1];
if (!v) throw new Error('Versione non trovata in js/version.js');
const cli = join(qui, 'node_modules', 'electron-builder', 'cli.js');
execFileSync(process.execPath, [cli, '--win', '--x64', '--publish', 'never', `-c.extraMetadata.version=${v}`], { cwd: qui, stdio: 'inherit' });
console.log(`Installatore ${v} in ${join(qui, 'dist')}`);
