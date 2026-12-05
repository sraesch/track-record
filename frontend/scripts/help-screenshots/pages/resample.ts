// The screenshots of charts/nodes/resample.md.
import type { Page } from 'playwright'
import {
  around,
  box,
  dock,
  growPreview,
  inspector,
  nodeImages,
  openEditor,
  previewReady,
  source,
  spec,
  type Shot,
} from '../lib.ts'

/** The first 10 seconds of loading, one point per second. */
const grid = { from: 0, to: 10, points: 11 }

/** The share of the model loaded over time, resampled, as lines. */
function chart(resample: Record<string, unknown> = grid, metric = 'series.loaded') {
  return spec([
    source('loading', { metric }),
    { id: 'grid', type: 'resample', input: 'loading', ...resample },
    { id: 'line', type: 'line', input: 'grid', x: 'x', y: 'y' },
  ])
}

/** The settings of the inspector from From to Interpolation. */
async function fromToInterp(page: Page) {
  const from = inspector(page).getByText('From', { exact: true }).first()
  const interp = inspector(page).getByRole('combobox', { name: 'Interpolation' })
  const panel = await box(inspector(page).locator('.tr-inspector-panel'))
  const f = await box(from)
  const i = await box(interp)
  return around([{ x: panel.x, y: f.y, width: panel.width, height: i.y + i.height - f.y }], { x: 0, y: 12 }, page)
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/resample-settings.png`,
    take: async (page) => {
      await openEditor(page, chart(), { select: 'grid' })
      return fromToInterp(page)
    },
  },
  {
    file: `${nodeImages}/resample-preview.png`,
    viewport: { width: 1600, height: 1400 },
    take: async (page) => {
      await openEditor(page, chart(), { select: 'grid' })
      await previewReady(page, 24)
      await growPreview(page)
      // The preview down to the last point of the first frame.
      const d = await box(dock(page))
      const row = await box(dock(page).locator('table').first().locator('tbody tr').last())
      return { ...d, height: row.y + row.height + 2 - d.y }
    },
  },
  {
    file: `${nodeImages}/resample-chart.png`,
    viewport: { width: 1600, height: 1000 },
    take: async (page) => {
      await openEditor(page, chart(), { select: 'line' })
      const canvas = dock(page).locator('canvas').first()
      await canvas.waitFor({ timeout: 30_000 })
      await growPreview(page)
      await page.waitForTimeout(1000)
      return box(dock(page))
    },
  },
  {
    file: `${nodeImages}/resample-problem.png`,
    take: async (page) => {
      await openEditor(page, chart({}, 'load_time'), { select: 'grid' })
      const problem = inspector(page).getByText(/needs frames with an x column/).first()
      await problem.waitFor()
      const heading = inspector(page).getByRole('heading', { name: /grid$/ }).first()
      return around([await box(heading), await box(problem)], { x: 16, y: 12 }, page)
    },
  },
]
