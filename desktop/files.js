// Voice projects on the computer: one .voices file for each piece of work. The page never says where a file is;
// it only asks to open, save or start again, and this side remembers which file that is about.
const { app, dialog, ipcMain } = require('electron');
const fs = require('fs/promises'), path = require('path'), crypto = require('crypto');

const EXT = '.voices', TYPE = { name: 'Voice project', extensions: ['voices'] };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const exists = p => fs.access(p).then(() => true, () => false);
const isProject = p => path.extname(p).toLowerCase() === EXT;
const nameOf = p => path.basename(p, path.extname(p));
const same = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
const why = e => ({ ENOENT: "The file or its folder isn't there any more.", EACCES: 'Windows does not allow changing this file. Check that it is not read-only.', EPERM: 'Windows does not allow changing this file. Check that it is not read-only, or open in another program.', EBUSY: 'Another program is using the file. Wait a minute and try again.', ENOSPC: 'The disk is full.' }[e.code] || e.message);

// The project file named on the command line, which is how Windows hands over a double-clicked file.
function fromArgs(argv, dir) {
  const f = argv.slice(1).filter(a => !a.startsWith('-') && isProject(a)).pop();
  return f ? path.resolve(dir, f) : null;
}

// <drive>\My Work\Voices on the first drive that has a My Work folder, or else Documents\My voices
async function folder() {
  let dir = path.join(app.getPath('documents'), 'My voices');
  if (process.platform === 'win32') for (const d of 'CDEFGHIJKLMNOPQRSTUVWXYZ') if (await exists(d + ':\\My Work')) { dir = d + ':\\My Work\\Voices'; break; }
  await fs.mkdir(dir, { recursive: true }).catch(() => {});
  return dir;
}

