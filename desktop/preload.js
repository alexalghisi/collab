const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAuth', {
  isElectron: true,
  clientId: '560742571865-eqeojukg2kqm2gmaumm79n2606e75pus.apps.googleusercontent.com',
  loginWithGoogle: (clientId) => ipcRenderer.invoke('auth:google', clientId),
  requestCalendarToken: (clientId, prompt) =>
    ipcRenderer.invoke('auth:google-calendar', { clientId, prompt }),
});

/** Bridge for the see-through ink overlay over the shared monitor. */
function subscribe(channel, listener) {
  const handler = (_event, payload) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('collabOverlay', {
  available: true,
  show: () => ipcRenderer.send('overlay:show'),
  hide: () => ipcRenderer.send('overlay:hide'),
  setInks: (inks) => ipcRenderer.send('overlay:inks', inks),
  onDraw: (listener) => subscribe('overlay:draw', listener),
  onErase: (listener) => subscribe('overlay:erase', listener),
  onClear: (listener) => subscribe('overlay:clear', () => listener()),
});
