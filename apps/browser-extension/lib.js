export const DEFAULT_LAUNCH_URL = "http://127.0.0.1:47822/"

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"])

/**
 * Validate and normalize the launch URL printed by the companion CLI.
 * Only local http(s) URLs are accepted; the extension never talks to a remote host.
 */
export function normalizeLaunchUrl(raw) {
  const value = typeof raw === "string" ? raw.trim() : ""
  if (!value) return { ok: false, error: "أدخل رابط التشغيل الذي يطبعه الخادم." }
  let url
  try {
    url = new URL(value)
  } catch {
    return { ok: false, error: "الرابط غير صالح." }
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, error: "يُسمح بروابط http أو https فقط." }
  }
  const host = url.hostname.replace(/^\[|\]$/g, "")
  if (!LOOPBACK_HOSTS.has(host)) {
    return { ok: false, error: "الرابط يجب أن يكون محليًا: 127.0.0.1 أو localhost." }
  }
  return { ok: true, url: url.toString() }
}
