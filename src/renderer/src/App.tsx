import { useCallback, useEffect, useRef, useState } from 'react'
import type { AiProviderInfo, ProviderId } from '@shared/ai'
import type { Settings, SettingsPatch } from '@shared/settings'
import type { AppInfo, WindowStateInfo } from '@shared/types'
import { ActivityFeed, type ActivityEntry, type ActivityKind } from './components/ActivityFeed'
import { BootSequence } from './components/BootSequence'
import { ChatView } from './components/ChatView'
import { CommandBar } from './components/CommandBar'
import { CoreVisualizer } from './components/CoreVisualizer'
import { NavRail, type AiRailState, type WorkspaceView } from './components/NavRail'
import { ProvidersView } from './components/ProvidersView'
import { RoadmapPanel } from './components/RoadmapPanel'
import { SettingsPanel } from './components/SettingsPanel'
import { StatusRail } from './components/StatusRail'
import { TitleBar } from './components/TitleBar'
import { ToastHost, type ToastMessage, type ToastTone } from './components/ToastHost'
import { VoiceView } from './components/VoiceView'
import { COMMANDS } from './data/commands'
import { useChat } from './hooks/useChat'
import { useClock, useSystemReducedMotion } from './hooks/useClock'
import { useOllamaStatus, useSystemStatus } from './hooks/useRuntime'
import { useVoice } from './hooks/useVoice'
import { formatClock, formatGigabytes, percent } from './lib/format'
import type { VoiceCommand } from './lib/voice-commands'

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
  const [view, setView] = useState<WorkspaceView>('deck')
  const [providers, setProviders] = useState<AiProviderInfo[]>([])
  const [scanningProviders, setScanningProviders] = useState(false)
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
      title: 'HYBRID ROUTER',
      detail: 'Local and cloud providers share a persistent neural context.'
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

  const chat = useChat(Boolean(info), settings, addToast)

  const voiceCommandRef = useRef<(command: Exclude<VoiceCommand, null>) => void>(() => undefined)
  const voice = useVoice({
    settings,
    chat,
    notify: addToast,
    addActivity,
    onView: setView,
    onVoiceCommand: (command) => voiceCommandRef.current(command)
  })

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

        void (async () => {
          try {
            const initial = await window.onyk.ai.listProviders()
            if (!cancelled) setProviders(initial)
            const scanned = await window.onyk.ai.refreshProviders()
            if (!cancelled) setProviders(scanned)
          } catch {
            // Provider availability is non-fatal; the UI keeps the last snapshot.
          }
        })()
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

  const aiSettingsKey = settings ? JSON.stringify(settings.ai) : ''

  useEffect(() => {
    if (!info || !window.onyk || aiSettingsKey.length === 0) return
    let cancelled = false
    void window.onyk.ai
      .listProviders()
      .then((next) => {
        if (!cancelled) setProviders(next)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [info, aiSettingsKey])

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
        if (view !== 'deck') setView('deck')
        window.requestAnimationFrame(() => {
          inputRef.current?.focus()
          inputRef.current?.select()
        })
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
  }, [view])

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

  useEffect(() => {
    voiceCommandRef.current = (command) => {
      switch (command) {
        case 'chat':
          setView('chat')
          addActivity('command', 'VOICE COMMAND', 'Neural Chat opened by voice.')
          return
        case 'providers':
          setView('providers')
          addActivity('command', 'VOICE COMMAND', 'Provider Matrix opened by voice.')
          return
        case 'voice':
          setView('voice')
          addActivity('command', 'VOICE COMMAND', 'Voice Link opened by voice.')
          return
        case 'settings':
          setOverlay('settings')
          addActivity('command', 'VOICE COMMAND', 'System config opened by voice.')
          return
        case 'status': {
          const active = providers.find((provider) => provider.active)
          const summary = system
            ? `CPU ${percent(system.cpuLoad)} persen, memori ${formatGigabytes(
                system.memoryUsed
              )} terpakai, ${
                active ? `${active.label} ${active.status === 'ready' ? 'siap' : 'belum siap'}` : 'belum ada provider aktif'
              }.`
            : 'Telemetri masih disiapkan.'
          addToast(active?.status === 'ready' ? 'success' : 'info', summary)
          voice.speak(summary)
          return
        }
        case 'new-chat':
          chat.newChat()
          addToast('info', 'Percakapan baru disiapkan.')
          return
        case 'stop':
          voice.stopSpeaking()
          if (chat.busy) void chat.cancel()
          return
        case 'mute':
          if (!voice.muted) voice.toggleMute()
          return
        case 'unmute':
          if (voice.muted) voice.toggleMute()
          return
        case 'fullscreen':
          void toggleFullscreen()
          return
        case 'send':
          addToast('info', 'Use the composer Send button to transmit the transcript.')
          return
        default:
          return
      }
    }
  }, [addActivity, addToast, chat, providers, system, toggleFullscreen, voice])

  const openProviders = (): void => {
    setOverlay(null)
    setView('providers')
  }

  const refreshProviders = async (): Promise<void> => {
    if (!window.onyk) return
    setScanningProviders(true)
    try {
      const next = await window.onyk.ai.refreshProviders()
      setProviders(next)
      const ready = next.filter((provider) => provider.status === 'ready').length
      addToast('success', `Provider scan complete — ${ready} route${ready === 1 ? '' : 's'} ready.`)
      addActivity('success', 'PROVIDERS SCANNED', `${ready} of ${next.length} routes responding.`)
    } catch {
      addToast('error', 'Provider scan failed. Check the endpoint configuration.')
    } finally {
      setScanningProviders(false)
    }
  }

  const testProvider = async (id: ProviderId): Promise<void> => {
    if (!window.onyk) return
    try {
      const next = await window.onyk.ai.testProvider(id)
      setProviders((current) => current.map((provider) => (provider.id === id ? next : provider)))
      addToast(
        next.status === 'ready' ? 'success' : 'warning',
        `${next.label}: ${next.status === 'ready' ? 'connection ready' : next.error ?? 'not ready'}.`
      )
      addActivity(
        next.status === 'ready' ? 'success' : 'warning',
        'PROVIDER TEST',
        `${next.label} · ${next.status.toUpperCase()}`
      )
    } catch (error) {
      addToast('error', error instanceof Error ? error.message : 'Provider test failed.')
    }
  }

  const setProviderKey = async (id: ProviderId, key: string): Promise<void> => {
    if (!window.onyk) return
    try {
      const next = await window.onyk.ai.setKey(id, key)
      setProviders(next)
      addToast('success', 'API key encrypted and stored in the main process.')
      addActivity('success', 'CREDENTIAL STORED', `Encrypted key set for ${id}.`)
    } catch (error) {
      addToast('error', error instanceof Error ? error.message : 'Could not store the API key.')
      throw error
    }
  }

  const clearProviderKey = async (id: ProviderId): Promise<void> => {
    if (!window.onyk) return
    try {
      const next = await window.onyk.ai.clearKey(id)
      setProviders(next)
      addToast('info', 'Stored API key removed.')
      addActivity('warning', 'CREDENTIAL REMOVED', `Key cleared for ${id}.`)
    } catch (error) {
      addToast('error', error instanceof Error ? error.message : 'Could not remove the API key.')
      throw error
    }
  }

  const sendFromDeck = async (text: string): Promise<void> => {
    if (!settings) return
    setView('chat')
    try {
      await chat.send(text)
      addActivity('command', 'NEURAL QUERY', 'Routed to the active AI provider.')
    } catch {
      // The chat hook already reported the reason.
    }
  }

  const runCommand = async (commandId: string, raw: string): Promise<void> => {
    switch (commandId) {
      case 'chat':
        setView('chat')
        addActivity('command', 'NEURAL LINK', 'Chat surface opened from the deck.')
        return
      case 'providers':
        openProviders()
        addActivity('command', 'PROVIDER MATRIX', 'Provider controls opened from the deck.')
        return
      case 'status': {
        const active = providers.find((provider) => provider.active)
        const summary = system
          ? `CPU ${percent(system.cpuLoad)}% · Memory ${formatGigabytes(system.memoryUsed)} used · ${
              active ? `${active.label} ${active.status.toUpperCase()}` : 'no active provider'
            }`
          : 'Telemetry is still warming up.'
        addActivity('command', 'STATUS QUERY', summary)
        addToast(active?.status === 'ready' ? 'success' : 'info', summary)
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
      default:
        await sendFromDeck(raw)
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
  const activeProvider = providers.find((provider) => provider.active)
  const coreActive = Boolean(ollama?.available) || activeProvider?.status === 'ready'
  const activeRouteStatus =
    activeProvider?.status === 'ready'
      ? 'ACTIVE AI ROUTE READY'
      : providers.some((provider) => provider.status === 'ready')
        ? 'ALTERNATE ROUTE READY'
        : activeProvider?.status === 'needs-key'
          ? 'PROVIDER KEY NEEDED'
          : providers.length > 0
            ? 'PROVIDER ROUTE OFFLINE'
            : 'HYBRID AI STANDBY'
  const aiRailState: AiRailState =
    activeProvider?.status === 'ready'
      ? 'ready'
      : providers.some((provider) => provider.status === 'ready')
        ? 'alternate'
        : providers.some((provider) => provider.status === 'needs-key')
          ? 'needs-key'
          : providers.length > 0
            ? 'offline'
            : 'scanning'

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
            activeId={view}
            aiState={aiRailState}
            onSelectView={setView}
            onOpenRoadmap={openRoadmap}
            onOpenSettings={() => setOverlay('settings')}
          />

          <main className="workspace">
            {view === 'deck' ? (
              <>
                <div className="workspace__hero">
                  <div>
                    <span className="eyebrow">COMMAND DECK // PHASE 03–05</span>
                    <h1 className="workspace__title">
                      Neural link online. <span>Hybrid intelligence ready.</span>
                    </h1>
                    <p className="workspace__subtitle">
                      Ask ONYK anything in Neural Chat, or talk to it with the local Whisper Voice
                      Link. Local Ollama, DeepSeek and your own OpenAI-compatible endpoint share one
                      persistent conversation.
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
                  active={coreActive}
                  reducedMotion={reducedMotion}
                  accent={settings?.appearance.accent ?? 'cyan'}
                />

                <ActivityFeed entries={activities} />

                <CommandBar
                  commands={COMMANDS}
                  inputRef={inputRef}
                  onRun={(commandId, raw) => void runCommand(commandId, raw)}
                />
              </>
            ) : view === 'chat' && settings ? (
              <ChatView
                settings={settings}
                providers={providers}
                chat={chat}
                voice={voice}
                onUpdate={updateSettings}
                onOpenProviders={openProviders}
              />
            ) : view === 'voice' && settings ? (
              <VoiceView settings={settings} voice={voice} onUpdate={updateSettings} />
            ) : view === 'providers' && settings ? (
              <ProvidersView
                settings={settings}
                providers={providers}
                scanning={scanningProviders}
                onRefresh={refreshProviders}
                onTest={testProvider}
                onSetKey={(id, key) => setProviderKey(id, key)}
                onClearKey={(id) => clearProviderKey(id)}
                onUpdate={updateSettings}
                onOpenChat={() => setView('chat')}
                onOpenSettings={() => setOverlay('settings')}
              />
            ) : null}
          </main>

          <StatusRail
            system={system}
            ollama={ollama}
            providers={providers}
            info={info}
            windowState={windowState}
            probing={probing}
            onRefreshOllama={refreshOllama}
            onCopyDiagnostics={() => void runAction('diagnostics')}
            onOpenFolder={(kind) => void runAction(kind)}
            onOpenSettings={() => setOverlay('settings')}
            onOpenProviders={openProviders}
            onToggleFullscreen={() => void toggleFullscreen()}
          />
        </div>

        {overlay === 'settings' && settings ? (
          <SettingsPanel
            settings={settings}
            info={info}
            windowState={windowState}
            ollama={ollama}
            providers={providers}
            probing={probing}
            onClose={() => setOverlay(null)}
            onUpdate={updateSettings}
            onReset={resetSettings}
            onRefreshOllama={refreshOllama}
            onOpenProviders={openProviders}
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
          <span>{activeRouteStatus}</span>
          <span>NO CREDENTIALS IN RENDERER</span>
          <span>PHASE 03–05 // {info?.electron ? `ELECTRON ${info.electron}` : 'INITIALISING'}</span>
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
