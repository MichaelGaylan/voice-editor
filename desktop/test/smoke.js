// Opens the program (the installed .exe if a path is given), makes a voice, and checks the sound and the saved characters.
const { _electron } = require('playwright-core');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const exe = process.argv[2], out = path.join(__dirname, '../dist-test');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-editor-'));
const extra = process.platform === 'linux' ? ['--no-sandbox'] : [];
const start = () => _electron.launch({ ...(exe ? { executablePath: exe } : {}), args: [...(exe ? [] : [path.join(__dirname, '..')]), '--user-data-dir=' + data, ...extra] });

(async () => {
  fs.mkdirSync(out, { recursive: true });
  let app = await start(), page = await app.firstWindow();
  page.on('console', m => console.log('page:', m.text().slice(0, 300)));
  await page.waitForSelector('#xplay');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(out, 'window.png') });
  console.log('several cores:', await page.evaluate(() => crossOriginIsolated), '| Inter font:', await page.evaluate(() => document.fonts.load('16px Inter').then(f => f.length > 0)));
  if (process.env.WINDOW_ONLY) { await app.close(); return; }

  const wav = path.join(out, 'voice.wav');
  await app.evaluate(({ session }, to) => { session.defaultSession.on('will-download', (_e, item) => item.setSavePath(to)); }, wav);
  await page.fill('#xt', 'Hello, I am a voice made on this computer.');
  const t = Date.now();
  await page.click('#xwav');
  while (!fs.existsSync(wav) || fs.statSync(wav).size < 1000) {
    if (Date.now() - t > 240000) throw new Error('No voice was made. The page says: ' + await page.innerText('#ed') + ' | ' + await page.innerText('#engtxt'));
    await new Promise(r => setTimeout(r, 500));
  }
  await new Promise(r => setTimeout(r, 1000));
  const b = fs.readFileSync(wav), rate = b.readUInt32LE(24), bytes = b.readUInt32LE(28), secs = (b.length - 44) / bytes;
  let peak = 0; for (let i = 44; i + 1 < b.length; i += 2) peak = Math.max(peak, Math.abs(b.readInt16LE(i)));
  console.log(`voice made in ${((Date.now() - t) / 1000).toFixed(1)} s: ${secs.toFixed(2)} s long, ${rate} Hz, peak ${peak}`);
  assert(secs > 1.5 && secs < 10, 'length'); assert(peak > 3000, 'silent');
  await page.screenshot({ path: path.join(out, 'after-voice.png') });

  await page.fill('#xn', 'Kept After Closing'); await page.waitForTimeout(500); await app.close();
  app = await start(); page = await app.firstWindow(); await page.waitForSelector('#xplay');
  assert((await page.innerText('#list')).includes('Kept After Closing'), 'characters are not kept');
  console.log('characters are kept after closing'); await app.close();
})().catch(e => { console.error(e); process.exit(1); });
