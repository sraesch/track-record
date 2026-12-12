// The pages of the in-app help (ADR 0025): Markdown files under
// content/<language>/, bundled with the help chunk. The folders are the
// hierarchy, and the path of a file is its URL under /help:
//
//   content/en/index.md               → /help
//   content/en/glossary.md            → /help/glossary
//   content/en/charts/index.md        → /help/charts
//   content/en/charts/nodes/source.md → /help/charts/nodes/source#run-filter
//
// A page may start with front matter (`order:` sorts it among its siblings,
// `title:` overrides its first heading). Everything here is pure, so the
// links of every page can be checked in a test.
//
// Folders of the repository outside content/ are shown too, without a
// copy (`mountedFolders`): the REST API documentation in docs/rest/ is
// /help/rest-api. Links are resolved in the repository, as GitHub does, so
// a link from a help page to ../../../../../docs/rest/runs.md leads to
// /help/rest-api/runs, and one to a file the help does not show (an ADR)
// opens on GitHub.

import type { ThemeName } from '@graphite/react'
import { helpRoot } from './helpTopics'

export { helpRoot, helpUrl } from './helpTopics'

const markdownFiles: Record<string, string> = import.meta.glob(
  './content/**/*.md',
  { query: '?raw', import: 'default', eager: true },
)

// The Markdown of the mounted folders, keyed by their path from here.
const mountedMarkdown: Record<string, string> = import.meta.glob(
  '../../../docs/rest/*.md',
  { query: '?raw', import: 'default', eager: true },
)

const imageFiles: Record<string, string> = import.meta.glob(
  './content/**/*.{png,jpg,jpeg,gif,svg,webp}',
  { query: '?url', import: 'default', eager: true },
)

/** A part of a page that starts at a heading; the target of a deep link. */
export type HelpSection = {
  /** The anchor of the heading; empty for the start of the page. */
  slug: string
  title: string
  /** 1 for the page title, 2 for `##`, ... */
  depth: number
  /** The text of the section as plain words, for search. */
  text: string
}

export type HelpPage = {
  /** Its path under /help: "" for the start page, "charts/nodes/source". */
  path: string
  /** Its file under content/<language>/, e.g. "charts/nodes/source.md". */
  file: string
  /**
   * Its file in the repository, e.g.
   * "frontend/src/help/content/en/charts/nodes/source.md" or
   * "docs/rest/runs.md"; links are resolved from there.
   */
  source: string
  title: string
  order: number
  /** The Markdown to render: without front matter and the title heading. */
  body: string
  /**
   * The anchor of the title heading if it was taken out of `body`: later
   * headings with the same text get -1, -2, ... as on GitHub.
   */
  titleSlug?: string
  sections: HelpSection[]
}

/** A node of the page tree: a page, or a folder of pages. */
export type HelpNode = {
  path: string
  title: string
  order: number
  /** Whether a page exists at this path (a folder may have no index.md). */
  page: boolean
  children: HelpNode[]
}

export type HelpContent = {
  language: string
  pages: ReadonlyMap<string, HelpPage>
  tree: HelpNode
  /** The image files of the language, relative to content/<language>/. */
  imageFiles: readonly string[]
  /**
   * The URL of an image a page refers to, or undefined if it is missing. In
   * the dark theme, its dark twin (`a.dark.png` next to `a.png`) if there is one.
   */
  image: (page: HelpPage, src: string, theme?: ThemeName) => string | undefined
}

// --- Slugs ------------------------------------------------------------------

/**
 * The anchor of a heading as GitHub makes it, so links between the
 * Markdown files work on GitHub too: lower case, punctuation dropped,
 * spaces become dashes ("In the chart's JSON" → "in-the-charts-json").
 */
export function slugify(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replace(/ /g, '-')
}

/** Gives repeated headings of one page the anchors -1, -2, ... */
export class Slugger {
  private seen = new Map<string, number>()

  slug(text: string): string {
    const base = slugify(text)
    let slug = base
    let count = this.seen.get(base) ?? 0
    while (this.seen.has(slug)) {
      count += 1
      slug = `${base}-${count}`
    }
    this.seen.set(base, count)
    this.seen.set(slug, 0)
    return slug
  }
}

// --- Markdown to plain text ----------------------------------------------------

