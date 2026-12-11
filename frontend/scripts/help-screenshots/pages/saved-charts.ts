// The screenshots of charts/saved-charts.md, and the saved chart that
// editor.ts opens too. The chart is not saved: the app gets it, its
// revisions and the list of charts from fake answers to its requests, so
// taking the pictures leaves the database as it was. Runs of the chart go
// to the server as runs of its spec, on the seeded data.
import type { Page } from 'playwright'
import type { components } from '../../../src/api/schema.d.ts'
import { app, around, box, chartImages, spec, type Shot } from '../lib.ts'
import { nightly } from './visualizations.ts'

type Chart = components['schemas']['Chart']
type ChartSummary = components['schemas']['ChartSummary']
type ChartRevision = components['schemas']['ChartRevision']

/** Id of the fake chart; far above the ids of saved ones. */
export const chartId = 900

/** The nodes from the load times to one bar per device and pipeline. */
function nodes(bandwidth: unknown) {
  return [
    { id: 'loads', type: 'source', metric: 'load_time', filter: nightly },
    {
      id: 'bandwidth',
      type: 'filter',
      input: 'loads',
      conditions: [{ attribute: 'param.bandwidth', op: '=', value: bandwidth }],
    },
    { id: 'pipelines', type: 'group', input: 'bandwidth', by: ['param.pipeline'] },
    { id: 'devices', type: 'group', input: 'pipelines', by: ['device.name'] },
    { id: 'samples', type: 'concatenate', input: 'devices' },
    { id: 'stats', type: 'reduce', input: 'samples', functions: ['mean', 'ci_low', 'ci_high'] },
    {
      id: 'bars',
      type: 'bar',
      input: 'stats',
      category: 'device.name',
      value: 'mean',
      low: 'ci_low',
      high: 'ci_high',
    },
  ]
}

/** Load time per device: the bandwidth is a variable since revision 3. */
const current = spec(nodes({ var: 'bandwidth' }), [
  { name: 'bandwidth', type: 'number', default: 20 },
])

const title = 'Load time per device'
const description =
  'Mean load time of the nightly runs per client device and pipeline, at one bandwidth.'

/** A saved chart as the API answers; typed, so that a change to it fails tsc. */
export function savedChart(
  id: number,
  chartSpec: { format: 1; variables: unknown[]; nodes: unknown[] },
  { revision = 3, dashboards = [{ id: 12, title: 'Nightly streaming' }] } = {},
): Chart {
  return {
    id,
    revision,
    title,
    description,
    created_at: '2026-11-02T08:00:00Z',
    updated_at: '2026-11-20T09:30:00Z',
    spec: chartSpec,
    valid: true,
    problems: [],
    dashboards,
  }
}

/** The revisions of the fake chart, newest first. */
const revisions: ChartRevision[] = [
  { revision: 3, title, description, created_at: '2026-11-20T09:30:00Z', spec: current },
  {
    revision: 2,
    title,
    description: 'Mean load time of the nightly runs per client device and pipeline, at 20 Mbit/s.',
    created_at: '2026-11-12T16:05:00Z',
    spec: spec(nodes(20)),
  },
  {
    revision: 1,
    title: 'Load times',
    description: '',
    created_at: '2026-11-02T08:00:00Z',
    spec: spec(nodes(20).filter((n) => n.id !== 'pipelines').map((n) =>
      n.id === 'devices' ? { ...n, input: 'bandwidth' } : n,
    )),
  },
]

/**
 * Answers the app's requests for a fake chart: the chart, its revisions,
 * and its runs, which run its spec. Every other request to it (a save, a
 * restore, a delete) is aborted, so nothing reaches the database.
 */
