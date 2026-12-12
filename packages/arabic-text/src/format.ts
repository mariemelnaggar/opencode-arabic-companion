const LOCALE = "ar-u-nu-latn"

/** Arabic date-time with Latin digits, matching the surrounding code and paths. */
export function formatDateTime(epochMs: number, locale = LOCALE): string {
  if (!Number.isFinite(epochMs)) return ""
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(epochMs))
}

/** Arabic relative time ("قبل ٣ دقائق" with Latin digits due to the -u-nu-latn extension). */
export function formatRelativeTime(epochMs: number, now = Date.now(), locale = LOCALE): string {
  if (!Number.isFinite(epochMs)) return ""
  const deltaSeconds = Math.round((epochMs - now) / 1000)
  const absolute = Math.abs(deltaSeconds)
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" })
  if (absolute < 60) return formatter.format(deltaSeconds, "second")
  if (absolute < 3600) return formatter.format(Math.round(deltaSeconds / 60), "minute")
  if (absolute < 86_400) return formatter.format(Math.round(deltaSeconds / 3600), "hour")
  return formatter.format(Math.round(deltaSeconds / 86_400), "day")
}

/** Counts always use Latin digits so they line up with code and identifiers. */
export function formatCount(value: number, locale = LOCALE): string {
  return new Intl.NumberFormat(locale).format(value)
}

export function formatClock(epochMs: number, locale = LOCALE): string {
  return new Intl.DateTimeFormat(locale, { timeStyle: "medium" }).format(new Date(epochMs))
}
