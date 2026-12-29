import { contextBridge, ipcRenderer, webFrame } from "electron";
import { canvasPageSource } from "./canvas-page.js";

const listeners: Array<(message: { type?: string }) => void> = [];

ipcRenderer.on("tsumugi-page-message", (_event, message: { type?: string }) => {
  for (const listener of listeners) listener(message);
});

contextBridge.exposeInMainWorld("tsumugiRuntime", {
  sendMessage: (message: unknown) => ipcRenderer.invoke("tsumugi-runtime", message),
  onMessage: {
    addListener: (listener: (message: { type?: string }) => void) => {
      listeners.push(listener);
    },
  },
});

contextBridge.exposeInMainWorld("tsumugiPdf", {
  document: () => ipcRenderer.invoke("shell-pdf-document"),
});

void webFrame.executeJavaScript(canvasPageSource());
