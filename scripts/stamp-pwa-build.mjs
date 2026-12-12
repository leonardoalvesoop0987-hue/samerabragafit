import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const buildId = (
  process.env.PWA_BUILD_ID
  || process.env.VERCEL_GIT_COMMIT_SHA
  || process.env.GITHUB_SHA
  || `local-${Date.now()}`
).replace(/[^A-Za-z0-9._-]/g, '-');
const workerPath = resolve('dist/sw.js');
const worker = await readFile(workerPath, 'utf8');
if (!worker.includes('__PWA_BUILD_ID__')) throw new Error('Identificador PWA ausente em public/sw.js.');
await writeFile(workerPath, worker.replaceAll('__PWA_BUILD_ID__', buildId));
console.log(`PWA exportada para homologação; revisão ${buildId}.`);
