import { describe, expect, it } from 'vitest'

// Read from disk: Vitest hands stylesheets to tests empty, even with ?raw. Only the names come
// from the glob; the files are never imported.
const [nodeFs, nodeProcess] = ['node:fs', 'node:process']
const { readFileSync }: { readFileSync: (path: string, encoding: 'utf8') => string } = await import(/* @vite-ignore */ nodeFs)
const { cwd }: { cwd: () => string } = await import(/* @vite-ignore */ nodeProcess)
const stylesheets = Object.keys(import.meta.glob('/src/**/*.css')).map((file) => [file, readFileSync(`${cwd()}${file}`, 'utf8')] as const)

const DARK_MEDIA = '@media (prefers-color-scheme: dark) {'
const SYSTEM_DARK = ":root:not([data-theme='light'])"
const PICKED_DARK = ":root[data-theme='dark']"

/** The media block's text, from after its opening brace to before its closing one. */
function mediaBlock(css: string): { inside: string; outside: string } {
  const start = css.indexOf(DARK_MEDIA)
  let depth = 1
  let end = start + DARK_MEDIA.length
  for (; depth > 0; end++) {
    if (css[end] === '{') depth++
    if (css[end] === '}') depth--
  }
  return { inside: css.slice(start + DARK_MEDIA.length, end - 1), outside: css.slice(0, start) + css.slice(end) }
}

/** Each rule's selector and its declarations, colour-scheme aside (it differs on purpose). */
function rules(css: string): Record<string, string[]> {
  const found: Record<string, string[]> = {}
  for (const [, selector = '', body = ''] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    found[selector.trim()] = body
      .split(';')
      .map((declaration) => declaration.trim())
      .filter((declaration) => declaration && !declaration.startsWith('color-scheme'))
  }
  return found
}

const withDarkMode = stylesheets
  .map(([file, css]) => [file, css.replace(/\/\*[\s\S]*?\*\//g, '')] as const)
  .filter(([, css]) => css.includes(DARK_MEDIA))

describe('dark mode', () => {
  it('is in the stylesheets that have colours of their own', () => {
    expect(withDarkMode.map(([file]) => file)).toEqual(
      expect.arrayContaining(['/src/styles/tokens.css', '/src/features/auth/AccountPanel.module.css']),
    )
  })

  it.each(withDarkMode)("%s applies the system's dark mode and the dark theme picked in the account alike", (_file, css) => {
    const { inside, outside } = mediaBlock(css)
    const system = Object.fromEntries(
      Object.entries(rules(inside)).map(([selector, body]) => [selector.replaceAll(SYSTEM_DARK, PICKED_DARK), body]),
    )
    const picked = Object.fromEntries(Object.entries(rules(outside)).filter(([selector]) => selector.includes(PICKED_DARK)))
    expect(Object.keys(system).length).toBeGreaterThan(0)
    expect(Object.keys(system).every((selector) => selector.includes(PICKED_DARK))).toBe(true)
    expect(picked).toEqual(system)
  })
})
