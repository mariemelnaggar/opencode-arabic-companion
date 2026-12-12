import type { ContentPart } from "../api/types.js"

import { BidiText } from "./BidiText.js"

const STATUS_LABELS: Record<string, string> = {
  running: "قيد التنفيذ",
  streaming: "يتدفق",
  completed: "اكتمل",
  error: "فشل",
  pending: "بالانتظار",
}

function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status
}

function contentToText(content: unknown): string {
  if (typeof content === "string") return content
  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item === "string") return item
        if (item && typeof item === "object") {
          const record = item as Record<string, unknown>
          if (typeof record.text === "string") return record.text
          if (typeof record.output === "string") return record.output
        }
        return ""
      })
      .filter(Boolean)
      .join("\n")
  }
  if (content === undefined) return ""
  try {
    return JSON.stringify(content, null, 2)
  } catch {
    return String(content)
  }
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2) ?? ""
  } catch {
    return String(value)
  }
}

export interface ToolCardProps {
  part: ContentPart
  showAllControls: boolean
}

/**
 * Tool call and result as plain read-only information.
 * No expand/collapse, no controls, no copy button.
 */
export function ToolCard({ part, showAllControls }: ToolCardProps) {
  const state = part.state ?? {}
  const status = state.status ?? "unknown"
  const inputText = contentToText(state.input)
  const outputText = contentToText(state.output)
  const errorText = state.error === undefined ? "" : contentToText(state.error)
  const metadataText = state.metadata && Object.keys(state.metadata).length > 0 ? safeJson(state.metadata) : ""

  return (
    <section className="tool-card">
      <header className="tool-head">
        <span className="tool-name ltr-island" dir="ltr">
          {part.name ?? "tool"}
        </span>
        <span className={`tool-status tool-${status}`}>{statusLabel(status)}</span>
        {part.id ? (
          <span className="tool-id ltr-island" dir="ltr">
            {part.id}
          </span>
        ) : null}
      </header>
      <div className="tool-body">
        {inputText ? (
          <div className="tool-section">
            <div className="tool-label">المدخلات</div>
            <pre dir="ltr" className="ltr-island code-pre">
              <code>
                <BidiText text={inputText} showAllControls={showAllControls} />
              </code>
            </pre>
          </div>
        ) : null}
        {outputText ? (
          <div className="tool-section">
            <div className="tool-label">المخرجات</div>
            <pre dir="ltr" className="ltr-island code-pre">
              <code>
                <BidiText text={outputText} showAllControls={showAllControls} />
              </code>
            </pre>
          </div>
        ) : null}
        {errorText ? (
          <div className="tool-section tool-error">
            <div className="tool-label">الخطأ</div>
            <pre dir="ltr" className="ltr-island code-pre">
              <code>
                <BidiText text={errorText} showAllControls={showAllControls} />
              </code>
            </pre>
          </div>
        ) : null}
        {metadataText ? (
          <div className="tool-section tool-meta">
            <div className="tool-label">بيانات إضافية</div>
            <pre dir="ltr" className="ltr-island code-pre">
              <code>
                <BidiText text={metadataText} showAllControls={showAllControls} />
              </code>
            </pre>
          </div>
        ) : null}
      </div>
    </section>
  )
}
