import { join } from 'node:path'
import os from 'node:os'
import { app, BrowserWindow, Menu, session } from 'electron'
import { IPC } from '../shared/channels'
import type { Settings } from '../shared/settings'
import { createAppPaths } from './paths'
import { createMainWindow } from './window'
import { attachSmokeTest } from './smoke'
import { hardenSession } from './security'
import { ChatService } from './chat-service'
import { ConversationStore } from './conversation-store'
import { createSafeStorageCipher, CredentialVault } from './credential-vault'
import { Logger } from './logger'
import { PermissionBroker } from './permissions'
import { ProviderService } from './provider-service'
import { WhisperService } from './whisper-service'
import { SettingsStore } from './settings-store'
import { WindowStateStore } from './window-state-store'
import { SystemMonitor } from './system'
import { registerIpc, focusMainWindow } from './ipc'

const startedAt = Date.now()
const isSmokeTest = process.argv.includes('--smoke-test')
const rendererUrl = process.env.ELECTRON_RENDERER_URL
const isDev = Boolean(rendererUrl)

if (isSmokeTest) {
  const smokeRoot = join(os.tmpdir(), `onyk-smoke-${process.pid}`)
  app.setPath('userData', smokeRoot)
  app.setPath('sessionData', join(smokeRoot, 'session'))
}

app.setName('ONYK')
if (process.platform === 'win32') {
  app.setAppUserModelId('ai.onyk.desktop')
}

let mainWindow: BrowserWindow | null = null
let logger: Logger | undefined
let settingsStore: SettingsStore | undefined
let windowStateStore: WindowStateStore | undefined
let systemMonitor: SystemMonitor | undefined
let chatService: ChatService | undefined
let conversationStore: ConversationStore | undefined
let whisperService: WhisperService | undefined
let permissionBroker: PermissionBroker | undefined

process.on('uncaughtException', (error) => {
  if (logger) {
    logger.error('Uncaught exception in main process', error)
  } else {
    console.error('Uncaught exception in main process', error)
  }
})

process.on('unhandledRejection', (reason) => {
  if (logger) {
    logger.error('Unhandled promise rejection in main process', reason)
  } else {
    console.error('Unhandled promise rejection in main process', reason)
  }
})

// A smoke run uses an isolated profile and must not collide with a normal
// instance the user already has open.
const hasSingleInstanceLock = isSmokeTest || app.requestSingleInstanceLock()

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  if (!isSmokeTest) {
    app.on('second-instance', () => {
      focusMainWindow(mainWindow)
      if (mainWindow) {
        mainWindow.show()
        mainWindow.focus()
      }
    })
  }

  void bootstrap()
}

async function bootstrap(): Promise<void> {
  await app.whenReady()

  Menu.setApplicationMenu(null)

  const paths = createAppPaths(app.getPath('userData'))
  const log = new Logger(paths.logs)
  log.init()
  logger = log

  const settings = new SettingsStore(paths.settings, log)
  settings.init()
  settingsStore = settings

  const windowState = new WindowStateStore(paths.windowState, log)
  windowStateStore = windowState

  const vault = new CredentialVault(paths.credentials, createSafeStorageCipher(), log)
  vault.init()

  const conversations = new ConversationStore(paths.conversations, log)
  conversations.init()
  conversationStore = conversations

  const providers = new ProviderService(settings, vault, log)
  const chat = new ChatService({
    settings,
    vault,
    conversations,
    logger: log,
    emit: (event) => {
      const window = mainWindow
      if (!window || window.isDestroyed() || window.webContents.isDestroyed()) return
      window.webContents.send(IPC.chatEvent, event)
    }
  })
  chatService = chat

  const monitor = new SystemMonitor()
  systemMonitor = monitor

  const permissions = new PermissionBroker()
  permissionBroker = permissions

  const voice = new WhisperService({
    cacheDir: paths.models,
    logger: log,
    emitProgress: (event) => {
      const window = mainWindow
      if (!window || window.isDestroyed() || window.webContents.isDestroyed()) return
      window.webContents.send(IPC.voiceProgress, event)
    }
  })
  whisperService = voice

  hardenSession(session.defaultSession, isDev, rendererUrl, {
    isMicrophoneAllowed: () => permissions.isMicrophoneAllowed(),
    isTrustedWebContents: (id) => {
      const window = mainWindow
      return Boolean(
        window && !window.isDestroyed() && !window.webContents.isDestroyed() && window.webContents.id === id
      )
    },
    isTrustedUrl: (url) => isTrustedRendererUrl(url, isDev, rendererUrl)
  })

  registerIpc({
    getMainWindow: () => mainWindow,
    settings,
    system: monitor,
    providers,
    chat,
    voice,
    permissions,
    logger: log,
    paths,
    isDev,
    rendererUrl,
    startedAt
  })

  settings.onChange((next) => {
    broadcastSettings(next)
    applySettings(next)
  })

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event) => {
      event.preventDefault()
    })
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  })

  app.on('child-process-gone', (_event, details) => {
    log.warn('A child process exited', details)
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createAndShowWindow(windowState, settings, log)
    }
  })

  createAndShowWindow(windowState, settings, log)
  applySettings(settings.get())

  if (isSmokeTest && mainWindow) {
    attachSmokeTest(mainWindow, log, join(process.cwd(), 'artifacts'))
  }

  log.info('ONYK started', {
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    platform: process.platform,
    packager: app.isPackaged
  })
}

function createAndShowWindow(
  windowState: WindowStateStore,
  settings: SettingsStore,
  log: Logger
): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show()
    mainWindow.focus()
    return
  }

  const window = createMainWindow({
    isDev,
    rendererUrl,
    settings,
    windowState,
    logger: log,
    smokeTest: isSmokeTest
  })

  mainWindow = window
  window.on('closed', () => {
    if (mainWindow === window) {
      mainWindow = null
    }
  })
}

function applySettings(settings: Settings): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAlwaysOnTop(settings.window.alwaysOnTop)
  }

  // Login items only make sense for an installed executable. In development
  // this would otherwise register electron.exe as a startup app.
  if (app.isPackaged && (process.platform === 'win32' || process.platform === 'darwin')) {
    app.setLoginItemSettings({
      openAtLogin: settings.startup.launchAtLogin
    })
  }
}

function broadcastSettings(settings: Settings): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send(IPC.settingsChanged, settings)
    }
  }
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  windowStateStore?.flush()
  conversationStore?.flush()
  chatService?.cancelAll()
  whisperService?.dispose()
  permissionBroker?.revokeAll()
})

function isTrustedRendererUrl(url: string, dev: boolean, renderer: string | undefined): boolean {
  try {
    const parsed = new URL(url)
    if (dev && renderer) return parsed.origin === new URL(renderer).origin
    return parsed.protocol === 'file:'
  } catch {
    return false
  }
}
