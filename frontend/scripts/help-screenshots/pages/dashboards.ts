// The screenshots of dashboards.md. The dashboard is not saved: the app
// gets it from a fake answer to its request, so taking the pictures leaves
// the database as it was. It places two built-in charts, which run on the
// seeded data.
import type { Page } from 'playwright'
import type { components } from '../../../src/api/schema.d.ts'
import { app, around, box, seededFilter, type Shot } from '../lib.ts'

/** Where the images of the pages at the top of the help go. */
const images = 'images'

/** Id of the fake dashboard; far above the ids of saved ones. */
const id = 900

/**
 * Nightly streaming: a run filter and a metric for Trends, which takes
 * both by name, and the run filter for Series, whose metric is fixed.
 */
// Typed as the API answers, so that a change to it fails tsc here rather
// than giving wrong pictures (src/api/schema.d.ts, npm run generate:api).
const dashboard: components['schemas']['Dashboard'] = {
  id,
  revision: 4,
  title: 'Nightly streaming',
  description: 'Load time and frame rate of the nightly runs on one device.',
  created_at: '2026-11-02T08:00:00Z',
  updated_at: '2026-11-20T09:30:00Z',
  variables: [
    { name: 'filter', type: 'run_filter', default: seededFilter },
    { name: 'metric', type: 'metric', default: 'load_time' },
  ],
  placements: [
    { chart: { builtin: 'trends' }, layout: { x: 0, y: 0, w: 6, h: 5 } },
    {
      chart: { builtin: 'series' },
      layout: { x: 6, y: 0, w: 6, h: 5 },
      variables: { metric: 'series.fps' },
    },
  ],
  charts: [],
  problems: [],
}

/** Opens the fake dashboard, optionally for editing. */
async function open(page: Page, { edit = false } = {}) {
  await page.route(`**/ui/api/v1/dashboards/${id}`, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: dashboard })
      : route.abort(),
  )
  await page.goto(`${app.url}/dashboards/${id}${edit ? '?edit=1' : ''}`)
  await page.getByRole('button', { name: 'Collapse navigation' }).click()
}

/** Waits until both charts are drawn. */
async function chartsDrawn(page: Page) {
  const canvases = page.locator('.tr-dashboard-card canvas')
  await canvases.nth(1).waitFor({ timeout: 60_000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(800)
}

/** A section of the page by its heading. */
const section = (page: Page, title: string) =>
  page.locator('section', { has: page.getByRole('heading', { name: title, exact: true }) }).first()

export const shots: Shot[] = [
  {
    file: `${images}/dashboards-view.png`,
    viewport: { width: 1600, height: 1100 },
    take: async (page) => {
      await open(page)
      await chartsDrawn(page)
      return undefined
    },
  },
  {
    file: `${images}/dashboards-variables.png`,
    viewport: { width: 1100, height: 1400 },
    take: async (page) => {
      await open(page, { edit: true })
      return around([await box(section(page, 'Variables'))], 8, page)
    },
  },
  {
    file: `${images}/dashboards-placement.png`,
    viewport: { width: 1600, height: 1400 },
    take: async (page) => {
      await open(page, { edit: true })
      await page.getByRole('button', { name: 'Settings of Series' }).click()
      const panel = page.locator('aside.tr-dashboard-editor-panel')
      await panel.getByRole('heading', { name: 'Settings of Series' }).waitFor()
      return around([await box(section(page, 'Charts'))], 8, page)
    },
  },
]
