import open from "open"

import { Bridge } from "./bridge.js"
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

  const url = `http://127.0.0.1:${port}/open?token=${token}`
  process.stdout.write(`\n${url}\n\n`)
  logger.info("رفيق OpenCode العربي يعمل", { url: `http://127.0.0.1:${port}/`, uiDir: config.uiDir })
  bridge.start()

  if (config.open) {
    try {
      await open(url)
    } catch (error) {
      logger.warn("تعذر فتح المتصفح تلقائيًا؛ افتح الرابط يدويًا.", { error: (error as Error).message })
    }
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
