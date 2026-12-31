// Gathers everything the desktop program needs into app/, so it runs with no internet:
//   app/site    the same page, voices and code as the web version
//   app/engine  the Kokoro model and the runtime files the web version downloads
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const here = __dirname, root = path.join(here, '..'), site = path.join(here, 'app/site'), engine = path.join(here, 'app/engine');
const MODEL = 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/';
// Checked on every build, so a changed file upstream stops the build instead of changing the voices.
const MODEL_FILES = require('./model-files.json');

const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
// The version on the screen must be the version of the setup.
function sameVersion() {
  const want = require('./package.json').version, page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const [, version, build, text] = page.match(/id="ver" data-version="([^"]*)" data-build="([^"]*)">(.*?)<\/span>/) || [];
  if (version !== want || text !== `Version ${version}<small>build ${build}</small>`) throw new Error(`index.html shows version ${version} (${text}), package.json says ${want}. Make them the same.`);
}
async function main() {
  sameVersion();
  fs.rmSync(site, { recursive: true, force: true });
  for (const f of ['index.html', 'clone.js', 'vendor', 'voices']) fs.cpSync(path.join(root, f), path.join(site, f), { recursive: true });

  const mods = path.join(here, 'node_modules');
  fs.mkdirSync(engine, { recursive: true });
  for (const f of ['ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm'])
    fs.copyFileSync(path.join(mods, '@huggingface/transformers/dist', f), path.join(engine, f));
  fs.copyFileSync(path.join(mods, '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'), path.join(engine, 'inter.woff2'));

  for (const [name, want] of Object.entries(MODEL_FILES)) {
    const to = path.join(engine, 'model', name);
    if (!fs.existsSync(to)) {
      const r = await fetch(MODEL + name);
      if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.writeFileSync(to, Buffer.from(await r.arrayBuffer()));
    }
    const got = sha(to);
    console.log(got, name);
    if (want && got !== want) { fs.rmSync(to); throw new Error(`${name} is not the file this version was tested with`); }
  }
}
main().catch(e => { console.error(e); process.exit(1); });
