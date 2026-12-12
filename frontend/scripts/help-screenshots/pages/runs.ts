// The screenshots of the pages in runs/ (index, run, case-execution,
// attachments), on the seeded runs (scripts/seed.ts): the baseline nightly
// run with its attachments, the nightly run of 2026-11-18 with a corrected
// case execution, and the case execution of city-block.glb at 20 Mbit/s on
// pixel-8-lab-1. Every write is refused, so the dialogs to mark a run
// invalid and to delete it are filled in but change nothing.
import type { Page } from 'playwright'
import { app, around, box, settle, type Box, type Shot } from '../lib.ts'
import { keepMouse } from './visualizations.ts'

/** Where the images of the pages in runs/ go. */
const images = 'runs/images'

const api = (path: string) => `${app.url}/ui/api/v1${path}`

/** Refuses every change, then opens this page with the side menu collapsed. */
async function open(page: Page, path: string) {
  await page.route('**/ui/api/v1/**', (route) =>
    route.request().method() === 'GET' ? route.continue() : route.abort(),
  )
  await page.goto(`${app.url}${path}`)
  await page.getByRole('button', { name: 'Collapse navigation' }).click()
}

type RunList = { runs: { id: string; started_at: string }[] }

/** The ID of the newest run that these run list filters find. */
async function runId(page: Page, query: string): Promise<string> {
  const list = (await (await page.request.get(api(`/runs?${query}&limit=1`))).json()) as RunList
  const id = list.runs[0]?.id
  if (!id) throw new Error(`no run for ${query}: seed the stack first (npm run seed)`)
  return id
}

/** The baseline nightly run: the newest one, with the attachments. */
const baselineRun = (page: Page) => runId(page, 'suite=streaming-nightly&tag=baseline')

/** The nightly run of 2026-11-18, which has a corrected case execution. */
const correctedRun = (page: Page) =>
  runId(
    page,
    'suite=streaming-nightly&triggered_by=nightly&started_after=2026-11-18T00:00:00Z&started_before=2026-11-19T00:00:00Z',
  )

/** The case execution of city-block.glb at 20 Mbit/s with meshopt on pixel-8-lab-1 in the baseline run. */
async function cityBlockCase(page: Page): Promise<string> {
  const run = await baselineRun(page)
  type Case = {
    id: string
    client_device: { resolved_name: string }
    test_case: { resolved_parameters: Record<string, unknown>; assets: { name: string }[] }
  }
  const cases = (await (await page.request.get(api(`/runs/${run}/case-executions`))).json()) as Case[]
  const found = cases.find(
    (c) =>
      c.client_device.resolved_name === 'pixel-8-lab-1' &&
      c.test_case.resolved_parameters.bandwidth === 20 &&
      c.test_case.resolved_parameters.pipeline === 'meshopt' &&
      c.test_case.assets.some((a) => a.name === 'city-block.glb'),
  )
  if (!found) throw new Error('no case execution of city-block.glb at 20 Mbit/s')
  return `/runs/${run}/cases/${found.id}`
}

/**
 * Moves the mouse over the first series chart of the case until the card of
 * an attachment's marker shows (the screenshot at 7.5 s), and returns the
 * chart with it.
 */
async function hoverAttachment(page: Page): Promise<Box> {
  const charts = section(page, 'Series').locator('.tr-case-charts')
  const chart = charts.locator('.tr-case-chart').first()
  const canvas = await box(chart.locator('canvas').first())
  const card = chart.locator('.tr-chart-attachment-card')
  for (let x = canvas.x + canvas.width * 0.2; x < canvas.x + canvas.width * 0.26; x += 3) {
    for (let y = canvas.y + canvas.height * 0.15; y < canvas.y + canvas.height * 0.6; y += 3) {
      await page.mouse.move(x, y)
      if (await card.isVisible()) {
        await card.locator('img').waitFor()
        await page.waitForTimeout(400)
        keepMouse(page)
        return around([await box(chart)], 8, page)
      }
    }
  }
  throw new Error('no attachment marker found under the mouse')
}

/** The section with this title. */
const section = (page: Page, title: string) => page.getByRole('region', { name: title, exact: true })

/** From the title of the page to the bottom of this element, the width of the page. */
async function fromTitle(page: Page, last: Awaited<ReturnType<typeof box>>) {
  const title = await box(page.getByRole('heading', { level: 1 }))
  const main = await box(page.locator('main'))
  const shot = around(
    [{ x: main.x, y: title.y, width: main.width, height: last.y + last.height - title.y }],
    { x: 0, y: 16 },
    page,
  )
  // Not into the back link above the title.
  const top = title.y - 8
  return { ...shot, y: top, height: shot.y + shot.height - top }
}

/** Opens a dialog of the run page with this button and waits for it. */
async function openDialog(page: Page, button: string, title: string) {
  await page.getByRole('button', { name: button, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: title })
  await dialog.waitFor()
  return dialog
}

