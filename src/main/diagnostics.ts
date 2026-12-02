import type { AppInfo, OllamaStatus, SystemStatus } from '../shared/types'

export function buildDiagnostics(input: {
  info: AppInfo
  system: SystemStatus
  ollama: OllamaStatus
  settings: { path: string; recovered: boolean }
  window: { maximized: boolean; fullscreen: boolean }
}): string {
  const { info, system, ollama, settings, window } = input
  const memoryGb = system.memoryTotal / 1024 ** 3
  const usedGb = system.memoryUsed / 1024 ** 3

  return [
    'ONYK DIAGNOSTICS',
    `generated: ${new Date().toISOString()}`,
    '',
    '[application]',
    `name: ${info.name}`,
    `version: ${info.version}`,
    `packaged: ${info.isPackaged}`,
    `electron: ${info.electron}`,
    `chrome: ${info.chrome}`,
    `node: ${info.node}`,
    `platform: ${system.platformLabel} (${info.arch})`,
    `started: ${info.startedAt}`,
    '',
    '[system]',
    `cpu: ${system.cpuModel}`,
    `cores: ${system.cpuCores}`,
    `cpu load: ${system.cpuLoad}%`,
    `memory: ${usedGb.toFixed(2)} GB / ${memoryGb.toFixed(2)} GB`,
    `app uptime: ${formatDuration(system.appUptimeSec)}`,
    `displays: ${system.displays}`,
    '',
    '[local inference]',
    `endpoint: ${ollama.baseUrl}`,
    `status: ${ollama.available ? 'online' : 'offline'}`,
    `version: ${ollama.version ?? 'unknown'}`,
    `models: ${ollama.models.length}`,
    `latency: ${ollama.latencyMs ?? 0} ms`,
    `last error: ${ollama.error ?? 'none'}`,
    '',
    '[window]',
    `maximized: ${window.maximized}`,
    `fullscreen: ${window.fullscreen}`,
    '',
    '[storage]',
    `settings: ${settings.path}`,
    `settings recovered: ${settings.recovered}`,
    `logs: ${info.logsPath}`,
    '',
    'Credentials are never included in diagnostics.'
  ].join('\n')
}

export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
}
