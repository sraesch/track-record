import { TextField } from '@graphite/react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import { PageHeader } from '../pages/PageHeader'
import { Alert, TextLink } from '../ui'
import { type HelpContent, type HelpNode, helpContent, helpUrl } from './content'
import { HelpMarkdown } from './HelpMarkdown'
import { createIndex, type HelpHit, type HelpIndex } from './search'
import './help.css'

const indexes = new WeakMap<HelpContent, HelpIndex>()

/** The search index of the content, built when it is first needed. */
function indexOf(content: HelpContent): HelpIndex {
  let index = indexes.get(content)
  if (!index) {
    index = createIndex(content)
    indexes.set(content, index)
  }
  return index
}

/** Every node of the tree by its path. */
function nodesByPath(root: HelpNode): Map<string, HelpNode> {
  const nodes = new Map<string, HelpNode>()
  const add = (node: HelpNode) => {
    nodes.set(node.path, node)
    node.children.forEach(add)
  }
  add(root)
  return nodes
}

/** Whether `path` is `ancestor` or lies below it. */
const within = (path: string, ancestor: string) =>
  ancestor === '' || path === ancestor || path.startsWith(`${ancestor}/`)

/**
 * The help (ADR 0025): the page tree on the side, search on top, and the
 * page of the URL (`/help/<path>#<section>`) or the hits of `?q=`.
 */
