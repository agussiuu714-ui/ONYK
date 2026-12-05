import { useCallback, useEffect, useRef, useState } from 'react'
import type { Settings, VoiceLanguage, WhisperModel } from '@shared/settings'
import type { VoiceStatus } from '@shared/voice'
import type { ActivityKind } from '../components/ActivityFeed'
import type { WorkspaceView } from '../components/NavRail'
import type { ToastTone } from '../components/ToastHost'
import { detectWakePhrase, parseVoiceCommand, type VoiceCommand } from '../lib/voice-commands'
import type { ChatController } from './useChat'

export type VoiceState =
  | 'off'
  | 'arming'
  | 'idle'
  | 'listening'
  | 'awake'
  | 'transcribing'
  | 'speaking'
  | 'error'

export interface VoiceDictation {
  id: number
  text: string
}

export interface VoiceController {
  armed: boolean
  state: VoiceState
  level: number
  error: string | null
  modelStatus: VoiceStatus | null
  voices: SpeechSynthesisVoice[]
  selectedVoice: SpeechSynthesisVoice | null
  speaking: boolean
  muted: boolean
  wakeListening: boolean
  dictation: VoiceDictation | null
  arm: () => Promise<void>
  disarm: () => void
  prepareModel: () => Promise<void>
  startPushToTalk: () => Promise<void>
  stopPushToTalk: () => void
  speak: (text: string) => void
  stopSpeaking: () => void
  toggleMute: () => void
  refreshVoices: () => void
  previewVoice: () => void
  clearDictation: () => void
}

interface UseVoiceOptions {
  settings: Settings | null
  chat: ChatController
  notify: (tone: ToastTone, message: string) => void
  addActivity: (kind: ActivityKind, title: string, detail?: string) => void
  onView: (view: WorkspaceView) => void
  onVoiceCommand: (command: Exclude<VoiceCommand, null>) => void
}

type CaptureMode = 'ptt' | 'wake'

const WAKE_CHECK_MS = 2400
const WAKE_MIN_SAMPLES_SECONDS = 0.9
const WAKE_BUFFER_SECONDS = 4.5
const COMMAND_MAX_MS = 9000
const COMMAND_SILENCE_MS = 1250
const RMS_SPEECH_THRESHOLD = 0.018
const RMS_WAKE_THRESHOLD = 0.012
const PREVIEW_TEXT = 'Voice link aktif. ONYK siap membantu Anda.'

