import type { WireSession } from "../api/types.js"

/** A session is active when it has a busy timestamp newer than its idle timestamp. */
export function isActiveSession(session: WireSession): boolean {
  if (!session.busy) return false
  return !session.idle || session.busy > session.idle
}

function newest(sessions: WireSession[]): WireSession | undefined {
  return [...sessions].sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0))[0]
}

/**
 * Heuristic for "the session the user is actually looking at":
 * active session in the companion's project first, then any active session,
 * then the newest session in the project, then the newest session overall.
 */
export function pickCurrentSession(sessions: WireSession[], directory?: string): WireSession | undefined {
  if (sessions.length === 0) return undefined
  const inProject = directory ? sessions.filter((session) => session.directory === directory) : []
  const activeInProject = inProject.filter(isActiveSession)
  if (activeInProject.length > 0) return newest(activeInProject)
  const active = sessions.filter(isActiveSession)
  if (active.length > 0) return newest(active)
  if (inProject.length > 0) return newest(inProject)
  return newest(sessions)
}
