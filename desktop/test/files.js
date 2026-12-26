// Voice projects from the person's side: open, Save, Save as, New, closing, older files. The answers to Windows' own boxes are given here.
const { _electron } = require('playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voices-')), at = n => path.join(dir, n);
const read = f => JSON.parse(fs.readFileSync(f, 'utf8')), names = f => read(f).chars.map(c => c.name);
const SAVE = 0, DONT = 1, CANCEL = 2;
let app, page, data = at('data');

async function start(...files) {
  app = await _electron.launch({ args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), '--user-data-dir=' + data, root, ...files] });
  await app.evaluate(({ dialog }) => {
    globalThis.said = []; globalThis.answers = []; globalThis.picks = [];
    dialog.showMessageBox = async (_w, o) => { said.push(o.message); if (!answers.length) throw new Error('unexpected question: ' + o.message); return { response: answers.shift() }; };
    dialog.showSaveDialog = async (_w, o) => { said.push('save as ' + o.defaultPath); const f = picks.shift(); return { canceled: !f, filePath: f }; };
    dialog.showOpenDialog = async () => { const f = picks.shift(); return { canceled: !f, filePaths: f ? [f] : [] }; };
  });
  page = await app.firstWindow(); page.on('pageerror', e => { throw e; });
  await page.waitForSelector('#proj:not([hidden])'); await page.waitForTimeout(300);
}
const answer = (...a) => app.evaluate((_e, a) => { answers.push(...a); }, a), pick = (...f) => app.evaluate((_e, f) => { picks.push(...f); }, f);
const said = () => app.evaluate(() => said.splice(0)), press = async k => { await page.keyboard.press(k); await page.waitForTimeout(400); }, click = async id => { await page.click('#' + id); await page.waitForTimeout(400); };
const title = () => page.innerText('#pname'), state = () => page.innerText('#pstate'), list = () => page.$$eval('#list b', l => l.map(b => b.textContent));
const rename = async n => { await page.fill('#xn', n); await page.waitForTimeout(100); };
async function close() { const gone = app.waitForEvent('close', { timeout: 15000 }); await app.evaluate(({ BrowserWindow }) => { setTimeout(() => BrowserWindow.getAllWindows()[0].close(), 50); }); await gone; }
async function kill() { const gone = app.waitForEvent('close'); if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(app.process().pid), '/T', '/F']); else app.process().kill('SIGKILL'); await gone; } // as when the power goes. On Windows the program may run under a shell, so all of it is stopped
const doubleClick = f => app.evaluate(({ app }, a) => { app.emit('second-instance', {}, a, '/'); }, ['Voice Editor.exe', '--some-switch', f]).then(() => page.waitForTimeout(700));
const step = t => console.log('ok:', t);

