import type { ServerResponse } from "node:http"

import type { CompanionEvent } from "./events.js"

export const HEARTBEAT_MS = 15_000

/** Fan-out of validated events to connected browser windows over SSE. */
export class ClientHub {
  private readonly clients = new Set<ServerResponse>()
  private heartbeat: NodeJS.Timeout | undefined

  constructor(private readonly heartbeatMs = HEARTBEAT_MS) {}

  get size(): number {
    return this.clients.size
  }

  add(response: ServerResponse): void {
    this.clients.add(response)
    this.ensureHeartbeat()
  }

  remove(response: ServerResponse): void {
    this.clients.delete(response)
    if (this.clients.size === 0) this.stopHeartbeat()
  }

  write(response: ServerResponse, event: CompanionEvent): void {
    try {
      response.write(`data: ${JSON.stringify(event)}\n\n`)
    } catch {
      this.remove(response)
      try {
        response.destroy()
      } catch {
        // already gone
      }
    }
  }

  broadcast(event: CompanionEvent): void {
    for (const client of [...this.clients]) this.write(client, event)
  }

  comment(text: string): void {
    for (const client of [...this.clients]) {
      try {
        client.write(`: ${text}\n\n`)
      } catch {
        this.remove(client)
      }
    }
  }

  closeAll(): void {
    for (const client of [...this.clients]) {
      try {
        client.end()
      } catch {
        // already gone
      }
    }
    this.clients.clear()
    this.stopHeartbeat()
  }

  private ensureHeartbeat(): void {
    if (this.heartbeat) return
    this.heartbeat = setInterval(() => this.comment("heartbeat"), this.heartbeatMs)
    this.heartbeat.unref?.()
  }

  private stopHeartbeat(): void {
    if (!this.heartbeat) return
    clearInterval(this.heartbeat)
    this.heartbeat = undefined
  }
}
