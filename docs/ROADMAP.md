# ONYK Roadmap

ONYK is built in small, runnable milestones. A phase is not complete until the app still builds,
tests pass, the launch smoke test succeeds and the feature is visible or usable in the UI.

The current milestone is **Phase 5 — Voice Link (`v0.4`)**.

## Build sequence

| Phase | Name | Target | Status |
| --- | --- | --- | --- |
| 01 | Stable Foundation | `v0.1` | Done |
| 02 | Control Surface | `v0.1` | Done |
| 03 | Neural Chat | `v0.2` | Done |
| 04 | Hybrid AI | `v0.3` | Done |
| 05 | Voice Link | `v0.4` | Done |
| 06 | Operator | `v0.5` | Planned |
| 07 | Persistent Memory | `v0.6` | Planned |
| 08 | Automation Engine | `v0.7` | Planned |
| 09 | Web Intelligence | `v0.8` | Planned |
| 10 | Deep Integrations | `v0.9+` | Planned |

Statuses in the application UI are intentional: a phase is marked done only when its guarantees are
real, tested and reachable from the shipped UI. The control surface will keep evolving as later
phases plug into it, but its Phase 2 contract is complete.

---

## Phase 01 — Stable Foundation

**Goal:** a desktop shell that can be trusted before intelligence is added.

**Accepted when:**

- The Electron main process starts a single application instance and focuses it on a second launch.
- Startup state failures are logged and recovered with safe defaults.
- The renderer has `contextIsolation`, `sandbox` and no Node.js access.
- IPC validates sender window, main frame and origin.
- Settings and window bounds survive restarts and monitor changes.
- Logs rotate and redact common credential patterns.
- A smoke test can prove the real app launches and capture a screenshot.

**Delivered in `v0.1`.**

## Phase 02 — Control Surface

**Goal:** establish the ONYK identity as a dark command centre built around a living core.

**Accepted when:**

- Windowed, maximized and fullscreen modes behave consistently.
- The dark sci-fi design system, cyan accents and futuristic typography are applied everywhere.
- The animated canvas core, HUD labels, resonance strip and boot sequence work.
- CPU, memory, uptime, display count and Ollama availability are real samples, not mock data.
- The command deck filters and executes actual Phase 1 commands.
- Settings, diagnostics, build sequence and activity feed render without console errors.
- Reduced-motion preferences are respected by CSS and the canvas.
- `npm run smoke` exits `0` on a clean machine.

**Delivered in `v0.1`; the shell continues to host later phases.**

### Command vocabulary

| Command | Result |
| --- | --- |
| `status` | Show a live system report |
| `chat` | Open Neural Chat |
| `providers` | Open the provider matrix |
| `settings` / `config` | Open System Config |
| `fullscreen` | Toggle fullscreen |
| `roadmap` / `help` | Open the build sequence |
| `diagnostics` | Copy a credential-free support report |
| `logs` | Open the log folder |
| `data` | Open the ONYK data folder |

Free text now opens Neural Chat. Unrecognised slash commands still fail clearly instead of being
sent somewhere arbitrary.

## Phase 03 — Neural Chat

**Goal:** the first real intelligence loop, with streaming and durable history.

**Delivered in `v0.2`:**

- Streaming text conversations in the ONYK UI.
- Conversation history with explicit new/delete session controls.
- Context window management, stop, retry and regenerate.
- Provider-neutral conversation records.
- Model and provider selection without losing the thread.

**Acceptance evidence:**

- A reply appears incrementally, not only after completion.
- Stop cancels the active request and leaves the partial message intact.
- Reloading the app restores history from `conversations.json`.
- Switching provider in Phase 4 preserves the same conversation.
- No key or raw request body is written to logs or diagnostics.
- `src/main/chat-service.test.ts` covers streaming, retry, cancellation and failures.

## Phase 04 — Hybrid AI

**Goal:** one brain, many runtimes. Local by default, cloud when chosen.

**Delivered in `v0.3`:**

- Provider adapters in the main process for Ollama NDJSON and OpenAI-compatible SSE.
- Ollama model discovery and health monitoring.
- DeepSeek preset (`deepseek-chat`, `deepseek-reasoner`) and a configurable custom endpoint.
- Encrypted credential storage using Electron `safeStorage`.
- Provider switching, model configuration, auto-detection and connection status.
- Context preserved across provider changes.

**Acceptance evidence:**

- The renderer receives only provider metadata and status, never a key.
- An offline provider is visibly offline and does not block a healthy local provider.
- Switching from local to cloud mid-conversation keeps the same context.
- Invalid credentials produce a clear, actionable error without leaking the value.
- `src/main/providers.test.ts` mocks HTTP and covers streaming, cancellation and failures.
- `src/main/credential-vault.test.ts` proves ciphertext storage, key clearing and unavailable
  encryption handling.

## Phase 05 — Voice Link

