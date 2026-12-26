// Starts the program the way Windows would (the installed .exe if a path is given) and looks at its window from outside.
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path'), PORT = 9377;
const wait = ms => new Promise(r => setTimeout(r, ms));

async function start(exe, extra = []) {
  const args = [...extra, '--remote-debugging-port=' + PORT, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])];
  if (!exe) args.unshift(path.join(__dirname, '..'));
  const proc = spawn(exe || require('electron'), args, { stdio: 'inherit' }), ended = new Promise(r => proc.once('exit', r));
  for (let i = 0; i < 60; i++) {
    const browser = await chromium.connectOverCDP('http://127.0.0.1:' + PORT).catch(() => null);
    const page = browser?.contexts()[0]?.pages().find(p => p.url().startsWith('app://'));
    if (page) return { page, close: async () => { await page.evaluate(() => window.close()).catch(() => {}); await Promise.race([ended, wait(20000).then(() => { proc.kill(); throw new Error('it did not close'); })]); } };
    await browser?.close(); await wait(1000);
  }
  proc.kill(); throw new Error('the window did not open');
}
module.exports = { start, wait };
