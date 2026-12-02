import type { Settings, SettingsPatch } from './settings'

export interface AppInfo {
  name: string
  version: string
  isPackaged: boolean
  platform: string
  arch: string
  electron: string
  chrome: string
  node: string
  v8: string
  userDataPath: string
  logsPath: string
  settingsPath: string
  startedAt: string
}

export interface WindowStateInfo {
  maximized: boolean
  fullscreen: boolean
  focused: boolean
  visible: boolean
}

export interface SystemStatus {
  cpuModel: string
  cpuCores: number
  cpuLoad: number
  memoryUsed: number
  memoryTotal: number
  appUptimeSec: number
  systemUptimeSec: number
  displays: number
  platformLabel: string
  sampledAt: number
}

export interface OllamaModelInfo {
  name: string
  sizeBytes: number
  modifiedAt: string
}

export interface OllamaStatus {
  available: boolean
  baseUrl: string
  version?: string
  models: OllamaModelInfo[]
  latencyMs?: number
  checkedAt: number
  error?: string
}

export interface ActionResult {
  ok: boolean
  error?: string
}

export interface RendererErrorPayload {
  message: string
  stack?: string
}

export interface OnykApi {
  app: {
    getInfo: () => Promise<AppInfo>
    reportError: (payload: RendererErrorPayload) => Promise<void>
  }
  window: {
    minimize: () => Promise<void>
    toggleMaximize: () => Promise<WindowStateInfo>
    close: () => Promise<void>
    setFullscreen: (value: boolean) => Promise<WindowStateInfo>
    toggleFullscreen: () => Promise<WindowStateInfo>
    getState: () => Promise<WindowStateInfo>
    onStateChanged: (listener: (state: WindowStateInfo) => void) => () => void
  }
  settings: {
    get: () => Promise<Settings>
    update: (patch: SettingsPatch) => Promise<Settings>
    reset: () => Promise<Settings>
    onChanged: (listener: (settings: Settings) => void) => () => void
  }
  system: {
    getStatus: () => Promise<SystemStatus>
    probeOllama: () => Promise<OllamaStatus>
  }
  actions: {
    openDataFolder: () => Promise<ActionResult>
    openLogsFolder: () => Promise<ActionResult>
    copyDiagnostics: () => Promise<ActionResult>
  }
}
