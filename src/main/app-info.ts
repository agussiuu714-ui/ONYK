import { app } from 'electron'
import type { AppInfo } from '../shared/types'
import type { AppPaths } from './paths'

export function createAppInfo(paths: AppPaths, startedAt: number): AppInfo {
  return {
    name: app.getName(),
    version: app.getVersion(),
    isPackaged: app.isPackaged,
    platform: process.platform,
    arch: process.arch,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    v8: process.versions.v8,
    userDataPath: paths.userData,
    logsPath: paths.logs,
    settingsPath: paths.settings,
    startedAt: new Date(startedAt).toISOString()
  }
}
