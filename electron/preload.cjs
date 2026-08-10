const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("quickExportDesktop", {
  getServerUrl: () => ipcRenderer.invoke("qtp:get-server-url"),
  setServerUrl: (serverUrl) => ipcRenderer.invoke("qtp:set-server-url", serverUrl),
});
