// On Windows, with the installed program and the folder it really uses.
//   node test/installed.js <old .exe> before   makes a character in the version before this one
//   node test/installed.js <.exe> [kept]       checks that character (kept), then double-clicks a voice project and saves it
const { start, wait } = require('./window');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const [exe, mode] = process.argv.slice(2), KEPT = 'Made In The Old Version';
const data = path.join(process.env.APPDATA, 'Voice Editor'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'my voices '));
const project = name => { const f = path.join(dir, name + '.voices'); fs.writeFileSync(f, JSON.stringify({ app: 'voice editor', version: 1, chars: [{ name: 'From ' + name, blend: [{ v: 'af_sky', w: 100 }], rate: 1 }], saved: [], names: '' })); return f; };

(async () => {
  let app = await start(exe), page = app.page;
  await page.waitForSelector('#xn');
  if (mode === 'before') { await page.fill('#xn', KEPT); await wait(1000); await app.close(); return; }
  await page.waitForSelector('#proj:not([hidden])');
  if (mode === 'kept') { assert((await page.innerText('#list')).includes(KEPT), 'the characters of the version before are gone'); assert.equal(await page.innerText('#pstate'), 'Not in a file yet'); console.log('the characters of the version before are kept'); }
  await app.close();

  fs.writeFileSync(path.join(data, 'project.json'), JSON.stringify({ path: project('First') })); // as if it was open last time
  app = await start(exe); page = app.page; await page.waitForSelector('#proj:not([hidden])');
  assert.equal(await page.innerText('#pname'), 'First');
  const file = project('Second one');
  execFileSync('powershell', ['-NoProfile', '-Command', `Invoke-Item -LiteralPath '${file}'`]); // what a double-click does
  for (let i = 0; i < 40 && await page.innerText('#pname') !== 'Second one'; i++) await wait(500);
  assert.equal(await page.innerText('#pname'), 'Second one'); console.log('a double-click opens the file');
  await page.fill('#xn', 'Saved Back'); await page.click('#psave');
  for (let i = 0; i < 20 && await page.innerText('#pstate') !== 'Saved'; i++) await wait(250);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).chars[0].name, 'Saved Back'); assert.deepEqual(fs.readdirSync(dir).sort(), ['First.voices', 'Second one.voices']); console.log('Save writes to the same file');
  await page.screenshot({ path: path.join(__dirname, '../dist-test/project.png') });
  await app.close();
})().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