export function HelpView() {
  const { t, i18n } = useTranslation()
  const path = (useParams()['*'] ?? '').replace(/^\/+|\/+$/g, '')
  const [searchParams, setSearchParams] = useSearchParams()
  const query = searchParams.get('q') ?? ''
  const content = helpContent(i18n.language)
  const nodes = useMemo(() => nodesByPath(content.tree), [content])
  const page = content.pages.get(path)

  const setQuery = (next: string) =>
    setSearchParams(
      (params) => {
        if (next === '') params.delete('q')
        else params.set('q', next)
        return params
      },
      { replace: true },
    )

  return (
    <div className="tr-help">
      <nav className="tr-help-nav" aria-label={t('help.navLabel')}>
        <HelpTree root={content.tree} current={path} />
      </nav>
      <div className="tr-help-main">
        <search className="tr-help-search">
          <TextField
            type="search"
            icon="search"
            label={t('help.searchLabel')}
            hideLabel
            placeholder={t('help.searchPlaceholder')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </search>
        {query.trim() !== '' ? (
          <SearchResults query={query} hits={indexOf(content).search(query)} />
        ) : page ? (
          <>
            <Breadcrumbs path={path} nodes={nodes} />
            <PageHeader title={page.title} />
            <ScrollToSection key={path} />
            <HelpMarkdown content={content} page={page} />
          </>
        ) : nodes.has(path) ? (
          <FolderPage node={nodes.get(path)!} nodes={nodes} />
        ) : (
          <>
            <PageHeader title={t('help.notWrittenTitle')} />
            <Alert tone="info">
              {t('help.notWritten')} <TextLink to={helpUrl('')}>{t('help.backToStart')}</TextLink>
            </Alert>
          </>
        )}
      </div>
    </div>
  )
}

/** Scrolls to the heading of the URL's #section and focuses it (React Router does not). */
function ScrollToSection() {
  const { hash } = useLocation()
  useEffect(() => {
    if (!hash) {
      // The main area scrolls, not the window (AppLayout).
      document.querySelector('main')?.scrollTo?.({ top: 0 })
      return
    }
    const target = document.getElementById(decodeURIComponent(hash.slice(1)))
    if (!target) return
    target.scrollIntoView?.({ block: 'start' })
    target.focus({ preventScroll: true })
  }, [hash])
  return null
}

/** The way from the start page to the page shown. */
function Breadcrumbs({ path, nodes }: { path: string; nodes: Map<string, HelpNode> }) {
  const { t } = useTranslation()
  if (path === '') return null
  const parts = path.split('/')
  const ancestors = parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('/'))
  return (
    <nav className="tr-help-breadcrumbs" aria-label={t('help.breadcrumbs')}>
      <ol>
        <li>
          <TextLink to={helpUrl('')}>{nodes.get('')?.title ?? t('help.title')}</TextLink>
        </li>
        {ancestors.map((ancestor) => {
          const node = nodes.get(ancestor)
          if (!node) return null
          return (
            <li key={ancestor}>
              {node.page ? <TextLink to={helpUrl(ancestor)}>{node.title}</TextLink> : node.title}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/** A folder without an index.md: the list of its pages. */
function FolderPage({ node, nodes }: { node: HelpNode; nodes: Map<string, HelpNode> }) {
  return (
    <>
      <Breadcrumbs path={node.path} nodes={nodes} />
      <PageHeader title={node.title} />
      <ul className="tr-help-folder">
        {node.children.map((child) => (
          <li key={child.path}>
            <TextLink to={helpUrl(child.path)}>{child.title}</TextLink>
          </li>
        ))}
      </ul>
    </>
  )
}

/** The pages as a tree; folders on the way to the current page are open. */
function HelpTree({ root, current }: { root: HelpNode; current: string }) {
  const { t } = useTranslation()
  // Folders the reader opened or closed; the others follow the current page.
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(new Map())
  const isOpen = (node: HelpNode) => toggled.get(node.path) ?? within(current, node.path)

  const item = (node: HelpNode): ReactNode => {
    const open = isOpen(node)
    const folder = node.children.length > 0
    const label = node.page ? (
      <Link
        to={helpUrl(node.path)}
        className="tr-help-nav-link"
        aria-current={node.path === current ? 'page' : undefined}
      >
        {node.title}
      </Link>
    ) : (
      <span className="tr-help-nav-folder">{node.title}</span>
    )
    return (
      <li key={node.path}>
        <div className="tr-help-nav-row">
          {folder ? (
            <button
              type="button"
              className="tr-help-nav-toggle"
              aria-expanded={open}
              aria-label={t(open ? 'help.collapse' : 'help.expand', { title: node.title })}
              onClick={() => setToggled((map) => new Map(map).set(node.path, !open))}
            >
              {open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
            </button>
          ) : (
            <span className="tr-help-nav-toggle" aria-hidden />
          )}
          {label}
        </div>
        {folder && open && <ul>{node.children.map(item)}</ul>}
      </li>
    )
  }

  return (
    <ul className="tr-help-tree">
      <li>
        <div className="tr-help-nav-row">
          <span className="tr-help-nav-toggle" aria-hidden />
          <Link
            to={helpUrl('')}
            className="tr-help-nav-link"
            aria-current={current === '' ? 'page' : undefined}
          >
            {root.title}
          </Link>
        </div>
      </li>
      {root.children.map(item)}
    </ul>
  )
}

/** Marks the words of `terms` in `text` (as React elements, never HTML). */
function Marked({ text, terms }: { text: string; terms: string[] }) {
  const words = terms.filter((term) => term.length > 0)
  if (words.length === 0) return <>{text}</>
  const escaped = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const parts = text.split(new RegExp(`(${escaped.join('|')})`, 'gi'))
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? <mark key={i}>{part}</mark> : <Fragment key={i}>{part}</Fragment>,
      )}
    </>
  )
}

/** The hits of a search, each leading to its section. */
function SearchResults({ query, hits }: { query: string; hits: HelpHit[] }) {
  const { t } = useTranslation()
  return (
    <section aria-labelledby="tr-help-results">
      <PageHeader title={t('help.searchTitle')} />
      <h2 id="tr-help-results" className="title-3 ui-heading">
        {hits.length === 0
          ? t('help.noResults', { query })
          : t('help.results', { count: hits.length, query })}
      </h2>
      <ol className="tr-help-results">
        {hits.map((hit) => (
          <li key={`${hit.path}#${hit.slug}`}>
            <Link to={helpUrl(hit.path, hit.slug || undefined)} className="ui-link tr-help-result-title">
              {hit.heading ? `${hit.page} › ${hit.heading}` : hit.page}
            </Link>
            <p className="ui-text ui-secondary">
              <Marked text={hit.snippet} terms={hit.terms} />
            </p>
          </li>
        ))}
      </ol>
    </section>
  )
}
