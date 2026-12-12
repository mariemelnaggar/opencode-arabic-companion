import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { describe, expect, it, vi } from "vitest"

import {
  assertLoopbackUrl,
  AuthenticationError,
  DiscoveryError,
  discoverTarget,
  probeServer,
  readServiceRecord,
} from "../src/discovery.js"

async function serviceFile(content: unknown): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "oc-companion-discovery-"))
  const file = join(dir, "service.json")
  await writeFile(file, JSON.stringify(content), "utf8")
  return file
}

const INFO = { version: "2.4.1", pid: 1, hostname: "host", urls: ["http://127.0.0.1:49374"] }

function okFetch(payload: unknown = INFO) {
  return vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 }))
}

describe("assertLoopbackUrl", () => {
  it("accepts loopback hosts", () => {
    for (const url of ["http://127.0.0.1:49374", "http://localhost:49374", "http://[::1]:49374"]) {
      expect(assertLoopbackUrl(url).hostname).toMatch(/127\.0\.0\.1|localhost|::1/)
    }
  })

  it("rejects remote hosts, credentials and non-http protocols", () => {
    expect(() => assertLoopbackUrl("http://10.0.0.5:49374")).toThrow(DiscoveryError)
    expect(() => assertLoopbackUrl("http://user:pass@127.0.0.1:49374")).toThrow(DiscoveryError)
    expect(() => assertLoopbackUrl("file:///etc/passwd")).toThrow(DiscoveryError)
    expect(() => assertLoopbackUrl("not a url")).toThrow(DiscoveryError)
  })
})

describe("service record", () => {
  it("reads url/password and normalizes a bare host", async () => {
    const file = await serviceFile({ url: "127.0.0.1:49374", password: "secret", version: "2.4.1" })
    const record = await readServiceRecord(file)
    expect(record?.url).toBe("http://127.0.0.1:49374")
    expect(record?.password).toBe("secret")
  })

  it("returns undefined for missing files and invalid shapes", async () => {
    expect(await readServiceRecord("/nonexistent/service.json")).toBeUndefined()
    const noPassword = await serviceFile({ url: "http://127.0.0.1:1" })
    expect(await readServiceRecord(noPassword)).toBeUndefined()
  })

  it("rejects invalid JSON", async () => {
    const dir = await mkdtemp(join(tmpdir(), "oc-companion-discovery-"))
    const file = join(dir, "service.json")
    await writeFile(file, "{not json", "utf8")
    await expect(readServiceRecord(file)).rejects.toThrow(DiscoveryError)
  })
})

describe("probeServer", () => {
  it("returns parsed server info", async () => {
    const info = await probeServer("http://127.0.0.1:1", { username: "opencode", password: "x" }, { fetchImpl: okFetch() })
    expect(info.version).toBe("2.4.1")
  })

  it("maps 401 to an authentication error", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 401 }))
    await expect(
      probeServer("http://127.0.0.1:1", { username: "opencode", password: "bad" }, { fetchImpl }),
    ).rejects.toBeInstanceOf(AuthenticationError)
  })

  it("rejects a response without a version", async () => {
    await expect(
      probeServer("http://127.0.0.1:1", undefined, { fetchImpl: okFetch({ nope: true }) }),
    ).rejects.toThrow(DiscoveryError)
  })
})

describe("discoverTarget", () => {
  it("discovers from the official service file", async () => {
    const file = await serviceFile({ url: "http://127.0.0.1:49374", password: "secret", version: "2.4.1" })
    const target = await discoverTarget({
      env: { OPENCODE_SERVICE_FILE: file },
      fetchImpl: okFetch(),
    })
    expect(target.url).toBe("http://127.0.0.1:49374")
    expect(target.info.version).toBe("2.4.1")
    expect(target.versionCheck.status).toBe("supported")
    expect(target.source).toBe("discovery")
  })

  it("fails with an actionable message when nothing is running", async () => {
    await expect(
      discoverTarget({ env: { OPENCODE_SERVICE_FILE: "/nonexistent/service.json" }, fetchImpl: okFetch() }),
    ).rejects.toThrow(/لم يُعثر على خادم OpenCode/)
  })

  it("requires a password for an explicit server", async () => {
    await expect(
      discoverTarget({ serverUrl: "http://127.0.0.1:49374", env: {}, fetchImpl: okFetch() }),
    ).rejects.toThrow(/كلمة المرور/)
  })
})
