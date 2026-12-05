import { mkdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { VoiceLanguage, WhisperModel } from '../shared/settings'
import {
  MAX_VOICE_SECONDS,
  WHISPER_SAMPLE_RATE,
  type VoiceEngineState,
  type VoiceProgressEvent,
  type VoiceStatus,
  type VoiceTranscription
} from '../shared/voice'
import type { Logger } from './logger'

type Transcriber = (
  audio: Float32Array,
  options: Record<string, unknown>
) => Promise<unknown>

interface TransformersModule {
  pipeline: (
    task: string,
    model: string,
    options?: Record<string, unknown>
  ) => Promise<unknown>
  env: {
    cacheDir: string
    allowLocalModels: boolean
    allowRemoteModels: boolean
    useBrowserCache: boolean
    useFSCache?: boolean
  }
}

interface LoadState {
  model: WhisperModel
  state: VoiceEngineState
  progress: number
  message?: string
  error?: string
  transcriber?: Transcriber
}

interface WhisperServiceOptions {
  cacheDir: string
  logger: Logger
  emitProgress: (event: VoiceProgressEvent) => void
}

const MODEL_IDS: Record<WhisperModel, string> = {
  tiny: 'Xenova/whisper-tiny',
  base: 'Xenova/whisper-base',
  small: 'Xenova/whisper-small'
}

const MODEL_FILE_APPROX_BYTES: Record<WhisperModel, number> = {
  tiny: 150 * 1024 * 1024,
  base: 290 * 1024 * 1024,
  small: 950 * 1024 * 1024
}

export class WhisperService {
  private transformers: Promise<TransformersModule> | null = null
  private load: LoadState | null = null
  private loading: Promise<VoiceStatus> | null = null
  private lastProgressEmit = 0

  constructor(private readonly options: WhisperServiceOptions) {}

  status(model: WhisperModel): VoiceStatus {
    const current = this.load?.model === model ? this.load : null
    return {
      engine: 'whisper-local',
      model,
      modelId: MODEL_IDS[model],
      state: current?.state ?? 'idle',
      ready: Boolean(current?.transcriber),
      progress: current?.progress ?? 0,
      cacheDir: this.options.cacheDir,
      ...(current?.message ? { message: current.message } : {}),
      ...(current?.error ? { error: current.error } : {})
    }
  }

  async prepare(model: WhisperModel): Promise<VoiceStatus> {
    if (this.load?.model === model && this.load.transcriber) return this.status(model)
    if (this.loading) await this.loading.catch(() => undefined)
    if (this.load?.model === model && this.load.transcriber) return this.status(model)

    this.loading = this.loadModel(model).finally(() => {
      this.loading = null
    })
    return this.loading
  }

  async transcribe(input: {
    audio: ArrayBuffer
    sampleRate: number
    model: WhisperModel
    language: VoiceLanguage
    prompt?: string
  }): Promise<VoiceTranscription> {
    const started = Date.now()
    const source = toFloat32(input.audio)
    if (source.length === 0) throw new Error('The recording was empty. Hold the mic button a little longer.')

    const sampleRate = Number.isFinite(input.sampleRate) && input.sampleRate > 0 ? input.sampleRate : WHISPER_SAMPLE_RATE
    const pcm = resample(source, sampleRate, WHISPER_SAMPLE_RATE)
    if (pcm.length > MAX_VOICE_SECONDS * WHISPER_SAMPLE_RATE) {
      throw new Error(`Voice clips are limited to ${MAX_VOICE_SECONDS} seconds.`)
    }

    const status = await this.prepare(input.model)
    const transcriber = this.load?.transcriber
    if (!transcriber || status.model !== input.model) {
      throw new Error('The local Whisper model is not ready yet.')
    }

    const options: Record<string, unknown> = {
      task: 'transcribe',
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: false
    }
    if (input.language !== 'auto') options.language = input.language
    if (input.prompt?.trim()) options.prompt = input.prompt.trim().slice(0, 240)

    const inferenceStarted = Date.now()
    const raw = await transcriber(pcm, options)
    const text = normalizeTranscript(raw)

    this.options.logger.info('Transcribed voice clip', {
      model: input.model,
      language: input.language,
      seconds: Number((pcm.length / WHISPER_SAMPLE_RATE).toFixed(2)),
      inferenceMs: Date.now() - inferenceStarted,
      characters: text.length
    })

    return {
      text,
      model: input.model,
      language: input.language,
      durationMs: Math.round((pcm.length / WHISPER_SAMPLE_RATE) * 1000),
      inferenceMs: Date.now() - inferenceStarted,
      sampleRate: WHISPER_SAMPLE_RATE
    }
  }

  dispose(): void {
    this.load = null
    this.loading = null
  }

  private async loadModel(model: WhisperModel): Promise<VoiceStatus> {
    this.load = {
      model,
      state: 'downloading',
      progress: 0,
      message: 'Preparing the local Whisper runtime…'
    }
    this.emit(model, 'downloading', 0, this.load.message)

    try {
      const transformers = await this.getTransformers()
      mkdirSync(this.options.cacheDir, { recursive: true })
      transformers.env.cacheDir = this.options.cacheDir
      transformers.env.allowLocalModels = true
      transformers.env.allowRemoteModels = true
      transformers.env.useBrowserCache = false
      if (typeof transformers.env.useFSCache === 'boolean') transformers.env.useFSCache = true

      const files = new Map<string, number>()
      const progressCallback = (event: unknown): void => {
        const value = event as {
          status?: string
          file?: string
          progress?: number
          loaded?: number
          total?: number
          name?: string
        }
        if (value.status === 'progress' && typeof value.progress === 'number') {
          const key = value.file ?? value.name ?? 'model'
          files.set(key, clamp(value.progress, 0, 100))
          const average = averageProgress(files)
          this.updateProgress(model, average, `Downloading ${MODEL_IDS[model]}… ${Math.round(average)}%`)
        } else if (value.status === 'initiate' || value.status === 'download') {
          this.updateProgress(model, this.load?.progress ?? 0, `Downloading ${MODEL_IDS[model]}…`)
        } else if (value.status === 'done' && value.file) {
          files.set(value.file, 100)
          this.updateProgress(model, averageProgress(files), 'Verifying model files…')
        } else if (value.status === 'ready') {
          this.updateProgress(model, 100, 'Starting the transcription engine…')
        }
      }

      let raw: unknown
      try {
        raw = await transformers.pipeline('automatic-speech-recognition', MODEL_IDS[model], {
          dtype: 'q8',
          progress_callback: progressCallback
        })
      } catch (quantizedError) {
        this.options.logger.warn('Quantized Whisper load failed; retrying with the default dtype', {
          model,
          reason: quantizedError instanceof Error ? quantizedError.message : String(quantizedError)
        })
        raw = await transformers.pipeline('automatic-speech-recognition', MODEL_IDS[model], {
          progress_callback: progressCallback
        })
      }

      if (typeof raw !== 'function') throw new Error('The Whisper pipeline did not initialise.')
      this.load = {
        model,
        state: 'ready',
        progress: 100,
        message: 'Local Whisper is ready.',
        transcriber: raw as Transcriber
      }
      this.options.logger.info('Local Whisper model ready', {
        model,
        modelId: MODEL_IDS[model],
        cacheDir: this.options.cacheDir
      })
      this.emit(model, 'ready', 100, 'Local Whisper is ready.')
      return this.status(model)
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'The local Whisper model could not be loaded.'
      this.load = {
        model,
        state: 'error',
        progress: 0,
        error: message
      }
      this.options.logger.error('Local Whisper model failed to load', { model, reason: message })
      this.emit(model, 'error', 0, message)
      throw new Error(message)
    }
  }

  private getTransformers(): Promise<TransformersModule> {
    if (!this.transformers) {
      this.transformers = import('@huggingface/transformers').then(
        (module) => module as unknown as TransformersModule
      )
    }
    return this.transformers
  }

  private updateProgress(
    model: WhisperModel,
    progress: number,
    message: string
  ): void {
    if (!this.load || this.load.model !== model) return
    this.load.state = progress >= 100 ? 'loading' : 'downloading'
    this.load.progress = clamp(progress, 0, 100)
    this.load.message = message
    this.emit(model, this.load.state, this.load.progress, message)
  }

  private emit(
    model: WhisperModel,
    state: VoiceEngineState,
    progress: number,
    message?: string
  ): void {
    const now = Date.now()
    const terminal = state === 'ready' || state === 'error'
    if (!terminal && now - this.lastProgressEmit < 120) return
    this.lastProgressEmit = now
    this.options.emitProgress({
      model,
      state,
      progress: clamp(progress, 0, 100),
      ...(message ? { message } : {})
    })
  }
}

export function whisperModelSizeHint(model: WhisperModel): number {
  return MODEL_FILE_APPROX_BYTES[model]
}

function normalizeTranscript(raw: unknown): string {
  let text = ''
  if (Array.isArray(raw)) {
    text = raw
      .map((part) => (typeof part === 'object' && part !== null ? String((part as { text?: unknown }).text ?? '') : ''))
      .join(' ')
  } else if (typeof raw === 'object' && raw !== null) {
    text = String((raw as { text?: unknown }).text ?? '')
  } else if (typeof raw === 'string') {
    text = raw
  }

  return text
    .replace(/\[(blank_audio|silence|music|applause)\]/gi, ' ')
    .replace(/\((silence|music|applause)\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function toFloat32(audio: ArrayBuffer): Float32Array {
  if (audio instanceof ArrayBuffer) {
    const usable = audio.byteLength - (audio.byteLength % 4)
    if (usable <= 0) return new Float32Array(0)
    return new Float32Array(usable === audio.byteLength ? audio : audio.slice(0, usable))
  }
  if (ArrayBuffer.isView(audio)) {
    const view = audio as ArrayBufferView
    const buffer = view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength)
    return toFloat32(buffer as ArrayBuffer)
  }
  throw new Error('Unsupported audio payload.')
}

function resample(input: Float32Array, from: number, to: number): Float32Array {
  if (Math.abs(from - to) < 1) return input
  const ratio = from / to
  const length = Math.max(1, Math.round(input.length / ratio))
  const output = new Float32Array(length)
  for (let index = 0; index < length; index += 1) {
    const position = index * ratio
    const left = Math.floor(position)
    const right = Math.min(input.length - 1, left + 1)
    const mix = position - left
    output[index] = (input[left] ?? 0) * (1 - mix) + (input[right] ?? 0) * mix
  }
  return output
}

function averageProgress(files: Map<string, number>): number {
  if (files.size === 0) return 0
  let total = 0
  for (const value of files.values()) total += value
  return total / files.size
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function modelCacheLooksPopulated(cacheDir: string, model: WhisperModel): boolean {
  try {
    return statSync(join(cacheDir, ...MODEL_IDS[model].split('/'))).isDirectory()
  } catch {
    return false
  }
}
