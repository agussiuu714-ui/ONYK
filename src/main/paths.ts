import { join } from 'node:path'

export interface AppPaths {
  userData: string
  logs: string
  settings: string
  windowState: string
  credentials: string
  conversations: string
  models: string
}

export function createAppPaths(userData: string): AppPaths {
  const logs = join(userData, 'logs')
  return {
    userData,
    logs,
    settings: join(userData, 'settings.json'),
    windowState: join(userData, 'window-state.json'),
    credentials: join(userData, 'credentials.json'),
    conversations: join(userData, 'conversations.json'),
    models: join(userData, 'models')
  }
}
