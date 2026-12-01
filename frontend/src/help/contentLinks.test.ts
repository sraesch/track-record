import { describe, expect, it } from 'vitest'
import { helpContent, helpLanguages, resolveLink } from './content'

// Pages that are linked before they are written; their links are shown
// dashed. Remove a page from here when it is written.
const notWrittenYet = new Set([
  'charts/nodes/filter',
  'charts/nodes/group',
  'charts/nodes/reduce',
  'charts/nodes/concatenate',
  'charts/nodes/match',
  'charts/nodes/combine',
  'charts/variables',
  'derived-metrics/dsl',
])

/** The targets of the links and images of a Markdown text, outside code. */
function targets(markdown: string) {
  const text = markdown.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '')
  const links: string[] = []
  const images: string[] = []
  for (const match of text.matchAll(/(!?)\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    ;(match[1] ? images : links).push(match[2] ?? '')
  }
  return { links, images }
}

describe.each(helpLanguages)('help pages (%s)', (language) => {
  const content = helpContent(language)
  const pages = [...content.pages.values()]

  it('have a start page', () => {
    expect(content.pages.has('')).toBe(true)
  })

  it.each(pages.map((page) => [page.file, page] as const))(
    '%s links to pages and sections that exist',
    (_, page) => {
      const broken: string[] = []
      for (const href of targets(page.body).links) {
        const target = resolveLink(page, href, (path) => content.pages.has(path))
        if (target.kind !== 'page') continue
        if (!target.exists) {
          if (!notWrittenYet.has(target.path)) broken.push(`${href}: no page ${target.path}`)
          continue
        }
        const linked = content.pages.get(target.path)!
        if (target.hash && !linked.sections.some((section) => section.slug === target.hash)) {
          broken.push(`${href}: no section #${target.hash} in ${target.path}`)
        }
      }
      for (const src of targets(page.body).images) {
        if (!content.image(page, src)) broken.push(`${src}: no image`)
      }
      expect(broken).toEqual([])
    },
  )

  it('lists only pages that are still missing as not written', () => {
    expect([...notWrittenYet].filter((path) => content.pages.has(path))).toEqual([])
  })
})
