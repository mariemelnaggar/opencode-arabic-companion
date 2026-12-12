import { discoverTarget, type DiscoveryOptions, type OpenCodeTarget } from "./discovery.js"
import { FORWARDED_EVENT_TYPES, mapOpenCodeEvent, type BridgeStatus } from "./events.js"
import type { ClientHub } from "./hub.js"
import type { Logger } from "./logger.js"
import { OpenCodeClient } from "./opencode/client.js"

export interface BridgeOptions {
  hub: ClientHub
  logger: Logger
  discovery: DiscoveryOptions
  /** Injectable for tests; defaults to discoverTarget. */
  discover?: (options: DiscoveryOptions) => Promise<OpenCodeTarget>
  /** Injectable for tests; defaults to a real OpenCodeClient. */
  createClient?: (target: OpenCodeTarget) => OpenCodeClient
  minDelayMs?: number
  maxDelayMs?: number
}

/**
 * Keeps one read-only SSE subscription to OpenCode alive, with re-discovery and
 * exponential backoff. It never sends anything but GET requests upstream.
 */
export class Bridge {
  private readonly hub: ClientHub
  private readonly logger: Logger
  private readonly discovery: DiscoveryOptions
  private readonly discover: (options: DiscoveryOptions) => Promise<OpenCodeTarget>
  private readonly createClient: (target: OpenCodeTarget) => OpenCodeClient
  private readonly minDelayMs: number
  private readonly maxDelayMs: number

  private target: OpenCodeTarget | undefined
  private client: OpenCodeClient | undefined
  private status: BridgeStatus = { state: "disconnected", attempts: 0 }
  private controller: AbortController | undefined
  private stopped = true
  private running: Promise<void> | undefined
  private wake: (() => void) | undefined
  private forceRetry = false

  constructor(options: BridgeOptions) {
    this.hub = options.hub
    this.logger = options.logger
    this.discovery = options.discovery
    this.discover = options.discover ?? discoverTarget
    this.createClient =
      options.createClient ??
      ((target) =>
        new OpenCodeClient({ url: target.url, username: target.username, password: target.password }))
    this.minDelayMs = options.minDelayMs ?? 500
    this.maxDelayMs = options.maxDelayMs ?? 15_000
  }

  start(): void {
    if (!this.stopped) return
    this.stopped = false
    this.running = this.loop()
  }

  async stop(): Promise<void> {
    this.stopped = true
    this.controller?.abort()
    this.wake?.()
    await this.running?.catch(() => undefined)
    this.running = undefined
  }

  /** Ask the stream to reconnect now (used by the UI "retry" button). */
  forceReconnect(): void {
    this.forceRetry = true
    if (this.controller) this.controller.abort()
    else this.wake?.()
  }

  getStatus(): BridgeStatus {
    return { ...this.status }
  }

  getTarget(): OpenCodeTarget | undefined {
    return this.target
  }

  /** Client for read-only API calls, discovering the server on demand. */
  async requireClient(): Promise<OpenCodeClient> {
    if (this.client) return this.client
    const target = await this.discover(this.discovery)
    this.target = target
    this.client = this.createClient(target)
    return this.client
  }

  private setStatus(next: BridgeStatus): void {
    this.status = next
    this.hub.broadcast({ type: "bridge.status", data: { ...next } })
  }

  private async loop(): Promise<void> {
    let attempts = 0
    while (!this.stopped) {
      this.setStatus({ state: "connecting", attempts })
      const controller = new AbortController()
      this.controller = controller
      let opened = false
      try {
        const target = await this.discover(this.discovery)
        this.target = target
        if (target.versionCheck.status === "unsupported") {
          throw new Error(target.versionCheck.message ?? "إصدار OpenCode غير مدعوم.")
        }
        if (target.versionCheck.message) this.logger.warn(target.versionCheck.message)
        const client = this.createClient(target)
        this.client = client
        for await (const event of client.subscribeEvents(FORWARDED_EVENT_TYPES, controller.signal)) {
          if (this.stopped) break
          if (!opened) {
            opened = true
            attempts = 0
            this.setStatus({ state: "connected", attempts: 0, lastEventAt: Date.now() })
            // A fresh subscription may have missed events; ask clients to resync.
            this.hub.broadcast({ type: "sync.required", data: { reason: "reconnected" } })
          }
          this.status = { ...this.status, lastEventAt: Date.now() }
          const mapped = mapOpenCodeEvent(event)
          if (mapped) this.hub.broadcast(mapped)
        }
        if (!this.stopped) throw new Error("انتهى بث أحداث OpenCode دون إغلاق صريح.")
      } catch (error) {
        if (this.stopped) break
        attempts += 1
        const aborted = (error as Error).name === "AbortError"
        const message = aborted ? "أُعيد الاتصال يدويًا." : (error as Error).message
        const delay = this.forceRetry
          ? 0
          : Math.min(this.maxDelayMs, this.minDelayMs * 2 ** Math.min(attempts, 5)) + Math.floor(Math.random() * 250)
        this.forceRetry = false
        this.setStatus({
          state: "disconnected",
          attempts,
          error: message,
          nextRetryAt: delay > 0 ? Date.now() + delay : undefined,
        })
        this.logger.warn("انقطع الاتصال بـOpenCode", { attempts, error: message })
        if (delay > 0) await this.sleep(delay)
      } finally {
        this.controller = undefined
      }
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.wake = undefined
        resolve()
      }, ms)
      this.wake = () => {
        clearTimeout(timer)
        this.wake = undefined
        resolve()
      }
    })
  }
}
