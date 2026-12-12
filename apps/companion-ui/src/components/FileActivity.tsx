import { formatClock } from "@ocac/arabic-text"

import type { FileChange } from "../api/types.js"

const ACTION_LABELS: Record<FileChange["action"], string> = {
  add: "أُضيف",
  change: "تغيّر",
  unlink: "حُذف",
}

/**
 * Read-only feed of filesystem change notifications. OpenCode does not
 * attribute these events to a session or tool, so they are shown globally.
 */
export function FileActivity({ items }: { items: FileChange[] }) {
  if (items.length === 0) return null
  return (
    <section className="file-activity" aria-label="نشاط الملفات">
      <h3>نشاط الملفات</h3>
      <ul>
        {items.map((item, index) => (
          <li key={`${item.file}-${item.at}-${index}`}>
            <span className={`file-action file-${item.action}`}>{ACTION_LABELS[item.action]}</span>
            <span className="file-path ltr-island" dir="ltr" title={item.file}>
              {item.file}
            </span>
            <time className="file-time">{formatClock(item.at)}</time>
          </li>
        ))}
      </ul>
    </section>
  )
}
