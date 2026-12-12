import { randomBytes, timingSafeEqual } from "node:crypto"

export const SESSION_COOKIE = "oc_companion_session"

const LOOPBACK_HOSTNAMES = new Set(["127.0.0.1", "::1", "localhost"])

/** 256-bit per-run session token. */
export function createSessionToken(): string {
  return randomBytes(32).toString("base64url")
}

export function constantTimeEqual(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left, "utf8")
  const rightBytes = Buffer.from(right, "utf8")
  if (leftBytes.length !== rightBytes.length) {
    // Compare a fixed-size buffer anyway to avoid early-exit timing differences.
    const padded = Buffer.alloc(rightBytes.length)
    leftBytes.copy(padded, 0, 0, Math.min(leftBytes.length, rightBytes.length))
    timingSafeEqual(padded, rightBytes)
    return false
  }
  return timingSafeEqual(leftBytes, rightBytes)
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const output: Record<string, string> = {}
  if (!header) return output
  for (const part of header.split(";")) {
    const index = part.indexOf("=")
    if (index < 0) continue
    const key = part.slice(0, index).trim()
    const value = part.slice(index + 1).trim()
    if (!key) continue
    try {
      output[key] = decodeURIComponent(value)
    } catch {
      output[key] = value
    }
  }
  return output
}

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/`
}

export function isAuthorized(cookieHeader: string | undefined, token: string): boolean {
  const candidate = parseCookies(cookieHeader)[SESSION_COOKIE]
  if (!candidate) return false
  return constantTimeEqual(candidate, token)
}

export function isQueryTokenAuthorized(candidate: unknown, expected: string): boolean {
  return typeof candidate === "string" && constantTimeEqual(candidate, expected)
}

function normalizeHostname(hostname: string): string {
  const value = hostname.toLowerCase()
  return value.startsWith("[") && value.endsWith("]") ? value.slice(1, -1) : value
}

/**
 * Strict Host validation blocks DNS-rebinding attacks. Only loopback host names
 * are accepted and the port must match the port we are actually listening on.
 */
export function isValidHostHeader(hostHeader: string | undefined, port: number): boolean {
  if (!hostHeader) return false
  if (hostHeader.includes("@") || hostHeader.includes("/") || hostHeader.includes(" ")) return false
  let parsed: URL
  try {
    parsed = new URL(`http://${hostHeader}`)
  } catch {
    return false
  }
  if (!LOOPBACK_HOSTNAMES.has(normalizeHostname(parsed.hostname))) return false
  const parsedPort = parsed.port ? Number(parsed.port) : 80
  return parsedPort === port
}

export function isValidOriginHeader(origin: string | undefined, hostHeader: string | undefined): boolean {
  // A missing Origin is normal for same-origin GET, address-bar navigation and curl.
  if (origin === undefined) return true
  if (origin === "null") return false
  let parsed: URL
  try {
    parsed = new URL(origin)
  } catch {
    return false
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false
  if (!LOOPBACK_HOSTNAMES.has(normalizeHostname(parsed.hostname))) return false
  if (!hostHeader) return false
  return parsed.host.toLowerCase() === hostHeader.toLowerCase()
}

export function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) return true
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1"
}
