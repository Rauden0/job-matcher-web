import { describe, expect, it } from 'vitest'
import { createSseParser, type SseMessage } from './sse'

function parse(chunks: string[], end = true): SseMessage[] {
  const messages: SseMessage[] = []
  const parser = createSseParser((message) => messages.push(message))
  chunks.forEach((chunk) => parser.push(chunk))
  if (end) parser.end()
  return messages
}

describe('createSseParser', () => {
  it('parses named events', () => {
    expect(parse(['event: answer\ndata: {"text":"hi"}\n\n'])).toEqual([{ event: 'answer', data: '{"text":"hi"}' }])
  })

  it('reassembles events split at any point across chunks', () => {
    const text = 'event: tool_call\ndata: {"a":1}\n\nevent: answer\ndata: {"b":2}\n\n'
    for (let cut = 1; cut < text.length; cut++) {
      expect(parse([text.slice(0, cut), text.slice(cut)])).toEqual([
        { event: 'tool_call', data: '{"a":1}' },
        { event: 'answer', data: '{"b":2}' },
      ])
    }
  })

  it('accepts CRLF and CR line ends, including a CRLF split between chunks', () => {
    expect(parse(['event: a\r\ndata: 1\r', '\n\r\nevent: b\rdata: 2\r\r'])).toEqual([
      { event: 'a', data: '1' },
      { event: 'b', data: '2' },
    ])
  })

  it('joins multi-line data, ignores comments and unknown fields, and reads data without a space', () => {
    expect(parse([': keep-alive\nid: 7\nretry: 100\ndata:first\ndata: second\n\n'])).toEqual([
      { event: 'message', data: 'first\nsecond' },
    ])
  })

  it('skips blocks without data', () => {
    expect(parse(['event: ping\n\n'])).toEqual([])
  })

  it('flushes a last event that has no blank line after it when the stream ends', () => {
    expect(parse(['event: answer\ndata: {}'], false)).toEqual([])
    expect(parse(['event: answer\ndata: {}'])).toEqual([{ event: 'answer', data: '{}' }])
  })
})
