import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, describe, expect, it } from 'vitest'
import { renderApp } from '../test/render'

describe('help', () => {
  // HelpPage loads HelpView lazily, and with it every page and image of the
  // help. Transforming them on the first import took over the 3 s of
  // findBy in a full run; load them first, so the tests wait for rendering.
  beforeAll(() => import('./HelpView'))

  it('opens from the app bar with the start page and the page tree', async () => {
    const user = userEvent.setup()
    const router = renderApp('/runs')
    await user.click(within(screen.getByRole('banner')).getByRole('link', { name: 'Help' }))
    expect(router.state.location.pathname).toBe('/help')
    expect(await screen.findByRole('heading', { level: 1, name: 'Help' })).toBeInTheDocument()
    const tree = screen.getByRole('navigation', { name: 'Help pages' })
    expect(within(tree).getByRole('link', { name: 'Help' })).toHaveAttribute('aria-current', 'page')
    expect(within(tree).getByRole('link', { name: 'Glossary' })).toBeInTheDocument()
    expect(within(tree).getByRole('link', { name: 'Charts' })).toBeInTheDocument()
  })

  it('has no side menu of the app, which comes back on leaving the help', async () => {
    const user = userEvent.setup()
    const router = renderApp('/help')
    await screen.findByRole('navigation', { name: 'Help pages' })
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /navigation$/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Track Record home' }))
    expect(router.state.location.pathname).toBe('/runs')
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument()
  })

  it('shows a page with anchors for its sections', async () => {
    renderApp('/help/glossary#sample')
    expect(await screen.findByRole('heading', { level: 1, name: 'Glossary' })).toBeInTheDocument()
    expect(document.title).toBe('Glossary · Track Record')
    const sample = screen.getByRole('heading', { level: 2, name: /^Sample/ })
    expect(sample).toHaveAttribute('id', 'sample')
    expect(sample).toHaveFocus()
    expect(within(sample).getByRole('link', { name: 'Link to this section' })).toHaveAttribute(
      'href',
      '/help/glossary#sample',
    )
  })

  it('follows links between pages', async () => {
    const user = userEvent.setup()
    const router = renderApp('/help/charts')
    await screen.findByRole('heading', { level: 1, name: 'Charts' })
    expect(screen.getByRole('navigation', { name: /Where this page is/ })).toHaveTextContent('Help')
    expect(screen.getByRole('link', { name: 'Match' })).not.toHaveClass('tr-help-missing')
    await user.click(screen.getAllByRole('link', { name: 'frames' })[0]!)
    expect(router.state.location.pathname).toBe('/help/glossary')
    expect(router.state.location.hash).toBe('#frame')
    expect(await screen.findByRole('heading', { level: 1, name: 'Glossary' })).toBeInTheDocument()
  })

  it('draws a mermaid block of a page as a diagram', async () => {
    renderApp('/help/charts/groups-and-levels')
    const diagram = await screen.findByTestId('mermaid')
    expect(diagram).toHaveTextContent('flowchart LR')
    expect(diagram).toHaveTextContent('param.pipeline: draco')
  })

  it('shows the images of a page', async () => {
    localStorage.setItem('track-record.color-mode', 'light')
    renderApp('/help/charts/nodes/source')
    const image = await screen.findByRole('img', { name: /The Add node list/ })
    expect(image.getAttribute('src')).toMatch(/source-add\.png/)
  })

  it('shows the images in the dark theme', async () => {
    localStorage.setItem('track-record.color-mode', 'dark')
    renderApp('/help/charts/nodes/source')
    const image = await screen.findByRole('img', { name: /The Add node list/ })
    expect(image.getAttribute('src')).toMatch(/source-add\.dark\.png/)
  })

  it('searches and leads to the section of a hit', async () => {
    const user = userEvent.setup()
    const router = renderApp('/help')
    const search = await screen.findByRole('searchbox', { name: 'Search the help' })
    await user.type(search, 'warmup')
    expect(router.state.location.search).toBe('?q=warmup')
    expect(await screen.findByRole('heading', { level: 2, name: /results for “warmup”/ })).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Source › Include warmup samples' }))
    expect(router.state.location.pathname).toBe('/help/charts/nodes/source')
    expect(router.state.location.hash).toBe('#include-warmup-samples')
  })

  it('says when nothing is found', async () => {
    renderApp('/help?q=zzzzqqq')
    expect(await screen.findByRole('heading', { name: 'Nothing found for “zzzzqqq”. Try fewer or shorter words.' })).toBeInTheDocument()
  })

  it('shows the REST API documentation from docs/rest', async () => {
    renderApp('/help/rest-api/lifecycle')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Invalidating and deleting runs' }),
    ).toBeInTheDocument()
    const breadcrumbs = screen.getByRole('navigation', { name: 'Where this page is in the help' })
    expect(within(breadcrumbs).getByRole('link', { name: 'REST API' })).toHaveAttribute(
      'href',
      '/help/rest-api',
    )
  })

  it('says when a page is not written yet', async () => {
    renderApp('/help/derived-metrics/dsl')
    expect(await screen.findByRole('heading', { level: 1, name: 'Not written yet' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to the start page of the help.' })).toHaveAttribute('href', '/help')
  })

  it('lists the pages of a folder without its own page', async () => {
    renderApp('/help/charts/nodes')
    expect(await screen.findByRole('heading', { level: 1, name: 'Nodes' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveTextContent('Source')
  })
})
