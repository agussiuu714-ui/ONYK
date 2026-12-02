# ONYK Architecture

## Purpose

ONYK is a long-lived personal assistant. The architecture therefore optimises for **trust,
recoverability and extension**, not for getting a chat box on screen as fast as possible.

Phase 1 establishes the shell that every later capability depends on:

- a reliable desktop process,
- a renderer that cannot reach the operating system directly,
- a narrow, validated bridge between them,
- durable local state,
- honest status reporting,
- a release gate that proves the app actually launches.

## Runtime topology

```text
┌──────────────────────────────────────────────────────────────────┐
│ Electron main process                                            │
│                                                                  │
│  index.ts        lifecycle, single instance, crash reporting      │
│  window.ts       BrowserWindow, navigation and shortcut policy    │
│  ipc.ts          validated IPC handlers                          │
│  settings-store  atomic JSON settings + recovery                 │
│  window-state    bounds/maximized persistence                    │
│  system.ts       CPU, memory, uptime, display telemetry          │
│  ollama.ts       read-only local-runtime probe                   │
│  security.ts     CSP, permission, download and media policy      │
│  logger.ts       rolling log + secret redaction                  │
│  diagnostics.ts  credential-free support report                  │
└───────────────────────────────┬──────────────────────────────────┘
                                │ ipcMain.handle / webContents.send
                     validated  │ structured clone only
┌───────────────────────────────┴──────────────────────────────────┐
│ Preload (sandboxed)                                              │
│                                                                  │
│  contextBridge.exposeInMainWorld('onyk', typed API)              │
│  No Node.js objects, no ipcRenderer, no arbitrary channels.      │
└───────────────────────────────┬──────────────────────────────────┘
                                │ window.onyk
┌───────────────────────────────┴──────────────────────────────────┐
│ Renderer (sandboxed, context-isolated)                           │
│                                                                  │
│  React 19 control surface                                       │
│  Canvas 2D AI core                                              │
│  Command deck, telemetry rail, settings, build sequence          │
│  No filesystem, shell, credentials or provider access            │
└──────────────────────────────────────────────────────────────────┘
```

## Startup sequence

1. A smoke run redirects `userData` and `sessionData` to an isolated temp directory.
2. The single-instance lock is acquired (skipped for smoke runs).
3. `app.whenReady()` resolves.
4. The native menu is removed; the app identity and AppUserModelID are set.
5. Paths, logger, settings store and window-state store are created.
6. The session is hardened before the window exists.
7. IPC handlers are registered.
8. The main window is created, restored and shown when ready to paint.
9. Settings are applied to the native window and login-item behaviour.
10. In smoke mode, the probe waits for the renderer to settle, captures evidence and exits.

If startup state cannot be read, ONYK logs the fault, quarantines invalid files and continues with
safe defaults instead of showing a blank window.

## Security invariants

These are non-negotiable for every later phase.

1. **The renderer is untrusted.** It may be compromised by a future web integration or pasted
   content. It never receives Node.js, `ipcRenderer`, filesystem paths for unrestricted access, or
   credentials.
2. **Every IPC handler validates the sender.** `ipc.ts` checks the sender window, the main frame
   (`frame.parent === null`) and the frame origin. In production only `file:` is accepted.
3. **The preload is an allow-list.** Only named operations are exposed. There is no generic
   `invoke(channel, payload)` bridge.
4. **Payloads are validated twice.** Preload types are compile-time only; handlers validate input
   shape before using it. Settings additionally use a Zod schema and prototype-pollution guards.
5. **The window cannot become a browser.** New windows, webviews and navigation away from the app
   are denied. Downloads are denied.
6. **Permissions are denied by default.** Camera, microphone, notifications, geolocation and display
   capture are all blocked in Phase 1. Voice will add an explicit, visible consent flow later.
7. **CSP is applied in two places.** A build-time meta policy covers `file://` documents; the main
   process also sets the full policy as a response header. `frame-ancestors` is header-only because
   Chromium ignores it in meta tags.
8. **Secrets stay in main.** Future provider keys will live in main-process storage protected by
   Electron `safeStorage`. The renderer will only ever see provider metadata and status.
9. **Logs are redacted.** Common API-key and bearer patterns are replaced before writing.
10. **Diagnostics are safe to share.** They include versions, telemetry, endpoint status and file
    paths, but never credentials or request bodies.

## IPC contract

Channels are centralised in `src/shared/channels.ts`. The renderer-facing surface lives in
`src/shared/types.ts` and is exposed as `window.onyk`.

| Group | Operations |
| --- | --- |
| `app` | info, renderer error report |
| `window` | minimize, toggle maximize, close, fullscreen, get state, state subscription |
| `settings` | get, update, reset, change subscription |
| `system` | telemetry sample, Ollama probe |
| `actions` | open data folder, open log folder, copy diagnostics |

