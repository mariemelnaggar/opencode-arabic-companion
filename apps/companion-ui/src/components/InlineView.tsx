import type { Inline } from "@ocac/arabic-text"

import { BidiText } from "./BidiText.js"

export interface InlineViewProps {
  nodes: Inline[]
  showAllControls: boolean
}

/**
 * Renders inline Markdown without any interactive element: links become plain
 * text with their URL shown, never clickable anchors.
 */
export function InlineView({ nodes, showAllControls }: InlineViewProps) {
  return (
    <>
      {nodes.map((node, index) => {
        switch (node.type) {
          case "text":
            return <BidiText key={index} text={node.value} showAllControls={showAllControls} />
          case "code":
            return (
              <code key={index} className="inline-code ltr-island" dir="ltr">
                <BidiText text={node.value} showAllControls />
              </code>
            )
          case "strong":
            return (
              <strong key={index}>
                <InlineView nodes={node.children} showAllControls={showAllControls} />
              </strong>
            )
          case "em":
            return (
              <em key={index}>
                <InlineView nodes={node.children} showAllControls={showAllControls} />
              </em>
            )
          case "link":
            return (
              <span key={index} className="link-text">
                <InlineView nodes={node.children} showAllControls={showAllControls} />
                <span className="link-url ltr-island" dir="ltr">
                  {" "}
                  ({node.href})
                </span>
              </span>
            )
          case "break":
            return <br key={index} />
        }
      })}
    </>
  )
}
