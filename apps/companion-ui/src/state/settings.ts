const STORAGE_KEY = "oc-companion-settings-v1"

export type ThemeMode = "dark" | "light" | "system"

export interface DisplaySettings {
  theme: ThemeMode
  fontSize: number
  showReasoning: boolean
  showTools: boolean
  showBidiControls: boolean
  autoScroll: boolean
  showTimestamps: boolean
}

export const DEFAULT_SETTINGS: DisplaySettings = {
  theme: "light",
  fontSize: 16,
  showReasoning: true,
  showTools: true,
  showBidiControls: false,
  autoScroll: true,
  showTimestamps: true,
}

function clampFontSize(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_SETTINGS.fontSize
  return Math.min(22, Math.max(13, Math.round(value)))
}

export function normalizeSettings(raw: unknown): DisplaySettings {
  if (typeof raw !== "object" || raw === null) return { ...DEFAULT_SETTINGS }
  const record = raw as Record<string, unknown>
  const theme = record.theme === "light" || record.theme === "dark" || record.theme === "system" ? record.theme : DEFAULT_SETTINGS.theme
  const bool = (key: keyof DisplaySettings) =>
    typeof record[key] === "boolean" ? (record[key] as boolean) : (DEFAULT_SETTINGS[key] as boolean)
  return {
    theme,
    fontSize: clampFontSize(record.fontSize),
    showReasoning: bool("showReasoning"),
    showTools: bool("showTools"),
    showBidiControls: bool("showBidiControls"),
    autoScroll: bool("autoScroll"),
    showTimestamps: bool("showTimestamps"),
  }
}

export function loadSettings(storage: Storage | undefined = typeof localStorage === "undefined" ? undefined : localStorage): DisplaySettings {
  if (!storage) return { ...DEFAULT_SETTINGS }
  try {
    const raw = storage.getItem(STORAGE_KEY)
    return raw ? normalizeSettings(JSON.parse(raw)) : { ...DEFAULT_SETTINGS }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(settings: DisplaySettings, storage: Storage | undefined = typeof localStorage === "undefined" ? undefined : localStorage): void {
  if (!storage) return
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Quota or privacy mode: settings are a convenience, never required.
  }
}

/** Apply theme + font size to the document root. */
export function applyAppearance(settings: DisplaySettings, root: HTMLElement = document.documentElement): void {
  root.dataset.theme = settings.theme
  root.style.setProperty("--app-font-size", `${settings.fontSize}px`)
}