(async () => {
  // Characters that version 1.2.0 kept are still there, are never thrown away by closing, and go into a file with one Save
  await start();
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('voiceeditor.kokoro.v1', JSON.stringify({ chars: [{ id: 'c1', name: 'Old Friend', blend: [{ v: 'am_puck', w: 60 }, { v: 'bf_emma', w: 40 }], rate: 1.2, pitch: .9, pauses: .4, warmth: .3, preset: 'v2', test: 'Hi there' }], saved: [{ id: 'v2', name: 'Deep', blend: [{ v: 'am_puck', w: 60 }, { v: 'bf_emma', w: 40 }], rate: 1.2, pitch: .9, pauses: .4, warmth: .3 }], names: 'Arrlo = Arlo', sel: 'c1', changed: {} })); });
  await close(); await start();
  assert.deepEqual(await list(), ['Old Friend']); assert.equal(await state(), 'Not in a file yet');
  await close(); await start(); assert.deepEqual(await list(), ['Old Friend']);
  await pick(at('Meadow.voices')); await press('Control+s');
  assert.equal(await title(), 'Meadow'); assert.equal(await state(), 'Saved');
  const c = read(at('Meadow.voices')).chars[0]; assert.deepEqual([c.name, c.rate, c.pitch, c.pauses, c.warmth, c.test, c.use, c.blend[0].w], ['Old Friend', 1.2, .9, .4, .3, 'Hi there', 'Deep', 60]);
  await close(); await start(); assert.equal(await title(), 'Meadow'); assert.equal(await page.$eval('#xp', e => e.selectedOptions[0].text), 'Deep');
  step('1.2.0 characters are kept and saved in a file');

  // Save goes back into the same file, without a question and without a second file
  await rename('Best Friend'); assert.equal(await state(), 'Changes not saved yet'); await said(); await click('psave');
  assert.deepEqual(names(at('Meadow.voices')), ['Best Friend']); assert.deepEqual(await said(), []); assert.deepEqual(fs.readdirSync(dir).filter(f => f !== 'data'), ['Meadow.voices']);
  await rename('Best Friends'); await rename('Best Friend'); assert.equal(await state(), 'Saved');
  step('Save writes to the same file');

  // The next start opens it again, with the saved voice still chosen
  await close(); await start(); assert.equal(await title(), 'Meadow'); assert.equal(await state(), 'Saved');
  step('it opens again at the next start');

  // Closing with changes: Cancel stays, Don't save drops them, Save keeps them
  await rename('Nobody'); await answer(CANCEL); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); await page.waitForTimeout(400); assert.deepEqual(await list(), ['Nobody']);
  await answer(DONT); await close(); assert.deepEqual(names(at('Meadow.voices')), ['Best Friend']);
  await start(); assert.deepEqual(await list(), ['Best Friend']); assert.equal(await state(), 'Saved');
  await rename('True Friend'); await answer(SAVE); await close(); assert.deepEqual(names(at('Meadow.voices')), ['True Friend']);
  step('closing asks, and does what was answered');

  // The computer stops with changes that were not saved
  await start(); await rename('Almost Lost'); await page.waitForTimeout(1500); await kill(); await start();
  assert.deepEqual(await list(), ['Almost Lost']); assert.equal(await state(), 'Changes not saved yet'); await click('psave'); assert.deepEqual(names(at('Meadow.voices')), ['Almost Lost']);
  step('unsaved changes come back after a crash');

  // New, Save as, and a double-click while it is open
  await click('pnew'); assert.deepEqual(await list(), ['Character 1']); await rename('Second'); await pick(at('Two.voices')); await click('psave'); assert.equal(await title(), 'Two');
  await pick(at('Three.voices')); await click('psaveas'); await rename('Third'); await click('psave'); assert.deepEqual([names(at('Two.voices')), names(at('Three.voices'))], [['Second'], ['Third']]);
  await doubleClick(at('Meadow.voices')); assert.equal(await title(), 'Meadow');
  await rename('Changed'); await answer(CANCEL); await doubleClick(at('Two.voices')); assert.equal(await title(), 'Meadow'); assert.deepEqual(await list(), ['Changed']);
  await answer(SAVE); await doubleClick(at('Two.voices')); assert.equal(await title(), 'Two'); assert.deepEqual(names(at('Meadow.voices')), ['Changed']);
  await said(); await doubleClick(at('Two.voices')); assert.deepEqual(await said(), []);
  step('New, Save as and double-click');

  // A double-click starts the program with that file
  await close(); await start(at('Three.voices')); assert.equal(await title(), 'Three'); assert.deepEqual(await list(), ['Third']);
  step('a double-click starts the program with the file');

  // Something else changed the file
  const other = read(at('Three.voices')); other.chars[0].name = 'From Elsewhere'; fs.writeFileSync(at('Three.voices'), JSON.stringify(other));
  await rename('Mine'); await answer(CANCEL); await click('psave'); assert.deepEqual(names(at('Three.voices')), ['From Elsewhere']);
  await answer(0); await click('psave'); assert.deepEqual(names(at('Three.voices')), ['Mine']);
  step('changes by something else are not replaced silently');

  // An older my-voices.json opens as a project, and the old file stays as it is. Files that aren't voices are refused
  const old = JSON.stringify({ app: 'voice editor', engine: 'kokoro-82m-v1.0', version: 1, chars: [{ name: 'A', test: 'a', blend: [{ v: 'af_sky', w: 100 }], rate: 1, pitch: 1, pauses: 0, warmth: 0 }, { name: 'B', blend: [{ v: 'am_onyx', w: 100 }], rate: 1 }], saved: [], names: '' });
  fs.writeFileSync(at('my-voices.json'), old); await pick(at('my-voices.json')); await press('Control+o');
  assert.deepEqual(await list(), ['A', 'B']); assert.equal(await state(), 'Not in a file yet'); await said(); await pick(at('Older')); await click('psave');
  assert.match((await said())[0], /my-voices\.voices$/); assert.deepEqual(names(at('Older.voices')), ['A', 'B']); assert.equal(fs.readFileSync(at('my-voices.json'), 'utf8'), old);
  fs.writeFileSync(at('bad.voices'), 'nothing'); await pick(at('bad.voices')); await click('popen'); assert.equal(await title(), 'Older'); await rename('A2'); await click('psave'); assert.equal(fs.readFileSync(at('bad.voices'), 'utf8'), 'nothing'); assert.deepEqual(names(at('Older.voices')), ['A2', 'B']);
  step('older files open, and a file that is not a voice project changes nothing');

  // A recording that a cloned voice was made from goes along in the file, and Save as keeps it
  const sound = Buffer.from('a recording'), id = require('crypto').createHash('sha256').update(sound).digest('hex'), clips = { [id]: sound.toString('base64') };
  fs.writeFileSync(at('Clone.voices'), JSON.stringify({ ...JSON.parse(old), chars: [{ name: 'Copy', blend: [{ v: 'af_sky', w: 100 }], rate: 1, natural: true, sample: { id, name: 'copy.wav', pitch: 1.1 } }], clips }));
  await pick(at('Clone.voices')); await click('popen'); assert.equal(await state(), 'Saved'); await rename('Copied'); await pick(at('Clone 2.voices')); await click('psaveas');
  assert.deepEqual([read(at('Clone 2.voices')).clips, read(at('Clone 2.voices')).chars[0].sample], [clips, { id, name: 'copy.wav', pitch: 1.1 }]);
  await pick(at('Older.voices')); await click('popen'); await rename('A3'); await click('psave'); assert(!('clips' in read(at('Older.voices')))); await rename('A2'); await click('psave');
  step('a cloned voice keeps its recording in the file');

  // The file is gone at the next start
  await close(); fs.rmSync(at('Older.voices')); await start(); assert.deepEqual(await list(), ['A2', 'B']); assert.equal(await state(), 'Not in a file yet');
  await answer(CANCEL); await click('pnew'); assert.deepEqual(await list(), ['A2', 'B']);
  if (process.env.SHOT) { await page.setViewportSize({ width: 1240, height: 860 }).catch(() => {}); await page.screenshot({ path: process.env.SHOT }); }
  step('a file that is gone does not take the characters with it'); await close();
  assert.deepEqual(fs.readdirSync(dir).filter(f => /tmp$/.test(f)), []);
})().then(() => { console.log('all good'); process.exit(0); }, async e => { console.error(e); await page?.screenshot({ path: at('fail.png') }).catch(() => {}); console.error(at('fail.png')); process.exit(1); });
