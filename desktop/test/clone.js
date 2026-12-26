// A voice from a recording, from the person's side: drop it, hear it, save it, open it elsewhere. Needs the natural voices (test/natural.js gets them).
//   node test/clone.js [installed .exe] [a recording to clone; without it, one is made with a Kokoro voice]
const { start: open, wait } = require('./window');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const [exe, own] = [process.argv[2] && /\.exe$/i.test(process.argv[2]) ? process.argv[2] : null, process.argv.slice(2).find(a => /\.(wav|mp3)$/i.test(a))];
const out = path.join(__dirname, '../dist-test'), data = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-editor-')), data2 = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-editor-'));
const step = t => console.log('ok:', t);
let page;
const info = () => page.innerText('#cinfo'), until = async (what, f, secs) => { const t = Date.now(); while (!await f()) { if (Date.now() - t > secs * 1000) throw new Error(`${what}: ${await info()} | ${await page.innerText('#ed')}`); await wait(300); } return ((Date.now() - t) / 1000).toFixed(0); };
const catchFiles = () => page.evaluate(() => { const real = URL.createObjectURL; URL.createObjectURL = b => { if (/wav|json/.test(b.type)) window.made = b; return real(b); }; HTMLAnchorElement.prototype.click = () => {}; });
const made = async (button, secs = 600) => { await page.evaluate(() => { window.made = null; }); await page.click(button); await until(button, () => page.evaluate(() => !!window.made), secs); return Buffer.from(await page.evaluate(async () => { const u = new Uint8Array(await window.made.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }), 'base64'); };
const drop = (name, b) => page.evaluate(([name, b]) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], name)); for (const t of ['dragover', 'drop']) document.getElementById('list').dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: d })); }, [name, b.toString('base64')]);
const silence = Buffer.concat([Buffer.from('UklGRiR3AQBXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YQB3AQA=', 'base64'), Buffer.alloc(96000)]); // 2 s, 24 kHz, 16-bit
const names = () => page.$$eval('#list b', l => l.map(b => b.textContent));
const begin = async dir => { const app = await open(exe, ['--user-data-dir=' + dir]); page = app.page; page.on('console', m => console.log('page:', m.text().slice(0, 300))); page.on('pageerror', e => { console.error(e); process.exit(1); }); await page.waitForSelector('#proj:not([hidden])'); await catchFiles(); return app; };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  let app = await begin(data);
  let sample = own && fs.readFileSync(own), file = own ? path.basename(own) : 'little_fox.wav';
  if (!sample) {
    await page.fill('#s-pitch', '1.25'); await page.fill('#xt', 'The old oak tree was very quiet tonight, and the river ran slowly under the little bridge. Nobody had seen the lantern since Tuesday.');
    sample = await made('#xwav');
  }
  const before = (await names()).length;
  await drop('notes.txt', Buffer.from('not a sound')); await until('it is refused', async () => /no sound to read/.test(await info()), 20);
  await drop('beep.wav', silence); await until('silence is refused', async () => /seconds of talking/.test(await info()), 20);
  assert.equal((await names()).length, before); step('a file without a voice makes no character');

  await drop(file, sample); await until('the character', async () => (await names()).length === before + 1, 30);
  assert.equal(await page.getAttribute('#hn', 'aria-pressed'), 'true'); assert(await page.$('#khear')); console.log('character:', await page.inputValue('#xn'));
  assert(!await page.$('#nget'), 'the natural voices are not here: run test/natural.js first');
  await page.screenshot({ path: path.join(out, 'clone-busy.png') });
  await page.click('#khear'); await until('the recording plays', async () => /Playing the recording/.test(await page.innerText('#xinfo')), 10); await page.click('#xstop');
  console.log(`ok: a blend was found in ${await until('the blend', async () => /The Quick blend is/.test(await info()), 600)} s. ${await info()}`);
  assert(/very close|close to/.test(await info()), 'the blend is nothing like it');
  await page.fill('#xt', 'What a lovely pebble! Perhaps it will bring me luck.');
  await page.screenshot({ path: path.join(out, 'clone.png'), fullPage: true });
  fs.writeFileSync(path.join(out, 'clone-natural.wav'), await made('#xwav')); step('natural');
  await page.click('#hq'); await wait(300); fs.writeFileSync(path.join(out, 'clone-quick.wav'), await made('#xwav')); step('quick'); await page.click('#hn'); await wait(300);

  // Remove and Undo, Duplicate
  await page.click('#kdrop'); await wait(200); assert(!await page.$('#khear')); await page.click('#xundo'); await wait(200); assert(await page.$('#khear')); step('Remove, and Undo');
  const name = await page.inputValue('#xn'), text = await made('#tofile', 20), d = JSON.parse(text), c = d.chars.find(x => x.name === name);
  assert(d.clips[c.sample.id].length > 50000); assert.equal(Object.keys(d.clips).length, 1); assert.equal(d.chars.filter(x => 'sample' in x).length, 1); step('the recording is in the file');
  await app.close();

  // After a restart, and on another computer that gets only the file
  app = await begin(data); assert((await names()).includes(name)); await page.click(`.ch:has-text("${name}")`); await page.click('#khear'); await until('it still plays', async () => /Playing the recording/.test(await page.innerText('#xinfo')), 10); step('it is kept after closing'); await app.close();
  app = await begin(data2); const f = path.join(data2, 'my-voices.json'); fs.writeFileSync(f, text); await page.setInputFiles('#file', f); await until('it is added', async () => (await names()).includes(name), 10);
  await page.click(`.ch:has-text("${name}")`); await page.click('#khear'); await until('it plays there', async () => /Playing the recording/.test(await page.innerText('#xinfo')), 10); step('the file brings the recording along'); await app.close();
})().then(() => process.exit(0), async e => { console.error(e); await page?.screenshot({ path: path.join(out, 'clone-fail.png') }).catch(() => {}); process.exit(1); });
