// Opens the program (the installed .exe if a path is given), makes a voice, and checks the sound and the saved characters.
const { start: open, wait } = require('./window');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const out = path.join(__dirname, '../dist-test');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-editor-')), start = () => open(process.argv[2], ['--user-data-dir=' + data]);
(async () => {
  fs.mkdirSync(out, { recursive: true });
  let app = await start(), page = app.page;
  page.on('console', m => console.log('page:', m.text().slice(0, 300)));
  await page.waitForSelector('#xplay');
  await page.waitForTimeout(2000);
  const version = require('../package.json').version;
  assert((await page.innerText('#ver')).startsWith('Version ' + version), 'the version is not on the screen');
  assert((await page.title()).endsWith('Voice Editor ' + version), 'the version is not in the title bar: ' + await page.title());
  await page.screenshot({ path: path.join(out, 'window.png') });
  console.log('several cores:', await page.evaluate(() => crossOriginIsolated));
  assert.equal(await page.inputValue('#theme'), 'classic', 'the first look is not the Windows one');
  await page.selectOption('#theme', 'midnight');
  await page.emulateMedia({ colorScheme: null }); // Playwright says "light" to every page unless told not to
  await page.waitForFunction(() => matchMedia('(prefers-color-scheme: dark)').matches, null, { timeout: 5000 }).catch(() => assert.fail('the title bar did not go dark'));
  await page.screenshot({ path: path.join(out, 'midnight.png') });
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
  assert.equal(await page.inputValue('#theme'), 'midnight', 'the theme is not kept');
  console.log('characters and the theme are kept after closing'); await app.close();
})().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
