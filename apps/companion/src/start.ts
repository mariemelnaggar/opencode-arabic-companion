import { Bridge } from "./bridge.js"
import { externalBrowserHost, isWsl, openExternalBrowser } from "./browser.js"
import type { CompanionConfig } from "./config.js"
import { ClientHub } from "./hub.js"
import type { Logger } from "./logger.js"
import { buildApp } from "./server/app.js"
import { createSessionToken } from "./server/auth.js"
import { COMPANION_VERSION } from "./version.js"

export interface StartedCompanion {
  url: string
  port: number
  close(): Promise<void>
}

async function listenOnPort(app: Awaited<ReturnType<typeof buildApp>>, port: number) {
  try {
    return await app.listen({ host: "127.0.0.1", port })
  } catch (error) {
    if (port !== 0 && (error as NodeJS.ErrnoException).code === "EADDRINUSE") {
      return await app.listen({ host: "127.0.0.1", port: 0 })
    }
    throw error
  }
}

export async function startCompanion(config: CompanionConfig, logger: Logger): Promise<StartedCompanion> {
  const hub = new ClientHub()
  const bridge = new Bridge({
    hub,
    logger,
    discovery: {
      serverUrl: config.serverUrl,
      password: config.password,
      serviceFile: config.serviceFile,
    },
  })
  const token = createSessionToken()
  const portRef = { port: config.port }
  const app = await buildApp({
    hub,
    bridge,
    token,
    uiDir: config.uiDir,
    companionVersion: COMPANION_VERSION,
    startedAt: Date.now(),
    portRef,
    logger,
  })

  await listenOnPort(app, config.port)
  const serverAddress = app.server.address()
  const port = typeof serverAddress === "object" && serverAddress ? serverAddress.port : config.port
  portRef.port = port

  const wsl = isWsl()
  const origin = `http://${externalBrowserHost(wsl)}:${port}`
  const url = `${origin}/open?token=${token}`
  const lines = [`\n${url}`]
  if (wsl) {
    lines.push(
      `من داخل WSL: http://127.0.0.1:${port}/open?token=${token}`,
      `لفحص وصول Windows: http://localhost:${port}/healthz`,
    )
  }
  process.stdout.write(`${lines.join("\n")}\n\n`)
  logger.info("رفيق OpenCode العربي يعمل", { url: `${origin}/`, uiDir: config.uiDir })
  bridge.start()

  if (config.open) {
    await openExternalBrowser(url, logger)
  }

  return {
    url,
    port,
    async close() {
      await bridge.stop()
      hub.closeAll()
      await app.close()
    },
  }
}
