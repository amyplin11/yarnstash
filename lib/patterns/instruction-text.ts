/**
 * How an instruction's text is laid out on the page, with the character
 * position each displayed piece starts at in the original text.
 *
 * The pattern page shows a step either as one paragraph or, when it holds
 * numbered rows ("Row 1 (RS): …", "Rnd 3: …", "1. …"), as a lead paragraph
 * and a numbered list with the "Row N:" prefix pulled out as a label. A
 * bookmark is stored as a character offset into the original text, so every
 * piece carries where it starts; the bookmark then lands on the same word
 * however the text is split up.
 */

export interface TextPiece {
  text: string
  /** Where `text` starts in the instruction's full text. */
  offset: number
}

export type InstructionLayout =
  | { kind: 'plain'; body: TextPiece }
  | {
      kind: 'rows'
      lead: TextPiece | null
      rows: { label: string | null; body: TextPiece }[]
    }

const ROW_START = /^(Row|Rnd|Round|Step)\s+\d|^\d+[.)]/i
const ROW_PREFIX = /^(Row|Rnd|Round|Step)\s+\d+\s*(\([^)]*\)\s*)?:\s*/i
const ROW_LABEL = /^(Row|Rnd|Round|Step)\s+\d+\s*(\([^)]*\))?/i

export function layoutInstruction(text: string): InstructionLayout {
  const lines = text.split('\n')
  const firstRow = lines.findIndex((l) => ROW_START.test(l.trim()))
  if (firstRow < 0) return { kind: 'plain', body: { text, offset: 0 } }

  // Start of each line in the full text.
  const lineStarts: number[] = []
  let pos = 0
  for (const line of lines) {
    lineStarts.push(pos)
    pos += line.length + 1
  }

  const leadRaw = lines.slice(0, firstRow).join('\n')
  const leadTrimmed = leadRaw.trim()
  const lead = leadTrimmed
    ? { text: leadTrimmed, offset: leadRaw.length - leadRaw.trimStart().length }
    : null

  const rows = lines.slice(firstRow).map((line, i) => {
    const lineStart = lineStarts[firstRow + i]
    const leadingSpace = line.length - line.trimStart().length
    const trimmed = line.trim()
    const prefix = trimmed.match(ROW_PREFIX)?.[0] ?? ''
    return {
      label: trimmed.match(ROW_LABEL)?.[0] ?? null,
      body: { text: trimmed.slice(prefix.length), offset: lineStart + leadingSpace + prefix.length },
    }
  })

  return { kind: 'rows', lead, rows }
}

export interface WordToken {
  text: string
  /** Position in the instruction's full text. */
  offset: number
  isWord: boolean
}

/** Splits a piece into words and the whitespace between them. */
export function tokenize(piece: TextPiece): WordToken[] {
  const tokens: WordToken[] = []
  const re = /\S+|\s+/g
  let m: RegExpExecArray | null
  while ((m = re.exec(piece.text))) {
    tokens.push({ text: m[0], offset: piece.offset + m.index, isWord: !/^\s/.test(m[0]) })
  }
  return tokens
}
