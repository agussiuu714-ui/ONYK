import { useCallback, useEffect, useRef, useState } from 'react'
import type { Settings, SettingsPatch } from '@shared/settings'
import type { AppInfo, WindowStateInfo } from '@shared/types'
import { ActivityFeed, type ActivityEntry, type ActivityKind } from './components/ActivityFeed'
import { BootSequence } from './components/BootSequence'
import { CommandBar } from './components/CommandBar'
import { CoreVisualizer } from './components/CoreVisualizer'
import { NavRail } from './components/NavRail'
import { RoadmapPanel } from './components/RoadmapPanel'
import { SettingsPanel } from './components/SettingsPanel'
import { StatusRail } from './components/StatusRail'
import { TitleBar } from './components/TitleBar'
import { ToastHost, type ToastMessage, type ToastTone } from './components/ToastHost'
import { COMMANDS } from './data/commands'
import { useClock, useSystemReducedMotion } from './hooks/useClock'
import { useOllamaStatus, useSystemStatus } from './hooks/useRuntime'
import { formatClock, formatGigabytes, percent } from './lib/format'

type Overlay = 'settings' | 'roadmap' | null
type FolderAction = 'logs' | 'data'

export default function App() {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [windowState, setWindowState] = useState<WindowStateInfo | null>(null)
  const [fatalError, setFatalError] = useState<string | null>(null)
  const [bootDone, setBootDone] = useState(false)
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [roadmapPhase, setRoadmapPhase] = useState<number | undefined>(undefined)
  const [toasts, setToasts] = useState<ToastMessage[]>([])
  const [activities, setActivities] = useState<ActivityEntry[]>(() => [
    {
      id: 1,
      time: formatClock(new Date()),
      kind: 'system',
      title: 'SECURE BRIDGE',
      detail: 'Renderer attached to the isolated ONYK main process.'
    },
    {
      id: 2,
      time: formatClock(new Date()),
      kind: 'system',
      title: 'LOCAL RUNTIME',
      detail: 'Scanning the configured Ollama endpoint.'
    }
  ])

  const inputRef = useRef<HTMLInputElement>(null)
  const toastSequence = useRef(3)
  const activitySequence = useRef(3)
  const now = useClock()
  const systemReduced = useSystemReducedMotion()
  const reducedMotion = Boolean(settings?.appearance.reducedMotion) || systemReduced
  const system = useSystemStatus(Boolean(info))
  const { status: ollama, probing, refresh } = useOllamaStatus(Boolean(info), 15_000)

  const addToast = useCallback((tone: ToastTone, message: string) => {
    const id = toastSequence.current
    toastSequence.current += 1
    setToasts((current) => [...current.slice(-3), { id, tone, message }])
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id))
    }, 4400)
  }, [])

  const addActivity = useCallback((kind: ActivityKind, title: string, detail?: string) => {
    const id = activitySequence.current
    activitySequence.current += 1
    setActivities((current) =>
      [
        {
          id,
          time: formatClock(new Date()),
          kind,
          title,
          detail
        },
        ...current
      ].slice(0, 12)
    )
  }, [])

  useEffect(() => {
    if (!window.onyk) {
      setFatalError('The secure ONYK bridge is unavailable. Restart the application.')
      return
    }

    let cancelled = false

    const load = async (): Promise<void> => {
      try {
        const [nextInfo, nextSettings, nextWindowState] = await withTimeout(
          Promise.all([
            window.onyk.app.getInfo(),
            window.onyk.settings.get(),
            window.onyk.window.getState()
          ]),
          10_000,
          'The main process did not answer the startup request.'
        )
        if (cancelled) return
        setInfo(nextInfo)
        setSettings(nextSettings)
        setWindowState(nextWindowState)
      } catch (error) {
        if (cancelled) return
        setFatalError(
          error instanceof Error
            ? `ONYK could not read its runtime state: ${error.message}`
            : 'ONYK could not read its runtime state.'
        )
      }
    }

    void load()

    const unsubscribeWindow = window.onyk.window.onStateChanged((next) => setWindowState(next))
    const unsubscribeSettings = window.onyk.settings.onChanged((next) => {
      setSettings(next)
      addActivity('success', 'CONFIG UPDATED', 'Settings were saved to the main process.')
    })

    return () => {
      cancelled = true
      unsubscribeWindow()
      unsubscribeSettings()
    }
  }, [addActivity])

  useEffect(() => {
    if (!settings) return
    document.documentElement.dataset.accent = settings.appearance.accent
  }, [settings])

  const bootSequence = settings?.appearance.bootSequence

  useEffect(() => {
    if (bootSequence === undefined) return
    if (!bootSequence || reducedMotion) {
      setBootDone(true)
      return
    }
    const timer = window.setTimeout(() => setBootDone(true), 2500)
    return () => window.clearTimeout(timer)
  }, [bootSequence, reducedMotion])

  useEffect(() => {
    const ready = Boolean(info) && Boolean(settings) && !fatalError
    document.documentElement.dataset.onykReady = ready ? 'true' : 'false'
    document.documentElement.dataset.reducedMotion = reducedMotion ? 'true' : 'false'
  }, [info, settings, fatalError, reducedMotion])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
        return
      }

      if ((event.ctrlKey || event.metaKey) && event.key === ',') {
        event.preventDefault()
        setOverlay('settings')
        return
      }

      if (event.key === 'Escape') {
        setOverlay(null)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const updateSettings = async (patch: SettingsPatch): Promise<void> => {
    if (!window.onyk) return
    try {
      const next = await window.onyk.settings.update(patch)
      setSettings(next)
    } catch (error) {
      addToast('error', 'ONYK could not save that setting.')
      throw error
    }
  }

  const resetSettings = async (): Promise<void> => {
    if (!window.onyk) return
    try {
      const next = await window.onyk.settings.reset()
      setSettings(next)
      addToast('success', 'Settings restored to defaults.')
    } catch {
      addToast('error', 'ONYK could not reset settings.')
    }
  }

  const runAction = async (kind: FolderAction | 'diagnostics'): Promise<void> => {
    if (!window.onyk) return
    try {
      const result =
        kind === 'logs'
          ? await window.onyk.actions.openLogsFolder()
          : kind === 'data'
            ? await window.onyk.actions.openDataFolder()
            : await window.onyk.actions.copyDiagnostics()

      if (!result.ok) {
        addToast('error', result.error ?? `ONYK could not open ${kind}.`)
        return
      }

      if (kind === 'diagnostics') {
        addToast('success', 'Diagnostics copied. Credentials are not included.')
        addActivity('success', 'DIAGNOSTICS COPIED', 'Credential-free support report on clipboard.')
      } else {
        addToast('success', kind === 'logs' ? 'Log folder opened.' : 'Data folder opened.')
        addActivity('success', kind === 'logs' ? 'LOG FOLDER' : 'DATA FOLDER', 'Opened in Explorer.')
      }
    } catch {
      addToast('error', 'The requested action could not be completed.')
    }
  }

  const toggleFullscreen = async (): Promise<void> => {
    if (!window.onyk) return
    try {
      const next = await window.onyk.window.toggleFullscreen()
      setWindowState(next)
      addToast('info', next.fullscreen ? 'Fullscreen enabled.' : 'Windowed mode restored.')
    } catch {
      addToast('error', 'ONYK could not change the window mode.')
    }
  }

  const openRoadmap = (phase?: number): void => {
    setRoadmapPhase(phase)
    setOverlay('roadmap')
  }

  const runCommand = async (commandId: string, raw: string): Promise<void> => {
    switch (commandId) {
      case 'status': {
        const summary = system
          ? `CPU ${percent(system.cpuLoad)}% · Memory ${formatGigabytes(system.memoryUsed)} used · ${
              ollama?.available ? 'Ollama online' : 'Ollama offline'
            }`
          : 'Telemetry is still warming up.'
        addActivity('command', 'STATUS QUERY', summary)
        addToast(ollama?.available ? 'success' : 'info', summary)
        return
      }
      case 'settings':
        setOverlay('settings')
        addActivity('command', 'CONFIG OPENED', 'System configuration panel requested.')
        return
      case 'fullscreen':
        await toggleFullscreen()
        addActivity('command', 'WINDOW MODE', 'Fullscreen state toggled from the deck.')
        return
      case 'roadmap':
      case 'help':
        openRoadmap()
        addActivity('command', 'BUILD SEQUENCE', 'Roadmap opened from the deck.')
        return
      case 'diagnostics':
        await runAction('diagnostics')
        return
      case 'logs':
        await runAction('logs')
        addActivity('command', 'LOG FOLDER', 'Shell request sent to the main process.')
        return
      case 'data':
        await runAction('data')
        addActivity('command', 'DATA FOLDER', 'Shell request sent to the main process.')
        return
      default: {
        const trimmed = raw.trim().slice(0, 64)
        addActivity(
          'warning',
          `UNMATCHED // ${trimmed || 'EMPTY INPUT'}`,
          'Natural-language conversation is scheduled for Phase 2.'
        )
        addToast('info', 'Neural chat arrives in the next milestone. Try status or help.')
      }
    }
  }

  const refreshOllama = (): void => {
    void refresh().then((next) => {
      if (!next) return
      addActivity(
        next.available ? 'success' : 'warning',
        'RUNTIME RESCAN',
        next.available
          ? `Ollama ${next.version ?? 'online'} · ${next.models.length} models · ${next.latencyMs ?? 0} ms`
          : next.error ?? 'Local runtime is unreachable.'
      )
      if (next.available) {
        addToast('success', `Ollama online — ${next.models.length} local models detected.`)
      }
    })
  }

  const cpuPercent = system ? percent(system.cpuLoad) : 0
  const memoryPercent = system ? percent((system.memoryUsed / system.memoryTotal) * 100) : 0

  return (
    <>
      <div className={`app${reducedMotion ? ' app--reduced' : ''}`}>
        <div className="ambient-grid" aria-hidden="true" />
        <TitleBar
          info={info}
          windowState={windowState}
          ollama={ollama}
          onMinimize={() => void window.onyk?.window.minimize()}
          onToggleMaximize={() => {
            void window.onyk?.window.toggleMaximize().then(setWindowState).catch(() => undefined)
          }}
          onClose={() => void window.onyk?.window.close()}
          onToggleFullscreen={() => void toggleFullscreen()}
        />

        <div className="app__body">
          <NavRail
            version={info?.version ?? '0.1.0'}
            onOpenRoadmap={openRoadmap}
            onOpenSettings={() => setOverlay('settings')}
          />

          <main className="workspace">
            <div className="workspace__hero">
              <div>
                <span className="eyebrow">COMMAND DECK // PHASE 01</span>
                <h1 className="workspace__title">
                  Foundation online. <span>Intelligence next.</span>
                </h1>
                <p className="workspace__subtitle">
                  ONYK is secure, persistent and aware of this machine. The neural link arrives in
                  the next phase.
                </p>
              </div>

              <div className="workspace__chips">
                <span className="hud-chip">
                  <span className="status-dot status-dot--ok" />
                  BUILD {info?.version ?? '0.1.0'}
                </span>
                <span className="hud-chip hud-chip--muted">
                  CPU {cpuPercent}% · MEM {memoryPercent}%
                </span>
              </div>
            </div>

            <CoreVisualizer
              active={Boolean(ollama?.available)}
              reducedMotion={reducedMotion}
              accent={settings?.appearance.accent ?? 'cyan'}
            />

            <ActivityFeed entries={activities} />

            <CommandBar
              commands={COMMANDS}
              inputRef={inputRef}
              onRun={(commandId, raw) => void runCommand(commandId, raw)}
            />
          </main>

          <StatusRail
            system={system}
            ollama={ollama}
            info={info}
            windowState={windowState}
            probing={probing}
            onRefreshOllama={refreshOllama}
            onCopyDiagnostics={() => void runAction('diagnostics')}
            onOpenFolder={(kind) => void runAction(kind)}
            onOpenSettings={() => setOverlay('settings')}
            onToggleFullscreen={() => void toggleFullscreen()}
          />
        </div>

        {overlay === 'settings' && settings ? (
          <SettingsPanel
            settings={settings}
            info={info}
            windowState={windowState}
            ollama={ollama}
            probing={probing}
            onClose={() => setOverlay(null)}
            onUpdate={updateSettings}
            onReset={resetSettings}
            onRefreshOllama={refreshOllama}
            onAction={(kind) => void runAction(kind)}
          />
        ) : null}

        {overlay === 'roadmap' ? (
          <RoadmapPanel initialPhase={roadmapPhase} onClose={() => setOverlay(null)} />
        ) : null}

        <ToastHost
          toasts={toasts}
          onDismiss={(id) =>
            setToasts((current) => current.filter((toast) => toast.id !== id))
          }
        />

        <footer className="status-strip" aria-hidden="true">
          <span>
            <span className="status-dot status-dot--ok" /> SECURE BRIDGE ACTIVE
          </span>
          <span>LOCAL FIRST // CLOUD READY</span>
          <span>NO CREDENTIALS IN RENDERER</span>
          <span>PHASE 01 // {info?.electron ? `ELECTRON ${info.electron}` : 'INITIALISING'}</span>
          <span className="status-strip__clock">{formatClock(now)}</span>
        </footer>
      </div>

      <BootSequence
        visible={!bootDone}
        {...(fatalError ? { error: fatalError } : {})}
        onSkip={() => setBootDone(true)}
      />
    </>
  )
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: number | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = window.setTimeout(() => reject(new Error(message)), ms)
  })

  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) window.clearTimeout(timer)
  })
}