/** The text of inline Markdown, as it reads: no emphasis, links or code marks. */
export function inlineText(markdown: string): string {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(\*|_)(.+?)\1/g, '$2')
    .replace(/`([^`]*)`/g, '$1')
    .trim()
}

/** Plain words of a block of Markdown, for search. */
function plainText(lines: string[]): string {
  return lines
    .map((line) =>
      inlineText(
        line
          .replace(/^\s*(>\s*)+/, '')
          .replace(/^\s*([-*+]|\d+\.)\s+/, '')
          .replace(/^\s*```.*$/, '')
          .replace(/^\s*\|?[-:| ]+\|?\s*$/, '')
          .replace(/\|/g, ' '),
      ),
    )
    .filter((line) => line !== '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// --- Pages -----------------------------------------------------------------------

/** Splits optional front matter (`key: value` lines between `---`) from a page. */
export function parseFrontMatter(markdown: string): {
  data: Record<string, string>
  content: string
} {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(markdown)
  if (!match) return { data: {}, content: markdown }
  const data: Record<string, string> = {}
  for (const line of (match[1] ?? '').split(/\r?\n/)) {
    const pair = /^\s*([\w-]+)\s*:\s*(.*?)\s*$/.exec(line)
    if (pair?.[1] !== undefined) data[pair[1]] = (pair[2] ?? '').replace(/^(['"])(.*)\1$/, '$2')
  }
  return { data, content: markdown.slice(match[0].length) }
}

const headingPattern = /^(#{1,6})\s+(.+?)\s*#*\s*$/

/**
 * The sections of a page, one per heading (outside code blocks), with the
 * anchors the rendered headings get (`headingIds` in HelpMarkdown.tsx).
 */
export function splitSections(content: string): HelpSection[] {
  const slugger = new Slugger()
  const sections: Array<HelpSection & { lines: string[] }> = []
  let current: HelpSection & { lines: string[] } = {
    slug: '',
    title: '',
    depth: 1,
    text: '',
    lines: [],
  }
  sections.push(current)
  let fence: string | undefined
  for (const line of content.split(/\r?\n/)) {
    const fenceMatch = /^\s*(```|~~~)/.exec(line)
    if (fenceMatch) {
      fence = fence === undefined ? fenceMatch[1] : fence === fenceMatch[1] ? undefined : fence
      current.lines.push(line)
      continue
    }
    const heading = fence === undefined ? headingPattern.exec(line) : null
    if (!heading) {
      current.lines.push(line)
      continue
    }
    const depth = (heading[1] ?? '').length
    const title = inlineText(heading[2] ?? '')
    const slug = slugger.slug(title)
    const atStart =
      sections.length === 1 && current.title === '' && current.lines.every((l) => l.trim() === '')
    if (depth === 1 && atStart) {
      // The page title: its section is the start of the page.
      current.title = title
      continue
    }
    current = { slug, title, depth, text: '', lines: [] }
    sections.push(current)
  }
  return sections
    .map(({ lines, ...section }) => ({ ...section, text: plainText(lines) }))
    .filter((section) => section.title !== '' || section.text !== '')
}

/**
 * The page path of a file: "charts/index.md" → "charts", "index.md" → "".
 * A README.md is the index of its folder, as on GitHub.
 */
export function pagePath(file: string): string {
  const path = file.replace(/\.md$/, '')
  if (path === 'index' || path === 'README') return ''
  return path.replace(/\/(index|README)$/, '')
}

// --- Where files are -------------------------------------------------------------

/** Where links that leave the help open: the files on GitHub, as released. */
export const sourceRepository = 'https://github.com/sraesch/track-record/blob/main/'

/** The folder of the pages of a language in the repository. */
export const contentSource = (language: string) => `frontend/src/help/content/${language}/`

/** A folder of the repository that the help shows below a path of its own. */
export type MountedFolder = {
  /** The folder in the repository, e.g. "docs/rest/". */
  source: string
  /** Where its files are in the help, e.g. "rest-api/". */
  at: string
  /** Title and order of its index page among the top pages. */
  title: string
  order: number
}

/**
 * The folders shown in every language. Their pages have no front matter
 * (GitHub would show it): they are ordered as their index page links them.
 */
export const mountedFolders: readonly MountedFolder[] = [
  { source: 'docs/rest/', at: 'rest-api/', title: 'REST API', order: 40 },
]

/** The file in the help of a file of the repository, or undefined if the help does not show it. */
export function helpFileOf(source: string): string | undefined {
  const content = /^frontend\/src\/help\/content\/[^/]+\/(.*)$/.exec(source)
  if (content) return content[1]
  const mounted = mountedFolders.find((folder) => source.startsWith(folder.source))
  return mounted && mounted.at + source.slice(mounted.source.length)
}

/** "derived-metrics" → "Derived metrics", for folders without an index.md. */
function humanize(name: string): string {
  const words = name.replace(/[-_]+/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/**
 * One page from its file (relative to content/<language>/) and Markdown;
 * `source` is its file in the repository.
 */
export function parsePage(
  file: string,
  markdown: string,
  source = `${contentSource('en')}${file}`,
): HelpPage {
  const { data, content } = parseFrontMatter(markdown)
  const path = pagePath(file)
  const sections = splitSections(content)
  // The first `# ` heading is the title; the page header shows it.
  const titleLine = /^\s*#\s+(.+?)\s*#*\s*$/m.exec(content)
  const firstLine = content.split(/\r?\n/).find((line) => line.trim() !== '')
  const startsWithTitle = titleLine !== null && firstLine?.trim() === titleLine[0].trim()
  const title =
    data.title ||
    inlineText(titleLine?.[1] ?? '') ||
    humanize(path.split('/').pop() || 'help')
  const order = Number(data.order)
  return {
    path,
    file,
    source,
    title,
    order: Number.isFinite(order) && data.order !== undefined && data.order !== '' ? order : Infinity,
    body: startsWithTitle ? content.replace(titleLine[0], '').replace(/^\s+/, '') : content,
    titleSlug: startsWithTitle ? slugify(inlineText(titleLine[1] ?? '')) : undefined,
    sections,
  }
}

const byOrder = (a: HelpNode, b: HelpNode) =>
  a.order - b.order || a.title.localeCompare(b.title)

/** The page tree: folders hold their pages and subfolders, sorted by order, then title. */
export function buildTree(pages: Iterable<HelpPage>): HelpNode {
  const nodes = new Map<string, HelpNode>()
  const nodeAt = (path: string): HelpNode => {
    let node = nodes.get(path)
    if (!node) {
      const name = path.split('/').pop() ?? ''
      node = { path, title: humanize(name || 'help'), order: Infinity, page: false, children: [] }
      nodes.set(path, node)
      if (path !== '') {
        const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
        nodeAt(parent).children.push(node)
      }
    }
    return node
  }
  nodeAt('')
  for (const page of pages) {
    const node = nodeAt(page.path)
    node.title = page.title
    node.order = page.order
    node.page = true
  }
  const sort = (node: HelpNode) => {
    node.children.sort(byOrder)
    node.children.forEach(sort)
  }
  const root = nodeAt('')
  sort(root)
  return root
}

// --- Links -----------------------------------------------------------------------

/** Where a link in a help page leads. */
export type HelpLinkTarget =
  /** Another help page (or a section of this one); `exists` is false for pages not written yet. */
  | { kind: 'page'; path: string; hash: string; exists: boolean }
  /** A view of the app, e.g. "/charts". */
  | { kind: 'app'; to: string }
  /** Another site, or a mail address. */
  | { kind: 'external'; href: string }

/** Resolves "a/../b/./c" against a folder; undefined if it leaves the root. */
function resolvePath(folder: string, relative: string): string | undefined {
  const parts = folder ? folder.split('/') : []
  for (const segment of relative.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      if (parts.length === 0) return undefined
      parts.pop()
    } else {
      parts.push(segment)
    }
  }
  return parts.join('/')
}

const folderOf = (file: string) => (file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : '')

/**
 * Where a link of a page leads: relative links to `.md` files the help
 * shows become help pages (keeping their `#section`), other files of the
 * repository open on GitHub, absolute paths are views of the app, and
 * everything with a scheme stays external.
 */
export function resolveLink(
  page: Pick<HelpPage, 'source' | 'path'>,
  href: string,
  exists: (path: string) => boolean,
): HelpLinkTarget {
  if (/^[a-z][a-z\d+.-]*:/i.test(href) || href.startsWith('//')) {
    return { kind: 'external', href }
  }
  const hashAt = href.indexOf('#')
  const target = hashAt < 0 ? href : href.slice(0, hashAt)
  const hash = hashAt < 0 ? '' : href.slice(hashAt + 1)
  if (target === '') {
    return { kind: 'page', path: page.path, hash, exists: true }
  }
  if (target.startsWith('/')) {
    const inHelp = target === helpRoot || target.startsWith(`${helpRoot}/`)
    if (!inHelp) return { kind: 'app', to: href }
    const path = target.slice(helpRoot.length).replace(/^\/+|\/+$/g, '')
    return { kind: 'page', path, hash, exists: exists(path) }
  }
  const source = resolvePath(folderOf(page.source), target)
  if (source === undefined) return { kind: 'page', path: target, hash, exists: false }
  const folder = target.endsWith('/') || target.endsWith('.') || source === ''
  const file = helpFileOf(folder ? `${source}/` : source)
  if (file === undefined || (!folder && !file.endsWith('.md'))) {
    return { kind: 'external', href: `${sourceRepository}${source}${hashAt < 0 ? '' : `#${hash}`}` }
  }
  const path = pagePath(folder ? `${file}index.md` : file)
  return { kind: 'page', path, hash, exists: exists(path) }
}

/** The file of an image relative to content/<language>/, or undefined. */
export function resolveImageFile(page: Pick<HelpPage, 'file'>, src: string): string | undefined {
  if (/^[a-z][a-z\d+.-]*:/i.test(src) || src.startsWith('/')) return undefined
  return resolvePath(folderOf(page.file), src)
}

/**
 * The dark twin of an image file: `images/a.png` → `images/a.dark.png`.
 * Pages refer to the light one, which GitHub shows; the app shows the twin in
 * the dark theme.
 */
export function darkImageFile(file: string): string {
  return file.replace(/(\.[^./]+)?$/, (ext) => `.dark${ext}`)
}

/** Whether an image file is the dark twin of another. */
export const isDarkImageFile = (file: string) => /\.dark(\.[^./]+)?$/.test(file)

// --- Content by language ----------------------------------------------------------

/**
 * Builds the help of one language from files keyed
 * "./content/<language>/<file>", and the mounted folders from files keyed
 * by their path from here ("../../../docs/rest/runs.md").
 */
export function buildContent(
  language: string,
  markdown: Record<string, string>,
  images: Record<string, string>,
  mounted: Record<string, string> = {},
): HelpContent {
  const prefix = `./content/${language}/`
  const pages = new Map<string, HelpPage>()
  for (const [key, text] of Object.entries(markdown)) {
    if (!key.startsWith(prefix)) continue
    const file = key.slice(prefix.length)
    const page = parsePage(file, text, `${contentSource(language)}${file}`)
    pages.set(page.path, page)
  }
  for (const folder of mountedFolders) {
    for (const page of mountedPages(folder, mounted)) pages.set(page.path, page)
  }
  return {
    language,
    pages,
    tree: buildTree(pages.values()),
    imageFiles: Object.keys(images)
      .filter((key) => key.startsWith(prefix))
      .map((key) => key.slice(prefix.length))
      .sort(),
    image: (page, src, theme = 'light') => {
      const file = resolveImageFile(page, src)
      if (file === undefined) return undefined
      const light = images[`${prefix}${file}`]
      if (light === undefined || theme === 'light') return light
      return images[`${prefix}${darkImageFile(file)}`] ?? light
    },
  }
}

/** The pages of a mounted folder, ordered as its index page links them. */
function mountedPages(folder: MountedFolder, markdown: Record<string, string>): HelpPage[] {
  const pages: HelpPage[] = []
  for (const [key, text] of Object.entries(markdown)) {
    const source = key.replace(/^(\.\.\/)+/, '')
    if (!source.startsWith(folder.source)) continue
    pages.push(parsePage(helpFileOf(source)!, text, source))
  }
  const root = folder.at.replace(/\/$/, '')
  const index = pages.find((page) => page.path === root)
  if (index) {
    index.title = folder.title
    index.order = folder.order
    const linked = [...index.body.matchAll(/\]\(([^)\s#]+)/g)].map((match) => {
      const target = resolveLink(index, match[1] ?? '', () => true)
      return target.kind === 'page' ? target.path : undefined
    })
    for (const page of pages) {
      const at = linked.indexOf(page.path)
      if (page !== index && at >= 0) page.order = at
    }
  }
  return pages
}

/** The languages the help is written in. */
export const helpLanguages: readonly string[] = [
  ...new Set(Object.keys(markdownFiles).map((key) => key.split('/')[2] ?? '')),
].sort()

const fallbackLanguage = 'en'
const cache = new Map<string, HelpContent>()

/** The help in a language, or in English where it is not translated. */
export function helpContent(language: string): HelpContent {
  const base = language.split('-')[0] ?? ''
  const chosen = helpLanguages.includes(base) ? base : fallbackLanguage
  let content = cache.get(chosen)
  if (!content) {
    content = buildContent(chosen, markdownFiles, imageFiles, mountedMarkdown)
    cache.set(chosen, content)
  }
  return content
}
