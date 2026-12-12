export const COMPANION_VERSION = "0.1.0"

export interface VersionCheck {
  status: "supported" | "unverified" | "unsupported"
  message?: string
}

const SUPPORTED_MAJOR = 2

/**
 * The companion targets the OpenCode V2 HTTP API. It fails closed only when the
 * server is clearly a different major version; unknown shapes are reported as
 * unverified instead of guessing.
 */
export function checkOpenCodeVersion(version: string | undefined): VersionCheck {
  if (!version) {
    return { status: "unverified", message: "لم يعلن خادم OpenCode عن إصداره." }
  }
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim())
  if (!match) {
    return { status: "unverified", message: `إصدار OpenCode غير معروف: ${version}` }
  }
  const major = Number(match[1])
  if (major === SUPPORTED_MAJOR) return { status: "supported" }
  if (major < SUPPORTED_MAJOR) {
    return {
      status: "unsupported",
      message: `هذا التطبيق يدعم OpenCode V2، والخادم الحالي إصداره ${version}.`,
    }
  }
  return {
    status: "unverified",
    message: `إصدار OpenCode ${version} أحدث من الإصدار المختبر (2.x)؛ ستُجرَّب الواجهات المعروفة فقط.`,
  }
}
