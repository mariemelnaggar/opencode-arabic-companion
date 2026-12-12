export interface CopyChunk {
  label?: string
  text: string
}

/**
 * Compose text for the clipboard. This never applies display transforms:
 * bidi controls, Arabic letters, whitespace and punctuation are copied exactly
 * as received from the API. Labels are metadata and are not included.
 */
export function composeCopyText(chunks: readonly CopyChunk[], separator = "\n\n"): string {
  return chunks
    .map((chunk) => chunk.text)
    .filter((text) => text.length > 0)
    .join(separator)
}

/** The original logical string, unchanged. Kept explicit so call sites cannot drift. */
export function originalText(text: string): string {
  return text
}
