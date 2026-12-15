const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, listener) {
  const handler = (_event, payload) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('inkHost', {
  onInks: (listener) => subscribe('overlay:inks', listener),
  onDisplay: (listener) => subscribe('overlay:display', listener),
  onToggleDraw: (listener) => subscribe('overlay:toggle-draw', () => listener()),
  setInteractive: (on) => ipcRenderer.send('overlay:interactive', Boolean(on)),
  draw: (draft) => ipcRenderer.send('overlay:draw', draft),
  erase: (strokeIds) => ipcRenderer.send('overlay:erase', strokeIds),
  clear: () => ipcRenderer.send('overlay:clear'),
});
