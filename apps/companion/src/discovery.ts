import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"

import { basicAuthHeader } from "./opencode/auth.js"
import { checkOpenCodeVersion, type VersionCheck } from "./version.js"

export const DEFAULT_USERNAME = "opencode"

export interface OpenCodeInfo {
  version: string
  pid?: number
  hostname?: string
  urls?: string[]
  capabilities?: Record<string, unknown>
}

export interface ServiceRecord {
  url: string
  password: string
  version?: string
  pid?: number
  source: string
}

export interface OpenCodeTarget {
  url: string
  username: string
  password: string
  info: OpenCodeInfo
  versionCheck: VersionCheck
  source: "discovery" | "explicit"
}

export class DiscoveryError extends Error {
  override name = "DiscoveryError"
}

export class AuthenticationError extends DiscoveryError {
  override name = "AuthenticationError"
}

export interface DiscoveryOptions {
  env?: NodeJS.ProcessEnv
  serverUrl?: string
  password?: string
  serviceFile?: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "localhost"])

function normalizeHost(hostname: string): string {
  return hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname.toLowerCase()
}

/** SSRF guard: the companion only ever talks to a loopback OpenCode server. */
export function assertLoopbackUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new DiscoveryError(`عنوان خادم OpenCode غير صالح: ${raw}`)
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new DiscoveryError("عنوان خادم OpenCode يجب أن يستخدم http أو https.")
  }
  if (url.username || url.password) {
    throw new DiscoveryError("لا يجوز تضمين كلمة المرور داخل العنوان؛ استخدم إعدادات الخادم المحلي.")
  }
  if (!LOOPBACK_HOSTS.has(normalizeHost(url.hostname))) {
    throw new DiscoveryError(
      `خادم OpenCode يجب أن يكون على الجهاز المحلي (127.0.0.1 أو ::1 أو localhost)، وليس ${url.hostname}.`,
    )
  }
  url.hash = ""
  url.search = ""
  return url
}

export function serviceFileCandidates(env: NodeJS.ProcessEnv = process.env, platform = process.platform): string[] {
  // An explicit path is authoritative; never fall back to other locations silently.
  if (env.OPENCODE_SERVICE_FILE) return [env.OPENCODE_SERVICE_FILE]
  const candidates: string[] = []
  const stateHome = env.XDG_STATE_HOME
  if (stateHome) candidates.push(join(stateHome, "opencode", "service.json"))
  candidates.push(join(homedir(), ".local", "state", "opencode", "service.json"))
  candidates.push(join(homedir(), ".config", "opencode", "service.json"))
  if (platform === "win32" && env.APPDATA) {
    candidates.push(join(env.APPDATA, "opencode", "service.json"))
  }
  if (platform === "darwin") {
    candidates.push(join(homedir(), "Library", "Application Support", "opencode", "service.json"))
  }
  return [...new Set(candidates)]
}

export async function readServiceRecord(file: string): Promise<ServiceRecord | undefined> {
  let raw: string
  try {
    raw = await readFile(file, "utf8")
  } catch {
    return undefined
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new DiscoveryError(`ملف خدمة OpenCode ليس JSON صالحًا: ${file}`)
  }
  if (typeof parsed !== "object" || parsed === null) return undefined
  const record = parsed as Record<string, unknown>
  const url = record.url
  const password = record.password
  if (typeof url !== "string" || url.length === 0) return undefined
  // Older service files may only carry a password and rely on a default URL.
  const normalizedUrl = /^https?:\/\//.test(url) ? url : `http://${url}`
  if (typeof password !== "string" || password.length === 0) return undefined
  return {
    url: normalizedUrl,
    password,
    version: typeof record.version === "string" ? record.version : undefined,
    pid: typeof record.pid === "number" ? record.pid : undefined,
    source: file,
  }
}

