/** HTTP Basic credentials for the local OpenCode server. Never sent to the browser. */
export function basicAuthHeader(username: string, password: string): string {
  return `Basic ${Buffer.from(`${username}:${password}`, "utf8").toString("base64")}`
}
