import { describe, expect, it, vi } from "vitest"

import {
  commandExistsOnPath,
  externalBrowserHost,
  isWsl,
  openExternalBrowser,
  windowsChromeCandidates,
  wslLaunchCommands,
} from "../src/browser.js"
import type { Logger } from "../src/logger.js"

const noopLogger: Logger = { debug() {}, info() {}, warn() {}, error() {} }
const URL = "http://localhost:47822/open?token=test-token"

describe("WSL detection", () => {
  it("detects WSL from environment variables", () => {
    expect(isWsl({ env: { WSL_DISTRO_NAME: "Ubuntu" }, procVersion: "" })).toBe(true)
    expect(isWsl({ env: { WSL_INTEROP: "/run/WSL/1_interop" }, procVersion: "" })).toBe(true)
  })

  it("detects WSL from the kernel version string", () => {
    expect(isWsl({ env: {}, procVersion: "Linux version 5.15.0 (Microsoft@...)" })).toBe(true)
    expect(isWsl({ env: {}, procVersion: "Linux version 6.8.0-44-generic" })).toBe(false)
  })

  it("uses localhost for the Windows browser and 127.0.0.1 elsewhere", () => {
    expect(externalBrowserHost(true)).toBe("localhost")
    expect(externalBrowserHost(false)).toBe("127.0.0.1")
  })
})

describe("launch commands", () => {
  it("prefers a real Windows Chrome installation, then wslview and cmd.exe", () => {
    const commands = wslLaunchCommands(URL, ["/mnt/c/Program Files/Google/Chrome/Application/chrome.exe"])
    expect(commands[0]).toEqual({
      command: "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe",
      args: [URL],
    })
    expect(commands[1]).toEqual({ command: "wslview", args: [URL] })
    expect(commands[2]).toEqual({ command: "cmd.exe", args: ["/c", "start", "", URL] })
    expect(commands.map((entry) => entry.command)).toContain("explorer.exe")
    expect(commands.map((entry) => entry.command)).toContain("powershell.exe")
  })

  it("lists standard Chrome locations", () => {
    const candidates = windowsChromeCandidates({ ProgramFiles: "/mnt/c/Program Files" })
    expect(candidates[0]).toBe("/mnt/c/Program Files/Google/Chrome/Application/chrome.exe")
    expect(candidates).toHaveLength(2)
  })

  it("finds executables on PATH", () => {
    expect(commandExistsOnPath("sh", { PATH: "/bin" })).toBe(true)
    expect(commandExistsOnPath("definitely-not-a-command", { PATH: "/bin" })).toBe(false)
  })
})

describe("openExternalBrowser", () => {
  it("launches Windows Chrome first when it is installed", async () => {
    const run = vi.fn(async () => {})
    const chrome = "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe"
    const opened = await openExternalBrowser(URL, noopLogger, {
      env: { WSL_DISTRO_NAME: "Ubuntu" },
      commandExists: (command) => command === chrome,
      run,
    })
    expect(opened).toBe(true)
    expect(run).toHaveBeenCalledWith(chrome, [URL])
  })

  it("falls back to the Windows default browser when Chrome fails", async () => {
    const run = vi
      .fn<(command: string, args: string[]) => Promise<void>>()
      .mockRejectedValueOnce(new Error("chrome missing"))
      .mockResolvedValueOnce(undefined)
    const chrome = "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe"
    const opened = await openExternalBrowser(URL, noopLogger, {
      env: { WSL_DISTRO_NAME: "Ubuntu" },
      commandExists: (command) => command === chrome || command === "cmd.exe",
      run,
    })
    expect(opened).toBe(true)
    expect(run).toHaveBeenNthCalledWith(1, chrome, [URL])
    expect(run).toHaveBeenNthCalledWith(2, "cmd.exe", ["/c", "start", "", URL])
  })

  it("launches the first available Windows browser command in WSL", async () => {
    const run = vi.fn(async () => {})
    const opened = await openExternalBrowser(URL, noopLogger, {
      env: { WSL_DISTRO_NAME: "Ubuntu" },
      commandExists: (command) => command === "cmd.exe",
      run,
    })
    expect(opened).toBe(true)
    expect(run).toHaveBeenCalledWith("cmd.exe", ["/c", "start", "", URL])
  })

  it("falls back to the next available command", async () => {
    const run = vi
      .fn<(command: string, args: string[]) => Promise<void>>()
      .mockRejectedValueOnce(new Error("no interop"))
      .mockResolvedValueOnce(undefined)
    const opened = await openExternalBrowser(URL, noopLogger, {
      env: { WSL_DISTRO_NAME: "Ubuntu" },
      commandExists: (command) => command === "wslview" || command === "explorer.exe",
      run,
    })
    expect(opened).toBe(true)
    expect(run).toHaveBeenNthCalledWith(1, "wslview", [URL])
    expect(run).toHaveBeenNthCalledWith(2, "explorer.exe", [URL])
  })

  it("reports failure when no Windows launcher exists", async () => {
    const opened = await openExternalBrowser(URL, noopLogger, {
      env: { WSL_DISTRO_NAME: "Ubuntu" },
      commandExists: () => false,
    })
    expect(opened).toBe(false)
  })

  it("uses the open package outside WSL", async () => {
    const openImpl = vi.fn(async () => ({}))
    const opened = await openExternalBrowser(URL, noopLogger, {
      env: {},
      procVersion: "Linux version 6.8.0-generic",
      openImpl,
    })
    expect(opened).toBe(true)
    expect(openImpl).toHaveBeenCalledWith(URL)
  })

  it("returns false when the opener throws outside WSL", async () => {
    const opened = await openExternalBrowser(URL, noopLogger, {
      env: {},
      procVersion: "Linux version 6.8.0-generic",
      openImpl: async () => {
        throw new Error("no display")
      },
    })
    expect(opened).toBe(false)
  })
})
