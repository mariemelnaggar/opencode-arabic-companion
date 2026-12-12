import { existsSync } from "node:fs"

import cookie from "@fastify/cookie"
import fastifyStatic from "@fastify/static"
import Fastify, { type FastifyInstance } from "fastify"

import type { Bridge } from "../bridge.js"
import { DiscoveryError } from "../discovery.js"
import type { ClientHub } from "../hub.js"
import type { Logger } from "../logger.js"
import { OpenCodeHttpError } from "../opencode/client.js"
import {
  isMessageId,
  isSessionId,
  isWireCursor,
  sanitizeMessage,
  sanitizeMessagesPage,
  sanitizeSessions,
} from "../opencode/schemas.js"
import {
  isAuthorized,
  isLoopbackAddress,
  isQueryTokenAuthorized,
  isValidHostHeader,
  isValidOriginHeader,
  SESSION_COOKIE,
  sessionCookie,
} from "./auth.js"
import { securityHeaders } from "./headers.js"

export interface CompanionAppOptions {
  hub: ClientHub
  bridge: Bridge
  token: string
  uiDir: string
  companionVersion: string
  startedAt: number
  /** Filled with the real port after listen; used for strict Host validation. */
  portRef: { port: number }
  logger: Logger
}

const MESSAGE_TYPES = new Set([
  "agent-switched",
  "model-switched",
  "location-switched",
  "user",
  "synthetic",
  "system",
  "skill",
  "shell",
  "assistant",
  "compaction",
  "idle",
])

interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown }
}

function apiError(code: string, message: string, details?: unknown): ApiErrorBody {
  return { error: { code, message, ...(details === undefined ? {} : { details }) } }
}

