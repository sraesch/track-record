import { describe, expect, it } from 'vitest'
import {
  darkImageFile,
  helpContent,
  helpLanguages,
  isDarkImageFile,
  resolveImageFile,
  resolveLink,
  sourceRepository,
} from './content'

// Files of the repository that pages may link to (opened on GitHub). The
// glob is lazy: it lists the files without reading them. A link to a file
// elsewhere fails until its folder is added here.
const repositoryFiles = new Set(
  Object.keys(
    import.meta.glob([
      '../../../docs/**/*',
      '../../../backend/README.md',
      '../../../backend/openapi/*.json',
      '../../../deploy/**/README.md',
    ]),
  ).map((key) => key.replace(/^(\.\.\/)+/, '')),
)

// Pages that are linked before they are written; their links are shown
// dashed. Remove a page from here when it is written.
const notWrittenYet = new Set<string>([])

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
        if (target.kind === 'external' && target.href.startsWith(sourceRepository)) {
          // A file of the repository, opened on GitHub: it has to exist.
          const file = target.href.slice(sourceRepository.length).replace(/#.*$/, '')
          if (!repositoryFiles.has(file)) {
            broken.push(`${href}: no file ${file}`)
          }
        }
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

  it('have every image in the light and the dark theme, and no image unused', () => {
    const used = new Set(
      pages.flatMap((page) => targets(page.body).images.map((src) => resolveImageFile(page, src))),
    )
    const files = new Set(content.imageFiles)
    const problems: string[] = []
    for (const file of files) {
      if (isDarkImageFile(file)) continue
      if (!files.has(darkImageFile(file))) problems.push(`${file}: no ${darkImageFile(file)}`)
      if (!used.has(file)) problems.push(`${file}: not used by any page`)
    }
    for (const file of files) {
      if (!isDarkImageFile(file)) continue
      const light = file.replace(/\.dark(\.[^./]+)?$/, '$1')
      if (!files.has(light)) problems.push(`${file}: no light image ${light}`)
    }
    expect(problems).toEqual([])
  })

  it('lists only pages that are still missing as not written', () => {
    expect([...notWrittenYet].filter((path) => content.pages.has(path))).toEqual([])
  })
})
