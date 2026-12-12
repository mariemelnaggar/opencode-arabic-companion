import { describe, expect, it } from "vitest"

import {
  constantTimeEqual,
  createSessionToken,
  isAuthorized,
  isValidHostHeader,
  isValidOriginHeader,
  parseCookies,
  sessionCookie,
} from "../src/server/auth.js"

describe("session token", () => {
  it("is 256 bits of randomness, encoded", () => {
    const first = createSessionToken()
    const second = createSessionToken()
    expect(first).not.toBe(second)
    expect(first.length).toBeGreaterThanOrEqual(43)
  })

  it("compares in constant time semantically", () => {
    expect(constantTimeEqual("abc", "abc")).toBe(true)
    expect(constantTimeEqual("abc", "abd")).toBe(false)
    expect(constantTimeEqual("abc", "abcd")).toBe(false)
  })
})

describe("cookies", () => {
  it("sets HttpOnly SameSite=Strict", () => {
    const cookie = sessionCookie("tok en")
    expect(cookie).toContain("HttpOnly")
    expect(cookie).toContain("SameSite=Strict")
    expect(cookie).toContain("Path=/")
  })

  it("parses and authorizes the session cookie", () => {
    const token = createSessionToken()
    const header = `other=1; ${sessionCookie(token).split(";")[0]}`
    expect(parseCookies(header).oc_companion_session).toBe(token)
    expect(isAuthorized(header, token)).toBe(true)
    expect(isAuthorized(header, createSessionToken())).toBe(false)
    expect(isAuthorized(undefined, token)).toBe(false)
  })
})

describe("host and origin validation", () => {
  it("accepts only loopback hosts with the exact port", () => {
    expect(isValidHostHeader("127.0.0.1:47822", 47822)).toBe(true)
    expect(isValidHostHeader("[::1]:47822", 47822)).toBe(true)
    // The printed URL always uses 127.0.0.1; localhost is intentionally not accepted.
    expect(isValidHostHeader("localhost:47822", 47822)).toBe(false)
    expect(isValidHostHeader("127.0.0.1:1", 47822)).toBe(false)
    expect(isValidHostHeader("evil.example:47822", 47822)).toBe(false)
    expect(isValidHostHeader("127.0.0.1:47822@evil.example", 47822)).toBe(false)
    expect(isValidHostHeader(undefined, 47822)).toBe(false)
  })

  it("rejects cross-origin requests but allows missing Origin", () => {
    expect(isValidOriginHeader(undefined, "127.0.0.1:47822")).toBe(true)
    expect(isValidOriginHeader("http://127.0.0.1:47822", "127.0.0.1:47822")).toBe(true)
    expect(isValidOriginHeader("http://evil.example", "127.0.0.1:47822")).toBe(false)
    expect(isValidOriginHeader("http://127.0.0.1:1", "127.0.0.1:47822")).toBe(false)
    expect(isValidOriginHeader("null", "127.0.0.1:47822")).toBe(false)
  })
})
