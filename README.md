# ONYK

**Personal Intelligence OS for the desktop.**

ONYK is a long-term personal AI assistant built as a real desktop application, not a browser
dashboard. It starts with a stable, secure control surface, then adds intelligence in deliberate
phases: neural chat, hybrid local/cloud providers, voice, computer operation, memory, automation
and web intelligence.

> **Current status: Phase 5 — Voice Link.**
> The stable desktop shell is intact, and it now runs real streaming conversations across Ollama,
> DeepSeek and any OpenAI-compatible endpoint. Keys stay encrypted in the main process. Local
> Whisper adds offline Indonesian speech-to-text, push-to-talk and an optional wake word, with
> spoken female replies.

## What actually works

- Frameless Electron window with custom title bar, windowed / maximized / fullscreen modes.
- Sandboxed, context-isolated renderer with no Node.js access.
- Validated, origin-checked IPC between renderer, preload and main process.
- Atomic settings persistence with corruption recovery and quarantining.
- Window geometry persistence that recovers from monitor changes.
- Rotating main-process log with automatic secret redaction.
- Live CPU, memory, uptime and display telemetry from the operating system.
- Automatic Ollama detection (`/api/version`, `/api/tags`) with status, latency and model list.
- Animated canvas AI core, HUD panels, boot sequence and reduced-motion support.
- Command deck with real actions: `status`, `chat`, `providers`, `settings`, `fullscreen`,
  `roadmap`, `diagnostics`, `logs`, `data`. Free text opens Neural Chat.
- Streaming neural chat with persistent local history, stop, retry and provider/model switching.
- Hybrid routing across Ollama, DeepSeek and custom OpenAI-compatible endpoints.
- Offline Whisper speech-to-text in Indonesian (or English / auto-detect) with cached models.
- Push-to-talk from Voice Link and Neural Chat, plus an optional wake word.
- Spoken replies with a female-voice preference, mute, stop and voice preview.
- Session-only microphone consent that is revoked when you disarm or quit.
- Voice commands for navigation and control, such as `buka chat`, `buka pengaturan` and `stop`.
- Connection status, model discovery and a per-provider connection test.
- Provider keys encrypted with Windows DPAPI via Electron `safeStorage`; never sent to the renderer.
- Settings for accent, motion, boot sequence, always-on-top, launch-at-login and AI endpoints.
- Credential-free diagnostics export to the clipboard.
- Automated launch smoke test with screenshot and machine-readable result.
- Production build and NSIS packaging configuration.

Typing free text into the command deck now sends it to Neural Chat. Provider health is reported
honestly: an offline runtime is marked offline and never silently substituted.

## Stack

| Layer | Choice |
| --- | --- |
| Desktop runtime | Electron 42.3.3 (Chromium 148, Node 24) |
| Build | electron-vite 6 + Vite 8 |
| UI | React 19 + TypeScript 5.9 |
| Validation | Zod 4 |
| Speech recognition | @huggingface/transformers 3 (local Whisper, ONNX Runtime) |
| Speech output | Windows `speechSynthesis`, female Indonesian voice preferred |
| Tests | Vitest 5 |
| Packaging | electron-builder 26 (NSIS, x64) |

Electron is pinned to the 42.x line because newer releases use a native zip extractor that can be
blocked by Application Control policies on managed Windows machines. Do not bump the major version
without verifying the installer on the target machine.

## Quick start

Requirements:

