// The screenshots of derived-metrics.md, on the seeded derived metrics (scripts/seed.ts). The editor is filled in but
// never saved: saving, renaming and deleting are refused, so taking them
// changes nothing. "Try it" and the case execution page read the samples
// of city-block.glb on pixel-8-lab-1 in the baseline run.
import type { Page } from 'playwright'
import { app, around, box, settle, type Shot } from '../lib.ts'

/** Where the images of the pages at the top of the help go. */
export const images = 'images'

const api = (path: string) => `${app.url}/ui/api/v1${path}`

/**
 * The baseline nightly run and its case execution of city-block.glb on
 * pixel-8-lab-1 at this bandwidth with meshopt.
 */
async function cityBlock(page: Page, bandwidth: number) {
  const runs = (await (
    await page.request.get(api('/runs?suite=streaming-nightly&tag=baseline&limit=1'))
  ).json()) as { runs: { id: string }[] }
  const run = runs.runs[0]?.id
  if (!run) throw new Error('no baseline run: seed the stack first (npm run seed)')
  type Case = {
    id: string
    client_device: { resolved_name: string }
    test_case: { resolved_parameters: Record<string, unknown>; assets: { name: string }[] }
  }
  const cases = (await (await page.request.get(api(`/runs/${run}/case-executions`))).json()) as Case[]
  const found = cases.find(
    (c) =>
      c.client_device.resolved_name === 'pixel-8-lab-1' &&
      c.test_case.resolved_parameters.bandwidth === bandwidth &&
      c.test_case.resolved_parameters.pipeline === 'meshopt' &&
      c.test_case.assets.some((a) => a.name === 'city-block.glb'),
  )
  if (!found) throw new Error(`no case execution of city-block.glb at ${bandwidth} Mbit/s`)
  return { run, caseExecution: found.id }
}

/** Opens the Derived metrics page at this query, refusing every change. */
async function open(page: Page, query = '') {
  await page.route('**/ui/api/v1/derived-metrics/**', (route) =>
    ['PUT', 'DELETE'].includes(route.request().method()) ||
    route.request().url().endsWith('/rename')
      ? route.abort()
      : route.continue(),
  )
  await page.goto(`${app.url}/derived-metrics${query}`)
  await page.getByRole('button', { name: 'Collapse navigation' }).click()
  await page.getByRole('navigation', { name: 'Derived metrics' }).getByText('5 derived metrics').waitFor()
}

/** The expression editor (CodeMirror) of the derived metric editor. */
const expressionEditor = (page: Page) => page.locator('.tr-derived-panel .cm-content').first()

/** Replaces the text of the Expression field and waits for the check. */
export async function typeExpression(page: Page, text: string) {
  const editor = expressionEditor(page)
  await editor.click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
  await page.keyboard.type(text, { delay: 40 })
  await page.keyboard.press('Escape')
}

/** Opens the editor of a new derived metric, with Try it on this case execution. */
export async function openNew(page: Page, bandwidth = 100) {
  const { run, caseExecution } = await cityBlock(page, bandwidth)
  await open(page, `?edit=new&run=${run}&case=${caseExecution}`)
  await expressionEditor(page).waitFor()
}

export const shots: Shot[] = [
  {
    file: `${images}/derived-metrics-page.png`,
    viewport: { width: 1400, height: 700 },
    take: async (page) => {
      await open(page, '?name=steady_fps')
      await page.getByRole('region', { name: 'steady_fps' }).waitFor()
      await settle(page)
      // From the page's title to the bottom of the list.
      const header = await box(page.getByRole('heading', { name: 'Derived metrics', level: 1 }))
      const list = await box(page.getByRole('navigation', { name: 'Derived metrics' }))
      const main = await box(page.locator('main'))
      return around(
        [{ x: main.x, y: header.y, width: main.width, height: list.y + list.height - header.y }],
        { x: 0, y: 24 },
        page,
      )
    },
  },
  {
    file: `${images}/derived-metrics-new.png`,
    viewport: { width: 1400, height: 1300 },
    take: async (page) => {
      await openNew(page)
      const panel = page.getByRole('region', { name: 'New derived metric' })
      await panel.getByRole('textbox', { name: 'Name' }).fill('min_fps_loaded')
      await typeExpression(page, 'min(series.fps, from=derived.time_to_90)')
      await panel.getByRole('textbox', { name: 'Description' }).fill('Lowest frame rate once 90 % is loaded.')
      // Away from the field, so it shows no focus ring.
      await panel.getByRole('heading', { name: 'New derived metric' }).click()
      await panel.getByText('The expression is valid.').waitFor()
      await panel.getByRole('table', { name: 'Result' }).waitFor()
      await settle(page)
      return around([await box(panel)], 16, page)
    },
  },
  {
    file: `${images}/derived-metrics-case.png`,
    viewport: { width: 1400, height: 1000 },
    take: async (page) => {
      const { run, caseExecution } = await cityBlock(page, 20)
      await page.goto(`${app.url}/runs/${run}/cases/${caseExecution}`)
      await page.getByRole('button', { name: 'Collapse navigation' }).click()
      const section = page.getByRole('region', { name: 'Derived metrics' })
      await section.getByText(/Not applicable here/).waitFor()
      await settle(page)
      return around([await box(section)], 16, page)
    },
  },
]
