// The Natural voice on the computer: gets its files once, checks them, and speaks through worker.js.
const { app, ipcMain, net, utilityProcess } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { from, files } = require('./files.json');
const ALL = files.reduce((n, f) => n + f[1], 0), IDLE = 10 * 60e3;

function natural(getWin, home) {
  const dir = process.env.VOICE_EDITOR_NATURAL || path.join(process.platform === 'win32' && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Voice Editor') : app.getPath('userData'), 'natural-voice');
  const at = n => path.join(dir, path.basename(n)), size = f => { try { return fs.statSync(f).size; } catch { return 0; } };
  const tell = o => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send('natural:news', o); };
  const here = () => files.every(([n, bytes]) => size(at(n)) === bytes); // a file only gets its name after it was checked
  let getting = null, halt = null;

  async function one([name, bytes, sha], done) {
    const to = at(name), part = to + '.part';
    if (size(to) === bytes) return;
    for (let go = 1; ; go++) {
      let had = size(part);
      if (had > bytes) { fs.rmSync(part, { force: true }); had = 0; }
      try {
        if (had < bytes) {
          // bypass: main.js answers every address from inside the program, except this one
          const r = await net.fetch(from + name, { bypassCustomProtocolHandlers: true, signal: halt.signal, headers: had ? { Range: `bytes=${had}-` } : {} });
          if (!r.ok) throw new Error(`the site answered ${r.status}`);
          if (had && r.status !== 206) had = 0;
          const h = await fs.promises.open(part, had ? 'a' : 'w');
          try { for await (const b of r.body) { await h.write(b); had += b.length; done(had); } } finally { await h.close(); }
          if (had !== bytes) throw new Error('the download stopped half-way');
        }
        const sum = crypto.createHash('sha256');
        for await (const b of fs.createReadStream(part)) sum.update(b);
        if (sum.digest('hex') !== sha) { fs.rmSync(part, { force: true }); throw new Error('a file came in damaged'); }
        fs.renameSync(part, to);
        return;
      } catch (e) {
        if (halt.signal.aborted || e.code === 'ENOSPC' || go === 5) throw e;
        await new Promise(r => setTimeout(r, 2000 * go));
      }
    }
  }
  async function get() {
    halt = new AbortController();
    try {
      fs.mkdirSync(dir, { recursive: true });
      const have = files.reduce((n, f) => n + Math.max(size(at(f[0])), size(at(f[0]) + '.part')), 0);
      const { bavail, bsize } = fs.statfsSync(dir), free = bavail * bsize;
      if (free < ALL - have + 5e8) throw new Error(`There is not enough room on the disk. It needs ${((ALL - have + 5e8) / 1e9).toFixed(1)} GB free.`);
      let before = 0, said = 0;
      for (const f of files) {
        await one(f, n => { if (Date.now() - said > 300) { said = Date.now(); tell({ got: before + n, all: ALL }); } });
        before += f[1]; tell({ got: before, all: ALL });
      }
      return { here: true };
    } catch (e) {
      if (halt.signal.aborted) return { here: false };
      return { here: false, wrong: e.code === 'ENOSPC' ? 'The disk is full.' : /^There is not/.test(e.message) ? e.message : `The download did not finish (${e.message}). Press the button again: it goes on where it stopped.` };
    }
  }

  let worker = null, waiting = new Map(), count = 0, idle;
  function start() {
    if (worker) return worker;
    for (const f of fs.readdirSync(__dirname).filter(f => /^decoder-\d+\.onnx$/.test(f))) { const b = fs.readFileSync(path.join(__dirname, f)); if (size(at(f)) !== b.length || !fs.readFileSync(at(f)).equals(b)) fs.writeFileSync(at(f), b); }
    const cores = os.availableParallelism?.() || os.cpus().length;
    const w = worker = utilityProcess.fork(path.join(__dirname, 'worker.js'), [dir, String(cores <= 4 ? cores : Math.min(10, Math.round(cores * .6)))], { serviceName: 'Natural voice', stdio: 'ignore' });
    w.on('message', m => {
      if ('part' in m) return tell({ part: m.part });
      const go = waiting.get(m.id); waiting.delete(m.id);
      if (!waiting.size) idle = setTimeout(end, IDLE); // gives its memory back
      go?.(m.wrong ? { wrong: m.wrong } : { sound: m.sound });
      if (m.wrong) end();
    });
    w.on('exit', () => { if (worker === w) worker = null; const left = [...waiting.values()]; waiting.clear(); left.forEach(go => go({ wrong: 'The natural voice stopped. This computer may be short of memory: close other programs and try again.' })); });
    return w;
  }
  function end() { clearTimeout(idle); const w = worker; worker = null; w?.kill(); }

  const can = {
    state: () => ({ here: here(), getting: !!getting, bytes: ALL }),
    get: () => getting ||= get().finally(() => { getting = null; }),
    cancel() { halt?.abort(); },
    // {text, key, sample, …}: the voice of the sample says the text. {who: sample}: what the ear makes of that voice.
    // {sing: {ids, style, speed}}: Kokoro says it.
    say(line) {
      if (!here()) return { wrong: 'The natural voice is not on this computer yet.' };
      clearTimeout(idle);
      const id = ++count;
      return new Promise(go => { const w = start(); waiting.set(id, go); w.postMessage({ id, line }); });
    },
    stop() { if (waiting.size) worker?.postMessage({ stop: count }); }
  };
  for (const [k, f] of Object.entries(can)) ipcMain.handle('natural:' + k, (e, arg) => {
    if (e.senderFrame?.url !== home) throw new Error('not allowed');
    return f(arg);
  });
  app.on('before-quit', () => { halt?.abort(); end(); });
}
module.exports = { natural };
