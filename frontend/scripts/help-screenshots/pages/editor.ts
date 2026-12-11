// The screenshots of charts/editor.md: the chart of "Build a chart" open
// for editing. It is the fake saved chart of saved-charts.ts with the
// graph of the walkthrough; nothing is saved (a save gets a fake answer).
import type { Page } from 'playwright'
import {
  app,
  around,
  box,
  chartImages,
  dock,
  fitGraph,
  inspector,
  selectNode,
  spec,
  type Shot,
} from '../lib.ts'
import { chartId, fakeChart, savedChart } from './saved-charts.ts'
import { nightly } from './visualizations.ts'

/** The chart of the walkthrough: the mean load time per client device. */
function walkthrough(value: string | undefined = 'mean') {
  return spec([
    { id: 'loads', type: 'source', metric: 'load_time', filter: nightly, position: { x: 0, y: 0 } },
    { id: 'devices', type: 'group', input: 'loads', by: ['device.name'], position: { x: 420, y: 0 } },
    { id: 'samples', type: 'concatenate', input: 'devices', position: { x: 420, y: 190 } },
    {
      id: 'stats',
      type: 'reduce',
      input: 'samples',
      functions: ['mean'],
      position: { x: 760, y: 0 },
    },
    {
      id: 'bars',
      type: 'bar',
      input: 'stats',
      category: 'device.name',
      ...(value === undefined ? {} : { value }),
      position: { x: 1100, y: 0 },
    },
  ])
}

/** Opens the fake chart in the editor with the bar chart selected. */
async function openWalkthrough(page: Page, value?: string) {
  const chart = savedChart(chartId, walkthrough(value), { revision: 4 })
  await fakeChart(page, chart)
  await page.goto(`${app.url}/charts/${chartId}/edit`)
  await page.getByRole('button', { name: 'Collapse navigation' }).click()
  await selectNode(page, 'bars')
  await fitGraph(page)
}

/** Waits until the preview has drawn the bar chart. */
async function drawn(page: Page) {
  await dock(page).locator('canvas').first().waitFor({ timeout: 60_000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(800)
}

export const shots: Shot[] = [
  {
    file: `${chartImages}/editor-workspace.png`,
    viewport: { width: 1600, height: 1000 },
    take: async (page) => {
      await openWalkthrough(page)
      await drawn(page)
      return undefined
    },
  },
  {
    file: `${chartImages}/editor-node.png`,
    // Wide enough that the whole graph fits at full size.
    viewport: { width: 2600, height: 1000 },
    take: async (page) => {
      await openWalkthrough(page)
      await drawn(page)
      const node = page.locator('.tr-editor-node', { hasText: 'bars' }).first()
      return around([await box(node)], 12, page)
    },
  },
  {
    file: `${chartImages}/editor-problems.png`,
    viewport: { width: 1600, height: 900 },
    take: async (page) => {
      // An emptied field: the graph is complete, but the chart cannot run.
      await openWalkthrough(page, '')
      await page.getByText('1 problem: the chart can be saved but not run.').waitFor({ timeout: 15_000 })
      return undefined
    },
  },
  {
    file: `${chartImages}/editor-conflict.png`,
    viewport: { width: 1600, height: 900 },
    take: async (page) => {
      await openWalkthrough(page)
      // Someone else saved revision 5 in the meantime.
      await page.route(`**/ui/api/v1/charts/${chartId}`, (route) =>
        route.request().method() === 'PUT'
          ? route.fulfill({
              status: 409,
              json: {
                status: 409,
                code: 'chart_changed',
                title: 'Conflict',
                detail: 'chart 900 is at revision 5, not 4',
              },
            })
          : route.fallback(),
      )
      await inspector(page).getByRole('tab', { name: 'Chart' }).click()
      await inspector(page).getByRole('textbox', { name: 'Title' }).fill('Mean load time per device')
      await page.getByRole('button', { name: 'Save' }).click()
      const alert = page.locator('.tr-workspace-alerts')
      await alert.getByRole('button', { name: 'Save as a new chart' }).waitFor()
      // The alert spans the window; its text and buttons fill the left part.
      const shown = await box(alert)
      return around([{ ...shown, width: Math.min(shown.width, 1000) }], 0, page)
    },
  },
  {
    file: `${chartImages}/editor-json.png`,
    viewport: { width: 1600, height: 1000 },
    take: async (page) => {
      await openWalkthrough(page)
      await page.getByRole('button', { name: 'Edit as JSON' }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByText('The spec is valid.').waitFor({ timeout: 15_000 })
      return around([await box(dialog)], 0, page)
    },
  },
]
