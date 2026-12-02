import os from 'node:os'
import { screen } from 'electron'
import type { SystemStatus } from '../shared/types'

interface CpuSnapshot {
  idle: number
  total: number
}

function readCpuSnapshot(): CpuSnapshot {
  let idle = 0
  let total = 0
  for (const cpu of os.cpus()) {
    for (const value of Object.values(cpu.times)) {
      total += value
    }
    idle += cpu.times.idle
  }
  return { idle, total }
}

export class SystemMonitor {
  private previous = readCpuSnapshot()
  private readonly startedAt = Date.now()

  getStatus(): SystemStatus {
    const current = readCpuSnapshot()
    const idleDelta = current.idle - this.previous.idle
    const totalDelta = current.total - this.previous.total
    this.previous = current

    const cpuLoad =
      totalDelta > 0 ? Math.min(100, Math.max(0, Math.round((1 - idleDelta / totalDelta) * 100))) : 0

    let displays = 1
    try {
      displays = screen.getAllDisplays().length
    } catch {
      displays = 1
    }

    const cpus = os.cpus()

    return {
      cpuModel: cpus[0]?.model.trim() ?? 'Unknown processor',
      cpuCores: cpus.length,
      cpuLoad,
      memoryUsed: Math.max(0, os.totalmem() - os.freemem()),
      memoryTotal: os.totalmem(),
      appUptimeSec: Math.max(0, Math.floor((Date.now() - this.startedAt) / 1000)),
      systemUptimeSec: Math.max(0, Math.floor(os.uptime())),
      displays,
      platformLabel: `${os.type()} ${os.release()}`,
      sampledAt: Date.now()
    }
  }
}
