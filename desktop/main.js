// Voice Editor for the desktop. The page is the same one as the web version; every address it
// would normally download from is answered from files inside the program, and nothing else is let out. Only the Natural voice
// goes online, once, when the person asks for it (natural/index.js).
const { app, BrowserWindow, Menu, protocol, session, shell } = require('electron');
const fs = require('fs/promises'), path = require('path');
const { files, fromArgs } = require('./files');
const { natural } = require('./natural');
// Loads Node's web code now, in one go. Left to the first request, it now and then failed half-way ("markResourceTiming" of undefined), and the window stayed empty.
void [globalThis.performance, globalThis.Request, globalThis.Response];

const SITE = path.join(__dirname, 'app/site'), ENGINE = path.join(__dirname, 'app/engine');
const HOME = 'app://voice-editor/index.html';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.woff2': 'font/woff2' };
const FONT_CSS = "@font-face{font-family:Inter;font-weight:100 900;src:url(https://fonts.gstatic.com/inter.woff2) format('woff2')}";

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

app.commandLine.appendSwitch('disable-component-update'); // Chromium would look online for add-ons

// The two Cross-Origin page headers let the voice engine use several processor cores.
const headers = type => ({
  'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin',
  'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp'
});
async function serve(base, name) {
  const file = path.join(base, name);
  if (!file.startsWith(base + path.sep)) return new Response('Not found', { status: 404 });
  try {
    const body = await fs.readFile(file);
    return new Response(body, { headers: { ...headers(TYPES[path.extname(file)] || 'application/octet-stream'), 'Content-Length': String(body.length) } });
  } catch { return new Response('Not found', { status: 404, headers: headers('text/plain') }); }
}
function fromWeb(url) {
  const p = decodeURIComponent(url.pathname);
  if (url.host === 'huggingface.co') { const m = p.match(/^\/onnx-community\/Kokoro-82M-v1\.0-ONNX\/resolve\/main\/(.+)$/); if (m) return serve(path.join(ENGINE, 'model'), m[1]); }
  if (url.host === 'cdn.jsdelivr.net') { const m = p.match(/\/(ort-wasm[\w.-]+)$/); if (m) return serve(ENGINE, m[1]); }
  if (url.host === 'fonts.googleapis.com') return new Response(FONT_CSS, { headers: headers('text/css') });
  if (url.host === 'fonts.gstatic.com') return serve(ENGINE, path.basename(p));
  return new Response('Not found', { status: 404, headers: headers('text/plain') });
}

let win, projects;
function open() {
  win = new BrowserWindow({
    width: 1240, height: 860, minWidth: 420, minHeight: 500, backgroundColor: '#151a17', title: 'Voice Editor ' + app.getVersion(), show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, preload: path.join(__dirname, 'preload.js'), spellcheck: false }
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('closed', () => { win = null; });
  projects.watch(win);
  win.loadURL(HOME);
}

// One window only: two would overwrite each other's saved characters.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_e, argv, dir) => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } projects?.open(fromArgs(argv, dir)); });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    protocol.handle('app', r => serve(SITE, decodeURIComponent(new URL(r.url).pathname)));
    session.defaultSession.protocol.handle('https', r => fromWeb(new URL(r.url)));
    session.defaultSession.setSpellCheckerEnabled(false); // it would download a dictionary
    session.defaultSession.setPermissionRequestHandler((_w, _p, done) => done(false));
    projects = files(() => win, HOME, fromArgs(process.argv, process.cwd()));
    natural(() => win, HOME);
    open();
  });
  app.on('window-all-closed', () => app.quit());
}
