import { execFile } from "node:child_process"
import { accessSync, constants, readFileSync } from "node:fs"
import { join } from "node:path"
import { promisify } from "node:util"

import open from "open"

import type { Logger } from "./logger.js"

const execFileAsync = promisify(execFile)

export interface BrowserLaunchOptions {
  env?: NodeJS.ProcessEnv
  procVersion?: string
  commandExists?: (command: string, env: NodeJS.ProcessEnv) => boolean
  run?: (command: string, args: string[]) => Promise<void>
  openImpl?: (url: string) => Promise<unknown>
}

function readProcVersion(): string {
  try {
    return readFileSync("/proc/version", "utf8")
  } catch {
    return ""
  }
}

/** WSL is detected through its environment variables or the Microsoft kernel marker. */
export function isWsl(options: Pick<BrowserLaunchOptions, "env" | "procVersion"> = {}): boolean {
  const env = options.env ?? process.env
  if (env.WSL_DISTRO_NAME || env.WSL_INTEROP) return true
  const version = options.procVersion ?? readProcVersion()
  return /microsoft|wsl/i.test(version)
}

/**
 * In WSL the browser runs on Windows, so it must use `localhost` (forwarded to
 * the WSL VM by Windows) instead of 127.0.0.1. The server still binds loopback.
 */
export function externalBrowserHost(wsl: boolean): string {
  return wsl ? "localhost" : "127.0.0.1"
}

export function commandExistsOnPath(command: string, env: NodeJS.ProcessEnv = process.env): boolean {
  if (command.includes("/")) {
    try {
      accessSync(command, constants.X_OK)
      return true
    } catch {
      return false
    }
  }
  for (const dir of (env.PATH ?? "").split(":").filter(Boolean)) {
    try {
      accessSync(join(dir, command), constants.X_OK)
      return true
    } catch {
      // keep looking
    }
  }
  return false
}

export interface LaunchCommand {
  command: string
  args: string[]
}

/** Ordered ways to open a URL on the Windows desktop from WSL. */
export function wslLaunchCommands(url: string): LaunchCommand[] {
  return [
    { command: "wslview", args: [url] },
    { command: "cmd.exe", args: ["/c", "start", "", url] },
    { command: "explorer.exe", args: [url] },
    { command: "powershell.exe", args: ["-NoProfile", "-Command", "Start-Process", url] },
  ]
}

/**
 * Open the companion URL in the user's real browser. In WSL this targets the
 * Windows desktop browser through interop; elsewhere it uses the `open` package.
 */
export async function openExternalBrowser(
  url: string,
  logger: Logger,
  options: BrowserLaunchOptions = {},
): Promise<boolean> {
  const env = options.env ?? process.env
  if (isWsl(options)) {
    const exists = options.commandExists ?? ((command: string, environment: NodeJS.ProcessEnv) => commandExistsOnPath(command, environment))
    const run =
      options.run ??
      (async (command: string, args: string[]) => {
        await execFileAsync(command, args, { timeout: 15_000 })
      })
    for (const candidate of wslLaunchCommands(url)) {
      if (!exists(candidate.command, env)) continue
      try {
        await run(candidate.command, candidate.args)
        logger.info("فُتح الرابط في متصفح Windows", { via: candidate.command })
        return true
      } catch (error) {
        logger.debug("فشل فتح المتصفح", { via: candidate.command, error: (error as Error).message })
      }
    }
    logger.warn("تعذر فتح متصفح Windows تلقائيًا؛ افتح الرابط المطبوع يدويًا في Chrome.")
    return false
  }

  try {
    await (options.openImpl ?? open)(url)
    return true
  } catch (error) {
    logger.warn("تعذر فتح المتصفح تلقائيًا؛ افتح الرابط المطبوع يدويًا.", { error: (error as Error).message })
    return false
  }
}
