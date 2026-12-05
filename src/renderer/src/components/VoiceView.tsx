import { useEffect, useState } from 'react'
import type { Settings, SettingsPatch, VoiceLanguage, WhisperModel } from '@shared/settings'
import { VOICE_LANGUAGES, WHISPER_MODEL_LABELS, WHISPER_MODELS } from '@shared/settings'
import type { VoiceController } from '../hooks/useVoice'
import { Icon } from './Icon'

interface VoiceViewProps {
  settings: Settings
  voice: VoiceController
  onUpdate: (patch: SettingsPatch) => Promise<void>
}

const STATE_TEXT: Record<string, { label: string; tone: string }> = {
  off: { label: 'DISARMED', tone: 'off' },
  arming: { label: 'OPENING MIC', tone: 'warn' },
  idle: { label: 'MIC READY', tone: 'ok' },
  listening: { label: 'CAPTURING SPEECH', tone: 'ok' },
  awake: { label: 'WAKE WORD HEARD', tone: 'ok' },
  transcribing: { label: 'TRANSCRIBING OFFLINE', tone: 'warn' },
  speaking: { label: 'SPEAKING', tone: 'ok' },
  error: { label: 'VOICE ERROR', tone: 'off' }
}

const LANGUAGE_LABELS: Record<VoiceLanguage, string> = {
  indonesian: 'Bahasa Indonesia',
  english: 'English',
  auto: 'Auto-detect'
}

