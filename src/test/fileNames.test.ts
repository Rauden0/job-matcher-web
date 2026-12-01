import { expect, it } from 'vitest'

// Only the names are read: the modules are never imported.
const files = Object.keys(import.meta.glob(['/src/**/*.{ts,tsx,js,jsx}', '/e2e/**/*.ts']))

it('has no two modules whose import paths differ only by case', () => {
  // On Windows and macOS `./Markdown` resolves to markdown.ts if both exist, and every check
  // fails there while Linux CI stays green.
  const byKey = new Map<string, Set<string>>()
  for (const file of files) {
    const specifier = file.replace(/\.(tsx?|jsx?)$/, '')
    const key = specifier.toLowerCase()
    byKey.set(key, (byKey.get(key) ?? new Set()).add(specifier))
  }
  const clashes = [...byKey.values()].filter((specifiers) => specifiers.size > 1).map((specifiers) => [...specifiers])
  expect(files.length).toBeGreaterThan(50)
  expect(clashes).toEqual([])
})
