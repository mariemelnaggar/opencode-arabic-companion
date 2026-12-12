import type { Inline } from "@ocac/arabic-text"

import { BidiText } from "./BidiText.js"

export interface InlineViewProps {
  nodes: Inline[]
  showAllControls: boolean
}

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
              <a key={index} href={node.href} target="_blank" rel="noopener noreferrer nofollow" dir="auto">
                <InlineView nodes={node.children} showAllControls={showAllControls} />
              </a>
            )
          case "break":
            return <br key={index} />
        }
      })}
    </>
  )
}
