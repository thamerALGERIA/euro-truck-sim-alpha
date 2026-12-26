import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcDist = resolve(root, 'dist');
const androidAssets = resolve(root, 'android/app/src/main/assets/www');

if (!existsSync(srcDist)) {
  console.error('dist/ does not exist. Run "npm run build" first.');
  process.exit(1);
}

rmSync(androidAssets, { recursive: true, force: true });
mkdirSync(androidAssets, { recursive: true });
cpSync(srcDist, androidAssets, { recursive: true });
console.log(`Synced ${srcDist} -> ${androidAssets}`);
