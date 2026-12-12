import type { DisplaySettings, ThemeMode } from "../state/settings.js"

export interface SettingsPanelProps {
  open: boolean
  settings: DisplaySettings
  onChange(next: DisplaySettings): void
  onClose(): void
}

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string
  description?: string
  checked: boolean
  onChange(value: boolean): void
}) {
  return (
    <label className="setting-row">
      <span className="setting-text">
        <span className="setting-label">{label}</span>
        {description ? <span className="setting-description">{description}</span> : null}
      </span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </label>
  )
}

export function SettingsPanel({ open, settings, onChange, onClose }: SettingsPanelProps) {
  if (!open) return null
  const update = (patch: Partial<DisplaySettings>) => onChange({ ...settings, ...patch })
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="settings-panel"
        role="dialog"
        aria-modal="true"
        aria-label="إعدادات العرض"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="settings-head">
          <h2>إعدادات العرض</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="إغلاق الإعدادات">
            ×
          </button>
        </header>
        <div className="settings-body">
          <label className="setting-row">
            <span className="setting-text">
              <span className="setting-label">السمة</span>
            </span>
            <select value={settings.theme} onChange={(event) => update({ theme: event.target.value as ThemeMode })}>
              <option value="dark">داكنة</option>
              <option value="light">فاتحة</option>
              <option value="system">حسب النظام</option>
            </select>
          </label>
          <label className="setting-row">
            <span className="setting-text">
              <span className="setting-label">حجم الخط</span>
              <span className="setting-description">{settings.fontSize}px</span>
            </span>
            <input
              type="range"
              min={13}
              max={22}
              step={1}
              value={settings.fontSize}
              onChange={(event) => update({ fontSize: Number(event.target.value) })}
            />
          </label>
          <Toggle
            label="إظهار التفكير الظاهر"
            description="النص الذي يرسله النموذج فقط؛ لا يُعرض التفكير المخفي أو المشفّر."
            checked={settings.showReasoning}
            onChange={(value) => update({ showReasoning: value })}
          />
          <Toggle
            label="إظهار استدعاءات الأدوات"
            description="المدخلات والمخرجات وحالة التنفيذ."
            checked={settings.showTools}
            onChange={(value) => update({ showTools: value })}
          />
          <Toggle
            label="إظهار محارف التحكم بالاتجاه"
            description="تُعرض دائمًا المحارف الخطرة مثل RLO/LRO مهما كان هذا الخيار."
            checked={settings.showBidiControls}
            onChange={(value) => update({ showBidiControls: value })}
          />
          <Toggle
            label="التمرير التلقائي"
            description="اتباع أحدث الرسائل أثناء التدفق."
            checked={settings.autoScroll}
            onChange={(value) => update({ autoScroll: value })}
          />
          <Toggle
            label="إظهار أوقات الرسائل"
            checked={settings.showTimestamps}
            onChange={(value) => update({ showTimestamps: value })}
          />
        </div>
        <footer className="settings-foot">تُحفظ هذه الإعدادات في متصفحك فقط، ولا تُرسل المحادثات إلى أي جهة.</footer>
      </aside>
    </div>
  )
}
