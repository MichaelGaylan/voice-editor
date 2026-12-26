// The few things the page may ask of the program. See files.js.
const { contextBridge, ipcRenderer } = require('electron');
const ask = name => arg => ipcRenderer.invoke('voices:' + name, arg);
contextBridge.exposeInMainWorld('desk', {
  ...Object.fromEntries(['start', 'took', 'fresh', 'askSave', 'pick', 'waiting', 'next', 'skip', 'save', 'unsaved', 'close'].map(n => [n, ask(n)])),
  onWaiting: f => ipcRenderer.on('voices:waiting', () => f()),
  onSaveAndClose: f => ipcRenderer.on('voices:save-and-close', () => f())
});
