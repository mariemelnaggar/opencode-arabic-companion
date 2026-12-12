import { useEffect, useMemo, useRef } from "react"
import { foldArabic } from "@ocac/bidi"

import { messageText, type MessageRecord } from "../api/types.js"
import { isStreaming, mergedTextParts, type MessagesState } from "../state/messages.js"
import type { DisplaySettings } from "../state/settings.js"
import { MessageCard } from "./MessageCard.js"

export interface MessageListProps {
  state: MessagesState
  settings: DisplaySettings
  search: string
  onLoadOlder(): void
  loadingOlder: boolean
}

export function MessageList({ state, settings, search, onLoadOlder, loadingOlder }: MessageListProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)

  const records = useMemo(
    () => state.order.map((id) => state.byId[id]).filter((message): message is MessageRecord => Boolean(message)),
    [state.order, state.byId],
  )

  const filtered = useMemo(() => {
    const needle = foldArabic(search.trim())
    if (!needle) return records
    return records.filter((message) => foldArabic(`${messageText(message)}\n${JSON.stringify(message)}`).includes(needle))
  }, [records, search])

  const liveSignature = Object.values(state.live).reduce((total, entry) => total + entry.text.length, 0)

  useEffect(() => {
    if (!settings.autoScroll || search.trim()) return
    if (!stickToBottom.current) return
    const element = scroller.current
    if (!element) return
    const frame = requestAnimationFrame(() => {
      element.scrollTop = element.scrollHeight
    })
    return () => cancelAnimationFrame(frame)
  }, [filtered.length, liveSignature, settings.autoScroll, search])

  const onScroll = () => {
    const element = scroller.current
    if (!element) return
    stickToBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 120
  }

  if (!state.sessionID) {
    return (
      <div className="reader-empty">
        <p className="empty-title">اختر جلسة من القائمة</p>
        <p className="muted">ستظهر هنا رسائل الجلسة والتدفق المباشر والأدوات والنتائج.</p>
      </div>
    )
  }

  return (
    <div className="message-list" ref={scroller} onScroll={onScroll}>
      {state.hasOlder ? (
        <div className="load-older">
          <button type="button" className="button" onClick={onLoadOlder} disabled={loadingOlder}>
            {loadingOlder ? "جارٍ تحميل الرسائل الأقدم…" : "تحميل رسائل أقدم"}
          </button>
        </div>
      ) : null}
      {filtered.length === 0 ? (
        <div className="reader-empty">
          <p className="empty-title">{search.trim() ? "لا نتائج في الرسائل المحمّلة" : "لا توجد رسائل بعد"}</p>
          <p className="muted">
            {search.trim()
              ? "جرّب كلمة أخرى، أو حمّل رسائل أقدم للبحث فيها."
              : "ستظهر الرسائل الجديدة تلقائيًا عند وصولها."}
          </p>
        </div>
      ) : (
        filtered.map((message) => (
          <MessageCard
            key={String(message.id)}
            message={message}
            textParts={mergedTextParts(state, message)}
            streaming={isStreaming(state, String(message.id))}
            settings={settings}
          />
        ))
      )}
    </div>
  )
}
