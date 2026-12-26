// The Natural voice from the person's side: get it, hear it, another take, stop, save. Downloads 1.5 GB, unless VOICE_EDITOR_NATURAL is a folder that has it.
//   node test/natural.js [installed .exe]
const { start: open, wait } = require('./window');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const out = path.join(__dirname, '../dist-test'), data = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-editor-'));
// How alike two sounds are in their ups and downs, 1 is the same. The last bit of hiss is new every time, so the bytes never match.
const ups = b => { const r = [], n = b.readUInt32LE(28) / 50; for (let i = 44; i + n <= b.length; i += n) { let s = 0; for (let j = 0; j < n; j += 3) s += (b.readIntLE(i + j, 3) / 2 ** 23) ** 2; r.push(Math.sqrt(s / n)); } return r; };
const alike = (a, b) => { const x = ups(a), y = ups(b), n = Math.min(x.length, y.length), m = v => v.slice(0, n).reduce((p, c) => p + c, 0) / n, mx = m(x), my = m(y); let xy = 0, xx = 0, yy = 0; for (let i = 0; i < n; i++) { xy += (x[i] - mx) * (y[i] - my); xx += (x[i] - mx) ** 2; yy += (y[i] - my) ** 2; } return xy / Math.sqrt(xx * yy); };
const step = t => console.log('ok:', t);
(async () => {
  fs.mkdirSync(out, { recursive: true });
  let app = await open(process.argv[2], ['--user-data-dir=' + data]), page = app.page;
  page.on('console', m => console.log('page:', m.text().slice(0, 300)));
  const info = () => page.innerText('#xinfo'), until = async (what, f, secs) => { const t = Date.now(); while (!await f()) { if (Date.now() - t > secs * 1000) throw new Error(`${what}: ${await page.innerText('#ed')}`); await wait(300); } return (Date.now() - t) / 1000; };
  await page.waitForSelector('#proj:not([hidden])');
  await page.click('#hn'); await wait(500);
  if (await page.$('#nget')) {
    await page.click('#xplay'); await until('it says what is missing', async () => /natural voices first/.test(await info()), 5);
    await page.screenshot({ path: path.join(out, 'natural-get.png') });
    await page.click('#nget'); await until('the download starts', async () => parseFloat(await page.$eval('#nbar', b => b.style.width).catch(() => 0)) > 3, 180);
    await page.screenshot({ path: path.join(out, 'natural-download.png') });
    await page.click('#nstop'); await page.waitForSelector('#nget'); step('the download can be stopped');
    await page.click('#nget'); await wait(700); assert(parseFloat(await page.$eval('#nbar', b => b.style.width)) > 2, 'it starts again from nothing');
    console.log(`ok: it goes on where it stopped, and all of it came in ${(await until('the download', async () => !await page.$('#nbar') && !await page.$('#nget'), 1500)).toFixed(0)} s`);
  }
  await page.evaluate(() => { const real = URL.createObjectURL; URL.createObjectURL = b => { if (b.type === 'audio/wav') window.madeWav = b; return real(b); }; HTMLAnchorElement.prototype.click = () => {}; });
  const wav = async name => {
    await page.evaluate(() => { window.madeWav = null; }); await page.click('#xwav');
    const secs = await until('the voice', () => page.evaluate(() => !!window.madeWav), 600);
    const b = Buffer.from(await page.evaluate(async () => { const u = new Uint8Array(await window.madeWav.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }), 'base64');
    if (name) fs.writeFileSync(path.join(out, name + '.wav'), b);
    const long = (b.length - 44) / b.readUInt32LE(28); let peak = 0; for (let i = 44; i + 3 <= b.length; i += 3) peak = Math.max(peak, Math.abs(b.readIntLE(i, 3)) / 2 ** 23);
    console.log(`${name}: ${long.toFixed(1)} s of sound in ${secs.toFixed(0)} s, peak ${peak.toFixed(2)}`); assert(peak > .1, 'silent'); return { b, long };
  };
  await page.fill('#xt', 'What a lovely pebble! Perhaps it will bring me luck.');
  const a = await wav('natural-1'); assert(a.long > 2.5 && a.long < 8, 'length');
  await page.screenshot({ path: path.join(out, 'natural.png') });
  const again = await wav('natural-1-again'); console.log('alike:', alike(a.b, again.b).toFixed(3)); assert(alike(a.b, again.b) > .93 && Math.abs(a.long - again.long) < .1, 'the same take sounds different'); step('the same take comes out the same');
  await page.click('#xtake'); await until('it plays', async () => /^Playing/.test(await info()), 300); assert(/Take 2/.test(await page.innerText('#nbox')));
  const two = alike(a.b, (await wav('natural-2')).b); console.log('alike:', two.toFixed(3)); assert(two < .9, 'another take is the same'); step('another take is different');
  await page.click('#xplay'); await until('it works', async () => /%/.test(await info()), 60); await page.click('#xstop'); await wait(300);
  assert.equal(await info(), ''); assert(await page.isHidden('#pwrap')); await wait(4000); assert.equal(await info(), ''); step('Stop stops');
  await page.fill('#s-rate', '0.75'); const slow = await wav('natural-slow'); assert(slow.long > 3); step('speed');
  await page.fill('#s-rate', '1.05'); await page.fill('#xt', 'The Magpie was right. I really did need this stick! Now I can walk all the way to the end of the meadow, past the old oak tree and over the little bridge. Oh, I do hope the Owl is still awake when I get there. She always knows the best stories, and tonight I have one for her too.');
  assert((await wav('natural-long')).long > 10); step('a longer text');
  await page.click('#hq'); await wait(300); await page.fill('#xt', 'Quick again.'); await wav('quick'); step('the quick voice still works');
  await page.click('#hn'); await wait(500); await app.close();
  app = await open(process.argv[2], ['--user-data-dir=' + data]); page = app.page; await page.waitForSelector('#proj:not([hidden])');
  assert.equal(await page.getAttribute('#hn', 'aria-pressed'), 'true'); assert(await page.$('#xtake')); step('the choice is kept'); await app.close();
})().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