Window state and settings changes are pushed from main to renderer. All other operations are
request/response.

Future streaming chat will not use a generic channel. It will use a dedicated, typed event stream
with an operation ID and cancellation, so a compromised renderer cannot listen to unrelated traffic.

## Persistence and recovery

### Settings

`settings.json` is written atomically: write a temporary file, then rename over the previous one.
Reads distinguish between "missing" (create defaults), "invalid" (quarantine and reset) and
"recognisable but partial" (merge with defaults). `mergeSettings` only accepts known sections and
keys and ignores `__proto__`, `constructor` and `prototype`.

### Window geometry

`window-state.json` stores the normal bounds and maximized flag. On launch, bounds are clamped to a
connected display. If less than 160×96 pixels would be visible, the window is centered on the
primary display at the default size. Minimum size is 1080×680.

### Logs

`main.log` rotates at 2 MB with three archives. Logging failures never crash the app. Error objects
are serialised explicitly instead of relying on `JSON.stringify(error)`.

## Renderer design

- **Design tokens** in `styles/tokens.css` define surfaces, type, spacing, accents and easing.
  Accent changes are applied through `data-accent` on `<html>`.
- **The AI core** is a hand-written Canvas 2D scene: orbital rings, ticks, sweep, particles,
  core orb, orbiters, crosshair and waveform. It is not a video or a Lottie file, so it scales
  cleanly and has no external asset dependency.
- **Reduced motion** is honoured from both the OS preference and the ONYK setting. The canvas draws
  a static frame, the boot sequence is skipped and CSS animation is suppressed.
- **The command deck** is a filtering, keyboard-driven palette. Commands map to real main-process
  operations. Unmatched natural language is rejected honestly until chat exists.
- **Settings** never mutate renderer state directly. They call the bridge, and main returns the
  authoritative settings object. A pushed `settings:changed` event keeps multiple windows in sync.
- **Panels** are intentionally plain React; there is no state library yet. Local state is enough
  for Phase 1 and keeps the dependency surface small.

## Extension points for later phases

### Hybrid providers (Phase 4)

- Provider adapters implement a shared main-process interface:
  `listModels`, `validateCredentials`, `streamChat`, `cancel`.
- OpenAI-compatible and Ollama adapters sit behind that interface; the renderer never sees keys.
- Credentials are encrypted with `safeStorage` and stored separately from settings.
- Conversation state is provider-neutral, so switching runtimes preserves context.
- Streaming uses typed main→renderer events with request IDs and cancellation.

### Voice (Phase 5)

- Microphone permission is requested only after explicit user action.
- Push-to-talk and wake-word state are visible in the core and status rail.
- Speech-to-text can run locally (for example a whisper.cpp sidecar) or through a configured
  provider; the same adapter boundary applies.
- Spoken output uses a separate audio session with a mute control.

### Operator (Phase 6)

- Capabilities are registered explicitly: launch application, find file, read approved folder,
  monitor hardware, run approved automation.
- Every capability declares risk. Sensitive operations require a confirmation token created by
  main, displayed with the exact target, and consumed once.
- A complete audit log records who requested what, the resolved target, the decision and the result.
- No arbitrary shell execution is exposed to the renderer.

### Memory (Phase 7)

- Memory entries are user-visible, editable and deletable.
- Retrieval is local-first. The storage engine will be chosen with packaging in mind; native modules
  are acceptable only after a clean install and build test on the target machine.
- Chat context and long-term memory are separate: remembering something is an explicit, reviewable
  action, not a side effect of every conversation.

### Automation (Phase 8)

- Definitions are reviewable data, not generated code.
- Dry-run mode resolves every step without side effects.
- Schedules and triggers run in the main process; the renderer is only a control surface.
- Failures are recorded and retried according to an explicit policy.

## Testing strategy

| Layer | Test |
| --- | --- |
| Pure logic | Vitest: settings merge/recovery, secret redaction, window geometry, URL normalisation |
| Compile | `tsc --noEmit` across main, preload, renderer and tests |
| Build | electron-vite production build |
| Launch | `npm run smoke`: real Electron, isolated profile, bridge + UI + console check, screenshot |
| Packaging | `npm run dist:win` installs an NSIS artifact for manual inspection |

Later phases add adapter tests with mocked HTTP, streaming cancellation tests, permission/consent
tests and operator audit tests.

## Known Phase 1 limits

- No chat, voice, memory, web access, provider credentials or computer control yet.
- Ollama probing is read-only and only checks reachability, version and installed models.
- Launch-at-login is only applied in packaged builds, so development does not register Electron as
  a startup app.
- The app ships without a custom icon in this phase; packaging uses the Electron default.
- Smoke screenshots are ignored by git. They are evidence for the current run, not documentation.
