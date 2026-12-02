import { join } from 'node:path'
import { BrowserWindow, screen } from 'electron'
import { IPC } from '../shared/channels'
import type { WindowStateInfo } from '../shared/types'
import type { Logger } from './logger'
import type { SettingsStore } from './settings-store'
import type { WindowStateStore } from './window-state-store'

interface CreateWindowOptions {
  isDev: boolean
  rendererUrl?: string
  settings: SettingsStore
  windowState: WindowStateStore
  logger: Logger
  smokeTest: boolean
}

export function getWindowState(window: BrowserWindow): WindowStateInfo {
  return {
    maximized: window.isMaximized(),
    fullscreen: window.isFullScreen(),
    focused: window.isFocused(),
    visible: window.isVisible()
  }
}

export function createMainWindow(options: CreateWindowOptions): BrowserWindow {
  const { isDev, rendererUrl, settings, windowState, logger, smokeTest } = options
  const primary = screen.getPrimaryDisplay()
  const workAreas = [
    primary.workArea,
    ...screen
      .getAllDisplays()
      .filter((display) => display.id !== primary.id)
      .map((display) => display.workArea)
  ]
  const bounds = windowState.resolve(workAreas)

  const window = new BrowserWindow({
    ...bounds,
    minWidth: 1080,
    minHeight: 680,
    show: false,
    frame: false,
    title: 'ONYK',
    backgroundColor: '#020409',
    autoHideMenuBar: true,
    resizable: true,
    maximizable: true,
    fullscreenable: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      devTools: isDev,
      backgroundThrottling: true
    }
  })

  windowState.attach(window)
  window.setAlwaysOnTop(settings.get().window.alwaysOnTop)

  const sendState = (): void => {
    if (window.isDestroyed() || window.webContents.isDestroyed()) return
    window.webContents.send(IPC.windowStateChanged, getWindowState(window))
  }

  window.on('maximize', sendState)
  window.on('unmaximize', sendState)
  window.on('enter-full-screen', sendState)
  window.on('leave-full-screen', sendState)
  window.on('focus', sendState)
  window.on('blur', sendState)
  window.on('show', sendState)
  window.on('hide', sendState)

  window.on('page-title-updated', (event) => {
    event.preventDefault()
  })

  window.once('ready-to-show', () => {
    if (smokeTest) {
      window.show()
    } else {
      window.show()
    }
    if (windowState.shouldMaximize()) {
      window.maximize()
    }
    window.focus()
  })

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  window.webContents.on('will-attach-webview', (event) => {
    event.preventDefault()
  })

  window.webContents.on('will-navigate', (event, targetUrl) => {
    const current = window.webContents.getURL()
    if (!sameDocumentOrigin(current, targetUrl)) {
      event.preventDefault()
      logger.warn('Blocked navigation away from the application', { targetUrl })
    }
  })

  let reloads = 0
  window.webContents.on('render-process-gone', (_event, details) => {
    logger.error('Renderer process exited', details)
    if (details.reason === 'clean-exit' || smokeTest || reloads >= 1) {
      return
    }
    reloads += 1
    setTimeout(() => {
      if (!window.isDestroyed()) {
        logger.warn('Reloading renderer after an unexpected exit')
        window.reload()
      }
    }, 800)
  })

  window.webContents.on('did-fail-load', (_event, code, description, validatedUrl) => {
    if (code === -3) return
    logger.error('Renderer failed to load', { code, description, validatedUrl })
  })

  window.webContents.on('unresponsive', () => {
    logger.warn('Window is unresponsive')
  })

  window.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    const key = input.key.toLowerCase()

    if (key === 'f11') {
      event.preventDefault()
      window.setFullScreen(!window.isFullScreen())
      return
    }

    if (key === 'escape' && window.isFullScreen()) {
      event.preventDefault()
      window.setFullScreen(false)
      return
    }

    if (isDev && (key === 'f12' || (input.control && input.shift && key === 'i'))) {
      event.preventDefault()
      window.webContents.toggleDevTools()
    }
  })

  if (isDev && rendererUrl) {
    void window.loadURL(rendererUrl)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return window
}

function sameDocumentOrigin(current: string, target: string): boolean {
  try {
    const currentUrl = new URL(current)
    const targetUrl = new URL(target)
    if (currentUrl.protocol === 'file:' && targetUrl.protocol === 'file:') {
      return currentUrl.pathname === targetUrl.pathname
    }
    return currentUrl.origin === targetUrl.origin
  } catch {
    return false
  }
}
