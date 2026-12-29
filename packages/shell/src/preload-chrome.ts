import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("tsumugiShell", {
  navigate: (input: string) => ipcRenderer.invoke("shell-navigate", input),
  back: () => ipcRenderer.invoke("shell-back"),
  forward: () => ipcRenderer.invoke("shell-forward"),
  reload: () => ipcRenderer.invoke("shell-reload"),
  state: () => ipcRenderer.invoke("shell-state"),
  onState: (listener: (state: ShellChromeState) => void) => {
    ipcRenderer.on("shell-state", (_event, state: ShellChromeState) => listener(state));
  },
});

export interface ShellChromeState {
  url: string;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  serverOk: boolean;
}