export function VoiceView({ settings, voice, onUpdate }: VoiceViewProps) {
  const { voice: config } = settings
  const stateInfo = STATE_TEXT[voice.state] ?? STATE_TEXT.off
  const stateLabel =
    voice.state === 'idle' && voice.wakeListening ? 'WAKE WORD ACTIVE' : stateInfo.label
  const model = voice.modelStatus
  const progress = Math.round(model?.progress ?? 0)
  const modelTone = model?.state === 'ready' ? 'ok' : model?.state === 'error' ? 'off' : 'warn'
  const [phraseDraft, setPhraseDraft] = useState(config.wakePhrase)

  useEffect(() => {
    setPhraseDraft(config.wakePhrase)
  }, [config.wakePhrase])

  const patch = (next: Partial<Settings['voice']>): void => {
    void onUpdate({ voice: next }).catch(() => undefined)
  }

  const commitPhrase = (): void => {
    const value = phraseDraft.trim()
    if (value.length < 2) {
      setPhraseDraft(config.wakePhrase)
      return
    }
    if (value === config.wakePhrase) return
    patch({ wakePhrase: value })
  }

  const holdToTalk = (): void => {
    void voice.startPushToTalk()
  }

  const releaseToTalk = (): void => {
    voice.stopPushToTalk()
  }

  return (
    <section className="voice" aria-label="Voice link">
      <header className="voice__hero">
        <div>
          <span className="eyebrow">VOICE LINK // PHASE 05</span>
          <h2 className="voice__title">
            Talk to ONYK. <span>Everything stays on this machine.</span>
          </h2>
          <p className="voice__subtitle">
            Local Whisper turns your voice into text without sending audio to a server. Push the
            mic, or say the wake word and speak your command. ONYK answers with a female voice.
          </p>
        </div>

        <div className="voice__hero-actions">
          <span className={`hud-chip${stateInfo.tone === 'ok' ? '' : ' hud-chip--muted'}`}>
            <span className={`status-dot status-dot--${stateInfo.tone}`} />
            {stateLabel}
          </span>
          {voice.armed ? (
            <button type="button" className="button button--danger" onClick={voice.disarm}>
              <Icon name="power" size={13} />
              Disarm mic
            </button>
          ) : (
            <button
              type="button"
              className="button button--primary"
              onClick={() => {
                if (!config.enabled) patch({ enabled: true })
                void voice.arm()
              }}
            >
              <Icon name="voice" size={13} />
              Arm microphone
            </button>
          )}
        </div>
      </header>

      <div className="voice__privacy">
        <Icon name="shield" size={14} />
        <span>
          Microphone access is granted for this session only and released the moment you disarm.
          Whisper model files are cached in your ONYK data folder, so later transcriptions work
          fully offline.
        </span>
      </div>

      <div className="voice__grid">
        <article className="voice-card">
          <header className="voice-card__head">
            <span className="panel-label">01 // PUSH TO TALK</span>
            <span className={`status-dot status-dot--${voice.armed ? 'ok' : 'off'}`} />
          </header>
          <h3>Hold the core, then speak.</h3>
          <p>
            Press and hold the microphone while you talk. Release to transcribe. If auto-send is
            on, the transcript goes straight to Neural Chat.
          </p>

          <button
            type="button"
            className={`voice-mic${voice.state === 'listening' ? ' is-live' : ''}${
              voice.armed ? '' : ' is-locked'
            }`}
            onPointerDown={(event) => {
              event.preventDefault()
              holdToTalk()
            }}
            onPointerUp={releaseToTalk}
            onPointerLeave={releaseToTalk}
            onPointerCancel={releaseToTalk}
            onKeyDown={(event) => {
              if (event.key === ' ' || event.key === 'Enter') {
                event.preventDefault()
                holdToTalk()
              }
            }}
            onKeyUp={(event) => {
              if (event.key === ' ' || event.key === 'Enter') releaseToTalk()
            }}
            aria-label="Hold to talk"
          >
            <span className="voice-mic__ring" aria-hidden="true" />
            <span className="voice-mic__core" aria-hidden="true">
              <span
                className="voice-mic__pulse"
                style={{ transform: `scale(${1 + voice.level * 0.9})` }}
              />
              <Icon name="voice" size={26} />
            </span>
            <span className="voice-mic__label">
              {voice.state === 'listening'
                ? 'LISTENING — RELEASE TO SEND'
                : voice.state === 'transcribing'
                  ? 'TRANSCRIBING…'
                  : 'HOLD TO TALK'}
            </span>
          </button>

          <label className="voice-toggle">
            <input
              type="checkbox"
              checked={config.autoSend}
              onChange={(event) => patch({ autoSend: event.target.checked })}
            />
            <span>Send transcripts automatically</span>
          </label>
        </article>

        <article className="voice-card">
          <header className="voice-card__head">
            <span className="panel-label">02 // WAKE WORD</span>
            <span className={`status-dot status-dot--${voice.wakeListening ? 'ok' : 'off'}`} />
          </header>
          <h3>Hands-free activation.</h3>
          <p>
            ONYK keeps a tiny rolling buffer locally and checks it for your wake phrase. Nothing is
            transcribed to a server.
          </p>

          <label className="voice-toggle">
            <input
              type="checkbox"
              checked={config.wakeWord}
              onChange={(event) => {
                const next = event.target.checked
                if (next) {
                  patch({ enabled: true, wakeWord: true })
                  void voice.arm()
                } else {
                  patch({ wakeWord: false })
                }
              }}
            />
            <span>Listen for the wake word</span>
          </label>

          <label className="voice-field">
            <span>WAKE PHRASE</span>
            <input
              type="text"
              value={phraseDraft}
              maxLength={48}
              spellCheck={false}
              onChange={(event) => setPhraseDraft(event.target.value)}
              onBlur={commitPhrase}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  commitPhrase()
                }
              }}
            />
          </label>

          <div className="voice-card__note">
            <Icon name="info" size={12} />
            <span>
              Say “{config.wakePhrase || 'onyk'}” then your command. For example: “{config.wakePhrase || 'onyk'}, buka
              chat.”
            </span>
          </div>
        </article>

        <article className="voice-card">
          <header className="voice-card__head">
            <span className="panel-label">03 // SPEECH ENGINE</span>
            <span className={`status-dot status-dot--${modelTone}`} />
          </header>
          <h3>Offline Whisper transcription.</h3>
          <p>
            Pick a model size. The first run downloads the model once; after that ONYK loads it
            from disk with no network needed.
          </p>

          <label className="voice-field">
            <span>WHISPER MODEL</span>
            <select
              value={config.whisperModel}
              onChange={(event) => patch({ whisperModel: event.target.value as WhisperModel })}
            >
              {WHISPER_MODELS.map((value) => (
                <option key={value} value={value}>
                  {WHISPER_MODEL_LABELS[value]}
                </option>
              ))}
            </select>
          </label>

          <label className="voice-field">
            <span>RECOGNITION LANGUAGE</span>
            <select
              value={config.language}
              onChange={(event) => patch({ language: event.target.value as VoiceLanguage })}
            >
              {VOICE_LANGUAGES.map((value) => (
                <option key={value} value={value}>
                  {LANGUAGE_LABELS[value]}
                </option>
              ))}
            </select>
          </label>

          <div className="voice-progress">
            <div className="voice-progress__head">
              <span>{model?.state === 'ready' ? 'MODEL READY' : 'MODEL STATUS'}</span>
              <span>{progress}%</span>
            </div>
            <div className="voice-progress__track">
              <span style={{ width: `${progress}%` }} />
            </div>
            <p>{model?.error ?? model?.message ?? 'Model not loaded yet.'}</p>
          </div>

          <button
            type="button"
            className="button button--ghost"
            onClick={() => void voice.prepareModel()}
            disabled={model?.state === 'downloading' || model?.state === 'loading'}
          >
            <Icon name="refresh" size={13} />
            {model?.state === 'downloading' || model?.state === 'loading'
              ? 'Preparing…'
              : 'Download / verify model'}
          </button>
        </article>

        <article className="voice-card">
          <header className="voice-card__head">
            <span className="panel-label">04 // SPOKEN OUTPUT</span>
            <span className={`status-dot status-dot--${voice.speaking ? 'ok' : 'off'}`} />
          </header>
          <h3>Female voice replies.</h3>
          <p>
            ONYK prefers an Indonesian female voice installed on Windows. You can test and tune it
            here.
          </p>

          <label className="voice-toggle">
            <input
              type="checkbox"
              checked={config.autoSpeak}
              onChange={(event) => patch({ autoSpeak: event.target.checked })}
            />
            <span>Read assistant replies aloud</span>
          </label>

          <label className="voice-field">
            <span>VOICE</span>
            <select
              value={config.voiceURI}
              onChange={(event) => patch({ voiceURI: event.target.value })}
            >
              <option value="">Automatic (prefer Indonesian female)</option>
              {voice.voices.map((item) => (
                <option key={item.voiceURI} value={item.voiceURI}>
                  {item.name} · {item.lang}
                  {item.localService ? ' · offline' : ''}
                </option>
              ))}
            </select>
          </label>

          <div className="voice-sliders">
            <label className="voice-slider">
              <span>RATE {config.rate.toFixed(2)}×</span>
              <input
                type="range"
                min={0.6}
                max={1.6}
                step={0.05}
                value={config.rate}
                onChange={(event) => patch({ rate: Number(event.target.value) })}
              />
            </label>
            <label className="voice-slider">
              <span>PITCH {config.pitch.toFixed(2)}</span>
              <input
                type="range"
                min={0.7}
                max={1.6}
                step={0.05}
                value={config.pitch}
                onChange={(event) => patch({ pitch: Number(event.target.value) })}
              />
            </label>
            <label className="voice-slider">
              <span>VOLUME {Math.round(config.volume * 100)}%</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={config.volume}
                onChange={(event) => patch({ volume: Number(event.target.value) })}
              />
            </label>
          </div>

          <div className="voice-card__actions">
            <button type="button" className="button button--ghost" onClick={voice.previewVoice}>
              <Icon name="voice" size={13} />
              Test voice
            </button>
            <button type="button" className="button button--ghost" onClick={voice.refreshVoices}>
              <Icon name="refresh" size={13} />
              Refresh voices
            </button>
            <button type="button" className="button button--ghost" onClick={voice.toggleMute}>
              <Icon name={voice.muted ? 'voice' : 'stop'} size={13} />
              {voice.muted ? 'Unmute' : 'Mute'}
            </button>
            {voice.speaking ? (
              <button type="button" className="button button--danger" onClick={voice.stopSpeaking}>
                <Icon name="stop" size={13} />
                Stop speaking
              </button>
            ) : null}
          </div>
        </article>
      </div>

      {voice.error ? (
        <div className="voice__error">
          <Icon name="alert" size={14} />
          <span>{voice.error}</span>
        </div>
      ) : null}

      <footer className="voice__footer">
        <span>ENGINE // WHISPER {config.whisperModel.toUpperCase()} (LOCAL)</span>
        <span>LANGUAGE // {LANGUAGE_LABELS[config.language].toUpperCase()}</span>
        <span>{voice.voices.length} SYSTEM VOICES DETECTED</span>
      </footer>
    </section>
  )
}
