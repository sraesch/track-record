import { describe, expect, it } from 'vitest'

// Reads the pages as files: the diagrams of the help must be valid Mermaid
// (the app shows the source as code otherwise).
const pages: Record<string, string> = import.meta.glob('./content/**/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const blocks = Object.entries(pages).flatMap(([file, text]) =>
  [...text.matchAll(/```mermaid\n([\s\S]*?)```/g)].map((match) => ({ file, source: match[1]! })),
)

describe('diagrams of the help', () => {
  it('are found', () => {
    expect(blocks.length).toBeGreaterThan(0)
  })

  it.each(blocks.map((block) => [block.file, block.source] as const))(
    '%s parses and has an accessible title and description',
    async (_file, source) => {
      const { default: mermaid } = await import('mermaid')
      await expect(mermaid.parse(source)).resolves.toBeTruthy()
      expect(source).toMatch(/^\s*accTitle:/m)
      expect(source).toMatch(/^\s*accDescr:/m)
    },
  )
})
