const { readFile, mkdir, writeFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const { resolve } = require('node:path');
const { tmpdir } = require('node:os');
const puppeteer = require('puppeteer-core');

const catalogFile = resolve(__dirname, '../CURADORIA_SHORTS_EXERCICIOS_SAMERA.md');
const framePositions = [0.06, 0.23, 0.40, 0.57, 0.74, 0.94];
const shortId = /^[A-Za-z0-9_-]{11}$/;
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

async function createReviewServer() {
  const server = createServer((request, response) => {
    const id = request.url.slice(1);
    if (!shortId.test(id)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
    response.end(`<style>body{margin:0;background:#000}iframe{border:0}</style><iframe width="360" height="408" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media" src="https://www.youtube.com/embed/${id}?autoplay=1&mute=1&controls=0"></iframe>`);
  });
  await new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', done);
  });
  return server;
}

async function capture(browser, origin, candidate) {
  const page = await browser.newPage();
  const result = { ...candidate, frames: [] };
  try {
    await page.setViewport({ width: 360, height: 408 });
    await page.goto(`${origin}/${candidate.id}`, { waitUntil: 'domcontentloaded', timeout: 12000 });
    const player = await (await page.$('iframe')).contentFrame();
    await player.waitForFunction(() => {
      const video = document.querySelector('video');
      return Boolean(video?.videoWidth && video.readyState >= 2);
    }, { timeout: 16000 });
    const video = await player.$('video');
    result.duration = await video.evaluate((element) => {
      element.pause();
      return element.duration;
    });
    for (const position of framePositions) {
      const timestamp = Number((result.duration * position).toFixed(2));
      const resolvedTime = await video.evaluate((element, target) => new Promise((done) => {
        const onSeeked = () => {
          clearTimeout(timer);
          done(element.readyState >= 2 ? element.currentTime : null);
        };
        const timer = setTimeout(() => {
          element.removeEventListener('seeked', onSeeked);
          done(null);
        }, 2500);
        element.addEventListener('seeked', onSeeked, { once: true });
        element.currentTime = target;
      }), timestamp);
      if (resolvedTime === null) continue;
      const snapshot = await page.screenshot({ type: 'jpeg', quality: 70, encoding: 'base64' });
      result.frames.push({ seconds: Number(resolvedTime.toFixed(2)), snapshot });
    }
  } catch (error) {
    result.error = error.message;
  } finally {
    await page.close();
  }
  return result;
}

async function renderSheet(browser, batch, outputPath) {
  const page = await browser.newPage();
  try {
    await page.setViewport({ width: 1010, height: 760 });
    const rows = batch.map(({ name, id, duration, frames, error }) => `
      <section><h2>${escapeHtml(name)} · ${escapeHtml(id)} · ${duration?.toFixed(1) ?? '?'} s</h2>
      ${error ? `<p>${escapeHtml(error)}</p>` : ''}<div>${frames.map(({ seconds, snapshot }) => `
        <figure><img src="data:image/jpeg;base64,${snapshot}"><figcaption>${seconds} s</figcaption></figure>`).join('')}</div></section>`);
    await page.setContent(`<style>
      body{margin:12px;background:#eee;font:13px system-ui;color:#171717}section{margin-bottom:12px}
      h2{font-size:15px;margin:0 0 4px}section>div{display:flex;gap:8px}
      figure{margin:0}img{width:153px;height:173px;object-fit:contain;background:#000}
      figcaption{margin-top:2px}</style>${rows.join('')}`);
    await page.screenshot({ path: outputPath, type: 'jpeg', quality: 84, fullPage: true });
  } finally {
    await page.close();
  }
}

async function main() {
  const browserPath = process.env.SAMERA_REVIEW_CHROME;
  if (!browserPath) throw new Error('Defina SAMERA_REVIEW_CHROME com o caminho do Chrome ou Edge.');
  const selectedMode = process.argv.includes('--selected');
  const [start = '1', count = '8'] = process.argv.slice(2).filter((arg) => arg !== '--selected');
  const first = Number(start);
  const length = Number(count);
  if (!Number.isInteger(first) || first < 1 || !Number.isInteger(length) || length < 1 || length > 20) {
    throw new Error('Informe a linha inicial e um lote entre 1 e 20.');
  }
  const catalog = selectedMode
    ? (await readFile(resolve(__dirname, '../PLANO_GESTAO_DE_TREINOS_SAMERA.md'), 'utf8')).split('#### Shorts selecionados por análise visual do vidIQ')[1].split('### Vínculo com o catálogo')[0]
    : await readFile(catalogFile, 'utf8');
  const pattern = selectedMode
    ? /^\| ([^|]+) \| .*?https:\/\/www\.youtube\.com\/shorts\/([\w-]{11})\)/gm
    : /^\| ([^|]+) \| [^|]+\| .*?https:\/\/www\.youtube\.com\/(?:shorts\/|watch\?v=)([\w-]{11})\)/gm;
  const candidates = [...catalog.matchAll(pattern)]
    .map(([, name, id]) => ({ name: name.trim(), id }));
  const selected = candidates.slice(first - 1, first - 1 + length);
  if (!selected.length) throw new Error('Não há candidatos nesse intervalo.');
  const output = resolve(process.env.SAMERA_REVIEW_OUTPUT ?? resolve(tmpdir(), 'samera-revisao-shorts'));
  await mkdir(output, { recursive: true });
  const server = await createReviewServer();
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath: browserPath, headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const summary = [];
    for (let index = 0; index < selected.length; index += 4) {
      const rows = [];
      for (const candidate of selected.slice(index, index + 4)) rows.push(await capture(browser, origin, candidate));
      const imagePath = resolve(output, `${selectedMode ? 'selecionados-' : ''}prancha-${first + index}.jpg`);
      await renderSheet(browser, rows, imagePath);
      for (const { frames, ...row } of rows) summary.push({ ...row, imagePath, timestamps: frames.map(({ seconds }) => seconds) });
      console.log(imagePath);
    }
    await writeFile(resolve(output, `${selectedMode ? 'selecionados-' : ''}lote-${first}.json`), JSON.stringify(summary, null, 2));
  } finally {
    await browser?.close();
    server.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
