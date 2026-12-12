import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { MarkdownView } from "../src/components/MarkdownView.js"

function renderSource(source: string) {
  return render(<MarkdownView source={source} showAllControls />)
}

describe("MarkdownView", () => {
  it("renders Arabic exactly as received", () => {
    const source = "مرحبا بالعالم، هذه رسالة عربية مع OpenCode ورقم 42."
    const { container } = renderSource(source)
    expect(container.textContent).toBe(source)
  })

  it("keeps code blocks LTR with exact content", () => {
    const code = "const name = \"مرحبا\"\nif (x) { y() }"
    const { container } = renderSource("```ts\n" + code + "\n```")
    const pre = container.querySelector("pre")
    expect(pre).not.toBeNull()
    expect(pre?.getAttribute("dir")).toBe("ltr")
    expect(pre?.textContent).toBe(code)
  })

  it("keeps inline code in an LTR island", () => {
    const { container } = renderSource("افتح `src/ملف.ts` الآن")
    const code = container.querySelector("code.inline-code")
    expect(code?.getAttribute("dir")).toBe("ltr")
    expect(code?.textContent).toBe("src/ملف.ts")
  })

  it("shows dangerous bidi controls as visible chips", () => {
    const { container } = renderSource("ملف \u202Etxt.exe\u202C هنا")
    expect(screen.getByText("U+202E")).toBeInTheDocument()
    expect(screen.getByText("U+202C")).toBeInTheDocument()
    expect(container.textContent).toContain("ملف ")
    expect(container.textContent).toContain("txt.exe")
  })

  it("never renders raw HTML as markup", () => {
    const { container } = renderSource("<script>alert(1)</script> و **نص**")
    expect(container.querySelector("script")).toBeNull()
    expect(container.textContent).toContain("<script>alert(1)</script>")
    expect(container.querySelector("strong")?.textContent).toBe("نص")
  })

  it("renders links as non-interactive text with their URL", () => {
    const { container } = renderSource("[OpenCode](https://opencode.ai)")
    expect(container.querySelector("a")).toBeNull()
    expect(container.textContent).toContain("OpenCode")
    expect(container.textContent).toContain("https://opencode.ai/")
  })

  it("renders unsafe links as plain label text only", () => {
    const { container } = renderSource("[اضغط](javascript:alert(1))")
    expect(container.querySelector("a")).toBeNull()
    expect(container.textContent).toBe("اضغط")
  })

  it("renders lists and tables", () => {
    const { container } = renderSource("- أول\n- ثاني\n\n| مفتاح | قيمة |\n|---|---|\n| a | 1 |")
    expect(container.querySelectorAll("li")).toHaveLength(2)
    expect(container.querySelector("table")).not.toBeNull()
  })

  it("renders blockquotes and headings", () => {
    const { container } = renderSource("# عنوان\n\n> اقتباس")
    expect(container.querySelector("h1")?.textContent).toBe("عنوان")
    expect(container.querySelector("blockquote")?.textContent).toBe("اقتباس")
  })
})
