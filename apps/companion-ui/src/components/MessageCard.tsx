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
import { BidiText } from "./BidiText.js"
import { CodeBlock } from "./CodeBlock.js"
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
}

export function MessageCard({ message, textParts, streaming }: MessageCardProps) {
  const type = messageType(message)
  const id = messageID(message)
  const created = messageCreated(message)
  const model = modelLabel(message)
  const role = ROLE_LABELS[type] ?? type

  return (
    <article className={`message message-${type}`} data-message-id={id}>
      <header className="message-head">
        <span className={`role-badge role-${type}`}>{role}</span>
        {model ? (
          <span className="message-model ltr-island" dir="ltr">
            {model}
          </span>
        ) : null}
        {created ? (
          <time className="message-time" dateTime={new Date(created).toISOString()}>
            {formatDateTime(created)}
          </time>
        ) : null}
        {streaming ? (
          <span className="streaming-indicator" role="status" aria-label="يتدفق النص الآن">
            <span className="pulse-dot" aria-hidden="true" /> يتدفق
          </span>
        ) : null}
      </header>

      <div className="message-body">
        {type === "user" ? (
          <div className="plain-text" dir="auto">
            <BidiText text={messageText(message)} />
          </div>
        ) : type === "assistant" ? (
          <AssistantContent message={message} textParts={textParts} />
        ) : type === "shell" ? (
          <ShellContent message={message} />
        ) : (
          <div className="notice-text" dir="auto">
            <BidiText text={messageText(message)} />
          </div>
        )}
      </div>
    </article>
  )
}

function AssistantContent({ message, textParts }: { message: MessageRecord; textParts: MergedTextPart[] }) {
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
          return <MarkdownView key={index} source={text} showAllControls={false} />
        }
        if (part.type === "reasoning") {
          const text = part.text ?? ""
          return (
            <section key={index} className="reasoning-block">
              <h4 className="block-label">التفكير الظاهر</h4>
              {text ? (
                <MarkdownView source={text} showAllControls={false} />
              ) : (
                <p className="muted">لم يُرسل النموذج نص تفكير ظاهرًا لهذه الخطوة.</p>
              )}
            </section>
          )
        }
        if (part.type === "tool") {
          return <ToolCard key={index} part={part} showAllControls={false} />
        }
        return (
          <section key={index} className="unknown-part">
            <h4 className="block-label">
              جزء غير مدعوم: <span className="ltr-island" dir="ltr">{part.type}</span>
            </h4>
            <CodeBlock value={JSON.stringify(part, null, 2)} lang="json" />
          </section>
        )
      })}
      {textParts
        .filter((part) => part.ordinal >= textOrdinal)
        .map((part) => (
          <MarkdownView key={`live-${part.ordinal}`} source={part.text} showAllControls={false} />
        ))}
    </>
  )
}

function ShellContent({ message }: { message: MessageRecord }) {
  const text = messageText(message)
  if (!text) return <p className="muted">لا يوجد ناتج طرفية لهذه الرسالة.</p>
  return <CodeBlock value={text} lang="shell" title="shell" />
}
