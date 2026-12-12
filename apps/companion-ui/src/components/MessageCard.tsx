import { formatDateTime } from "@ocac/arabic-text"

import {
  messageContent,
  messageCreated,
  messageID,
  messageText,
  messageType,
  modelLabel,
  type MessageRecord,
} from "../api/types.js"
import type { MergedTextPart } from "../state/messages.js"
import type { DisplaySettings } from "../state/settings.js"
import { BidiText } from "./BidiText.js"
import { CodeBlock } from "./CodeBlock.js"
import { CopyButton } from "./CopyButton.js"
import { MarkdownView } from "./MarkdownView.js"
import { ToolCard } from "./ToolCard.js"

const ROLE_LABELS: Record<string, string> = {
  user: "المستخدم",
  assistant: "المساعد",
  system: "النظام",
  synthetic: "نظام",
  skill: "مهارة",
  shell: "الطرفية",
  compaction: "ضغط السياق",
  idle: "خامل",
  "agent-switched": "تبديل الوكيل",
  "model-switched": "تبديل النموذج",
  "location-switched": "تبديل الموقع",
}

export interface MessageCardProps {
  message: MessageRecord
  textParts: MergedTextPart[]
  streaming: boolean
  settings: DisplaySettings
}

function copyTextFor(message: MessageRecord, textParts: MergedTextPart[]): string {
  if (messageType(message) === "assistant" && textParts.length > 0) {
    return textParts.map((part) => part.text).join("\n\n")
  }
  return messageText(message)
}

export function MessageCard({ message, textParts, streaming, settings }: MessageCardProps) {
  const type = messageType(message)
  const id = messageID(message)
  const created = messageCreated(message)
  const model = modelLabel(message)
  const role = ROLE_LABELS[type] ?? type
  const copyText = copyTextFor(message, textParts)
  const showAllControls = settings.showBidiControls

  return (
    <article className={`message message-${type}`} data-message-id={id}>
      <header className="message-head">
        <span className={`role-badge role-${type}`}>{role}</span>
        {model ? (
          <span className="message-model ltr-island" dir="ltr">
            {model}
          </span>
        ) : null}
        {settings.showTimestamps && created ? <time dateTime={new Date(created).toISOString()}>{formatDateTime(created)}</time> : null}
        {streaming ? (
          <span className="streaming-indicator" role="status" aria-label="يتدفق النص الآن">
            <span className="pulse-dot" aria-hidden="true" /> يتدفق
          </span>
        ) : null}
        <span className="message-actions">
          <CopyButton text={copyText} label="نسخ الرسالة" />
        </span>
      </header>

      <div className="message-body">
        {type === "user" ? (
          <>
            <div className="plain-text" dir="auto">
              <BidiText text={messageText(message)} showAllControls={showAllControls} />
            </div>
            {Array.isArray(message.files) && message.files.length > 0 ? (
              <ul className="attachment-list">
                {message.files.map((file, index) => {
                  const label =
                    typeof file === "string"
                      ? file
                      : file && typeof file === "object" && typeof (file as Record<string, unknown>).name === "string"
                        ? String((file as Record<string, unknown>).name)
                        : JSON.stringify(file)
                  return (
                    <li key={index} className="ltr-island" dir="ltr">
                      {label}
                    </li>
                  )
                })}
              </ul>
            ) : null}
          </>
        ) : type === "assistant" ? (
          <AssistantContent message={message} textParts={textParts} settings={settings} />
        ) : type === "shell" ? (
          <ShellContent message={message} settings={settings} />
        ) : (
          <div className="notice-text" dir="auto">
            <BidiText text={messageText(message)} showAllControls={showAllControls} />
          </div>
        )}
      </div>
    </article>
  )
}

function AssistantContent({
  message,
  textParts,
  settings,
}: {
  message: MessageRecord
  textParts: MergedTextPart[]
  settings: DisplaySettings
}) {
  const parts = messageContent(message)
  let textOrdinal = 0
  return (
    <>
      {parts.map((part, index) => {
        if (part.type === "text") {
          const merged = textParts[textOrdinal]
          textOrdinal += 1
          const text = merged?.text ?? part.text ?? ""
          if (!text) return null
          return <MarkdownView key={index} source={text} showAllControls={settings.showBidiControls} />
        }
        if (part.type === "reasoning") {
          if (!settings.showReasoning) return null
          const text = part.text ?? ""
          if (!text) {
            return (
              <details key={index} className="reasoning-card">
                <summary>التفكير الظاهر</summary>
                <p className="muted">لم يُرسل النموذج نص تفكير ظاهرًا لهذه الخطوة.</p>
              </details>
            )
          }
          return (
            <details key={index} className="reasoning-card">
              <summary>التفكير الظاهر</summary>
              <MarkdownView source={text} showAllControls={settings.showBidiControls} />
            </details>
          )
        }
        if (part.type === "tool") {
          if (!settings.showTools) return null
          return <ToolCard key={index} part={part} showAllControls={settings.showBidiControls} />
        }
        return (
          <details key={index} className="unknown-part">
            <summary>
              جزء غير مدعوم: <span className="ltr-island" dir="ltr">{part.type}</span>
            </summary>
            <CodeBlock value={JSON.stringify(part, null, 2)} lang="json" />
          </details>
        )
      })}
      {textParts
        .filter((part) => part.ordinal >= textOrdinal)
        .map((part) => (
          <MarkdownView key={`live-${part.ordinal}`} source={part.text} showAllControls={settings.showBidiControls} />
        ))}
    </>
  )
}

function ShellContent({ message, settings }: { message: MessageRecord; settings: DisplaySettings }) {
  const text = messageText(message)
  if (!text) return <p className="muted">لا يوجد ناتج طرفية لهذه الرسالة.</p>
  return <CodeBlock value={text} lang="shell" title="shell" />
}
