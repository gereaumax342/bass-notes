// Tells the LockIn web code it's running inside the installed desktop app,
// so "This computer" AI is on by default and the Download button hides.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("LOCKIN_APP", {
  app: "LockIn Study", platform: process.platform, version: "1.0.0",
  // full screen: the button in the top bar and F11 both use these
  toggleFullscreen: () => ipcRenderer.send("lk-fs-toggle"),
  isFullscreen: () => ipcRenderer.invoke("lk-fs-get"),
  onFullscreen: (cb) => { ipcRenderer.on("lk-fs", (e, v) => { try { cb(!!v); } catch (x) {} }); },
});
