import assert from "node:assert/strict"
import { test } from "node:test"

import { DEFAULT_LAUNCH_URL, normalizeLaunchUrl } from "../lib.js"

test("the default launch URL is loopback", () => {
  const result = normalizeLaunchUrl(DEFAULT_LAUNCH_URL)
  assert.equal(result.ok, true)
  assert.equal(result.url, DEFAULT_LAUNCH_URL)
})

test("accepts the token URL printed by the companion", () => {
  const result = normalizeLaunchUrl("http://127.0.0.1:47822/open?token=abc_DEF-123")
  assert.equal(result.ok, true)
  assert.equal(result.url, "http://127.0.0.1:47822/open?token=abc_DEF-123")
})

test("accepts localhost (Windows to WSL forwarding)", () => {
  const result = normalizeLaunchUrl("http://localhost:47822/open?token=x")
  assert.equal(result.ok, true)
  assert.equal(new URL(result.url).hostname, "localhost")
})

test("accepts IPv6 loopback", () => {
  const result = normalizeLaunchUrl("http://[::1]:47822/")
  assert.equal(result.ok, true)
})

test("rejects remote hosts", () => {
  for (const value of ["http://evil.example/", "http://10.0.0.5:47822/", "https://opencode.ai/"]) {
    assert.equal(normalizeLaunchUrl(value).ok, false, value)
  }
})

test("rejects non-http protocols and garbage", () => {
  for (const value of ["javascript:alert(1)", "file:///etc/passwd", "ftp://127.0.0.1/", "", "   ", "not a url"]) {
    assert.equal(normalizeLaunchUrl(value).ok, false, value)
  }
})

test("rejects non-string input", () => {
  assert.equal(normalizeLaunchUrl(undefined).ok, false)
  assert.equal(normalizeLaunchUrl(42).ok, false)
})
