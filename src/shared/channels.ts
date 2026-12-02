/** Every IPC channel used by ONYK lives here so main and preload cannot drift. */
export const IPC = {
  appInfo: 'app:info',

  windowMinimize: 'window:minimize',
  windowToggleMaximize: 'window:toggle-maximize',
  windowClose: 'window:close',
  windowSetFullscreen: 'window:set-fullscreen',
  windowToggleFullscreen: 'window:toggle-fullscreen',
  windowGetState: 'window:get-state',
  windowStateChanged: 'window:state-changed',

  settingsGet: 'settings:get',
  settingsUpdate: 'settings:update',
  settingsReset: 'settings:reset',
  settingsChanged: 'settings:changed',

  systemStatus: 'system:status',
  ollamaProbe: 'ollama:probe',

  actionsOpenData: 'actions:open-data-folder',
  actionsOpenLogs: 'actions:open-logs-folder',
  actionsCopyDiagnostics: 'actions:copy-diagnostics',

  rendererError: 'renderer:error'
} as const
