import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC } from '../shared/channels'
import type { Settings, SettingsPatch } from '../shared/settings'
import type {
  ActionResult,
  AppInfo,
  OllamaStatus,
  OnykApi,
  RendererErrorPayload,
  SystemStatus,
  WindowStateInfo
} from '../shared/types'

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T): void => {
    listener(payload)
  }
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

const api: OnykApi = {
  app: {
    getInfo: () => ipcRenderer.invoke(IPC.appInfo) as Promise<AppInfo>,
    reportError: (payload: RendererErrorPayload) =>
      ipcRenderer.invoke(IPC.rendererError, payload) as Promise<void>
  },
  window: {
    minimize: () => ipcRenderer.invoke(IPC.windowMinimize) as Promise<void>,
    toggleMaximize: () => ipcRenderer.invoke(IPC.windowToggleMaximize) as Promise<WindowStateInfo>,
    close: () => ipcRenderer.invoke(IPC.windowClose) as Promise<void>,
    setFullscreen: (value: boolean) =>
      ipcRenderer.invoke(IPC.windowSetFullscreen, value) as Promise<WindowStateInfo>,
    toggleFullscreen: () => ipcRenderer.invoke(IPC.windowToggleFullscreen) as Promise<WindowStateInfo>,
    getState: () => ipcRenderer.invoke(IPC.windowGetState) as Promise<WindowStateInfo>,
    onStateChanged: (listener: (state: WindowStateInfo) => void) =>
      subscribe(IPC.windowStateChanged, listener)
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC.settingsGet) as Promise<Settings>,
    update: (patch: SettingsPatch) =>
      ipcRenderer.invoke(IPC.settingsUpdate, patch) as Promise<Settings>,
    reset: () => ipcRenderer.invoke(IPC.settingsReset) as Promise<Settings>,
    onChanged: (listener: (settings: Settings) => void) =>
      subscribe(IPC.settingsChanged, listener)
  },
  system: {
    getStatus: () => ipcRenderer.invoke(IPC.systemStatus) as Promise<SystemStatus>,
    probeOllama: () => ipcRenderer.invoke(IPC.ollamaProbe) as Promise<OllamaStatus>
  },
  actions: {
    openDataFolder: () => ipcRenderer.invoke(IPC.actionsOpenData) as Promise<ActionResult>,
    openLogsFolder: () => ipcRenderer.invoke(IPC.actionsOpenLogs) as Promise<ActionResult>,
    copyDiagnostics: () => ipcRenderer.invoke(IPC.actionsCopyDiagnostics) as Promise<ActionResult>
  }
}

contextBridge.exposeInMainWorld('onyk', api)
