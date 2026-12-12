import { useMemo } from "react"
import { parseMarkdown, type Block } from "@ocac/arabic-text"

import { CodeBlock } from "./CodeBlock.js"
import { InlineView } from "./InlineView.js"

export interface MarkdownViewProps {
  source: string
  showAllControls: boolean
}

function alignClass(align: "left" | "center" | "right" | null): string {
  return align ? `align-${align}` : ""
}

function BlockView({ block, showAllControls }: { block: Block; showAllControls: boolean }) {
  switch (block.type) {
    case "paragraph":
      return (
        <p dir="auto">
          <InlineView nodes={block.children} showAllControls={showAllControls} />
        </p>
      )
    case "heading": {
      const Tag = (`h${Math.min(6, Math.max(1, block.level))}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6")
      return (
        <Tag dir="auto">
          <InlineView nodes={block.children} showAllControls={showAllControls} />
        </Tag>
      )
    }
    case "code":
      return <CodeBlock value={block.value} lang={block.lang} />
    case "list": {
      const List = block.ordered ? "ol" : "ul"
      return (
        <List start={block.ordered ? block.start : undefined}>
          {block.items.map((item, index) => (
            <li key={index}>
              {item.map((child, childIndex) => (
                <BlockView key={childIndex} block={child} showAllControls={showAllControls} />
              ))}
            </li>
          ))}
        </List>
      )
    }
    case "blockquote":
      return (
        <blockquote>
          {block.children.map((child, index) => (
            <BlockView key={index} block={child} showAllControls={showAllControls} />
          ))}
        </blockquote>
      )
    case "hr":
      return <hr />
    case "table":
      return (
        <div className="table-wrap">
          <table dir="rtl">
            <thead>
              <tr>
                {block.header.map((cell, index) => (
                  <th key={index} dir="auto" className={alignClass(block.align[index] ?? null)}>
                    <InlineView nodes={cell} showAllControls={showAllControls} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} dir="auto" className={alignClass(block.align[cellIndex] ?? null)}>
                      <InlineView nodes={cell} showAllControls={showAllControls} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
  }
}

/**
 * Safe Markdown rendering: the tokenizer produces a plain AST, no raw HTML is
 * ever interpreted, and links are restricted to http(s). The source text is
 * never reshaped or reversed; direction is delegated to the browser.
 */
export function MarkdownView({ source, showAllControls }: MarkdownViewProps) {
  const blocks = useMemo(() => parseMarkdown(source), [source])
  return (
    <div className="markdown">
      {blocks.map((block, index) => (
        <BlockView key={index} block={block} showAllControls={showAllControls} />
      ))}
    </div>
  )
}
