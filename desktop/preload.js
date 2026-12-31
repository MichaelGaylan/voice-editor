// The few things the page may ask of the program. See files.js and natural/index.js.
const { contextBridge, ipcRenderer } = require('electron');
const ask = (name, part = 'voices') => arg => ipcRenderer.invoke(part + ':' + name, arg);
contextBridge.exposeInMainWorld('desk', {
  ...Object.fromEntries(['start', 'took', 'fresh', 'askSave', 'pick', 'waiting', 'next', 'skip', 'save', 'unsaved', 'close'].map(n => [n, ask(n)])),
  natural: {
    ...Object.fromEntries(['state', 'get', 'cancel', 'say', 'stop'].map(n => [n, ask(n, 'natural')])),
    onNews: f => ipcRenderer.on('natural:news', (_e, o) => f(o))
  },
  look: dark => ipcRenderer.send('look', dark),
  onWaiting: f => ipcRenderer.on('voices:waiting', () => f()),
  onSaveAndClose: f => ipcRenderer.on('voices:save-and-close', () => f())
});
