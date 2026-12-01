import { describe, expect, it } from 'vitest'
import { checkedUrls, linksIn, parseInline, parseMarkdown, plainText } from './markdownParser'

const text = (value: string) => [{ type: 'text', text: value }]
const item = (value: string, ...sublists: unknown[]) => ({ children: text(value), sublists })
const bullets = (...items: unknown[]) => ({ type: 'list', ordered: false, start: 1, items })

describe('parseMarkdown', () => {
  it('reads paragraphs, headings and both kinds of lists', () => {
    expect(parseMarkdown('## Nabídky\nÚvod\ndruhý řádek\n\n- jedna\n- dvě\n  pokračuje\n\n3. tři\n4. čtyři')).toEqual([
      { type: 'heading', children: [{ type: 'text', text: 'Nabídky' }] },
      { type: 'paragraph', children: [{ type: 'text', text: 'Úvod' }, { type: 'break' }, { type: 'text', text: 'druhý řádek' }] },
      { type: 'list', ordered: false, start: 1, items: [item('jedna'), item('dvě pokračuje')] },
      { type: 'list', ordered: true, start: 3, items: [item('tři'), item('čtyři')] },
    ])
  })

  it('keeps the # of a heading that ends in C#', () => {
    expect(parseMarkdown('## Vývojář C#')).toEqual([{ type: 'heading', children: text('Vývojář C#') }])
    expect(parseMarkdown('## Nabídky ##')).toEqual([{ type: 'heading', children: text('Nabídky') }])
  })

  it('nests an indented list under its item and keeps the outer numbering', () => {
    expect(parseMarkdown('1. Sestra\n   - Brno\n   - noční\n     směny\n2. Pečovatelka')).toEqual([
      {
        type: 'list',
        ordered: true,
        start: 1,
        items: [
          item('Sestra', { type: 'list', ordered: false, start: 1, items: [item('Brno'), item('noční směny')] }),
          item('Pečovatelka'),
        ],
      },
    ])
  })

  it('nests deeper levels and comes back to the level a line is indented to', () => {
    expect(parseMarkdown('- a\n  - b\n    - c\n      - d\n   - e\n- f')).toEqual([
      bullets(item('a', bullets(item('b', bullets(item('c', bullets(item('d'))))), item('e'))), item('f')),
    ])
  })

  it('keeps every item when the kind of list switches inside a nested level', () => {
    const numbered = (value: string) => ({ type: 'list', ordered: true, start: 1, items: [item(value)] })
    expect(parseMarkdown('- a\n  - b\n  1. c\n  - d\n1. e')).toEqual([
      bullets(item('a', bullets(item('b')), numbered('c'), bullets(item('d')))),
      numbered('e'),
    ])
  })

  it('stops nesting a hostile answer at a fixed depth and keeps its text and links', () => {
    const lines = Array.from({ length: 2000 }, (_, depth) => `${' '.repeat(depth * 2)}- x${depth} https://jobs.cz/${depth}`)
    const blocks = parseMarkdown(lines.join('\n'))
    expect(blocks).toHaveLength(1)
    expect(linksIn(blocks)).toHaveLength(2000)
    expect(JSON.stringify(blocks).match(/"type":"list"/g)).toHaveLength(6)
  })

  it('keeps fenced code as it is: no lists, headings or emphasis inside', () => {
    expect(parseMarkdown('Příklad:\n```js\n# not a heading\n- not a list\n  **x** = 1\n```\nKonec')).toEqual([
      { type: 'paragraph', children: text('Příklad:') },
      { type: 'code', text: '# not a heading\n- not a list\n  **x** = 1' },
      { type: 'paragraph', children: text('Konec') },
    ])
    expect(parseMarkdown('```\n<script>alert(1)</script>')).toEqual([{ type: 'code', text: '<script>alert(1)</script>' }])
  })

  it('keeps HTML as text', () => {
    expect(plainText(parseInline('<script>alert(1)</script>'))).toBe('<script>alert(1)</script>')
    expect(parseInline('<b>x</b>')).toEqual([{ type: 'text', text: '<b>x</b>' }])
  })
})

describe('parseInline', () => {
  it('reads bold, italics, code and links', () => {
    expect(parseInline('**FN Brno**, *sestra*, `ARIP` a [web](https://fnbrno.cz)')).toEqual([
      { type: 'strong', children: [{ type: 'text', text: 'FN Brno' }] },
      { type: 'text', text: ', ' },
      { type: 'em', children: [{ type: 'text', text: 'sestra' }] },
      { type: 'text', text: ', ' },
      { type: 'code', text: 'ARIP' },
      { type: 'text', text: ' a ' },
      { type: 'link', href: 'https://fnbrno.cz', children: [{ type: 'text', text: 'web' }], bare: false },
    ])
  })

  it('leaves sentence punctuation out of a bare URL', () => {
    expect(parseInline('Viz https://jobs.cz/rpd/1/. Dál')).toEqual([
      { type: 'text', text: 'Viz ' },
      { type: 'link', href: 'https://jobs.cz/rpd/1/', children: [{ type: 'text', text: 'https://jobs.cz/rpd/1/' }], bare: true },
      { type: 'text', text: '. Dál' },
    ])
  })

  it('does not read a multiplication or snake_case as emphasis', () => {
    expect(parseInline('2 * 3 * 4 a search_jobs_tool')).toEqual([{ type: 'text', text: '2 * 3 * 4 a search_jobs_tool' }])
  })

  it('parses a hostile link target as data, for the renderer to refuse', () => {
    expect(parseInline('[klik](javascript:alert(1))')).toEqual([
      { type: 'link', href: 'javascript:alert(1)', children: text('klik'), bare: false },
    ])
  })

  it('reads a link target with parentheses whole', () => {
    expect(parseInline('[Brno](https://cs.wikipedia.org/wiki/Brno_(město)) dál')).toEqual([
      { type: 'link', href: 'https://cs.wikipedia.org/wiki/Brno_(město)', children: text('Brno'), bare: false },
      { type: 'text', text: ' dál' },
    ])
  })

  it('reads a long answer in linear time', () => {
    const long = 'https://jobs.cz/rpd/1 **a [b '.repeat(4000)
    const start = performance.now()
    const inlines = parseInline(long)
    expect(performance.now() - start).toBeLessThan(250)
    expect(plainText(inlines)).toBe(long)
  })
})

