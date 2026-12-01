import { describe, expect, it } from 'vitest'
import { buildContent, helpContent } from './content'
import { createIndex, snippetOf } from './search'

const content = buildContent(
  'en',
  {
    './content/en/index.md': '# Help\n\nStart here.\n',
    './content/en/charts/nodes/source.md':
      '# Source\n\nReads results.\n\n## Settings\n\n### Include warmup samples\n\nAlso reads the warmup samples.\n',
    './content/en/glossary.md': '# Glossary\n\n## Sample\n\nOne repetition of a case execution.\n',
  },
  {},
)

describe('help search', () => {
  const index = createIndex(content)

  it('leads to the section of a hit', () => {
    const [hit] = index.search('warmup')
    expect(hit).toMatchObject({
      path: 'charts/nodes/source',
      slug: 'include-warmup-samples',
      page: 'Source',
      heading: 'Include warmup samples',
    })
    expect(hit?.snippet).toContain('warmup')
  })

  it('finds words by their start and needs all words', () => {
    expect(index.search('repet').map((hit) => hit.slug)).toEqual(['sample'])
    expect(index.search('repetition warmup')).toEqual([])
  })

  it('ranks page titles first', () => {
    expect(index.search('source')[0]).toMatchObject({ path: 'charts/nodes/source', slug: '' })
  })

  it('finds nothing for an empty query', () => {
    expect(index.search('  ')).toEqual([])
  })

  it('searches the bundled help', () => {
    const hits = createIndex(helpContent('en')).search('run filter')
    expect(hits.some((hit) => hit.path === 'charts/nodes/source' && hit.slug === 'run-filter')).toBe(true)
  })
})

describe('snippets', () => {
  it('show the text around the first match', () => {
    const text = `${'word '.repeat(60)}needle ${'more '.repeat(60)}`
    const snippet = snippetOf(text, ['needle'])
    expect(snippet).toMatch(/^… /)
    expect(snippet).toContain('needle')
    expect(snippet).toMatch(/ …$/)
    expect(snippetOf('short text', ['x'])).toBe('short text')
  })
})
