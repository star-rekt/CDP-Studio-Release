const { contextBridge, ipcRenderer } = require('electron');

// A token goes in, never back out: status reports only whether each is saved and its last four characters.
const KINDS = new Set(['figma', 'wrike']);
const kindOf = kind => KINDS.has(kind) ? kind : 'figma';
contextBridge.exposeInMainWorld('tokens', Object.freeze({
  status: () => ipcRenderer.invoke('token:status'),
  save: (kind, value) => ipcRenderer.invoke('token:save', kindOf(kind), String(value)),
  remove: kind => ipcRenderer.invoke('token:remove', kindOf(kind)),
  help: kind => ipcRenderer.invoke('token:help', kindOf(kind)),
}));
