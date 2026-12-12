// The screenshots of the pages in built-in-charts/ (trends, compare,
// series), on the seeded nightly runs (scripts/seed.ts) of pixel-8-lab-1
// with meshopt at 20 Mbit/s. Each opens the page of a built-in chart with
// its values in the address, as a user would after Apply.
import type { Page } from 'playwright'
import { app, around, box, type Shot } from '../lib.ts'
import { keepMouse } from './visualizations.ts'

/** Where the images of the pages in built-in-charts/ go. */
const images = 'built-in-charts/images'

const api = (path: string) => `${app.url}/ui/api/v1${path}`

/** The nightly runs of the seeded device with meshopt at 20 Mbit/s, as run filter fields. */
const nightly = {
  suite: 'streaming-nightly',
  triggered_by: 'nightly',
  client_device: 'pixel-8-lab-1',
  param: ['pipeline=meshopt', 'bandwidth=20'],
}

/** One case of `nightly`: the smaller model. */
const engineBlock = { ...nightly, asset: 'engine-block.glb' }

type Filter = Record<string, string | number | string[]>

/** The address parameters of a run filter variable. */
function filterParams(name: string, filter: Filter): string[] {
  return Object.entries(filter).flatMap(([field, value]) =>
    (Array.isArray(value) ? value : [value]).map(
      (v) => `v.${name}.${field}=${encodeURIComponent(String(v))}`,
    ),
  )
}

/** The address of a built-in chart with these values. */
function chartPath(
  name: 'trends' | 'compare' | 'series',
  filters: Record<string, Filter>,
  values: Record<string, string | string[]> = {},
): string {
  const params = [
    ...Object.entries(filters).flatMap(([variable, filter]) => filterParams(variable, filter)),
    ...Object.entries(values).flatMap(([variable, value]) =>
      (Array.isArray(value) ? value : [value]).map((v) => `v.${variable}=${encodeURIComponent(v)}`),
    ),
  ]
  return `/${name}?${params.join('&')}`
}

type RunList = { runs: { id: string }[] }

/** The ID of the newest run that these run list filters find. */
async function runId(page: Page, query: string): Promise<string> {
  const list = (await (await page.request.get(api(`/runs?${query}&limit=1`))).json()) as RunList
  const id = list.runs[0]?.id
  if (!id) throw new Error(`no run for ${query}: seed the stack first (npm run seed)`)
  return id
}

/** The nightly run of release v1.4.0, the first one. */
const releaseRun = (page: Page) =>
  runId(page, 'suite=streaming-nightly&triggered_by=nightly&sut_tag=v1.4.0')

/** The first nightly run of the new scenario version, on 2026-11-15. */
const newScenarioRun = (page: Page) =>
  runId(
    page,
    'suite=streaming-nightly&triggered_by=nightly&started_after=2026-11-15T00:00:00Z&started_before=2026-11-16T00:00:00Z',
  )

/** Opens the page with the side menu collapsed and returns the section of the chart once it is drawn. */
async function open(page: Page, path: string, drawn: 'canvas' | 'table') {
  await page.goto(`${app.url}${path}`)
  await page.getByRole('button', { name: 'Collapse navigation' }).click()
  const chart = page.getByRole('region', { name: 'Chart', exact: true })
  await chart.locator(drawn).first().waitFor({ timeout: 60_000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(800)
  await chart.evaluate((element) => element.scrollIntoView({ block: 'start' }))
  return chart
}

/**
 * Compare along device.name against pixel-8-lab-1, for the latest two
 * nightly runs with meshopt at 20 Mbit/s. The table is wider than the page
 * (its column Group holds the whole matching key, assets with their
 * hashes), so it is scrolled to the compared attribute (`start`) or to its
 * last column (`end`), where the differences are.
 */
async function compareDevices(page: Page, at: 'start' | 'end') {
  const { client_device: _, ...allDevices } = nightly
  const path = chartPath(
    'compare',
    {
      filter: { ...allDevices, latest_runs: 2 },
      reference: { ...allDevices, latest_runs: 2, client_device: 'pixel-8-lab-1' },
    },
    { metric: 'load_time', along: 'device.name' },
  )
  const chart = await open(page, path, 'table')
  await chart.locator('table').evaluate((table, at) => {
    let scroller = table.parentElement
    while (scroller && scroller.scrollWidth <= scroller.clientWidth) scroller = scroller.parentElement
    if (!scroller) return
    if (at === 'end') {
      scroller.scrollLeft = scroller.scrollWidth
      return
    }
    const compared = table.querySelectorAll('th')[1]
    if (!compared) return
    scroller.scrollLeft += compared.getBoundingClientRect().left - scroller.getBoundingClientRect().left
  }, at)
  await page.waitForTimeout(300)
  return around([await box(chart)], 0, page)
}

export const shots: Shot[] = [
  {
    file: `${images}/trends-chart.png`,
    viewport: { width: 1600, height: 1100 },
    take: async (page) => {
      const chart = await open(page, chartPath('trends', { filter: engineBlock }, { metric: 'load_time' }), 'canvas')
      return around([await box(chart)], 0, page)
    },
  },
  {
    file: `${images}/trends-relative.png`,
    viewport: { width: 1600, height: 1100 },
    take: async (page) => {
      const reference = await releaseRun(page)
      const path = chartPath(
        'trends',
        { filter: engineBlock },
        {
          metric: 'load_time',
          reference_run: reference,
          y: 'relative',
          low: 'relative_low',
          high: 'relative_high',
        },
      )
      const chart = await open(page, path, 'canvas')
      return around([await box(chart)], 0, page)
    },
  },
  {
    file: `${images}/compare-devices.png`,
    viewport: { width: 1600, height: 1100 },
    take: (page) => compareDevices(page, 'start'),
  },
  {
    file: `${images}/compare-differences.png`,
    viewport: { width: 1600, height: 1100 },
    take: (page) => compareDevices(page, 'end'),
  },
  {
    file: `${images}/compare-differs.png`,
    viewport: { width: 1600, height: 900 },
    take: async (page) => {
      const reference = await newScenarioRun(page)
      const path = chartPath(
        'compare',
        {
          filter: { ...engineBlock, latest_runs: 2 },
          reference: { ...engineBlock, run_id: reference },
        },
        { metric: 'load_time' },
      )
      const chart = await open(page, path, 'table')
      await chart.locator('.tr-charts-differs-mark').first().hover()
      keepMouse(page)
      const tip = page.getByRole('tooltip')
      await tip.waitFor()
      await page.waitForTimeout(300)
      return around([await box(chart), await box(tip)], { x: 0, y: 8 }, page)
    },
  },
  {
    file: `${images}/series-chart.png`,
    viewport: { width: 1600, height: 1100 },
    take: async (page) => {
      const path = chartPath('series', { filter: { ...nightly, latest_runs: 3 } }, { metric: 'series.fps' })
      const chart = await open(page, path, 'canvas')
      return around([await box(chart)], 0, page)
    },
  },
]
