import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { MessageCard } from "../src/components/MessageCard.js"

describe("MessageCard", () => {
  it("renders a user message with mixed Arabic and English and no controls", () => {
    const { container } = render(
      <MessageCard
        message={{ id: "msg_1", type: "user", text: "شغّل pnpm test ثم أعد المحاولة", time: { created: 1 } }}
        textParts={[]}
        streaming={false}
      />,
    )
    expect(container.textContent).toContain("شغّل pnpm test ثم أعد المحاولة")
    expect(container.querySelectorAll("button, a, input, details, summary")).toHaveLength(0)
  })

  it("renders assistant text and tool input in an LTR island", () => {
    const message = {
      id: "msg_2",
      type: "assistant",
      agent: "build",
      model: { id: "test-model", providerID: "test-provider" },
      content: [
        { type: "text", text: "سأفحص الملف الآن." },
        {
          type: "tool",
          id: "call_1",
          name: "read",
          state: { status: "completed", input: { filePath: "/home/user/a.ts" }, output: "line1\nline2" },
        },
      ],
    }
    const { container } = render(<MessageCard message={message} textParts={[]} streaming={false} />)
    expect(screen.getByText("سأفحص الملف الآن.")).toBeInTheDocument()
    expect(screen.getByText("read")).toBeInTheDocument()
    expect(screen.getByText("المدخلات")).toBeInTheDocument()
    const pres = container.querySelectorAll("pre")
    expect(pres.length).toBeGreaterThanOrEqual(1)
    expect(pres[0]?.getAttribute("dir")).toBe("ltr")
    expect(pres[0]?.textContent).toContain("/home/user/a.ts")
  })

  it("renders reasoning as a plain non-interactive section", () => {
    const message = {
      id: "msg_3",
      type: "assistant",
      content: [{ type: "reasoning", text: "تفكير ظاهر" }],
    }
    const { container } = render(<MessageCard message={message} textParts={[]} streaming={false} />)
    expect(screen.getByText("التفكير الظاهر")).toBeInTheDocument()
    expect(screen.getByText("تفكير ظاهر")).toBeInTheDocument()
    expect(container.querySelector("details, summary")).toBeNull()
  })

  it("renders live text parts without duplicating authoritative text", () => {
    const message = { id: "msg_4", type: "assistant", content: [{ type: "text", text: "قديم" }] }
    const { container } = render(
      <MessageCard message={message} textParts={[{ ordinal: 0, text: "جديد", live: true }]} streaming />,
    )
    expect(container.textContent).toContain("جديد")
    expect(container.textContent).not.toContain("قديم")
    expect(screen.getByText("يتدفق")).toBeInTheDocument()
  })

  it("renders unknown parts as plain information", () => {
    const message = { id: "msg_5", type: "assistant", content: [{ type: "mystery", payload: 1 }] }
    const { container } = render(<MessageCard message={message} textParts={[]} streaming={false} />)
    expect(container.textContent).toContain("جزء غير مدعوم")
    expect(container.querySelector("details, summary")).toBeNull()
  })
})