export async function fakeChart(page: Page, chart: Chart) {
  const base = `**/ui/api/v1/charts/${chart.id}`
  await page.route(base, (route) =>
    route.request().method() === 'GET' ? route.fulfill({ json: chart }) : route.abort(),
  )
  await page.route(`${base}/revisions`, (route) => route.fulfill({ json: revisions }))
  await page.route(`${base}/run`, async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>
    const response = await route.fetch({
      url: `${app.url}/ui/api/v1/charts/run`,
      postData: JSON.stringify({ ...body, spec: chart.spec }),
    })
    await route.fulfill({ response })
  })
}

/** The built-in charts as the server lists them, then three saved ones. */
async function fakeList(page: Page) {
  await page.route('**/ui/api/v1/charts', async (route) => {
    if (route.request().method() !== 'GET') return route.abort()
    const response = await route.fetch()
    const listed = (await response.json()) as ChartSummary[]
    const saved: ChartSummary[] = [
      {
        id: chartId,
        revision: 3,
        title,
        description,
        created_at: '2026-11-02T08:00:00Z',
        updated_at: '2026-11-20T09:30:00Z',
      },
      {
        id: chartId + 1,
        revision: 1,
        title: 'Frame rate per bandwidth',
        description: 'Median frame rate while loading, one line per pipeline, a panel per bandwidth.',
        created_at: '2026-11-14T10:12:00Z',
        updated_at: '2026-11-14T10:12:00Z',
      },
      {
        id: chartId + 2,
        revision: 5,
        title: 'Transferred bytes per asset',
        description: 'Bytes transferred until each asset is loaded, per pipeline.',
        created_at: '2026-10-28T13:40:00Z',
        updated_at: '2026-11-18T15:22:00Z',
      },
    ]
    await route.fulfill({ json: [...listed.filter((c) => c.builtin), ...saved] })
  })
}

/** Opens the page of the fake chart and waits until its chart is drawn. */
async function openChart(page: Page) {
  await fakeChart(page, savedChart(chartId, current))
  await page.goto(`${app.url}/charts/${chartId}`)
  await page.getByRole('button', { name: 'Collapse navigation' }).click()
  await page.locator('.tr-page canvas').first().waitFor({ timeout: 60_000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(800)
}

export const shots: Shot[] = [
  {
    file: `${chartImages}/saved-charts-list.png`,
    viewport: { width: 1400, height: 900 },
    take: async (page) => {
      await fakeList(page)
      await page.goto(`${app.url}/charts`)
      await page.getByRole('button', { name: 'Collapse navigation' }).click()
      const table = page.getByRole('table', { name: 'Charts' })
      await table.getByText('Transferred bytes per asset').waitFor()
      const heading = page.getByRole('heading', { name: 'Charts', exact: true })
      return around([await box(heading), await box(table)], 16, page)
    },
  },
  {
    file: `${chartImages}/saved-charts-page.png`,
    viewport: { width: 1400, height: 1150 },
    take: async (page) => {
      await openChart(page)
      const back = page.getByRole('link', { name: 'Charts', exact: true }).last()
      const chart = page.locator('section', {
        has: page.getByRole('heading', { name: 'Chart', exact: true }),
      })
      return around([await box(back), await box(chart.last())], 16, page)
    },
  },
  {
    file: `${chartImages}/saved-charts-export.png`,
    viewport: { width: 1400, height: 900 },
    take: async (page) => {
      await openChart(page)
      await page.getByRole('button', { name: 'Export' }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByRole('button', { name: 'Download' }).waitFor()
      await page.waitForTimeout(300)
      return around([await box(dialog)], 0, page)
    },
  },
  {
    file: `${chartImages}/saved-charts-history.png`,
    viewport: { width: 1400, height: 900 },
    take: async (page) => {
      await openChart(page)
      await page.getByRole('button', { name: 'History' }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByRole('button', { name: /^Revision 2/ }).click()
      await dialog.getByRole('button', { name: 'Restore revision 2' }).waitFor()
      await page.waitForTimeout(300)
      return around([await box(dialog)], 0, page)
    },
  },
]
