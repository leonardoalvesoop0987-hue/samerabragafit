import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

const buildId = (
  process.env.PWA_BUILD_ID
  || [process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA, process.env.VERCEL_URL].filter(Boolean).join('-')
  || `local-${Date.now()}`
).replace(/[^A-Za-z0-9._-]/g, '-');
const workerPath = resolve('dist/sw.js');
const worker = await readFile(workerPath, 'utf8');
if (!worker.includes('__PWA_BUILD_ID__')) throw new Error('Identificador PWA ausente em public/sw.js.');
const dist = resolve('dist');
async function shellAssets(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const paths = await Promise.all(entries.map(async (entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return shellAssets(path);
    if (!/\.(?:js|mjs|css|wasm|woff2?|ttf|otf)$/i.test(entry.name) || path === workerPath) return [];
    return ['/' + relative(dist, path).split('\\').join('/')];
  }));
  return paths.flat();
}
const assets = await shellAssets(dist);
await writeFile(workerPath, worker
  .replaceAll('__PWA_BUILD_ID__', buildId)
  .replace("['__PWA_SHELL_ASSETS__']", JSON.stringify(assets)));
console.log(`PWA exportada para homologação; revisão ${buildId}.`);
