import { BidiText } from "./BidiText.js"
import { CopyButton } from "./CopyButton.js"

export interface CodeBlockProps {
  value: string
  lang?: string
  title?: string
}

/**
 * Code, paths, commands and logs stay LTR in an isolated box. Bidi controls are
 * always shown as chips here so an override cannot disguise what will run.
 */
export function CodeBlock({ value, lang, title }: CodeBlockProps) {
  return (
    <figure className="code-block">
      <figcaption className="code-head">
        <span className="code-lang ltr-island" dir="ltr">
          {title ?? (lang && lang.length > 0 ? lang : "code")}
        </span>
        <CopyButton text={value} label="نسخ الكود" />
      </figcaption>
      <pre dir="ltr" className="ltr-island code-pre">
        <code>
          <BidiText text={value} showAllControls />
        </code>
      </pre>
    </figure>
  )
}
