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
  sourceRepository,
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
  const page = {
    file: 'charts/nodes/source.md',
    source: 'frontend/src/help/content/en/charts/nodes/source.md',
    path: 'charts/nodes/source',
  }
  const exists = (path: string) =>
    ['glossary', 'charts', 'charts/nodes/source', 'rest-api', 'rest-api/runs'].includes(path)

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

  it('lead to the mounted REST API documentation, as on GitHub', () => {
    expect(
      resolveLink(page, '../../../../../../../docs/rest/runs.md#list-runs', exists),
    ).toEqual({ kind: 'page', path: 'rest-api/runs', hash: 'list-runs', exists: true })
    const rest = { source: 'docs/rest/runs.md', path: 'rest-api/runs' }
    expect(resolveLink(rest, 'README.md', exists)).toMatchObject({ path: 'rest-api', exists: true })
    expect(resolveLink(rest, './', exists)).toMatchObject({ path: 'rest-api', exists: true })
    expect(
      resolveLink(rest, '../../frontend/src/help/content/en/glossary.md#frame', exists),
    ).toMatchObject({ kind: 'page', path: 'glossary', hash: 'frame', exists: true })
  })

  it('open other files of the repository on GitHub', () => {
    const rest = { source: 'docs/rest/runs.md', path: 'rest-api/runs' }
    expect(resolveLink(rest, '../adr/0004-database-schema.md#runs', exists)).toEqual({
      kind: 'external',
      href: `${sourceRepository}docs/adr/0004-database-schema.md#runs`,
    })
    expect(resolveLink(rest, '../../backend/openapi/machine.json', exists)).toEqual({
      kind: 'external',
      href: `${sourceRepository}backend/openapi/machine.json`,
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
  it('shows mounted folders, ordered as their index links them', () => {
    const content = buildContent(
      'en',
      { './content/en/index.md': '# Help' },
      {},
      {
        '../../../docs/rest/README.md':
          '# REST API `/api/v1`\n\n| [Runs](runs.md) |\n| [Conventions](conventions.md#ids) |',
        '../../../docs/rest/conventions.md': '# Conventions\n\n## Ids',
        '../../../docs/rest/runs.md': '# Runs',
        '../../../docs/other/x.md': '# Not shown',
      },
    )
    expect(content.pages.get('rest-api')).toMatchObject({
      title: 'REST API',
      source: 'docs/rest/README.md',
    })
    const rest = content.tree.children.find((node) => node.path === 'rest-api')
    expect(rest?.children.map((node) => node.title)).toEqual(['Runs', 'Conventions'])
    expect([...content.pages.keys()].sort()).toEqual([
      '',
      'rest-api',
      'rest-api/conventions',
      'rest-api/runs',
    ])
  })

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