export const shots: Shot[] = [
  {
    file: `${images}/runs-list.png`,
    viewport: { width: 1400, height: 900 },
    take: async (page) => {
      await open(page, '/runs')
      const rows = page.getByRole('table', { name: 'Runs' }).getByRole('row')
      await rows.nth(8).waitFor()
      await settle(page)
      // The filters and the first eight runs, cut below the eighth.
      const last = await box(rows.nth(8))
      const shot = await fromTitle(page, last)
      return { ...shot, height: last.y + last.height + 1 - shot.y }
    },
  },
  {
    file: `${images}/runs-more-filters.png`,
    viewport: { width: 1400, height: 900 },
    take: async (page) => {
      await open(page, `/runs?sutTag=v1.5.0&param=${encodeURIComponent('bandwidth=20')}`)
      const filters = page.getByRole('search', { name: 'Filters' })
      await filters.getByRole('button', { name: 'Fewer filters' }).waitFor()
      await page.getByRole('table', { name: 'Runs' }).waitFor()
      await settle(page)
      return around([await box(filters)], 16, page)
    },
  },
  {
    file: `${images}/run-overview.png`,
    viewport: { width: 1400, height: 1000 },
    take: async (page) => {
      await open(page, `/runs/${await baselineRun(page)}`)
      const environment = section(page, 'Shared environment')
      await environment.getByText('stream-server-01').waitFor()
      await settle(page)
      return fromTitle(page, await box(environment))
    },
  },
  {
    file: `${images}/run-case-executions.png`,
    viewport: { width: 1400, height: 1000 },
    take: async (page) => {
      const query = new URLSearchParams({ search: 'city-block draco iphone', superseded: 'true' })
      await open(page, `/runs/${await correctedRun(page)}?${query}`)
      const cases = section(page, 'Case executions')
      await cases.getByText('Superseded', { exact: true }).waitFor()
      await settle(page)
      return around([await box(cases)], 16, page)
    },
  },
  {
    file: `${images}/run-invalidate.png`,
    viewport: { width: 1400, height: 900 },
    take: async (page) => {
      await open(page, `/runs/${await baselineRun(page)}`)
      const dialog = await openDialog(page, 'Mark invalid', 'Mark this run invalid?')
      await dialog
        .getByRole('textbox', { name: 'Reason' })
        .fill('Lab network was throttled by a firewall update; results are not representative.')
      await settle(page)
      return around([await box(dialog)], 16, page)
    },
  },
  {
    file: `${images}/run-delete.png`,
    viewport: { width: 1400, height: 900 },
    take: async (page) => {
      const id = await baselineRun(page)
      await open(page, `/runs/${id}`)
      const dialog = await openDialog(page, 'Delete', 'Delete this run permanently?')
      await dialog.getByRole('textbox', { name: 'Run ID' }).fill(id)
      await settle(page)
      return around([await box(dialog)], 16, page)
    },
  },
  {
    file: `${images}/case-execution-overview.png`,
    viewport: { width: 1400, height: 1000 },
    take: async (page) => {
      await open(page, await cityBlockCase(page))
      const device = section(page, 'Client device details')
      await section(page, 'Test case tags').getByText('heavy').waitFor()
      await settle(page)
      return fromTitle(page, await box(device))
    },
  },
  {
    file: `${images}/case-execution-measurements.png`,
    viewport: { width: 1400, height: 1000 },
    take: async (page) => {
      await open(page, await cityBlockCase(page))
      const measurements = section(page, 'Measurements')
      await measurements.getByRole('table').waitFor()
      await settle(page)
      return around([await box(measurements)], 16, page)
    },
  },
  {
    file: `${images}/case-execution-series.png`,
    viewport: { width: 1400, height: 1400 },
    take: async (page) => {
      await open(page, await cityBlockCase(page))
      const series = section(page, 'Series')
      const charts = series.locator('.tr-case-charts')
      await charts.locator('canvas').first().waitFor()
      await settle(page)
      // The charts with the title of the section, without the table below:
      // both measured after one scroll, so they are in the same place.
      await series.evaluate((element) => element.scrollIntoView({ block: 'start' }))
      const top = await series.boundingBox()
      const area = await charts.boundingBox()
      if (!top || !area) throw new Error('the series are not visible')
      const shot = around([{ ...area, y: top.y, height: area.y + area.height - top.y }], 16, page)
      // Not into the table, which starts right below the charts.
      return { ...shot, height: area.y + area.height - shot.y }
    },
  },
  {
    file: `${images}/attachments-list.png`,
    viewport: { width: 1400, height: 1400 },
    take: async (page) => {
      await open(page, `/runs/${await baselineRun(page)}`)
      const attachments = section(page, 'Attachments')
      await attachments.getByRole('table').waitFor()
      // The thumbnail of the image.
      await attachments.locator('img').first().waitFor()
      await settle(page)
      return around([await box(attachments)], 16, page)
    },
  },
  {
    file: `${images}/attachments-preview.png`,
    viewport: { width: 1400, height: 900 },
    take: async (page) => {
      await open(page, `/runs/${await baselineRun(page)}`)
      await section(page, 'Attachments').getByRole('link', { name: 'Open summary.md', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'summary.md' })
      await dialog.getByRole('heading', { name: 'Nightly summary' }).waitFor()
      await settle(page)
      return around([await box(dialog)], 16, page)
    },
  },
  {
    file: `${images}/attachments-on-chart.png`,
    viewport: { width: 1400, height: 1400 },
    take: async (page) => {
      await open(page, await cityBlockCase(page))
      const series = section(page, 'Series')
      await series.locator('canvas').first().waitFor()
      await settle(page)
      await series.evaluate((element) => element.scrollIntoView({ block: 'start' }))
      return hoverAttachment(page)
    },
  },
]
