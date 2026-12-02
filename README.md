# ONYK

**Personal Intelligence OS for the desktop.**

ONYK is a long-term personal AI assistant built as a real desktop application, not a browser
dashboard. It starts with a stable, secure control surface, then adds intelligence in deliberate
phases: neural chat, hybrid local/cloud providers, voice, computer operation, memory, automation
and web intelligence.

> **Current status: Phase 1 — Stable Foundation / Control Surface.**
> The desktop shell, secure bridge, persistence, telemetry, local-runtime detection, command deck
> and settings all work. Natural-language chat is intentionally not part of this phase.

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
- Command deck with real actions: `status`, `settings`, `fullscreen`, `roadmap`, `diagnostics`,
  `logs`, `data`.
- Settings for accent, motion, boot sequence, always-on-top, launch-at-login and Ollama endpoint.
- Credential-free diagnostics export to the clipboard.
- Automated launch smoke test with screenshot and machine-readable result.
- Production build and NSIS packaging configuration.

Phase 1 does **not** pretend to be an AI yet. Typing free text into the deck says so honestly and
points to the next milestone.

## Stack

| Layer | Choice |
| --- | --- |
| Desktop runtime | Electron 42.3.3 (Chromium 148, Node 24) |
| Build | electron-vite 6 + Vite 8 |
| UI | React 19 + TypeScript 5.9 |
| Validation | Zod 4 |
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
- Optional: [Ollama](https://ollama.com) for local model detection

```powershell
npm install
npm run dev
```

The first launch runs the boot sequence, creates the settings file and starts sampling telemetry.
Ollama is optional; when it is offline the core stays in standby and the UI says so.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server + Electron with HMR |
| `npm run build` | Typecheck, then build main, preload and renderer |
| `npm start` | Preview the production build |
| `npm run typecheck` | TypeScript only, no emit |
| `npm test` | Run unit tests once |
| `npm run test:watch` | Watch unit tests |
| `npm run smoke` | Build, launch with an isolated profile, verify the UI, screenshot, exit |
| `npm run dist:win` | Build and create an NSIS installer in `release/` |

### Smoke test

`npm run smoke` is the release gate. It:

1. Builds the production app.
2. Launches Electron with `--smoke-test` and a temporary `userData` directory.
3. Waits for the secure bridge, core canvas and settled UI.
4. Fails on renderer console errors.
5. Writes `artifacts/onyk-smoke.png` and `artifacts/smoke-result.json`.
6. Exits `0` on success, `1` on failure.

It is safe to run while a normal ONYK instance is open: smoke mode skips the single-instance lock.

## Data and logs

ONYK uses Electron's per-user data directory (normally `%APPDATA%\ONYK` on Windows):

| Path | Contents |
| --- | --- |
| `settings.json` | Appearance, window, startup and Ollama settings |
| `window-state.json` | Last window bounds and maximized state |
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
- All browser permission requests are denied in Phase 1 (camera, microphone, notifications, etc.).
- Navigation away from the app, new windows, webviews and downloads are blocked.
- API credentials are never sent to the renderer and are not stored in Phase 1.
- Logs redact common API-key and bearer-token patterns.
- Diagnostics explicitly exclude credentials.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full boundary model.

## Project layout

```text
src/
  main/          Electron main process, IPC, persistence, telemetry, Ollama probe
  preload/       Narrow typed context bridge
  renderer/      React control surface, canvas core, styles, settings UI
  shared/        IPC channels, settings schema, shared types, CSP
docs/
  ARCHITECTURE.md
  ROADMAP.md
electron.vite.config.ts
electron-builder.yml
```

## Troubleshooting

**Ollama says offline.** Start Ollama (`ollama serve`) and confirm
`http://127.0.0.1:11434/api/tags` responds. The endpoint can be changed in System Config. ONYK only
performs read-only GET probes in Phase 1.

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

Phase 1 is the foundation. Phase 2 turns the control surface into a living system; Phase 3 adds
neural chat; later phases add hybrid providers, voice, Windows operation, memory, automation, web
intelligence and deep integrations.

The complete sequence, acceptance criteria and security notes are in
[docs/ROADMAP.md](docs/ROADMAP.md).
