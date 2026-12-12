import { fileURLToPath } from "node:url"

import { createLogger, isLogLevel, type LogLevel } from "./logger.js"

export interface CompanionConfig {
  port: number
  open: boolean
  password?: string
  serverUrl?: string
  serviceFile?: string
  logLevel: LogLevel
  uiDir: string
}

export interface ConfigOverrides {
  port?: string | number
  open?: boolean
  server?: string
  serviceFile?: string
  logLevel?: string
  uiDir?: string
}

export const DEFAULT_PORT = 47822

function parsePort(value: string | number | undefined): number {
  if (value === undefined) return DEFAULT_PORT
  const parsed = typeof value === "number" ? value : Number(value)
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new Error(`منفذ غير صالح: ${String(value)}`)
  }
  return parsed
}

function defaultUiDir(): string {
  // Works from both src/ (tsx) and dist/ (node): ../../companion-ui/dist
  return fileURLToPath(new URL("../../companion-ui/dist", import.meta.url))
}

export function loadConfig(overrides: ConfigOverrides = {}, env: NodeJS.ProcessEnv = process.env): CompanionConfig {
  const logLevelRaw = overrides.logLevel ?? env.OC_COMPANION_LOG_LEVEL ?? "info"
  if (!isLogLevel(logLevelRaw)) throw new Error(`مستوى سجل غير صالح: ${logLevelRaw}`)
  const open =
    overrides.open !== undefined
      ? overrides.open
      : env.OC_COMPANION_NO_OPEN === "1" || env.OC_COMPANION_NO_OPEN === "true"
        ? false
        : true
  return {
    port: parsePort(overrides.port ?? env.OC_COMPANION_PORT),
    open,
    password: env.OPENCODE_SERVER_PASSWORD,
    serverUrl: overrides.server ?? env.OPENCODE_SERVER_URL,
    serviceFile: overrides.serviceFile ?? env.OPENCODE_SERVICE_FILE,
    logLevel: logLevelRaw,
    uiDir: overrides.uiDir ?? env.OC_COMPANION_UI_DIR ?? defaultUiDir(),
  }
}

export function configLogger(config: CompanionConfig) {
  return createLogger(config.logLevel)
}
