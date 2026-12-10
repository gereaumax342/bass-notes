// Tells the LockIn web code it's running inside the installed desktop app,
// so "This computer" AI is on by default and the Download button hides.
const { contextBridge } = require("electron");
contextBridge.exposeInMainWorld("LOCKIN_APP", { app: "LockIn Study", platform: process.platform, version: "1.0.0" });