export function useVoice(options: UseVoiceOptions): VoiceController {
  const { settings, chat, notify, addActivity, onView, onVoiceCommand } = options

  const [armed, setArmed] = useState(false)
  const [state, setState] = useState<VoiceState>('off')
  const [level, setLevel] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [modelStatus, setModelStatus] = useState<VoiceStatus | null>(null)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [speaking, setSpeaking] = useState(false)
  const [muted, setMuted] = useState(false)
  const [wakeListening, setWakeListening] = useState(false)
  const [dictation, setDictation] = useState<VoiceDictation | null>(null)

  const settingsRef = useRef(settings)
  const chatRef = useRef(chat)
  const notifyRef = useRef(notify)
  const addActivityRef = useRef(addActivity)
  const onViewRef = useRef(onView)
  const onCommandRef = useRef(onVoiceCommand)
  const voicesRef = useRef<SpeechSynthesisVoice[]>([])
  const armedRef = useRef(false)
  const mutedRef = useRef(false)
  const speakingRef = useRef(false)
  const stateRef = useRef<VoiceState>('off')
  const dictationSequence = useRef(1)
  const speechToken = useRef(0)

  const streamRef = useRef<MediaStream | null>(null)
  const contextRef = useRef<AudioContext | null>(null)
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const levelFrame = useRef<number | null>(null)

  const wakeFrames = useRef<Float32Array[]>([])
  const wakeLength = useRef(0)
  const commandFrames = useRef<Float32Array[]>([])
  const commandLength = useRef(0)
  const commandActive = useRef(false)
  const commandMode = useRef<CaptureMode | null>(null)
  const commandStartedAt = useRef(0)
  const commandLastLoud = useRef(0)
  const commandHeardSpeech = useRef(false)
  const commandTimer = useRef<number | null>(null)
  const processing = useRef(false)
  const wakeTimer = useRef<number | null>(null)

  useEffect(() => {
    settingsRef.current = settings
  }, [settings])

  useEffect(() => {
    chatRef.current = chat
  }, [chat])

  useEffect(() => {
    notifyRef.current = notify
    addActivityRef.current = addActivity
    onViewRef.current = onView
    onCommandRef.current = onVoiceCommand
  }, [notify, addActivity, onView, onVoiceCommand])

  useEffect(() => {
    stateRef.current = state
  }, [state])

  useEffect(() => {
    mutedRef.current = muted
  }, [muted])

  const setVoiceState = useCallback((next: VoiceState): void => {
    stateRef.current = next
    setState(next)
  }, [])

  const mergeFrames = (frames: Float32Array[], length: number): Float32Array => {
    if (frames.length === 1 && frames[0]?.length === length) return frames[0] as Float32Array
    const merged = new Float32Array(length)
    let offset = 0
    for (const frame of frames) {
      merged.set(frame, offset)
      offset += frame.length
    }
    return merged
  }

  const clearWakeBuffer = (): void => {
    wakeFrames.current = []
    wakeLength.current = 0
  }

  const trimWakeBuffer = (sampleRate: number): void => {
    const max = Math.floor(sampleRate * WAKE_BUFFER_SECONDS)
    while (wakeLength.current > max && wakeFrames.current.length > 0) {
      const first = wakeFrames.current[0]
      if (!first) break
      const overflow = wakeLength.current - max
      if (first.length <= overflow) {
        wakeFrames.current.shift()
        wakeLength.current -= first.length
      } else {
        wakeFrames.current[0] = first.subarray(overflow)
        wakeLength.current -= overflow
      }
    }
  }

  const readRms = (): number => {
    const analyser = analyserRef.current
    if (!analyser) return 0
    const data = new Float32Array(analyser.fftSize)
    analyser.getFloatTimeDomainData(data)
    let sum = 0
    for (const sample of data) sum += sample * sample
    return Math.sqrt(sum / data.length)
  }

  const closeEngine = useCallback((): void => {
    if (commandTimer.current !== null) {
      window.clearTimeout(commandTimer.current)
      commandTimer.current = null
    }
    commandActive.current = false
    commandMode.current = null
    processing.current = false
    clearWakeBuffer()
    commandFrames.current = []
    commandLength.current = 0

    if (levelFrame.current !== null) {
      window.cancelAnimationFrame(levelFrame.current)
      levelFrame.current = null
    }
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null
      processorRef.current.disconnect()
      processorRef.current = null
    }
    analyserRef.current = null
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop()
      streamRef.current = null
    }
    if (contextRef.current) {
      void contextRef.current.close().catch(() => undefined)
      contextRef.current = null
    }
    setLevel(0)
  }, [])

  const revokeConsent = useCallback((): void => {
    void window.onyk?.voice.setMicrophoneConsent(false).catch(() => undefined)
  }, [])

  const ensureEngine = useCallback(async (): Promise<boolean> => {
    if (!window.onyk) {
      setError('The secure ONYK bridge is unavailable.')
      return false
    }
    if (streamRef.current && contextRef.current) return true

    setError(null)
    setVoiceState('arming')
    try {
      const granted = await window.onyk.voice.setMicrophoneConsent(true)
      if (!granted) throw new Error('Microphone consent was not granted.')

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      })
      const context = new AudioContext({ latencyHint: 'interactive' })
      if (context.state === 'suspended') await context.resume()

      const source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 512
      analyser.smoothingTimeConstant = 0.72
      source.connect(analyser)

      const processor = context.createScriptProcessor(2048, 1, 1)
      processor.onaudioprocess = (event) => {
        const channel = event.inputBuffer.getChannelData(0)
        const copy = new Float32Array(channel)

        if (commandActive.current) {
          commandFrames.current.push(copy)
          commandLength.current += copy.length
        }

        if (settingsRef.current?.voice.wakeWord && !speakingRef.current && !commandActive.current) {
          wakeFrames.current.push(copy)
          wakeLength.current += copy.length
          trimWakeBuffer(context.sampleRate)
        }
      }

      const sink = context.createGain()
      sink.gain.value = 0
      source.connect(processor)
      processor.connect(sink)
      sink.connect(context.destination)

      streamRef.current = stream
      contextRef.current = context
      processorRef.current = processor
      analyserRef.current = analyser
      armedRef.current = true
      setArmed(true)
      setVoiceState('idle')
      addActivityRef.current('success', 'VOICE LINK ARMED', 'Microphone active for this session only.')
      return true
    } catch (cause) {
      closeEngine()
      revokeConsent()
      const message =
        cause instanceof Error
          ? cause.message
          : 'ONYK could not open the microphone.'
      setError(message)
      setVoiceState('error')
      notifyRef.current('error', `Voice link failed: ${message}`)
      return false
    }
  }, [closeEngine, revokeConsent, setVoiceState])

  const arm = useCallback(async (): Promise<void> => {
    if (armedRef.current) return
    const ready = await ensureEngine()
    if (ready) notifyRef.current('success', 'Microphone armed. Hold the mic to talk or use the wake word.')
  }, [ensureEngine])

  const disarm = useCallback((): void => {
    closeEngine()
    revokeConsent()
    armedRef.current = false
    setArmed(false)
    setWakeListening(false)
    setVoiceState('off')
    notifyRef.current('info', 'Voice link disarmed and microphone released.')
  }, [closeEngine, revokeConsent, setVoiceState])

  useEffect(() => {
    if (!armed) return
    let frame = 0
    const tick = (): void => {
      const analyser = analyserRef.current
      if (analyser) {
        const data = new Float32Array(analyser.fftSize)
        analyser.getFloatTimeDomainData(data)
        let sum = 0
        for (const sample of data) sum += sample * sample
        const rms = Math.sqrt(sum / data.length)
        setLevel((current) => {
          const next = Math.min(1, rms * 9)
          return Math.abs(next - current) > 0.035 ? next : current
        })
      }
      frame = window.requestAnimationFrame(tick)
    }
    frame = window.requestAnimationFrame(tick)
    levelFrame.current = frame
    return () => {
      window.cancelAnimationFrame(frame)
      if (levelFrame.current === frame) levelFrame.current = null
    }
  }, [armed])

  useEffect(() => {
    return () => {
      closeEngine()
      revokeConsent()
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    }
  }, [closeEngine, revokeConsent])

  const loadVoices = useCallback((): void => {
    if (!('speechSynthesis' in window)) return
    const next = window.speechSynthesis.getVoices()
    voicesRef.current = next
    setVoices(next)
  }, [])

  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    loadVoices()
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices)
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices)
      window.speechSynthesis.cancel()
    }
  }, [loadVoices])

  const preferredVoice = settings
    ? pickVoice(voices, settings.voice.voiceURI)
    : null

  const speak = useCallback((text: string): void => {
    const value = text.replace(/\s+/g, ' ').trim()
    if (value.length === 0 || mutedRef.current) return
    if (!('speechSynthesis' in window)) {
      notifyRef.current('warning', 'This system has no speech synthesis engine.')
      return
    }

    const currentSettings = settingsRef.current
    const token = speechToken.current + 1
    speechToken.current = token
    window.speechSynthesis.cancel()
    // Do not let audio captured just before a spoken reply trigger the wake
    // word again once playback finishes.
    clearWakeBuffer()

    const utterance = new SpeechSynthesisUtterance(value.slice(0, 8000))
    const voice = pickVoice(voicesRef.current, currentSettings?.voice.voiceURI ?? '')
    if (voice) {
      utterance.voice = voice
      utterance.lang = voice.lang || 'id-ID'
    } else {
      utterance.lang = 'id-ID'
    }
    utterance.rate = currentSettings?.voice.rate ?? 1
    utterance.pitch = currentSettings?.voice.pitch ?? 1.05
    utterance.volume = currentSettings?.voice.volume ?? 1

    utterance.onstart = () => {
      if (speechToken.current !== token) return
      speakingRef.current = true
      setSpeaking(true)
      setVoiceState('speaking')
    }
    utterance.onend = () => {
      if (speechToken.current !== token) return
      speakingRef.current = false
      setSpeaking(false)
      setVoiceState(armedRef.current ? 'idle' : 'off')
    }
    utterance.onerror = (event) => {
      if (speechToken.current !== token) return
      speakingRef.current = false
      setSpeaking(false)
      setVoiceState(armedRef.current ? 'idle' : 'off')
      if (event.error !== 'interrupted' && event.error !== 'canceled') {
        notifyRef.current('warning', `Speech output failed: ${event.error}`)
      }
    }

    window.speechSynthesis.speak(utterance)
  }, [setVoiceState])

  const stopSpeaking = useCallback((): void => {
    speechToken.current += 1
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    speakingRef.current = false
    setSpeaking(false)
    if (stateRef.current === 'speaking') setVoiceState(armedRef.current ? 'idle' : 'off')
  }, [setVoiceState])

  const toggleMute = useCallback((): void => {
    setMuted((current) => {
      const next = !current
      if (next) {
        speechToken.current += 1
        if ('speechSynthesis' in window) window.speechSynthesis.cancel()
        speakingRef.current = false
        setSpeaking(false)
        setVoiceState(armedRef.current ? 'idle' : 'off')
        notifyRef.current('info', 'Spoken replies muted.')
      } else {
        notifyRef.current('success', 'Spoken replies unmuted.')
      }
      return next
    })
  }, [setVoiceState])

  const previewVoice = useCallback((): void => {
    speak(PREVIEW_TEXT)
  }, [speak])

  const sendToChat = useCallback(async (text: string): Promise<void> => {
    onViewRef.current('chat')
    try {
      await chatRef.current.send(text)
      addActivityRef.current('command', 'VOICE QUERY', 'Transcribed speech routed to the active provider.')
    } catch {
      // useChat already reported the reason.
    }
  }, [])

  const handleTranscript = useCallback(
    async (text: string, mode: CaptureMode, remainderOverride?: string): Promise<void> => {
      const currentSettings = settingsRef.current
      if (!currentSettings) return

      let value = text.trim()
      if (mode === 'wake') {
        if (remainderOverride !== undefined) {
          value = remainderOverride
        } else {
          value = detectWakePhrase(value, currentSettings.voice.wakePhrase).remainder
        }
      }

      if (value.length === 0) {
        if (mode === 'wake') {
          beginCommandCapture('wake')
          return
        }
        notifyRef.current('info', 'No speech detected. Try again a little closer to the microphone.')
        setVoiceState('idle')
        return
      }

      const command = parseVoiceCommand(value)
      if (command) {
        addActivityRef.current('command', 'VOICE COMMAND', value.slice(0, 140))
        onCommandRef.current(command)
        setVoiceState('idle')
        return
      }

      if (currentSettings.voice.autoSend && !chatRef.current.busy) {
        await sendToChat(value)
        setVoiceState('idle')
      } else {
        setDictation({ id: dictationSequence.current, text: value })
        dictationSequence.current += 1
        onViewRef.current('chat')
        notifyRef.current(
          currentSettings.voice.autoSend ? 'warning' : 'info',
          currentSettings.voice.autoSend
            ? 'A reply is still streaming, so the transcript is ready in the composer.'
            : 'Transcript ready in the composer. Review it and press Send.'
        )
        setVoiceState('idle')
      }
    },
    [sendToChat, setVoiceState]
  )

  const transcribeCommand = useCallback(
    async (frames: Float32Array[], sampleRate: number, mode: CaptureMode): Promise<void> => {
      if (!window.onyk || frames.length === 0) {
        setVoiceState('idle')
        return
      }
      const currentSettings = settingsRef.current
      if (!currentSettings) return
      const merged = mergeFrames(frames, commandLength.current)
      commandFrames.current = []
      commandLength.current = 0

      setVoiceState('transcribing')
      setError(null)
      try {
        const result = await window.onyk.voice.transcribe({
          audio: merged.buffer as ArrayBuffer,
          sampleRate,
          model: currentSettings.voice.whisperModel,
          language: currentSettings.voice.language as VoiceLanguage,
          prompt: currentSettings.voice.wakePhrase
        })
        setModelStatus((current) =>
          current
            ? { ...current, state: 'ready', progress: 100, ready: true, message: 'Local Whisper is ready.' }
            : current
        )
        await handleTranscript(result.text, mode)
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : 'Transcription failed.'
        setError(message)
        setVoiceState('error')
        notifyRef.current('error', `Voice transcription failed: ${message}`)
      }
    },
    [handleTranscript, setVoiceState]
  )

  const finishCommandCapture = useCallback((): void => {
    if (!commandActive.current) return
    commandActive.current = false
    if (commandTimer.current !== null) {
      window.clearTimeout(commandTimer.current)
      commandTimer.current = null
    }
    const mode = commandMode.current
    commandMode.current = null
    const frames = commandFrames.current
    const sampleRate = contextRef.current?.sampleRate ?? 48_000
    const length = commandLength.current
    commandFrames.current = []
    commandLength.current = 0

    if (!mode || length < sampleRate * 0.35) {
      notifyRef.current('info', 'Recording was too short. Hold the mic a little longer.')
      setVoiceState('idle')
      return
    }

    // transcribeCommand reads commandLength before resetting; restore it.
    commandLength.current = length
    void transcribeCommand(frames, sampleRate, mode)
  }, [transcribeCommand])

  const beginCommandCapture = useCallback(
    (mode: CaptureMode): void => {
      if (commandActive.current) return
      stopSpeaking()
      clearWakeBuffer()
      commandFrames.current = []
      commandLength.current = 0
      commandActive.current = true
      commandMode.current = mode
      commandStartedAt.current = Date.now()
      commandLastLoud.current = Date.now()
      commandHeardSpeech.current = false
      setVoiceState('listening')

      if (mode === 'wake') {
        const tick = (): void => {
          if (!commandActive.current) return
          const elapsed = Date.now() - commandStartedAt.current
          const rms = readRms()
          if (rms > RMS_SPEECH_THRESHOLD) {
            commandHeardSpeech.current = true
            commandLastLoud.current = Date.now()
          }
          const silentFor = Date.now() - commandLastLoud.current
          if (
            elapsed > 650 &&
            commandHeardSpeech.current &&
            silentFor > COMMAND_SILENCE_MS
          ) {
            finishCommandCapture()
            return
          }
          if (elapsed > COMMAND_MAX_MS) {
            finishCommandCapture()
            return
          }
          commandTimer.current = window.setTimeout(tick, 120)
        }
        commandTimer.current = window.setTimeout(tick, 250)
      }
    },
    [finishCommandCapture, setVoiceState, stopSpeaking]
  )

  const startPushToTalk = useCallback(async (): Promise<void> => {
    if (commandActive.current) return
    stopSpeaking()
    if (!armedRef.current) {
      const ready = await ensureEngine()
      if (!ready) return
    }
    beginCommandCapture('ptt')
  }, [beginCommandCapture, ensureEngine, stopSpeaking])

  const stopPushToTalk = useCallback((): void => {
    if (commandMode.current !== 'ptt' || !commandActive.current) return
    finishCommandCapture()
  }, [finishCommandCapture])

  const prepareModel = useCallback(async (): Promise<void> => {
    if (!window.onyk) return
    const currentSettings = settingsRef.current
    if (!currentSettings) return
    const model = currentSettings.voice.whisperModel
    setError(null)
    setModelStatus((current) => ({
      engine: 'whisper-local',
      model,
      modelId: current?.modelId ?? '',
      state: 'downloading',
      ready: false,
      progress: current?.progress ?? 0,
      cacheDir: current?.cacheDir ?? '',
      message: 'Preparing the local Whisper runtime…'
    }))
    try {
      const status = await window.onyk.voice.prepare(model)
      setModelStatus(status)
      notifyRef.current('success', 'Local Whisper is ready. Voice runs fully on this machine.')
      addActivityRef.current('success', 'WHISPER READY', `${model} model cached locally.`)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Whisper could not load.'
      setError(message)
      setModelStatus((current) =>
        current ? { ...current, state: 'error', error: message, ready: false } : current
      )
      notifyRef.current('error', `Whisper failed to load: ${message}`)
    }
  }, [])

  const selectedModel: WhisperModel = settings?.voice.whisperModel ?? 'base'

  useEffect(() => {
    if (!window.onyk) return
    let cancelled = false
    void window.onyk.voice
      .status(selectedModel)
      .then((status) => {
        if (!cancelled) setModelStatus(status)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [selectedModel])

  useEffect(() => {
    if (!window.onyk) return
    return window.onyk.voice.onProgress((event) => {
      setModelStatus((current) => ({
        engine: 'whisper-local',
        model: event.model,
        modelId: current?.modelId ?? '',
        state: event.state,
        ready: event.state === 'ready',
        progress: event.progress,
        cacheDir: current?.cacheDir ?? '',
        ...(event.message ? { message: event.message } : {})
      }))
    })
  }, [])

  const runWakeCheck = useCallback(async (): Promise<void> => {
    if (
      !armedRef.current ||
      processing.current ||
      speakingRef.current ||
      commandActive.current ||
      !window.onyk
    ) {
      return
    }
    const currentSettings = settingsRef.current
    if (!currentSettings?.voice.wakeWord) return
    const context = contextRef.current
    if (!context) return
    const sampleRate = context.sampleRate
    if (wakeLength.current < sampleRate * WAKE_MIN_SAMPLES_SECONDS) return

    const frames = wakeFrames.current
    const length = wakeLength.current
    const merged = mergeFrames(frames, length)
    clearWakeBuffer()
    if (length < sampleRate * WAKE_MIN_SAMPLES_SECONDS) return

    let sum = 0
    for (const sample of merged) sum += sample * sample
    const rms = Math.sqrt(sum / merged.length)
    if (rms < RMS_WAKE_THRESHOLD) return

    processing.current = true
    try {
      const result = await window.onyk.voice.transcribe({
        audio: merged.buffer as ArrayBuffer,
        sampleRate,
        model: currentSettings.voice.whisperModel,
        language: currentSettings.voice.language,
        prompt: currentSettings.voice.wakePhrase
      })
      const match = detectWakePhrase(result.text, currentSettings.voice.wakePhrase)
      if (match.detected) {
        beep()
        notifyRef.current('success', 'Wake word detected. Listening for your command.')
        addActivityRef.current('command', 'WAKE WORD', result.text.slice(0, 140))
        if (match.remainder.trim().length > 0) {
          await handleTranscript(result.text, 'wake', match.remainder)
        } else {
          beginCommandCapture('wake')
        }
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Wake word check failed.'
      setError(message)
      notifyRef.current('warning', `Wake word paused: ${message}`)
      setModelStatus((current) =>
        current ? { ...current, state: 'error', error: message } : current
      )
    } finally {
      processing.current = false
    }
  }, [beginCommandCapture, handleTranscript])

  useEffect(() => {
    const enabled = Boolean(armed && settings?.voice.enabled && settings?.voice.wakeWord)
    if (!enabled) {
      setWakeListening(false)
      if (wakeTimer.current !== null) {
        window.clearInterval(wakeTimer.current)
        wakeTimer.current = null
      }
      return
    }

    setWakeListening(true)
    wakeTimer.current = window.setInterval(() => {
      void runWakeCheck()
    }, WAKE_CHECK_MS)
    return () => {
      if (wakeTimer.current !== null) {
        window.clearInterval(wakeTimer.current)
        wakeTimer.current = null
      }
      setWakeListening(false)
    }
  }, [armed, settings?.voice.enabled, settings?.voice.wakeWord, runWakeCheck])

  const clearDictation = useCallback((): void => {
    setDictation(null)
  }, [])

  return {
    armed,
    state,
    level,
    error,
    modelStatus,
    voices,
    selectedVoice: preferredVoice,
    speaking,
    muted,
    wakeListening,
    dictation,
    arm,
    disarm,
    prepareModel,
    startPushToTalk,
    stopPushToTalk,
    speak,
    stopSpeaking,
    toggleMute,
    refreshVoices: loadVoices,
    previewVoice,
    clearDictation
  }
}

function pickVoice(
  voices: SpeechSynthesisVoice[],
  preferredURI: string
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null
  if (preferredURI) {
    const preferred = voices.find((voice) => voice.voiceURI === preferredURI)
    if (preferred) return preferred
  }

  const femaleNames = [
    'gadis',
    'female',
    'wanita',
    'perempuan',
    'zira',
    'aria',
    'jenny',
    'sonia',
    'natasha',
    'siti',
    'dewi',
    'google bahasa indonesia',
    'microsoft gadis'
  ]
  const maleNames = ['andika', 'ardi', 'david', 'mark', 'guy', 'male', 'pria']

  const indonesian = voices.filter((voice) => voice.lang.toLowerCase().startsWith('id'))
  const isFemale = (voice: SpeechSynthesisVoice): boolean => {
    const name = voice.name.toLowerCase()
    return femaleNames.some((needle) => name.includes(needle))
  }
  const isMale = (voice: SpeechSynthesisVoice): boolean => {
    const name = voice.name.toLowerCase()
    return maleNames.some((needle) => name.includes(needle))
  }

  return (
    indonesian.find((voice) => isFemale(voice) && !isMale(voice)) ??
    indonesian.find((voice) => !isMale(voice)) ??
    voices.find((voice) => isFemale(voice) && !isMale(voice)) ??
    voices.find((voice) => voice.default) ??
    voices[0] ??
    null
  )
}

function beep(): void {
  try {
    const context = new AudioContext()
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(660, context.currentTime)
    oscillator.frequency.setValueAtTime(990, context.currentTime + 0.09)
    gain.gain.setValueAtTime(0.0001, context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.08, context.currentTime + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.24)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime + 0.26)
    window.setTimeout(() => void context.close().catch(() => undefined), 500)
  } catch {
    // A silent acknowledgement is acceptable when audio output is unavailable.
  }
}
