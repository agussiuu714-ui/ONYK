import type { VoiceLanguage, WhisperModel } from './settings'

export type VoiceEngineState = 'idle' | 'downloading' | 'loading' | 'ready' | 'error'

export interface VoiceStatus {
  engine: 'whisper-local'
  model: WhisperModel
  modelId: string
  state: VoiceEngineState
  ready: boolean
  progress: number
  cacheDir: string
  message?: string
  error?: string
}

export interface VoicePrepareInput {
  model: WhisperModel
}

export interface VoiceTranscribeInput {
  audio: ArrayBuffer
  sampleRate: number
  model: WhisperModel
  language: VoiceLanguage
  prompt?: string
}

export interface VoiceTranscription {
  text: string
  model: WhisperModel
  language: VoiceLanguage
  durationMs: number
  inferenceMs: number
  sampleRate: number
}

export interface VoiceProgressEvent {
  model: WhisperModel
  state: VoiceEngineState
  progress: number
  message?: string
}

export const MAX_VOICE_SECONDS = 60
export const WHISPER_SAMPLE_RATE = 16_000
