const { contextBridge, ipcRenderer } = require("electron")
// 홈페이지에는 OS 권한·쿠키·파일 API를 노출하지 않는다. 메모 IPC는 main에서 출처와 세션을 다시 검사한다.
const version = process.argv.find(arg => arg.startsWith("--app-version="))?.slice("--app-version=".length) || "unknown"
contextBridge.exposeInMainWorld("yeoltalkDesktop", Object.freeze({ version, product: "passion-slack" }))

contextBridge.exposeInMainWorld("passionMemos", Object.freeze({
  open: id => ipcRenderer.invoke("memos:open", id),
  setPinned: value => ipcRenderer.invoke("memos:pin", value),
  getPinned: () => ipcRenderer.invoke("memos:pinned"),
  ready: () => ipcRenderer.invoke("memos:ready"),
}))