/** Small Arabic help page for browser navigations that cannot be served yet. */
export function helpPage(title: string, message: string, hint: string): string {
  const escape = (value: string) =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #fff; color: #1f2328;
         font-family: "IBM Plex Sans Arabic", "Noto Naskh Arabic", "Segoe UI", Tahoma, sans-serif; line-height: 1.8; }
  main { max-width: 560px; padding: 32px; }
  h1 { font-size: 1.3rem; margin: 0 0 12px; }
  p { margin: 0 0 10px; }
  .hint { color: #6c7680; font-size: .9rem; }
  code { direction: ltr; unicode-bidi: isolate; font-family: ui-monospace, Consolas, monospace;
         background: #f5f6f7; border: 1px solid #e1e4e8; border-radius: 6px; padding: 1px 6px; }
</style>
</head>
<body>
<main>
  <h1>${escape(title)}</h1>
  <p>${escape(message)}</p>
  <p class="hint">${escape(hint)}</p>
</main>
</body>
</html>`
}

function wantsHtml(request: { headers: Record<string, string | string[] | undefined>; url: string }): boolean {
  if (request.url.startsWith("/api/")) return false
  const accept = request.headers.accept
  return typeof accept === "string" && accept.includes("text/html")
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function queryString(value: unknown, maxLength = 500): string | undefined {
  if (typeof value !== "string") return undefined
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > maxLength) return undefined
  return trimmed
}

function queryInt(value: unknown, min: number, max: number, fallback: number): number | undefined {
  if (value === undefined) return fallback
  if (typeof value !== "string" || !/^\d+$/.test(value)) return undefined
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) return undefined
  return parsed
}

export async function buildApp(options: CompanionAppOptions): Promise<FastifyInstance> {
  const { hub, bridge, token, uiDir, portRef, logger } = options
  const app = Fastify({ logger: false, trustProxy: false, bodyLimit: 64 * 1024 })

  await app.register(cookie)

  app.addHook("onRequest", async (request, reply) => {
    if (!isLoopbackAddress(request.socket.remoteAddress)) {
      return reply.code(403).send(apiError("network.forbidden", "هذا الخادم محلي فقط."))
    }
    if (!isValidHostHeader(request.headers.host, portRef.port)) {
      return reply.code(400).send(apiError("host.invalid", "ترويسة Host غير مسموحة."))
    }
    if (!isValidOriginHeader(request.headers.origin, request.headers.host)) {
      return reply.code(403).send(apiError("origin.invalid", "طلب من أصل خارجي مرفوض."))
    }
    if (request.url === "/open" || request.url.startsWith("/open?")) return
    if (request.url === "/healthz" || request.url.startsWith("/healthz?")) return
    if (!isAuthorized(request.headers.cookie, token)) {
      if (wantsHtml(request)) {
        return reply
          .code(401)
          .type("text/html; charset=utf-8")
          .send(
            helpPage(
              "لم تُفتح نافذة الرفيق بعد",
              "هذا الخادم محلي ويحتاج رابط التشغيل الذي يحتوي على توكن لمرة واحدة.",
              "افتح الرابط الذي يطبعه الخادم في الطرفية، مثل http://localhost:<port>/open?token=…",
            ),
          )
      }
      return reply.code(401).send(apiError("auth.required", "افتح رابط التشغيل الذي يطبعها الخادم أولًا."))
    }
  })

  app.addHook("onSend", async (_request, reply, payload) => {
    for (const [key, value] of Object.entries(securityHeaders())) reply.header(key, value)
    return payload
  })

  app.get("/healthz", async () => ({
    ok: true,
    service: "oc-ar-companion",
    version: options.companionVersion,
  }))

  app.get("/open", async (request, reply) => {
    const query = isRecord(request.query) ? request.query : {}
    if (!isQueryTokenAuthorized(query.token, token)) {
      if (wantsHtml(request)) {
        return reply
          .code(401)
          .type("text/html; charset=utf-8")
          .send(
            helpPage(
              "رابط التشغيل غير صالح",
              "التوكن ينتهي عند إعادة تشغيل الخادم، ولكل تشغيل توكن جديد.",
              "انسخ الرابط الجديد من الطرفية التي تشغّل فيها pnpm companion ثم افتحه من جديد.",
            ),
          )
      }
      return reply.code(401).send(apiError("auth.token", "رمز الدخول غير صالح أو انتهت صلاحيته."))
    }
    reply.header("set-cookie", sessionCookie(token))
    reply.header("cache-control", "no-store")
    return reply.redirect("/", 302)
  })

  app.get("/api/status", async () => {
    const status = bridge.getStatus()
    const target = bridge.getTarget()
    return {
      companion: { version: options.companionVersion, startedAt: options.startedAt, pid: process.pid, directory: process.cwd() },
      opencode: {
        state: status.state,
        connected: status.state === "connected",
        url: target?.url,
        version: target?.info.version,
        compatibility: target?.versionCheck,
        lastEventAt: status.lastEventAt,
        attempts: status.attempts,
        error: status.error,
        nextRetryAt: status.nextRetryAt,
      },
      bridge: status,
    }
  })

  app.get("/api/sessions", async (request) => {
    const query = isRecord(request.query) ? request.query : {}
    const limit = queryInt(query.limit, 1, 200, 50)
    if (limit === undefined) throw Object.assign(new Error("limit غير صالح."), { statusCode: 400 })
    const client = await bridge.requireClient()
    const raw = await client.getJson("/api/session", {
      limit,
      search: queryString(query.search),
      order: query.order === "asc" ? "asc" : query.order === "desc" ? "desc" : undefined,
    })
    return { data: sanitizeSessions(raw) }
  })

  app.get("/api/sessions/:sessionID", async (request) => {
    const params = request.params as Record<string, unknown>
    if (!isSessionId(params.sessionID)) {
      throw Object.assign(new Error("معرّف جلسة غير صالح."), { statusCode: 400 })
    }
    const client = await bridge.requireClient()
    return await client.getJson(`/api/session/${encodeURIComponent(params.sessionID)}`)
  })

  app.get("/api/sessions/:sessionID/messages", async (request) => {
    const params = request.params as Record<string, unknown>
    if (!isSessionId(params.sessionID)) {
      throw Object.assign(new Error("معرّف جلسة غير صالح."), { statusCode: 400 })
    }
    const query = isRecord(request.query) ? request.query : {}
    const limit = queryInt(query.limit, 1, 200, 60)
    if (limit === undefined) throw Object.assign(new Error("limit غير صالح."), { statusCode: 400 })
    const cursor = query.cursor
    if (cursor !== undefined && !isWireCursor(cursor)) {
      throw Object.assign(new Error("cursor غير صالح."), { statusCode: 400 })
    }
    const type = queryString(query.type, 50)
    if (type !== undefined && !MESSAGE_TYPES.has(type)) {
      throw Object.assign(new Error("type غير معروف."), { statusCode: 400 })
    }
    const order = query.order === "asc" ? "asc" : query.order === "desc" ? "desc" : "desc"
    const client = await bridge.requireClient()
    const raw = await client.getJson(`/api/session/${encodeURIComponent(params.sessionID)}/message`, {
      limit,
      order: cursor ? undefined : order,
      cursor: typeof cursor === "string" ? cursor : undefined,
      type,
    })
    const page = sanitizeMessagesPage(raw)
    if (!page) throw new OpenCodeHttpError(502, "استجابة رسائل OpenCode غير متوقعة.")
    return page
  })

  app.get("/api/sessions/:sessionID/messages/:messageID", async (request) => {
    const params = request.params as Record<string, unknown>
    if (!isSessionId(params.sessionID) || !isMessageId(params.messageID)) {
      throw Object.assign(new Error("معرّف غير صالح."), { statusCode: 400 })
    }
    const client = await bridge.requireClient()
    const raw = await client.getJson(
      `/api/session/${encodeURIComponent(params.sessionID)}/message/${encodeURIComponent(params.messageID)}`,
    )
    const inner = isRecord(raw) && isRecord(raw.data) ? raw.data : raw
    const message = sanitizeMessage(inner)
    if (!message) throw new OpenCodeHttpError(502, "استجابة رسالة OpenCode غير متوقعة.")
    return message
  })

  app.post("/api/resync", async () => {
    bridge.forceReconnect()
    return { ok: true }
  })

  app.get("/api/events", (request, reply) => {
    reply.hijack()
    const response = reply.raw
    response.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store",
      connection: "keep-alive",
      "x-accel-buffering": "no",
      ...securityHeaders(),
    })
    response.write("retry: 3000\n\n")
    hub.add(response)
    hub.write(response, { type: "bridge.status", data: bridge.getStatus() })
    // IncomingMessage 'close' fires when the GET request completes; the
    // ServerResponse 'close' is the one tied to the SSE connection lifetime.
    response.on("close", () => hub.remove(response))
  })

  const uiAvailable = existsSync(uiDir)
  if (uiAvailable) {
    await app.register(fastifyStatic, {
      root: uiDir,
      prefix: "/",
      index: ["index.html"],
      wildcard: false,
      cacheControl: false,
    })
  }

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api/")) {
      return reply.code(404).send(apiError("not_found", "المسار غير موجود."))
    }
    if (request.method === "GET" && uiAvailable) {
      return reply.header("cache-control", "no-store").sendFile("index.html")
    }
    return reply.code(404).send(apiError("not_found", "المسار غير موجود."))
  })

  app.setErrorHandler((rawError: unknown, request, reply) => {
    const error = rawError as Error & { statusCode?: number }
    logger.error("فشل طلب", { url: request.url, error: error.message })
    if (error instanceof DiscoveryError) {
      return reply.code(503).send(apiError("opencode.unavailable", error.message))
    }
    if (error instanceof OpenCodeHttpError) {
      return reply.code(502).send(apiError("opencode.http", error.message, { status: error.status }))
    }
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      return reply.code(504).send(apiError("opencode.timeout", "انتهت مهلة الاتصال بـOpenCode."))
    }
    if (error.statusCode === 400) {
      return reply.code(400).send(apiError("request.invalid", error.message))
    }
    return reply.code(500).send(apiError("internal", "خطأ داخلي غير متوقع."))
  })

  return app
}

export { SESSION_COOKIE }
