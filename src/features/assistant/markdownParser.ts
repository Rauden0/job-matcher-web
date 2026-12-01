export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: Inline[] }
  | { type: 'em'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: Inline[]; bare: boolean }
  | { type: 'break' }

export interface ListItem {
  children: Inline[]
  /** The indented lists under the item: one, unless the kind of list switches. */
  sublists: List[]
}

export interface List {
  type: 'list'
  ordered: boolean
  start: number
  items: ListItem[]
}

export type Block =
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'heading'; children: Inline[] }
  | { type: 'code'; text: string }
  | List

const LIST_ITEM = /^(\s*)(?:([-*•])|(\d{1,4})[.)])\s+(.*)$/
// The closing #s only count after a space, so "C#" keeps its #.
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)(?:\s+#+)?\s*$/
const FENCE = /^\s{0,3}(`{3,}|~{3,})/

/** A list line indented this much more than the list's first item belongs to the item above. */
const NESTED_INDENT = 2
/** Deeper lines join the last level: a hostile answer must not overflow the stack. */
const MAX_LIST_DEPTH = 6

interface DraftItem {
  text: string
  sublists: DraftList[]
}

interface DraftList {
  ordered: boolean
  start: number
  indent: number
  items: DraftItem[]
}

export function parseMarkdown(text: string): Block[] {
  const blocks: Block[] = []
  let paragraph: string[] = []
  // The list being read and the nested ones still open in it, outermost first.
  let open: DraftList[] = []
  let code: { fence: string; lines: string[] } | null = null

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', children: parseLines(paragraph) })
    paragraph = []
  }
  const flushList = () => {
    if (open[0]) blocks.push(toList(open[0]))
    open = []
  }

  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (code) {
      const closing = FENCE.exec(line)
      if (closing?.[1]?.startsWith(code.fence) && line.trim() === closing[1]) {
        blocks.push({ type: 'code', text: code.lines.join('\n') })
        code = null
      } else code.lines.push(line)
      continue
    }
    const fence = FENCE.exec(line)
    const item = LIST_ITEM.exec(line)
    const heading = HEADING.exec(line)
    if (fence?.[1]) {
      flushParagraph()
      flushList()
      code = { fence: fence[1], lines: [] }
    } else if (line.trim() === '') {
      flushParagraph()
      flushList()
    } else if (heading) {
      flushParagraph()
      flushList()
      blocks.push({ type: 'heading', children: parseInline(heading[1] ?? '') })
    } else if (item) {
      flushParagraph()
      const indent = item[1]?.length ?? 0
      const ordered = item[3] !== undefined
      const fresh = (): DraftList => ({ ordered, start: ordered ? Number(item[3]) : 1, indent, items: [] })
      // Close the levels this line is indented less than.
      while (open.length > 1 && indent < (open.at(-1)?.indent ?? 0)) open.pop()
      let level = open.at(-1)
      const above = level?.items.at(-1)
      if (level && above && indent >= level.indent + NESTED_INDENT && open.length < MAX_LIST_DEPTH) {
        let child = above.sublists.at(-1)
        if (child?.ordered !== ordered) above.sublists.push((child = fresh()))
        child.indent = Math.min(child.indent, indent)
        open.push((level = child))
      } else if (level?.ordered !== ordered) {
        // The other kind of list starts: beside this one under the same item, or as a new block.
        const parent = open.at(-2)?.items.at(-1)
        level = fresh()
        if (parent) {
          parent.sublists.push(level)
          open.pop()
        } else flushList()
        open.push(level)
      }
      level.items.push({ text: item[4] ?? '', sublists: [] })
    } else if (open.length && /^\s+/.test(line)) {
      // An indented line continues the list item above it.
      const last = open.at(-1)?.items.at(-1)
      if (last) last.text = `${last.text} ${line.trim()}`
    } else {
      flushList()
      paragraph.push(line)
    }
  }
  // An answer cut off inside a code fence still shows the code.
  if (code) blocks.push({ type: 'code', text: code.lines.join('\n') })
  flushParagraph()
  flushList()
  return blocks
}

function toList({ ordered, start, items }: DraftList): List {
  return {
    type: 'list',
    ordered,
    start,
    items: items.map((item) => ({ children: parseInline(item.text), sublists: item.sublists.map(toList) })),
  }
}

function parseLines(lines: string[]): Inline[] {
  return lines.flatMap((line, index) => (index === 0 ? parseInline(line) : [{ type: 'break' } as const, ...parseInline(line)]))
}

/**
 * The characters that end a URL in the API's `_URL_RE` (job-matcher `agent/citations.py`), for
 * a character class: Python's `\s` (JavaScript's lacks U+001C–U+001F and U+0085 and adds
 * U+FEFF), brackets, ASCII and typographic quotes, the ellipsis and full-width parentheses.
 * Czech answers quote links „like this“, and a quote kept in the URL is a URL the API never
 * checked. Change it only together with the API.
 */
const URL_END = String.raw`\t\n\v\f\r \x1c-\x1f\x85\xa0  -     　()[\]<>"'` + '`„“”‚‘’«»‹›…（）'
/** The API's `_URL_TRAILERS`: sentence punctuation and Markdown emphasis after a URL. */
const URL_TRAILERS = /[.,;:!?*_]+$/

/**
 * The earliest of these wins; ties go to the one listed first. Global, for `lastIndex`. Spans
 * are bounded, so an unclosed ` [ or ** is not tried against the rest of a long line.
 */
const PATTERNS: { kind: 'code' | 'link' | 'url' | 'strong' | 'em'; re: RegExp }[] = [
  { kind: 'code', re: /`([^`\n]{1,1000})`/g },
  // One level of parentheses inside the target: https://cs.wikipedia.org/wiki/Brno_(město)
  { kind: 'link', re: /\[([^\]\n]{1,1000})\]\(\s*((?:[^()\s]|\([^()\s]*\))+)\s*\)/g },
  // Ends where the API's pattern does, so a link it checked is read the same; it also stops at
  // braces and takes any case, and such a link is shown as unchecked.
  { kind: 'url', re: new RegExp(String.raw`\bhttps?:\/\/[^${URL_END}{}]+`, 'gi') },
  { kind: 'strong', re: /\*\*(?=\S)([^\n]{0,1000}?\S)\*\*|__(?=\S)([^\n]{0,1000}?\S)__/g },
  { kind: 'em', re: /(?<![\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\w*])|(?<!\w)_(?=\S)([^_\n]*?\S)_(?!\w)/g },
]

type Match = { kind: (typeof PATTERNS)[number]['kind']; match: RegExpExecArray }

export function parseInline(text: string): Inline[] {
  const out: Inline[] = []
  // Each pattern's next match from the current position. It stays valid until the position
  // passes it, so a long answer is scanned once per pattern, not once per token.
  const upcoming: (RegExpExecArray | null | undefined)[] = PATTERNS.map(() => undefined)
  let position = 0
  while (position < text.length) {
    let best: Match | null = null
    for (const [index, { kind, re }] of PATTERNS.entries()) {
      let match = upcoming[index]
      if (match === undefined || (match !== null && match.index < position)) {
        re.lastIndex = position
        match = re.exec(text)
        upcoming[index] = match
      }
      if (match && (!best || match.index < best.match.index)) best = { kind, match }
    }
    if (!best) break
    const { kind, match } = best
    pushText(out, text.slice(position, match.index))
    let consumed = match[0].length
    if (kind === 'code') out.push({ type: 'code', text: match[1] ?? '' })
    else if (kind === 'link') {
      out.push({ type: 'link', href: match[2] ?? '', children: parseInline(match[1] ?? ''), bare: false })
    } else if (kind === 'url') {
      const url = match[0].replace(URL_TRAILERS, '')
      consumed = url.length
      out.push({ type: 'link', href: url, children: [{ type: 'text', text: url }], bare: true })
    } else {
      const inner = match[1] ?? match[2] ?? ''
      out.push({ type: kind, children: parseInline(inner) })
    }
    position = match.index + consumed
  }
  pushText(out, text.slice(position))
  return out
}

function pushText(out: Inline[], text: string) {
  if (!text) return
  const last = out.at(-1)
  if (last?.type === 'text') last.text += text
  else out.push({ type: 'text', text })
}

/** The plain text of inline content, e.g. for a link's label. */
export function plainText(inlines: Inline[]): string {
  return inlines
    .map((inline) => {
      switch (inline.type) {
        case 'text':
        case 'code':
          return inline.text
        case 'break':
          return ' '
        default:
          return plainText(inline.children)
      }
    })
    .join('')
}

// The API's `cited_urls` (agent/citations.py): the same pattern, case and trimming.
const CITED = new RegExp(String.raw`https?:\/\/[^${URL_END}]+`, 'g')

/**
 * The URLs the API compared with its tool results before it sent the answer. Only these can be
 * trusted (when not on its unverified list): a link this parser reads differently, such as one
 * with parentheses, an upper-case scheme or a brace, was never checked.
 */
export function checkedUrls(answer: string): Set<string> {
  return new Set(Array.from(answer.matchAll(CITED), ([url]) => url.replace(URL_TRAILERS, '')))
}

/** Every link in the blocks, nested lists included. */
export function linksIn(blocks: Block[]): Extract<Inline, { type: 'link' }>[] {
  const fromInlines = (inlines: Inline[]): Extract<Inline, { type: 'link' }>[] =>
    inlines.flatMap((inline) => {
      if (inline.type === 'link') return [inline]
      return inline.type === 'strong' || inline.type === 'em' ? fromInlines(inline.children) : []
    })
  const fromList = (list: List): Extract<Inline, { type: 'link' }>[] =>
    list.items.flatMap((item) => [...fromInlines(item.children), ...item.sublists.flatMap(fromList)])
  return blocks.flatMap((block) => {
    if (block.type === 'list') return fromList(block)
    return block.type === 'code' ? [] : fromInlines(block.children)
  })
}