// The answers job-matcher's URL check is tested with (tests/unit/test_agent_loop.py) and the
// URLs its `cited_urls` finds in them.
const API_CASES: [string, string[]][] = [
  ['Try https://jobs.example/1 and https://made.up/2.', ['https://jobs.example/1', 'https://made.up/2']],
  ['[{"url": "https://jobs.example/1", "fit": "good"}]', ['https://jobs.example/1']],
  ['[Python Dev](https://jobs.example/1).', ['https://jobs.example/1']],
  ['See <https://jobs.example/1>, it fits.', ['https://jobs.example/1']],
  ['`https://jobs.example/1`', ['https://jobs.example/1']],
  ['**https://jobs.example/1**', ['https://jobs.example/1']],
  ['[**Python Dev**](https://jobs.example/1) and **https://jobs.example/1**.', ['https://jobs.example/1']],
  ['_https://jobs.example/1_', ['https://jobs.example/1']],
  ['Pozice „https://jobs.example/1“ sedí.', ['https://jobs.example/1']],
  ['«https://jobs.example/1» or ‘https://jobs.example/1’', ['https://jobs.example/1']],
  ['Viz https://jobs.example/1…', ['https://jobs.example/1']],
  ['（https://jobs.example/1）', ['https://jobs.example/1']],
  ['Try https://made.up/9!', ['https://made.up/9']],
  ['**https://jobs.example/data_eng** and **https://made.up/x_y**', ['https://jobs.example/data_eng', 'https://made.up/x_y']],
]

describe('checkedUrls', () => {
  it.each(API_CASES)('finds what the API finds in %j', (answer, urls) => {
    expect([...checkedUrls(answer)].sort()).toEqual(urls)
  })

  it.each(API_CASES)('reads each link in %j as the URL the API checked', (answer) => {
    const checked = checkedUrls(answer)
    const links = linksIn(parseMarkdown(answer)).map((link) => link.href)
    expect(links.filter((href) => !checked.has(href))).toEqual([])
  })

  it.each([...'„“”‚‘’«»‹›…（）'])('ends a URL at %s, as the API does, in the check and the link', (stop) => {
    const answer = `Viz https://evil.test/x${stop}y a tak.`
    expect([...checkedUrls(answer)]).toEqual(['https://evil.test/x'])
    expect(linksIn(parseMarkdown(answer)).map((link) => link.href)).toEqual(['https://evil.test/x'])
  })

  it('reads an invented URL in Czech quotes as the API reports it, never with the quote', () => {
    for (const answer of ['Viz „https://evil.test/x“.', '«https://evil.test/x»', '‚https://evil.test/x‘']) {
      expect([...checkedUrls(answer)]).toEqual(['https://evil.test/x'])
      expect(linksIn(parseMarkdown(answer)).map((link) => link.href)).toEqual(['https://evil.test/x'])
    }
  })

  it('keeps a quote in a named link target, so the link was never checked', () => {
    const answer = '[Nabídka](https://evil.test/x“)'
    expect([...checkedUrls(answer)]).toEqual(['https://evil.test/x'])
    expect(linksIn(parseMarkdown(answer)).map((link) => link.href)).toEqual(['https://evil.test/x“'])
  })

  it("ends a URL at Python's whitespace, not JavaScript's", () => {
    expect([...checkedUrls('https://jobs.example/1\u0085x https://jobs.example/2\u001cx')]).toEqual([
      'https://jobs.example/1',
      'https://jobs.example/2',
    ])
    expect([...checkedUrls('https://jobs.example/1﻿x')]).toEqual(['https://jobs.example/1﻿x'])
  })

  it('finds the URLs the way the API does, so a link it read differently is not among them', () => {
    const answer = 'Viz https://jobs.cz/1. a **https://jobs.cz/2** a [x](https://evil.test/a_(b)) a HTTPS://evil.test/up a https://evil.test/{x}'
    expect([...checkedUrls(answer)].sort()).toEqual(['https://evil.test/a', 'https://evil.test/{x}', 'https://jobs.cz/1', 'https://jobs.cz/2'])
    const links = linksIn(parseMarkdown(answer)).map((link) => link.href)
    expect(links).toEqual(['https://jobs.cz/1', 'https://jobs.cz/2', 'https://evil.test/a_(b)', 'HTTPS://evil.test/up', 'https://evil.test/'])
  })
})
