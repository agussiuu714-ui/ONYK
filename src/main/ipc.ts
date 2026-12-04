import { app, BrowserWindow, clipboard, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import type { ChatRetryInput, ChatSendInput } from '../shared/ai'
import { IPC } from '../shared/channels'
import type { SettingsPatch } from '../shared/settings'
import type { RendererErrorPayload } from '../shared/types'
import { createAppInfo } from './app-info'
import type { ChatService } from './chat-service'
import { buildDiagnostics } from './diagnostics'
import { ensureDir } from './json-file'
import type { Logger } from './logger'
import { probeOllama } from './ollama'
import type { AppPaths } from './paths'
import { isProviderId, type ProviderService } from './provider-service'
import type { SettingsStore } from './settings-store'
import type { SystemMonitor } from './system'
import { getWindowState } from './window'

interface IpcContext {
  getMainWindow: () => BrowserWindow | null
  settings: SettingsStore
  system: SystemMonitor
  providers: ProviderService
  chat: ChatService
  logger: Logger
  paths: AppPaths
  isDev: boolean
  rendererUrl?: string
  startedAt: number
}

export function registerIpc(context: IpcContext): void {
  const { getMainWindow, settings, system, providers, chat, logger, paths } = context

  function assertTrusted(event: IpcMainInvokeEvent): BrowserWindow {
    const window = getMainWindow()
    if (!window || window.isDestroyed() || event.sender.id !== window.webContents.id) {
      throw new Error('Untrusted IPC sender')
    }

    const frame = event.senderFrame
    if (!frame || frame.parent !== null) {
      throw new Error('Untrusted IPC frame')
    }

    let trusted = false
    try {
      const url = new URL(frame.url)
      if (context.isDev && context.rendererUrl) {
        trusted = url.origin === new URL(context.rendererUrl).origin
      } else {
        trusted = url.protocol === 'file:'
      }
    } catch {
      trusted = false
    }

    if (!trusted) {
      logger.warn('Rejected IPC from an unexpected origin', { url: frame.url })
      throw new Error('Untrusted IPC origin')
    }

    return window
  }

  function handle<T>(
    channel: string,
    handler: (event: IpcMainInvokeEvent, ...args: unknown[]) => T | Promise<T>
  ): void {
    ipcMain.handle(channel, async (event, ...args) => {
      assertTrusted(event)
      return handler(event, ...args)
    })
  }

  handle(IPC.appInfo, () => createAppInfo(paths, context.startedAt))

  handle(IPC.windowMinimize, (event) => {
    getWindow(event)?.minimize()
  })

  handle(IPC.windowToggleMaximize, (event) => {
    const window = getWindow(event)
    if (!window) throw new Error('Window is unavailable')
    if (window.isFullScreen()) {
      window.setFullScreen(false)
    } else if (window.isMaximized()) {
      window.unmaximize()
    } else {
      window.maximize()
    }
    return getWindowState(window)
  })

  handle(IPC.windowClose, (event) => {
    getWindow(event)?.close()
  })

  handle(IPC.windowSetFullscreen, (event, value) => {
    const window = getWindow(event)
    if (!window) throw new Error('Window is unavailable')
    if (typeof value !== 'boolean') throw new Error('Fullscreen value must be a boolean')
    window.setFullScreen(value)
    return getWindowState(window)
  })

  handle(IPC.windowToggleFullscreen, (event) => {
    const window = getWindow(event)
    if (!window) throw new Error('Window is unavailable')
    window.setFullScreen(!window.isFullScreen())
    return getWindowState(window)
  })

  handle(IPC.windowGetState, (event) => {
    const window = getWindow(event)
    if (!window) throw new Error('Window is unavailable')
    return getWindowState(window)
  })

  handle(IPC.settingsGet, () => settings.get())

  handle(IPC.settingsUpdate, (_event, patch) => {
    if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
      throw new Error('Settings update must be an object')
    }
    try {
      return settings.update(patch as SettingsPatch)
    } catch (error) {
      logger.warn('Rejected settings update', error)
      throw new Error('Invalid settings update')
    }
  })

  handle(IPC.settingsReset, () => settings.reset())

  handle(IPC.systemStatus, () => system.getStatus())

  handle(IPC.ollamaProbe, async () => {
    const url = settings.get().ai.ollamaBaseUrl
    return probeOllama(url)
  })

  handle(IPC.aiListProviders, () => providers.list())

  handle(IPC.aiRefreshProviders, () => providers.refresh())

  handle(IPC.aiTestProvider, (_event, id) => {
    if (!isProviderId(id)) throw new Error('Unknown AI provider')
    return providers.test(id)
  })

  handle(IPC.aiSetKey, (_event, id, key) => {
    if (!isProviderId(id)) throw new Error('Unknown AI provider')
    return providers.setKey(id, key as string)
  })

  handle(IPC.aiClearKey, (_event, id) => {
    if (!isProviderId(id)) throw new Error('Unknown AI provider')
    return providers.clearKey(id)
  })

  handle(IPC.chatList, () => chat.list())

  handle(IPC.chatGet, (_event, id) => {
    if (typeof id !== 'string' || id.length > 120) throw new Error('Invalid conversation')
    return chat.get(id)
  })

  handle(IPC.chatDelete, (_event, id) => {
    if (typeof id !== 'string' || id.length > 120) throw new Error('Invalid conversation')
    return chat.delete(id)
  })

  handle(IPC.chatSend, (_event, input) => chat.send(input as ChatSendInput))

  handle(IPC.chatRetry, (_event, input) => chat.retry(input as ChatRetryInput))

  handle(IPC.chatCancel, (_event, requestId) => {
    if (typeof requestId !== 'string' || requestId.length > 120) return false
    return chat.cancel(requestId)
  })

  handle(IPC.actionsOpenData, async () => {
    ensureDir(paths.userData)
    return openFolder(paths.userData)
  })

  handle(IPC.actionsOpenLogs, async () => {
    ensureDir(paths.logs)
    return openFolder(paths.logs)
  })

  handle(IPC.actionsCopyDiagnostics, async () => {
    const window = getMainWindow()
    if (!window) return { ok: false, error: 'Window is unavailable' }

    const ollama = await probeOllama(settings.get().ai.ollamaBaseUrl)
    const text = buildDiagnostics({
      info: createAppInfo(paths, context.startedAt),
      system: system.getStatus(),
      ollama,
      settings: settings.getDiagnostics(),
      window: {
        maximized: window.isMaximized(),
        fullscreen: window.isFullScreen()
      }
    })

    clipboard.writeText(text)
    return { ok: true }
  })

  handle(IPC.rendererError, (_event, payload) => {
    const value = payload as Partial<RendererErrorPayload> | undefined
    if (typeof value?.message !== 'string') return
    logger.error('Renderer error', {
      message: value.message.slice(0, 4000),
      stack: typeof value.stack === 'string' ? value.stack.slice(0, 8000) : undefined
    })
  })

  function getWindow(event: IpcMainInvokeEvent): BrowserWindow {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window || window !== getMainWindow()) {
      throw new Error('Window is unavailable')
    }
    return window
  }
}

async function openFolder(path: string): Promise<{ ok: boolean; error?: string }> {
  const result = await shell.openPath(path)
  return result ? { ok: false, error: result } : { ok: true }
}

export function focusMainWindow(window: BrowserWindow | null): void {
  if (!window || window.isDestroyed()) {
    app.focus({ steal: true })
    return
  }
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}
