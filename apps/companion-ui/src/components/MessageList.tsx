import { useEffect, useMemo, useRef } from "react"

import { type MessageRecord } from "../api/types.js"
import { isStreaming, mergedTextParts, type MessagesState } from "../state/messages.js"
import { MessageCard } from "./MessageCard.js"

export interface MessageListProps {
  state: MessagesState
}

/**
 * Pure reading list: no search, no buttons, no pagination controls.
 * It follows new text automatically until the reader scrolls up.
 */
export function MessageList({ state }: MessageListProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)

  const records = useMemo(
    () => state.order.map((id) => state.byId[id]).filter((message): message is MessageRecord => Boolean(message)),
    [state.order, state.byId],
  )

  const liveSignature = Object.values(state.live).reduce((total, entry) => total + entry.text.length, 0)

  useEffect(() => {
    if (!stickToBottom.current) return
    const element = scroller.current
    if (!element) return
    const frame = requestAnimationFrame(() => {
      element.scrollTop = element.scrollHeight
    })
    return () => cancelAnimationFrame(frame)
  }, [records.length, liveSignature])

  const onScroll = () => {
    const element = scroller.current
    if (!element) return
    stickToBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 120
  }

  return (
    <div className="message-list" ref={scroller} onScroll={onScroll}>
      {records.length === 0 ? (
        <p className="empty-reader">لا توجد رسائل بعد. ستظهر الرسائل الجديدة تلقائيًا.</p>
      ) : (
        records.map((message) => (
          <MessageCard
            key={String(message.id)}
            message={message}
            textParts={mergedTextParts(state, message)}
            streaming={isStreaming(state, String(message.id))}
          />
        ))
      )}
    </div>
  )
}
