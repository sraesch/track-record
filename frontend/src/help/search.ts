import MiniSearch from 'minisearch'
import type { HelpContent } from './content'

// Full-text search over the help (ADR 0025): one document per section, so a
// hit leads to the heading it is under, not only to the page.

type SectionDoc = {
  id: string
  path: string
  slug: string
  page: string
  heading: string
  text: string
}

export type HelpHit = {
  path: string
  /** The anchor of the section; empty for the start of a page. */
  slug: string
  /** Title of the page. */
  page: string
  /** Heading of the section; empty for the start of a page. */
  heading: string
  /** Text around the first match. */
  snippet: string
  /** The words of the text that matched, for marking them. */
  terms: string[]
}

export type HelpIndex = {
  search: (query: string, limit?: number) => HelpHit[]
}

const snippetLength = 180

/** About `snippetLength` characters of `text` around the first of `terms`. */
export function snippetOf(text: string, terms: string[]): string {
  const lower = text.toLowerCase()
  const at = terms
    .map((term) => lower.indexOf(term.toLowerCase()))
    .filter((index) => index >= 0)
    .reduce((min, index) => Math.min(min, index), Infinity)
  if (!Number.isFinite(at) || text.length <= snippetLength) {
    return text.length <= snippetLength ? text : `${text.slice(0, snippetLength).trimEnd()} …`
  }
  let start = Math.max(0, at - 50)
  // Start at a word.
  if (start > 0) start = text.indexOf(' ', start) + 1 || start
  const end = Math.min(text.length, start + snippetLength)
  return `${start > 0 ? '… ' : ''}${text.slice(start, end).trim()}${end < text.length ? ' …' : ''}`
}

/** The search index of the help in one language. */
export function createIndex(content: HelpContent): HelpIndex {
  const index = new MiniSearch<SectionDoc>({
    fields: ['page', 'heading', 'text'],
    storeFields: ['path', 'slug', 'page', 'heading', 'text'],
    searchOptions: {
      boost: { page: 3, heading: 2 },
      prefix: true,
      fuzzy: (term) => (term.length > 4 ? 0.2 : false),
      combineWith: 'AND',
    },
  })
  const docs: SectionDoc[] = []
  for (const page of content.pages.values()) {
    for (const section of page.sections) {
      docs.push({
        id: `${page.path}#${section.slug}`,
        path: page.path,
        slug: section.slug,
        page: page.title,
        heading: section.slug === '' ? '' : section.title,
        text: section.text,
      })
    }
  }
  index.addAll(docs)

  return {
    search: (query, limit = 30) => {
      if (query.trim() === '') return []
      return index.search(query).slice(0, limit).map((result) => {
        const text = String(result.text ?? '')
        // The words as they appear in the text; MiniSearch reports matches
        // of prefixes and fuzzy hits by the indexed (lower-case) term.
        const terms = result.terms
        return {
          path: String(result.path),
          slug: String(result.slug),
          page: String(result.page),
          heading: String(result.heading),
          snippet: snippetOf(text, terms),
          terms,
        }
      })
    },
  }
}
