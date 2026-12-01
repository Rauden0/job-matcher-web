export interface SseMessage {
  event: string
  data: string
}

export interface SseParser {
  push(chunk: string): void
  /** Flushes a final message the stream did not terminate with a blank line. */
  end(): void
}

const LINE_BREAK = /\r\n|\r|\n/g

/** A line longer than this is not an event this client can use; it ends the stream. */
export const MAX_LINE_CHARS = 1_000_000

/**
 * Parses the text/event-stream format (WHATWG HTML, "server-sent events") from arbitrary chunks:
 * CRLF, CR or LF line ends, comments, `field:value` with or without the space, multi-line data.
 * `id` and `retry` are ignored; nothing here reconnects.
 */
export function createSseParser(onMessage: (message: SseMessage) => void): SseParser {
  let buffer = ''
  let event = ''
  let data: string[] = []

  const dispatch = () => {
    if (data.length) onMessage({ event: event || 'message', data: data.join('\n') })
    event = ''
    data = []
  }

  const processLine = (line: string) => {
    if (line === '') {
      dispatch()
      return
    }
    if (line.startsWith(':')) return
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    const raw = colon === -1 ? '' : line.slice(colon + 1)
    const value = raw.startsWith(' ') ? raw.slice(1) : raw
    if (field === 'event') event = value
    else if (field === 'data') data.push(value)
  }

  return {
    push(chunk) {
      buffer += chunk
      let start = 0
      LINE_BREAK.lastIndex = 0
      for (let match = LINE_BREAK.exec(buffer); match; match = LINE_BREAK.exec(buffer)) {
        // A trailing CR may be the first half of a CRLF split across chunks.
        if (match[0] === '\r' && match.index === buffer.length - 1) break
        processLine(buffer.slice(start, match.index))
        start = LINE_BREAK.lastIndex
      }
      buffer = buffer.slice(start)
      if (buffer.length > MAX_LINE_CHARS) throw new RangeError(`event-stream line over ${MAX_LINE_CHARS} characters`)
    },
    end() {
      if (buffer) processLine(buffer.replace(/\r$/, ''))
      buffer = ''
      dispatch()
    },
  }
}
