import { existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

const binDir = 'node_modules/.bin';

if (!existsSync(binDir)) {
  console.log('[Joulupukki Race] Dependências ausentes. Instalando com npm...');
  execSync('npm install --no-audit --no-fund', { stdio: 'inherit' });
}