// In one step: the old file stays whole until the new one is completely on the disk.
async function write(file, text) {
  const tmp = path.join(path.dirname(file), `.~saving-${process.pid}-${Date.now()}.tmp`);
  try {
    const h = await fs.open(tmp, 'w');
    try { await h.writeFile(text); await h.sync(); } finally { await h.close(); }
    for (let i = 0; ; i++) {
      try { await fs.rename(tmp, file); break; }
      catch (e) { if (i === 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; await new Promise(r => setTimeout(r, 150)); } // a virus scanner may hold it for a moment
    }
  } catch (e) { await fs.rm(tmp, { force: true }).catch(() => {}); throw e; }
}

// getWin: the window. home: the address of the page, the only one that may ask for anything.
function files(getWin, home, first) {
  const memo = path.join(app.getPath('userData'), 'project.json');
  let now = null;       // {path, hash}: the open project, and its file as it was when last read or written
  let coming = null;    // read, but not yet shown by the page
  let waiting = first;  // double-clicked, and not opened yet
  let unsaved = false, leaving = false, flush;

  const remember = () => fs.writeFile(memo, JSON.stringify(now || {})).catch(() => {});
  const box = o => dialog.showMessageBox(getWin(), { type: 'question', title: 'Voice Editor', noLink: true, ...o }).then(r => r.response);
  const sorry = (message, e) => box({ type: 'warning', message, detail: why(e), buttons: ['OK'] });
  const askSave = name => box({ message: name ? `Save the changes to ${name}?` : 'Save these characters first?', detail: name ? 'If you don\'t save, the changes are lost.' : 'They are not in a file yet. If you don\'t save, they are lost.', buttons: ['Save', "Don't save", 'Cancel'], defaultId: 0, cancelId: 2 });
  async function read(file) {
    const b = await fs.readFile(file);
    coming = { path: isProject(file) ? file : null, hash: sha(b) };
    return { name: nameOf(file), project: isProject(file), text: b.toString('utf8').replace(/^\uFEFF/, '') };
  }

  const can = {
    // What was open last time. The page decides if it goes on with changes that were never saved.
    async start() {
      let last = {}; try { last = JSON.parse(await fs.readFile(memo, 'utf8')); } catch {}
      if (!last.path) return {};
      try { const file = await read(last.path); coming.before = last.hash; return { file, dropped: !!last.dropped }; }
      catch { return { missing: nameOf(last.path) }; }
    },
    // The page shows what was read. again: with its own unsaved changes on top, made to the file as it was then.
    took(again) { if (!coming) return; now = coming.path ? { path: coming.path, hash: again && coming.before || coming.hash } : null; coming = null; return remember(); },
    fresh() { now = coming = null; return remember(); },
    askSave: () => askSave(now && nameOf(now.path)),
    async pick() {
      const r = await dialog.showOpenDialog(getWin(), { title: 'Open a voice project', defaultPath: now ? path.dirname(now.path) : await folder(), properties: ['openFile'], filters: [{ name: 'Voice projects and older voice files', extensions: ['voices', 'json'] }] });
      if (r.canceled) return null;
      try { return await read(r.filePaths[0]); } catch (e) { await sorry("That file can't be opened.", e); return null; }
    },
    waiting() { if (waiting && now && same(waiting, now.path)) waiting = null; return !!waiting; },
    skip() { waiting = null; },
    async next() {
      const f = waiting; waiting = null;
      if (!f) return null;
      try { return await read(f); } catch (e) { await sorry(`${nameOf(f)} can't be opened.`, e); return null; }
    },
    async save({ text, as, name }) {
      let file = !as && now?.path;
      if (file) {
        const there = await fs.readFile(file).catch(() => null);
        if (there && sha(there) !== now.hash) {
          const a = await box({ type: 'warning', message: `${nameOf(file)} was changed by something else since you opened it.`, detail: 'Saving here replaces those other changes.', buttons: ['Replace it', 'Save as a new file', 'Cancel'], defaultId: 1, cancelId: 2 });
          if (a === 2) return null;
          if (a === 1) file = null;
        }
      }
      if (!file) {
        const safe = String(name || 'My voices').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').trim() || 'My voices';
        const r = await dialog.showSaveDialog(getWin(), { title: 'Save this voice project', defaultPath: path.join(now ? path.dirname(now.path) : await folder(), safe + EXT), filters: [TYPE] });
        if (r.canceled || !r.filePath) return null;
        file = r.filePath;
        if (!isProject(file)) { // Windows only asked about the name without its ending
          file += EXT;
          if (await exists(file) && await box({ message: `${nameOf(file)} is already there. Replace it?`, buttons: ['Replace it', 'Cancel'], defaultId: 1, cancelId: 1 })) return null;
        }
      }
      try { await write(file, text); } catch (e) { await sorry(`${nameOf(file)} was not saved.`, e); return null; }
      now = { path: file, hash: sha(Buffer.from(text)) };
      await remember();
      return { name: nameOf(file) };
    },
    unsaved(yes) { // called at every change. What the page remembers goes to the disk soon after, in case the computer stops
      unsaved = !!yes; clearTimeout(flush); flush = setTimeout(() => getWin()?.webContents.session.flushStorageData(), 700);
    },
    close() { leaving = true; getWin()?.close(); }
  };
  for (const [k, f] of Object.entries(can)) ipcMain.handle('voices:' + k, (e, arg) => {
    if (e.senderFrame?.url !== home) throw new Error('not allowed');
    return f(arg);
  });

  return {
    open(file) { if (file) { waiting = file; getWin()?.webContents.send('voices:waiting'); } },
    // Characters that are in no file stay in the program, as they always did, so only a file's changes are asked about.
    watch(win) {
      let asking = false;
      win.on('close', async e => {
        if (leaving || !unsaved || !now) return;
        e.preventDefault();
        if (asking) return;
        asking = true;
        const a = await askSave(nameOf(now.path));
        asking = false;
        if (a === 0) win.webContents.send('voices:save-and-close');
        if (a === 1) { now.dropped = true; await remember(); leaving = true; win.close(); }
      });
    }
  };
}
module.exports = { files, fromArgs };
