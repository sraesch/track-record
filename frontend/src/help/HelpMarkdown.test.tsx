import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { ColorModeProvider } from '../ui'
import { buildContent, sourceRepository } from './content'
import { HelpMarkdown } from './HelpMarkdown'

// Links as the pages write them, on content made up for the test, so they
// do not depend on which pages are written.
const content = buildContent(
  'en',
  {
    './content/en/index.md': '# Help',
    './content/en/glossary.md': '# Glossary\n\n## Frame',
    './content/en/charts/source.md':
      '# Source\n\n[later](../missing.md) [glossary](../glossary.md#frame) ' +
      '[runs](../../../../../../docs/rest/runs.md#list-runs)',
  },
  {},
  {
    '../../../docs/rest/README.md': '# REST API\n\n[Runs](runs.md)',
    '../../../docs/rest/runs.md':
      '# Runs\n\n## List runs\n\n[frames](../../frontend/src/help/content/en/glossary.md#frame) ' +
      '[ADR 0004](../adr/0004-database-schema.md)',
  },
)

function renderPage(path: string) {
  render(
    <ColorModeProvider>
      <MemoryRouter>
        <HelpMarkdown content={content} page={content.pages.get(path)!} />
      </MemoryRouter>
    </ColorModeProvider>,
  )
}

describe('links of a help page', () => {
  it('lead to pages and mark those not written yet', () => {
    renderPage('charts/source')
    expect(screen.getByRole('link', { name: 'later' })).toHaveClass('tr-help-missing')
    expect(screen.getByRole('link', { name: 'glossary' })).toHaveAttribute(
      'href',
      '/help/glossary#frame',
    )
    expect(screen.getByRole('link', { name: 'runs' })).toHaveAttribute(
      'href',
      '/help/rest-api/runs#list-runs',
    )
  })

  it('lead from the REST API documentation into the help and out to GitHub', () => {
    renderPage('rest-api/runs')
    expect(screen.getByRole('link', { name: 'frames' })).toHaveAttribute(
      'href',
      '/help/glossary#frame',
    )
    expect(screen.getByRole('link', { name: /ADR 0004/ })).toHaveAttribute(
      'href',
      `${sourceRepository}docs/adr/0004-database-schema.md`,
    )
  })
})
