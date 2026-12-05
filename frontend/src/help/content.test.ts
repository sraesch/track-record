import { describe, expect, it } from 'vitest'
import {
  buildContent,
  buildTree,
  darkImageFile,
  helpContent,
  isDarkImageFile,
  parseFrontMatter,
  parsePage,
  resolveImageFile,
  resolveLink,
  slugify,
  Slugger,
  splitSections,
} from './content'

describe('slugs', () => {
  it('match the anchors GitHub gives headings', () => {
    expect(slugify('Use variables')).toBe('use-variables')
    expect(slugify("In the chart's JSON")).toBe('in-the-charts-json')
    expect(slugify('Unit and unit of x')).toBe('unit-and-unit-of-x')
    expect(slugify('What is `series.fps`?')).toBe('what-is-seriesfps')
    expect(slugify('Größe & Einheit')).toBe('größe--einheit')
  })

  it('number repeated headings', () => {
    const slugger = new Slugger()
    expect(['Notes', 'Notes', 'Notes', 'Notes 1'].map((t) => slugger.slug(t))).toEqual([
      'notes',
      'notes-1',
      'notes-2',
      'notes-1-1',
    ])
  })
})

describe('pages', () => {
  it('read front matter', () => {
    expect(parseFrontMatter('---\norder: 3\ntitle: "Hi"\n---\n# X\n')).toEqual({
      data: { order: '3', title: 'Hi' },
      content: '# X\n',
    })
    expect(parseFrontMatter('# X\n---\n')).toEqual({ data: {}, content: '# X\n---\n' })
  })

  it('take the title from the first heading and leave it out of the body', () => {
    const page = parsePage('charts/nodes/source.md', '---\norder: 1\n---\n\n# Source\n\nText.\n')
    expect(page).toMatchObject({
      path: 'charts/nodes/source',
      title: 'Source',
      order: 1,
      body: 'Text.\n',
      titleSlug: 'source',
    })
  })

  it('map index files to their folder', () => {
    expect(parsePage('index.md', '# Help').path).toBe('')
    expect(parsePage('charts/index.md', '# Charts').path).toBe('charts')
  })

  it('split into sections by heading, outside code blocks', () => {
    const sections = splitSections(
      '# Title\n\nIntro **bold** [link](x.md).\n\n## One\n\n```\n# not a heading\n```\n\n### Two `code`\n\n| a | b |\n|---|---|\n| 1 | 2 |\n',
    )
    expect(sections.map(({ slug, title, depth }) => ({ slug, title, depth }))).toEqual([
      { slug: '', title: 'Title', depth: 1 },
      { slug: 'one', title: 'One', depth: 2 },
      { slug: 'two-code', title: 'Two code', depth: 3 },
    ])
    expect(sections[0]?.text).toBe('Intro bold link.')
    expect(sections[1]?.text).toContain('# not a heading')
    expect(sections[2]?.text).toBe('a b 1 2')
  })

  it('form a tree by folder, sorted by order and title', () => {
    const tree = buildTree([
      parsePage('index.md', '# Help'),
      parsePage('glossary.md', '---\norder: 90\n---\n# Glossary'),
      parsePage('charts/index.md', '---\norder: 10\n---\n# Charts'),
      parsePage('charts/nodes/source.md', '# Source'),
      parsePage('charts/nodes/filter.md', '# Filter'),
    ])
    expect(tree.title).toBe('Help')
    expect(tree.children.map((n) => n.path)).toEqual(['charts', 'glossary'])
    const nodes = tree.children[0]?.children[0]
    expect(nodes).toMatchObject({ path: 'charts/nodes', title: 'Nodes', page: false })
    expect(nodes?.children.map((n) => n.title)).toEqual(['Filter', 'Source'])
  })
})

describe('links', () => {
  const page = { file: 'charts/nodes/source.md', path: 'charts/nodes/source' }
  const exists = (path: string) => ['glossary', 'charts', 'charts/nodes/source'].includes(path)

  it('lead to help pages and their sections', () => {
    expect(resolveLink(page, '../../glossary.md#frame', exists)).toEqual({
      kind: 'page',
      path: 'glossary',
      hash: 'frame',
      exists: true,
    })
    expect(resolveLink(page, '../index.md', exists)).toMatchObject({ path: 'charts', exists: true })
    expect(resolveLink(page, 'match.md', exists)).toMatchObject({
      path: 'charts/nodes/match',
      exists: false,
    })
    expect(resolveLink(page, '#use-variables', exists)).toMatchObject({
      path: 'charts/nodes/source',
      hash: 'use-variables',
    })
    expect(resolveLink(page, '/help/glossary#sample', exists)).toMatchObject({
      kind: 'page',
      path: 'glossary',
      hash: 'sample',
    })
  })

  it('keep views of the app and other sites', () => {
    expect(resolveLink(page, '/charts?x=1', exists)).toEqual({ kind: 'app', to: '/charts?x=1' })
    expect(resolveLink(page, 'https://example.com/a.md', exists)).toEqual({
      kind: 'external',
      href: 'https://example.com/a.md',
    })
    expect(resolveLink(page, 'mailto:a@b.c', exists).kind).toBe('external')
  })

  it('resolve images next to the page', () => {
    expect(resolveImageFile(page, 'images/a.png')).toBe('charts/nodes/images/a.png')
    expect(resolveImageFile(page, '../../x.png')).toBe('x.png')
    expect(resolveImageFile(page, 'https://example.com/a.png')).toBeUndefined()
  })
})

describe('content', () => {
  it('is built per language from the bundled files', () => {
    const content = buildContent(
      'en',
      { './content/en/index.md': '# Help', './content/de/index.md': '# Hilfe' },
      { './content/en/images/a.png': '/assets/a.png' },
    )
    expect([...content.pages.keys()]).toEqual([''])
    const start = content.pages.get('')!
    expect(content.image(start, 'images/a.png')).toBe('/assets/a.png')
    expect(content.image(start, 'images/b.png')).toBeUndefined()
  })

  it('show the dark twin of an image in the dark theme', () => {
    const content = buildContent(
      'en',
      { './content/en/index.md': '# Help' },
      {
        './content/en/images/a.png': '/assets/a.png',
        './content/en/images/a.dark.png': '/assets/a.dark.png',
        './content/en/images/b.png': '/assets/b.png',
      },
    )
    const start = content.pages.get('')!
    expect(content.imageFiles).toEqual(['images/a.dark.png', 'images/a.png', 'images/b.png'])
    expect(content.image(start, 'images/a.png', 'light')).toBe('/assets/a.png')
    expect(content.image(start, 'images/a.png', 'dark')).toBe('/assets/a.dark.png')
    // Without a twin, the light image in both themes.
    expect(content.image(start, 'images/b.png', 'dark')).toBe('/assets/b.png')
    expect(content.image(start, 'images/c.png', 'dark')).toBeUndefined()
  })

  it('name dark twins next to the light image', () => {
    expect(darkImageFile('charts/images/a.png')).toBe('charts/images/a.dark.png')
    expect(darkImageFile('images/a.b.webp')).toBe('images/a.b.dark.webp')
    expect(isDarkImageFile('images/a.dark.png')).toBe(true)
    expect(isDarkImageFile('images/a.png')).toBe(false)
    expect(isDarkImageFile('images/dark.png')).toBe(false)
  })

  it('falls back to English', () => {
    expect(helpContent('fr').language).toBe('en')
    expect(helpContent('en-GB').pages.has('glossary')).toBe(true)
  })
})
