// Opens the program (the installed .exe if a path is given), makes a voice, and checks the sound and the saved characters.
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const exe = process.argv[2] || require('electron'), out = path.join(__dirname, '../dist-test'), PORT = 9377;
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-editor-'));
const wait = ms => new Promise(r => setTimeout(r, ms));

// Starts the program the way Windows would and looks at its window from outside.
async function start() {
  const args = ['--user-data-dir=' + data, '--remote-debugging-port=' + PORT, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])];
  if (!process.argv[2]) args.unshift(path.join(__dirname, '..'));
  const proc = spawn(exe, args, { stdio: 'inherit' }), ended = new Promise(r => proc.once('exit', r));
  for (let i = 0; i < 60; i++) {
    const browser = await chromium.connectOverCDP('http://127.0.0.1:' + PORT).catch(() => null);
    const page = browser?.contexts()[0]?.pages().find(p => p.url().startsWith('app://'));
    if (page) return { page, close: async () => { await page.evaluate(() => window.close()).catch(() => {}); await Promise.race([ended, wait(20000).then(() => { proc.kill(); throw new Error('it did not close'); })]); } };
    await browser?.close(); await wait(1000);
  }
  proc.kill(); throw new Error('the window did not open');
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  let app = await start(), page = app.page;
  page.on('console', m => console.log('page:', m.text().slice(0, 300)));
  await page.waitForSelector('#xplay');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(out, 'window.png') });
  console.log('several cores:', await page.evaluate(() => crossOriginIsolated), '| Inter font:', await page.evaluate(() => document.fonts.load('16px Inter').then(f => f.length > 0)));
  if (process.env.WINDOW_ONLY) { await app.close(); return; }

  const wav = path.join(out, 'voice.wav');
  // Takes the finished WAV from the page instead of answering Windows' save box.
  await page.evaluate(() => { const real = URL.createObjectURL; URL.createObjectURL = b => { if (b.type === 'audio/wav') window.madeWav = b; return real(b); }; HTMLAnchorElement.prototype.click = () => {}; });
  await page.fill('#xt', 'Hello, I am a voice made on this computer.');
  const t = Date.now();
  await page.click('#xwav');
  while (!await page.evaluate(() => !!window.madeWav)) {
    if (Date.now() - t > 240000) throw new Error('No voice was made. The page says: ' + await page.innerText('#ed') + ' | ' + await page.innerText('#engtxt'));
    await wait(500);
  }
  fs.writeFileSync(wav, Buffer.from(await page.evaluate(async () => { const u = new Uint8Array(await window.madeWav.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }), 'base64'));
  const b = fs.readFileSync(wav), rate = b.readUInt32LE(24), bytes = b.readUInt32LE(28), secs = (b.length - 44) / bytes;
  const size = b.readUInt16LE(34) / 8; // bytes per sample
  let peak = 0; for (let i = 44; i + size <= b.length; i += size) peak = Math.max(peak, Math.abs(b.readIntLE(i, size)) / 2 ** (8 * size - 1));
  console.log(`voice made in ${((Date.now() - t) / 1000).toFixed(1)} s: ${secs.toFixed(2)} s long, ${rate} Hz, peak ${peak.toFixed(2)}`);
  assert(secs > 1.5 && secs < 10, 'length'); assert(peak > 0.1, 'silent');
  await page.screenshot({ path: path.join(out, 'after-voice.png') });

  await page.fill('#xn', 'Kept After Closing'); await page.waitForTimeout(500); await app.close();
  app = await start(); page = app.page; await page.waitForSelector('#xplay');
  assert((await page.innerText('#list')).includes('Kept After Closing'), 'characters are not kept');
  console.log('characters are kept after closing'); await app.close();
})().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