export async function probeServer(
  baseUrl: string,
  auth: { username: string; password: string } | undefined,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<OpenCodeInfo> {
  const fetchImpl = options.fetchImpl ?? fetch
  const url = new URL("/api/info", assertLoopbackUrl(baseUrl))
  const headers: Record<string, string> = { accept: "application/json" }
  if (auth) headers.authorization = basicAuthHeader(auth.username, auth.password)

  let response: Response
  try {
    response = await fetchImpl(url, {
      method: "GET",
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? 4000),
    })
  } catch (error) {
    throw new DiscoveryError(`تعذر الوصول إلى خادم OpenCode على ${url.origin}: ${(error as Error).message}`)
  }
  if (response.status === 401) {
    throw new AuthenticationError(`خادم OpenCode على ${url.origin} يرفض بيانات الدخول.`)
  }
  if (!response.ok) {
    throw new DiscoveryError(`خادم OpenCode أعاد HTTP ${response.status} عند ${url.pathname}.`)
  }
  let json: unknown
  try {
    json = await response.json()
  } catch {
    throw new DiscoveryError("استجابة /api/info ليست JSON صالحًا.")
  }
  if (typeof json !== "object" || json === null || typeof (json as Record<string, unknown>).version !== "string") {
    throw new DiscoveryError("استجابة /api/info لا تحتوي على إصدار OpenCode.")
  }
  const record = json as Record<string, unknown>
  return {
    version: record.version as string,
    pid: typeof record.pid === "number" ? record.pid : undefined,
    hostname: typeof record.hostname === "string" ? record.hostname : undefined,
    urls: Array.isArray(record.urls) ? record.urls.filter((value): value is string => typeof value === "string") : undefined,
    capabilities:
      typeof record.capabilities === "object" && record.capabilities !== null
        ? (record.capabilities as Record<string, unknown>)
        : undefined,
  }
}

/**
 * Keep the server password readable by the client but non-enumerable, so it is
 * never included in JSON, logs, spreads or error dumps of the target.
 */
function hidePassword(target: OpenCodeTarget): OpenCodeTarget {
  Object.defineProperty(target, "password", { enumerable: false })
  return target
}

/**
 * Locate a running OpenCode server. Order: explicit URL, official service
 * discovery file(s), then a clear error. Credentials stay in this process.
 */
export async function discoverTarget(options: DiscoveryOptions = {}): Promise<OpenCodeTarget> {
  const env = options.env ?? process.env
  const explicitUrl = options.serverUrl ?? env.OPENCODE_SERVER_URL
  const explicitPassword = options.password ?? env.OPENCODE_SERVER_PASSWORD

  if (explicitUrl) {
    const url = assertLoopbackUrl(explicitUrl)
    if (!explicitPassword) {
      throw new DiscoveryError(
        "عند تمرير عنوان خادم صريح يجب توفير كلمة المرور عبر OPENCODE_SERVER_PASSWORD أو ملف الخدمة.",
      )
    }
    const info = await probeServer(url.toString(), { username: DEFAULT_USERNAME, password: explicitPassword }, options)
    return hidePassword({
      url: url.toString().replace(/\/$/, ""),
      username: DEFAULT_USERNAME,
      password: explicitPassword,
      info,
      versionCheck: checkOpenCodeVersion(info.version),
      source: "explicit",
    })
  }

  const failures: string[] = []
  for (const file of serviceFileCandidates(env)) {
    let record: ServiceRecord | undefined
    try {
      record = await readServiceRecord(file)
    } catch (error) {
      failures.push((error as Error).message)
      continue
    }
    if (!record) continue
    try {
      const url = assertLoopbackUrl(record.url)
      const password = explicitPassword ?? record.password
      const info = await probeServer(url.toString(), { username: DEFAULT_USERNAME, password }, options)
      return hidePassword({
        url: url.toString().replace(/\/$/, ""),
        username: DEFAULT_USERNAME,
        password,
        info,
        versionCheck: checkOpenCodeVersion(info.version),
        source: "discovery",
      })
    } catch (error) {
      failures.push(`${file}: ${(error as Error).message}`)
    }
  }

  throw new DiscoveryError(
    [
      "لم يُعثر على خادم OpenCode يعمل محليًا.",
      "شغّل OpenCode أولًا (opencode serve أو خدمة OpenCode الخلفية)، ثم أعد المحاولة.",
      ...(failures.length > 0 ? [`تفاصيل: ${failures.join(" | ")}`] : []),
    ].join("\n"),
  )
}
