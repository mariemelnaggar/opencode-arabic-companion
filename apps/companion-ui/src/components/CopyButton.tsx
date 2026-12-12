import { useEffect, useRef, useState } from "react"

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const area = document.createElement("textarea")
    area.value = text
    area.setAttribute("readonly", "")
    area.style.position = "fixed"
    area.style.opacity = "0"
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand("copy")
    area.remove()
    return ok
  } catch {
    return false
  }
}

export interface CopyButtonProps {
  text: string
  label?: string
  className?: string
}

export function CopyButton({ text, label = "نسخ", className }: CopyButtonProps) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle")
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const onClick = async () => {
    const ok = await copyText(text)
    setState(ok ? "copied" : "failed")
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setState("idle"), 1600)
  }
  return (
    <button
      type="button"
      className={`copy-button${className ? ` ${className}` : ""}`}
      onClick={() => void onClick()}
      aria-label={label}
      title={label}
    >
      {state === "copied" ? "✓ تم النسخ" : state === "failed" ? "تعذر النسخ" : label}
    </button>
  )
}
