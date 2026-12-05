import { cx, useTheme } from '@graphite/react'
import type { Element, ElementContent, Root } from 'hast'
import { Link as LinkIcon } from 'lucide-react'
import { createElement, useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import Markdown, { type Components } from 'react-markdown'
import { Link } from 'react-router'
import remarkGfm from 'remark-gfm'
import { ExternalLink } from '../ui'
import { MermaidDiagram } from './MermaidDiagram'
import { type HelpContent, type HelpPage, helpUrl, resolveLink, Slugger } from './content'

const headings = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])

function textOf(node: ElementContent | Element): string {
  if (node.type === 'text') return node.value
  if (node.type === 'element') return node.children.map(textOf).join('')
  return ''
}

/**
 * Gives every heading the anchor GitHub gives it (the same as
 * `splitSections` in content.ts), so `#run-filter` finds its section.
 */
function headingIds(titleSlug: string | undefined) {
  return () => (tree: Root) => {
    const slugger = new Slugger()
    if (titleSlug) slugger.slug(titleSlug)
    const visit = (node: Root | Element) => {
      for (const child of node.children) {
        if (child.type !== 'element') continue
        if (headings.has(child.tagName)) {
          child.properties.id = slugger.slug(textOf(child).trim())
        } else {
          visit(child)
        }
      }
    }
    visit(tree)
  }
}

type Props = {
  content: HelpContent
  page: HelpPage
}

/**
 * A help page, rendered as React elements. The pages are ours, but HTML in
 * them is dropped as in attachments (ADR 0013). Links between pages stay
 * in the app; links to pages not written yet are marked.
 */
export function HelpMarkdown({ content, page }: Props) {
  const { t } = useTranslation()
  const { resolved: theme } = useTheme()
  const rehypePlugins = useMemo(() => [headingIds(page.titleSlug)], [page.titleSlug])

  const components = useMemo((): Components => {
    const heading =
      (tag: string) =>
      ({ id, children }: { id?: string; children?: ReactNode }) =>
        createElement(
          tag,
          { id, tabIndex: -1, className: 'tr-help-heading' },
          children,
          id && (
            <Link
              key="anchor"
              to={{ hash: `#${id}` }}
              className="tr-help-anchor"
              aria-label={t('help.linkToSection')}
              title={t('help.linkToSection')}
            >
              <LinkIcon size={14} aria-hidden />
            </Link>
          ),
        )

    return {
      a: ({ href, children }) => {
        if (!href) return <>{children}</>
        const target = resolveLink(page, href, (path) => content.pages.has(path))
        switch (target.kind) {
          case 'external':
            return (
              <ExternalLink href={target.href} target="_blank" rel="noopener noreferrer">
                {children}
              </ExternalLink>
            )
          case 'app':
            return (
              <Link className="ui-link" to={target.to}>
                {children}
              </Link>
            )
          case 'page':
            return (
              <Link
                className={cx('ui-link', !target.exists && 'tr-help-missing')}
                to={helpUrl(target.path, target.hash || undefined)}
                title={target.exists ? undefined : t('help.notWrittenLink')}
              >
                {children}
              </Link>
            )
        }
      },
      img: ({ src, alt }) => {
        const url = typeof src === 'string' ? content.image(page, src, theme) : undefined
        return url ? (
          <img className="tr-help-image" src={url} alt={alt ?? ''} loading="lazy" />
        ) : (
          <span className="tr-help-missing">{alt}</span>
        )
      },
      // A ```mermaid block is drawn as a diagram (ADR 0026).
      pre: ({ node, children }) => {
        const code = node?.children[0]
        if (code?.type === 'element' && code.tagName === 'code') {
          const classes = code.properties.className
          if (Array.isArray(classes) && classes.includes('language-mermaid')) {
            return <MermaidDiagram source={textOf(code).trim()} loading={t('common.loading')} />
          }
        }
        return <pre>{children}</pre>
      },
      h1: heading('h2'),
      h2: heading('h2'),
      h3: heading('h3'),
      h4: heading('h4'),
      h5: heading('h5'),
      h6: heading('h6'),
    }
  }, [content, page, t, theme])

  return (
    <div className="tr-help-markdown">
      <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={rehypePlugins} skipHtml components={components}>
        {page.body}
      </Markdown>
    </div>
  )
}
