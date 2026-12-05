import fs from 'node:fs'
import { join } from 'node:path'
import { app, type BrowserWindow } from 'electron'
import type { Logger } from './logger'

interface ConsoleIssue {
  level: 'info' | 'warning' | 'error' | 'debug'
  message: string
  source: string
}

interface RendererProbe {
  bridge: boolean
  bridgeKeys: string[]
  ready: boolean
  booting: boolean
  title: string
  url: string
  hasCoreCanvas: boolean
  fatalError: boolean
  bootError: string | null
  bodyPreview: string
}

const READY_TIMEOUT_MS = 22_000
const HARD_TIMEOUT_MS = 60_000

interface ViewCheck {
  chat: boolean
  providers: boolean
  providerCards: number
  voice: boolean
  voiceMic: boolean
}

/**
 * Launch check used by `npm run smoke`. It boots the packaged renderer, waits
 * for the real UI to settle, captures a screenshot, and fails if the secure
 * bridge, core canvas or console are unhealthy.
 */
export function attachSmokeTest(window: BrowserWindow, logger: Logger, outputDir: string): void {
  fs.mkdirSync(outputDir, { recursive: true })
  const screenshotPath = join(outputDir, 'onyk-smoke.png')
  const chatScreenshotPath = join(outputDir, 'onyk-smoke-chat.png')
  const providersScreenshotPath = join(outputDir, 'onyk-smoke-providers.png')
  const voiceScreenshotPath = join(outputDir, 'onyk-smoke-voice.png')
  const resultPath = join(outputDir, 'smoke-result.json')
  const issues: ConsoleIssue[] = []
  let finished = false

  window.webContents.on('console-message', (details) => {
    if (details.level !== 'info' && details.level !== 'debug') {
      issues.push({
        level: details.level,
        message: details.message,
        source: details.sourceId
      })
    }
  })

  const finish = (result: Record<string, unknown>, code: number): void => {
    if (finished) return
    finished = true
    clearTimeout(hardTimeout)
    try {
      fs.writeFileSync(resultPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
    } catch (error) {
      logger.error('Smoke result could not be written', error)
    }
    logger.info('Smoke test finished', { ok: code === 0, screenshotPath })
    app.exit(code)
  }

  const hardTimeout = setTimeout(() => {
    finish({ ok: false, error: 'Smoke test timed out', issues }, 1)
  }, HARD_TIMEOUT_MS)

  const inspect = (): Promise<RendererProbe> =>
    window.webContents.executeJavaScript(`(() => ({
      bridge: typeof window.onyk === 'object' && window.onyk !== null,
      bridgeKeys: window.onyk ? Object.keys(window.onyk) : [],
      ready: document.documentElement.dataset.onykReady === 'true',
      booting: Boolean(document.querySelector('.boot')),
      title: document.title,
      url: location.href,
      hasCoreCanvas: Boolean(document.querySelector('canvas[data-core-canvas]')),
      fatalError: Boolean(document.querySelector('[data-fatal-error]')),
      bootError: document.querySelector('.boot__error')?.textContent ?? null,
      bodyPreview: (document.body.innerText || '').slice(0, 4000)
    }))()`) as Promise<RendererProbe>

  const saveScreenshot = async (file: string): Promise<void> => {
    const image = await window.webContents.capturePage()
    fs.writeFileSync(file, image.toPNG())
  }

  const clickNav = (label: string): Promise<boolean> =>
    window.webContents.executeJavaScript(`(() => {
      const items = Array.from(document.querySelectorAll('.nav-item'));
      const target = items.find((item) => (item.textContent || '').includes(${JSON.stringify(label)}));
      if (!target) return false;
      target.click();
      return true;
    })()`) as Promise<boolean>

  const waitForSelector = (selector: string, timeoutMs = 5000): Promise<boolean> =>
    window.webContents.executeJavaScript(`new Promise((resolve) => {
      const deadline = Date.now() + ${timeoutMs};
      const tick = () => {
        if (document.querySelector(${JSON.stringify(selector)})) return resolve(true);
        if (Date.now() > deadline) return resolve(false);
        setTimeout(tick, 80);
      };
      tick();
    })`) as Promise<boolean>

  const checkViews = async (): Promise<ViewCheck> => {
    const chatClicked = await clickNav('Neural Chat')
    const chat = chatClicked && (await waitForSelector('.chat'))
    if (chat) await waitForSelector('.chat__composer')
    await new Promise((resolve) => setTimeout(resolve, 450))
    await saveScreenshot(chatScreenshotPath)

    const providersClicked = await clickNav('Providers')
    const providers = providersClicked && (await waitForSelector('.providers'))
    if (providers) await waitForSelector('.provider-card')
    await new Promise((resolve) => setTimeout(resolve, 450))
    await saveScreenshot(providersScreenshotPath)

    const providerCards = (await window.webContents.executeJavaScript(
      `document.querySelectorAll('.provider-card').length`
    )) as number

    const voiceClicked = await clickNav('Voice Link')
    const voice = voiceClicked && (await waitForSelector('.voice'))
    const voiceMic = voice && (await waitForSelector('.voice-mic'))
    await new Promise((resolve) => setTimeout(resolve, 450))
    await saveScreenshot(voiceScreenshotPath)

    return { chat, providers, providerCards, voice, voiceMic }
  }

  const checkVoiceBridge = async (): Promise<{ engine?: string; model?: string; cacheDir?: string; error?: string }> => {
    return (await window.webContents.executeJavaScript(
      `window.onyk.voice.status('base').then(
        (status) => ({ engine: status.engine, model: status.model, cacheDir: status.cacheDir }),
        (error) => ({ error: String(error) })
      )`
    )) as { engine?: string; model?: string; cacheDir?: string; error?: string }
  }

  const capture = async (probe: RendererProbe): Promise<void> => {
    await saveScreenshot(screenshotPath)
    const views = await checkViews()
    const voiceBridge = await checkVoiceBridge()

    const errorIssues = issues.filter((issue) => issue.level === 'error')
    const ok =
      probe.bridge &&
      probe.ready &&
      !probe.booting &&
      probe.hasCoreCanvas &&
      !probe.fatalError &&
      views.chat &&
      views.providers &&
      views.providerCards === 3 &&
      views.voice &&
      views.voiceMic &&
      voiceBridge.engine === 'whisper-local' &&
      Boolean(voiceBridge.cacheDir) &&
      !voiceBridge.error &&
      errorIssues.length === 0

    finish(
      {
        ok,
        capturedAt: new Date().toISOString(),
        screenshots: {
          deck: screenshotPath,
          chat: chatScreenshotPath,
          providers: providersScreenshotPath,
          voice: voiceScreenshotPath
        },
        probe,
        views,
        voiceBridge,
        issues
      },
      ok ? 0 : 1
    )
  }

  const deadline = Date.now() + READY_TIMEOUT_MS

  const attempt = async (): Promise<void> => {
    if (finished) return

    try {
      const probe = await inspect()
      const settled = probe.ready && !probe.booting

      if (!settled && Date.now() < deadline) {
        setTimeout(() => void attempt(), 500)
        return
      }

      await capture(probe)
    } catch (error) {
      finish(
        {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
          issues
        },
        1
      )
    }
  }

  const start = (): void => {
    setTimeout(() => void attempt(), 900)
  }

  if (window.webContents.isLoadingMainFrame()) {
    window.webContents.once('did-finish-load', start)
  } else {
    start()
  }
}
