import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type {
  AiProviderInfo,
  ChatConversation,
  ChatConversationSummary,
  ChatEvent,
  ChatRetryInput,
  ChatSendInput,
  ChatStartResult,
  ProviderId
} from '../shared/ai'
import { IPC } from '../shared/channels'
import type { Settings, SettingsPatch, WhisperModel } from '../shared/settings'
import type {
  ActionResult,
  AppInfo,
  OllamaStatus,
  OnykApi,
  RendererErrorPayload,
  SystemStatus,
  WindowStateInfo
} from '../shared/types'
import type {
  VoiceProgressEvent,
  VoiceStatus,
  VoiceTranscribeInput,
  VoiceTranscription
} from '../shared/voice'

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
  ai: {
    listProviders: () => ipcRenderer.invoke(IPC.aiListProviders) as Promise<AiProviderInfo[]>,
    refreshProviders: () => ipcRenderer.invoke(IPC.aiRefreshProviders) as Promise<AiProviderInfo[]>,
    testProvider: (id: ProviderId) =>
      ipcRenderer.invoke(IPC.aiTestProvider, id) as Promise<AiProviderInfo>,
    setKey: (id: ProviderId, key: string) =>
      ipcRenderer.invoke(IPC.aiSetKey, id, key) as Promise<AiProviderInfo[]>,
    clearKey: (id: ProviderId) => ipcRenderer.invoke(IPC.aiClearKey, id) as Promise<AiProviderInfo[]>
  },
  chat: {
    list: () => ipcRenderer.invoke(IPC.chatList) as Promise<ChatConversationSummary[]>,
    get: (id: string) => ipcRenderer.invoke(IPC.chatGet, id) as Promise<ChatConversation | null>,
    delete: (id: string) => ipcRenderer.invoke(IPC.chatDelete, id) as Promise<boolean>,
    send: (input: ChatSendInput) =>
      ipcRenderer.invoke(IPC.chatSend, input) as Promise<ChatStartResult>,
    retry: (input: ChatRetryInput) =>
      ipcRenderer.invoke(IPC.chatRetry, input) as Promise<ChatStartResult>,
    cancel: (requestId: string) => ipcRenderer.invoke(IPC.chatCancel, requestId) as Promise<boolean>,
    onEvent: (listener: (event: ChatEvent) => void) => subscribe(IPC.chatEvent, listener)
  },
  voice: {
    status: (model: WhisperModel) =>
      ipcRenderer.invoke(IPC.voiceStatus, model) as Promise<VoiceStatus>,
    prepare: (model: WhisperModel) =>
      ipcRenderer.invoke(IPC.voicePrepare, model) as Promise<VoiceStatus>,
    transcribe: (input: VoiceTranscribeInput) =>
      ipcRenderer.invoke(IPC.voiceTranscribe, input) as Promise<VoiceTranscription>,
    setMicrophoneConsent: (allowed: boolean) =>
      ipcRenderer.invoke(IPC.voiceSetMicConsent, allowed) as Promise<boolean>,
    onProgress: (listener: (event: VoiceProgressEvent) => void) =>
      subscribe(IPC.voiceProgress, listener)
  },
  actions: {
    openDataFolder: () => ipcRenderer.invoke(IPC.actionsOpenData) as Promise<ActionResult>,
    openLogsFolder: () => ipcRenderer.invoke(IPC.actionsOpenLogs) as Promise<ActionResult>,
    copyDiagnostics: () => ipcRenderer.invoke(IPC.actionsCopyDiagnostics) as Promise<ActionResult>
  }
}

contextBridge.exposeInMainWorld('onyk', api)
