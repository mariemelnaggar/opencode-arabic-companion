import { describe, expect, it } from "vitest"
import { inlinePlainText, parseMarkdown, safeHref, type Block, type Inline } from "../src/markdown.js"

function firstParagraph(blocks: Block[]): Inline[] {
  const block = blocks[0]
  if (!block || block.type !== "paragraph") throw new Error("expected a paragraph")
  return block.children
}

describe("safeHref", () => {
  it("accepts http(s) only", () => {
    expect(safeHref("https://opencode.ai/docs")).toBe("https://opencode.ai/docs")
    expect(safeHref("http://127.0.0.1:49374")).toBe("http://127.0.0.1:49374/")
    expect(safeHref("javascript:alert(1)")).toBeNull()
    expect(safeHref("data:text/html,<script>alert(1)</script>")).toBeNull()
    expect(safeHref("file:///etc/passwd")).toBeNull()
    expect(safeHref("not a url")).toBeNull()
  })
})

describe("parseMarkdown", () => {
  it("preserves Arabic text exactly", () => {
    const source = "مرحبا بالعالم، هذه رسالة عربية."
    const children = firstParagraph(parseMarkdown(source))
    expect(inlinePlainText(children)).toBe(source)
  })

  it("parses headings, paragraphs and hr", () => {
    const blocks = parseMarkdown("# عنوان\n\nفقرة\n\n---")
    expect(blocks[0]?.type).toBe("heading")
    expect(blocks[1]?.type).toBe("paragraph")
    expect(blocks[2]?.type).toBe("hr")
  })

  it("keeps fenced code content byte-for-byte, including bidi controls and Arabic", () => {
    const code = "const name = \"مرحبا\"\n\u202Eevil\u202C\n  indented"
    const blocks = parseMarkdown("```ts\n" + code + "\n```")
    expect(blocks[0]).toEqual({ type: "code", lang: "ts", value: code })
  })

  it("treats unclosed fences as code to the end", () => {
    const blocks = parseMarkdown("```sh\nnpm install")
    expect(blocks[0]).toEqual({ type: "code", lang: "sh", value: "npm install" })
  })

  it("parses inline code without interpreting its content", () => {
    const children = firstParagraph(parseMarkdown("افتح `src/ملف.ts` الآن"))
    const code = children.find((node) => node.type === "code")
    expect(code).toEqual({ type: "code", value: "src/ملف.ts" })
  })

  it("parses strong and emphasis", () => {
    const children = firstParagraph(parseMarkdown("**قوي** و *مائل* و __قوي__ و _مائل_"))
    expect(children.filter((node) => node.type === "strong")).toHaveLength(2)
    expect(children.filter((node) => node.type === "em")).toHaveLength(2)
  })

  it("parses links and drops unsafe hrefs", () => {
    const safe = firstParagraph(parseMarkdown("[OpenCode](https://opencode.ai)"))
    expect(safe[0]).toMatchObject({ type: "link", href: "https://opencode.ai/" })

    const unsafe = firstParagraph(parseMarkdown("[اضغط هنا](javascript:alert(1))"))
    expect(unsafe.some((node) => node.type === "link")).toBe(false)
    expect(inlinePlainText(unsafe)).toBe("اضغط هنا")
  })

  it("never turns raw HTML into markup", () => {
    const blocks = parseMarkdown("<script>alert('x')</script>")
    expect(blocks[0]?.type).toBe("paragraph")
    expect(inlinePlainText(firstParagraph(blocks))).toBe("<script>alert('x')</script>")
  })

  it("parses lists with nested blocks", () => {
    const blocks = parseMarkdown("- الأول\n- الثاني\n  1. فرعي\n")
    expect(blocks[0]?.type).toBe("list")
    const list = blocks[0]
    if (list?.type !== "list") throw new Error("expected list")
    expect(list.items).toHaveLength(2)
    expect(list.items[1]?.[0]?.type).toBe("paragraph")
  })

  it("parses GFM tables with alignment", () => {
    const blocks = parseMarkdown("| المفتاح | القيمة |\n|:---|:---:|\n| a | 1 |")
    const table = blocks[0]
    expect(table?.type).toBe("table")
    if (table?.type !== "table") throw new Error("expected table")
    expect(table.align).toEqual(["left", "center"])
    expect(table.header).toHaveLength(2)
    expect(table.rows).toHaveLength(1)
  })

  it("handles hard breaks", () => {
    const children = firstParagraph(parseMarkdown("سطر  \nجديد"))
    expect(children.some((node) => node.type === "break")).toBe(true)
  })

  it("is stable on adversarial markers", () => {
    for (const source of ["**", "`", "[", "\\", "____", "```", "| a |", "> "]) {
      expect(() => parseMarkdown(source)).not.toThrow()
    }
  })
})