- Windows 10/11 (the primary target; Electron code is cross-platform where practical)
- Node.js 22 or newer
- npm 10 or newer
- Optional: [Ollama](https://ollama.com) for local models, or a DeepSeek / OpenAI-compatible key for cloud models

```powershell
npm install
npm run dev
```

The first launch runs the boot sequence, creates the settings file and starts sampling telemetry.
Ollama is optional. Use the **Providers** view to add a key, change an endpoint or test a connection,
then open **Neural Chat** and type a message. No key is needed for a local compatible endpoint.

## Voice Link

1. Open **Voice Link** in the left rail.
2. Choose a Whisper model. **Tiny** is fastest, **Base** is the default balance, and **Small** is
   more accurate but slower on CPU. Press **Download / verify model** once; it is cached in the
   ONYK data folder for offline use.
3. Press **Arm microphone**. The microphone is opened only for this session and is released when
   you disarm or quit.
4. Hold the large mic core (or the mic button in the Neural Chat composer) and speak. Release to
   transcribe.
5. Enable **Listen for the wake word** to say “onyk” (or your custom phrase) and then a command.

Voice commands include `buka chat`, `buka provider`, `buka pengaturan`, `status sistem`,
`chat baru`, `berhenti`, `matikan suara` and `layar penuh`. Normal speech is sent to the active
provider when auto-send is enabled. Spoken replies prefer an Indonesian female voice installed on
Windows; pick another voice, tune rate/pitch/volume or press **Test voice** in the same view.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server + Electron with HMR |
| `npm run build` | Typecheck, then build main, preload and renderer |
| `npm start` | Preview the production build |
| `npm run typecheck` | TypeScript only, no emit |
| `npm test` | Run unit tests once (live integration tests are skipped) |
| `npm run test:watch` | Watch unit tests |
| `npm run smoke` | Build, launch with an isolated profile, verify the UI, screenshot, exit |
| `npm run dist:win` | Build and create an NSIS installer in `release/` |

### Live Ollama test

The network adapters are covered by mocked tests. To verify a real local runtime end to end:

```powershell
$env:ONYK_LIVE_OLLAMA='1'
npm test
```

The test probes `http://127.0.0.1:11434`, requires at least one installed model and streams a real
reply through ONYK's Ollama adapter. Override the endpoint or model with `ONYK_LIVE_OLLAMA_URL` and
`ONYK_LIVE_OLLAMA_MODEL`. Without `ONYK_LIVE_OLLAMA=1` the test is skipped.

### Smoke test

`npm run smoke` is the release gate. It:

1. Builds the production app.
2. Launches Electron with `--smoke-test` and a temporary `userData` directory.
3. Waits for the secure bridge, core canvas and settled UI.
4. Opens Neural Chat, Providers and Voice Link, checks all three render, and fails on renderer
   console errors.
5. Writes `artifacts/onyk-smoke.png`, `onyk-smoke-chat.png`, `onyk-smoke-providers.png`,
   `onyk-smoke-voice.png` and `artifacts/smoke-result.json`.
6. Exits `0` on success, `1` on failure.

It is safe to run while a normal ONYK instance is open: smoke mode skips the single-instance lock.

## Data and logs

ONYK uses Electron's per-user data directory (normally `%APPDATA%\ONYK` on Windows):

| Path | Contents |
| --- | --- |
| `settings.json` | Appearance, window, startup and AI endpoint settings |
| `window-state.json` | Last window bounds and maximized state |
| `conversations.json` | Local chat history, quarantined on corruption |
| `models/` | Cached local Whisper model files for offline transcription |
| `credentials.json` | Encrypted provider keys (ciphertext only) |
| `logs/main.log` | Rolling, redacted application log |
| `logs/main.log.1` … `.3` | Rotated archives |

Invalid JSON is never silently trusted: the file is quarantined and safe defaults are restored.
Settings can be reset from **System Config → Reset settings**, or by deleting `settings.json` while
ONYK is closed.

## Security posture

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`.
- No Node.js or Electron APIs exposed to page code. Only a small typed bridge is exposed.
- Every IPC handler validates the sender window, main frame and origin.
- Production CSP is enforced by response header and build-time meta tag.
- All browser permission requests are denied by default. Microphone access is granted only for the
  trusted ONYK renderer after an explicit session consent action, and is revoked on disarm or quit.
- Navigation away from the app, new windows, webviews and downloads are blocked.
- Provider credentials stay in the main process, encrypted with Electron `safeStorage` (Windows
  DPAPI). The renderer receives only provider metadata, status and a boolean key-configured flag.
- API keys are never logged, included in diagnostics or returned across IPC.
- Logs redact common API-key and bearer-token patterns.
- Chat history is local-only until you choose a cloud provider; the active route is always visible.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full boundary model.

## Project layout

```text
src/
  main/          Electron main process, IPC, persistence, telemetry, providers, chat
  preload/       Narrow typed context bridge
  renderer/      React control surface, canvas core, chat, providers, styles, settings UI
  shared/        IPC channels, AI/chat contracts, settings schema, shared types, CSP
docs/
  ARCHITECTURE.md
  ROADMAP.md
electron.vite.config.ts
electron-builder.yml
```

## Troubleshooting

**Ollama says offline.** Start Ollama (`ollama serve`) and confirm
`http://127.0.0.1:11434/api/tags` responds. Check the endpoint in **Providers**, then press
**Test**. When the configured model is missing but other models are installed, ONYK selects an
installed chat model automatically. Pull a new model with `ollama pull qwen2.5:1.5b`, then press
**Scan all** and choose it in the model field.

**DeepSeek says "needs key".** Open **Providers → DeepSeek**, paste the key and save. The key is
encrypted immediately and is only used by the main process. Use `deepseek-chat` or
`deepseek-reasoner`, or enter a custom endpoint under **Custom endpoint** if the service is
OpenAI-compatible.

**A cloud provider times out.** Verify the base URL, internet access and the selected model. ONYK
reports the provider error without printing the key; connection tests make one small metadata call.

**Voice Link cannot hear me.** Press **Arm microphone** first and allow Windows microphone access for
ONYK. The consent is session-only, so arming again is expected after every launch. If the status
shows a model error, press **Download / verify model** once with an internet connection; after that
Whisper runs from the local `models/` cache. On slower CPUs, choose **Whisper Tiny** and keep the
wake word off while testing push-to-talk.

**Spoken replies use the wrong voice.** Windows exposes different installed voices. Open
**Voice Link → Spoken output** and pick a voice explicitly; the automatic mode prefers an Indonesian
female voice when one is installed.

**The Electron binary is missing after reinstalling dependencies.** The npm install script may be
skipped by managed npm policies. Run it explicitly:

```powershell
node node_modules/electron/install.js
node_modules\electron\dist\electron.exe --version
```

If a future Electron major fails with `An Application Control policy has blocked this file` for
`extract-zip`, return to the pinned 42.x release rather than weakening the machine policy.

**The window is off-screen.** ONYK clamps restored bounds to connected displays and centers the
window when the previous monitor is gone.

**Something failed.** Open the log folder from the UI, or copy diagnostics from Quick Actions, then
check `main.log`. No secrets are written to diagnostics.

## Roadmap

Phases 1–5 are delivered: stable foundation, control surface, neural chat, hybrid AI and Voice Link.
Next is computer operation, followed by memory, automation, web intelligence and deep integrations.

The complete sequence, acceptance criteria and security notes are in
[docs/ROADMAP.md](docs/ROADMAP.md).