**Goal:** hands-free conversation with an explicit, visible listening state.

**Delivered:**

- Local Whisper STT running inside the Electron main process, with cached models under the ONYK
  data folder and Bahasa Indonesia as the default language.
- Push-to-talk from Voice Link and the Neural Chat composer, plus an optional wake word.
- Spoken replies through Windows `speechSynthesis`, preferring an Indonesian female voice, with
  mute, stop and test controls.
- Voice commands for navigation and control (`buka chat`, `buka pengaturan`, `stop`, `mute`, and
  similar), routed to real app actions.
- Session-only microphone consent, visible listening/transcribing/speaking states and automatic
  consent revocation on disarm or quit.

**Acceptance criteria:**

- The microphone is never accessed without a deliberate user action.
- Listening, processing and speaking states are always visible.
- Push-to-talk release stops capture reliably.
- The microphone can be disarmed at any time, releasing access immediately.
- Wake word can be disabled completely.

**Acceptance evidence:**

- `src/main/security.ts` allows microphone access only for the trusted ONYK renderer after the
  session consent broker is armed.
- `src/renderer/src/hooks/useVoice.ts` owns capture, silence detection, transcription, wake-word
  polling and speech output; disarming stops every track and revokes consent.
- `src/main/whisper-service.ts` loads `Xenova/whisper-tiny|base|small` through
  `@huggingface/transformers` and reports download/load progress over IPC.
- `src/renderer/src/lib/voice-commands.test.ts` covers wake-word aliases and Indonesian commands.
- The launch smoke test opens Voice Link and verifies the `voice` bridge responds with the local
  Whisper engine and cache path.

## Phase 06 — Operator

**Goal:** authorized computer actions with confirmation for anything sensitive.

**Planned deliverables:**

- Launch approved applications and dev environments.
- Find files inside explicitly authorized folders.
- Hardware, process and session monitoring.
- Confirmation gates with exact targets and one-time tokens.
- Complete audit log of requests, decisions and outcomes.

**Acceptance criteria:**

- No arbitrary shell command is exposed to the renderer.
- Read operations are limited to allowed paths; writes require explicit consent.
- Sensitive actions show what will happen before main process execution.
- Every operator action has an audit entry visible to the user.
- Denied actions leave no side effects.

## Phase 07 — Persistent Memory

**Goal:** continuity that the user can inspect, correct and forget.

**Planned deliverables:**

- Long-term memory store with local-first retrieval.
- User-visible memory review, edit and deletion.
- Project and preference context.
- Retention controls and export.

**Acceptance criteria:**

- Remembering something is explicit or clearly surfaced, never invisible.
- Every memory has source, timestamp and confidence.
- A remembered item can be deleted permanently.
- Memory does not silently override the current conversation.
- Export produces a readable format without credentials.

## Phase 08 — Automation Engine

**Goal:** approved workflows that run on time, on events or on request.

**Planned deliverables:**

- Schedules, triggers and condition chains.
- Reviewable automation definitions rather than generated code.
- Dry-run mode with resolved targets and no side effects.
- Run history, retry policy and failure recovery.

**Acceptance criteria:**

- Every automation can be inspected before it is enabled.
- Dry run resolves all steps without mutating the machine.
- Scheduled work runs in the main process, even when the panel is closed.
- Failures are recorded with actionable detail.
- Disabling an automation stops future runs immediately.

## Phase 09 — Web Intelligence

**Goal:** current information with sources, not confident guesses.

**Planned deliverables:**

- Search and page retrieval inside explicit boundaries.
- Citations and source previews.
- Cached results and offline fallbacks.
- Clear separation between model knowledge and fetched evidence.

**Acceptance criteria:**

- Answers derived from the web cite reachable sources.
- Fetching a page cannot execute scripts inside the app renderer.
- Blocked domains and navigation attempts are logged.
- Cached evidence is labelled with retrieval time.

## Phase 10 — Deep Integrations

**Goal:** connect the working environment without losing control.

**Planned deliverables:**

- Calendar, email and task connectors.
- Editor and development-tool bridges.
- Extensible plugin surface.
- Least-privilege permission model.

**Acceptance criteria:**

- Each connector declares the minimum permissions it needs.
- Connecting a service is explicit and revocable.
- Plugins run through the same validated bridge as built-in features.
- No integration can bypass confirmation gates or audit logging.
- The full app still passes build, test and smoke gates after each connector is added.

## Release discipline

Before any version is called complete:

1. `npm run typecheck`
2. `npm test`
3. `npm run build`
4. `npm run smoke`
5. Inspect `artifacts/onyk-smoke.png`, the chat/providers screenshots and
   `artifacts/smoke-result.json`.
6. For user-facing releases, `npm run dist:win` and manually install the NSIS build.

ONYK deliberately has no mock data in the UI. If a capability is not live, the interface says so.
That rule applies to every milestone.
