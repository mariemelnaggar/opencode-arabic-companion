import { useMemo } from "react"
import { partitionBidiControls } from "@ocac/arabic-text"

export interface BidiTextProps {
  text: string
  /** When true, isolate/embedding controls are shown as chips too. Dangerous overrides are always shown. */
  showAllControls?: boolean
}

/**
 * Renders the original logical text. Dangerous bidi controls become visible
 * chips so a Trojan-Source style override cannot silently reorder what the user
 * reads; the original string is untouched for copy/export.
 */
export function BidiText({ text, showAllControls = false }: BidiTextProps) {
  const segments = useMemo(() => partitionBidiControls(text), [text])
  return (
    <>
      {segments.map((segment, index) => {
        if (segment.kind === "text") return <span key={index}>{segment.value}</span>
        const visible = segment.dangerous === true || showAllControls
        if (!visible) return <span key={index}>{segment.value}</span>
        return (
          <span
            key={index}
            className={`bidi-chip${segment.dangerous ? " bidi-chip-dangerous" : ""}`}
            dir="ltr"
            title={`${segment.name ?? "BIDI CONTROL"} (${segment.code ?? ""})`}
            aria-label={`محرف تحكم اتجاه مخفي: ${segment.name ?? "BIDI CONTROL"} ${segment.code ?? ""}`}
          >
            {segment.code ?? "BIDI"}
          </span>
        )
      })}
    </>
  )
}
