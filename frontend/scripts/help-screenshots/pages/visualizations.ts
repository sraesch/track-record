// The screenshots of charts/visualizations.md, and what the modules of the
// visualization nodes (line.ts, scatter.ts, ...) share: charts on the seeded
// data and waiting until the preview has drawn them.
import type { Locator, Page } from 'playwright'
import {
  around,
  box,
  chartImages,
  dock,
  fitGraph,
  growPreview,
  inspector,
  inspectorRows,
  latestRunFilter,
  openEditor,
  settingField,
  spec,
  tight,
  type Box,
  type Pad,
  type Shot,
} from '../lib.ts'

// ---------------------------------------------------------------------------
// Shared with the modules of the visualization nodes

/**
 * The latest nightly run, which covers all three lab devices. The preview
 * reads all runs of a filter; one run keeps the pictures readable.
 */
export const nightly = { latest_runs: 1, suite: 'streaming-nightly', triggered_by: 'nightly' }

/** The latest nightly run of the seeded device, as a full run reads it too. */
export const latestRun = latestRunFilter

/** A source of `metric` in the nightly runs of all lab devices. */
export function nightlySource(id: string, metric: string, settings: Record<string, unknown> = {}) {
  return { id, type: 'source', metric, filter: nightly, ...settings }
}

/**
 * Load times per pipeline and device, as frames with all samples of one
 * device: the input of a box plot, and with a reduce of a bar chart.
 */
export function perDevice(): unknown[] {
  return [
    nightlySource('loads', 'load_time'),
    { id: 'pipelines', type: 'group', input: 'loads', by: ['param.pipeline'] },
    { id: 'devices', type: 'group', input: 'pipelines', by: ['device.name'] },
    { id: 'samples', type: 'concatenate', input: 'devices' },
  ]
}

/** The median of `series.loaded` per pipeline, with the range of the samples. */
export function loadedBand(bandwidth?: number): unknown[] {
  const loaded = nightlySource('loaded', 'series.loaded')
  const filtered =
    bandwidth === undefined
      ? []
      : [
          {
            id: 'bandwidth',
            type: 'filter',
            input: 'loaded',
            conditions: [{ attribute: 'param.bandwidth', op: '=', value: bandwidth }],
          },
        ]
  const first = bandwidth === undefined ? 'loaded' : 'bandwidth'
  const panels =
    bandwidth === undefined
      ? [{ id: 'bandwidths', type: 'group', input: first, by: ['param.bandwidth'] }]
      : []
  return [
    loaded,
    ...filtered,
    ...panels,
    { id: 'pipelines', type: 'group', input: panels.length ? 'bandwidths' : first, by: ['param.pipeline'] },
    { id: 'grid', type: 'resample', input: 'pipelines', points: 100 },
    { id: 'band', type: 'combine', input: 'grid', functions: ['median', 'min', 'max'] },
  ]
}

/** What the preview draws: the charts of its panels, a table or tiles. */
export const drawing = (page: Page) => dock(page).locator('.tr-charts-panels, .tr-charts-tables').first()

/**
 * Waits until the preview has drawn its result: every panel has its canvas,
 * which ECharts has painted, or the table or tiles are there.
 */
export async function drawn(page: Page): Promise<Locator> {
  const result = drawing(page)
  await result.waitFor({ timeout: 60_000 })
  const figures = result.locator('figure.tr-charts-panel')
  const canvases = await figures.count()
  if (canvases > 0 && !(await result.locator('table').count())) {
    await result.locator('canvas').nth(canvases - 1).waitFor()
  }
  // Fonts, and the first frame of ECharts (no animation).
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(800)
  return result
}

/** The drawn result of the preview, with room around it. */
export async function drawnCrop(page: Page, { grow = false, pad = { x: 12, y: 4 } as Pad } = {}): Promise<Box> {
  // Panels keep their height; a taller preview shows more of them.
  if (grow) await growPreview(page)
  const result = await drawn(page)
  return around([await box(result)], pad, page)
}

/**
 * Viewport for pictures of a drawn chart: a preview narrow enough to put
 * panels below each other, so that each has room for its legend.
 */
export const chartViewport = { width: 1400, height: 1300 }

/** A role (or other name field) of the inspector, by its label. */
export const roleInput = (page: Page, label: string) =>
  inspector(page).getByRole('combobox', { name: label, exact: true })

/** The field of a role with its label, its switch and its help. */
export const roleField = (page: Page, label: string) =>
  inspector(page).locator('.tr-editor-varor', {
    has: page.getByRole('combobox', { name: label, exact: true }),
  })

/** A role of the inspector with its suggestions open, after typing `text`. */
export async function suggestions(page: Page, label: string, text: string): Promise<Box> {
  const input = roleInput(page, label)
  await input.scrollIntoViewIfNeeded()
  await input.click()
  await input.fill(text)
  if (text === '') await input.press('ArrowDown')
  const list = page.getByRole('listbox')
  await list.waitFor()
  return around([await box(roleField(page, label)), await box(list)], tight, page)
}

/**
 * A field of the inspector without a Variable switch (Group levels), with
 * its help: the field itself (display: contents) has no box to measure.
 */
export const plainField = (page: Page, label: string) =>
  inspector(page).locator('.tr-editor-helped', { has: page.getByText(label, { exact: true }) }).last()

/**
 * Keeps the mouse where it is: main.ts moves it away before the picture
 * (settle), which would close a tooltip that hovering opened. The page is
 * closed after the picture, so nothing else needs the mouse.
 */
export function keepMouse(page: Page) {
  page.mouse.move = async () => {}
}

// ---------------------------------------------------------------------------
// The shots of visualizations.md

/** A bar chart of the mean load time per device, colored by pipeline. */
function barChart(viz: Record<string, unknown> = {}) {
  return spec([
    ...perDevice(),
    { id: 'stats', type: 'reduce', input: 'samples', functions: ['mean', 'ci_low', 'ci_high'] },
    { id: 'bars', type: 'bar', input: 'stats', category: 'device.name', value: 'mean', ...viz },
  ])
}

/** The median of series.loaded, panels by bandwidth, colors by pipeline. */
function panelChart(viz: Record<string, unknown> = {}) {
  return spec([...loadedBand(), { id: 'progress', type: 'line', input: 'band', x: 'x', y: 'median', ...viz }])
}

/** Three group levels, one more than panels and colors can take. */
function tooManyLevels() {
  return spec([
    nightlySource('loads', 'load_time'),
    { id: 'devices', type: 'group', input: 'loads', by: ['device.name'] },
    { id: 'pipelines', type: 'group', input: 'devices', by: ['param.pipeline'] },
    { id: 'bandwidths', type: 'group', input: 'pipelines', by: ['param.bandwidth'] },
    { id: 'dots', type: 'scatter', input: 'bandwidths', x: 'run.started_at', y: 'y' },
  ])
}

const levelsField = (page: Page) => plainField(page, 'Group levels')

export const shots: Shot[] = [
  {
    file: `${chartImages}/visualizations-editor.png`,
    viewport: { width: 1600, height: 1000 },
    take: async (page) => {
      await openEditor(page, barChart({ low: 'ci_low', high: 'ci_high' }), { select: 'bars' })
      await drawn(page)
      await fitGraph(page)
      await page.waitForTimeout(500)
      return undefined
    },
  },
  {
    file: `${chartImages}/visualizations-roles.png`,
    take: async (page) => {
      await openEditor(page, barChart({ value: '' }), { select: 'bars' })
      return suggestions(page, 'Value', '')
    },
  },
  {
    file: `${chartImages}/visualizations-panels.png`,
    viewport: chartViewport,
    take: async (page) => {
      await openEditor(page, panelChart(), { select: 'progress' })
      return drawnCrop(page, { grow: true })
    },
  },
  {
    file: `${chartImages}/visualizations-levels.png`,
    take: async (page) => {
      await openEditor(page, panelChart(), { select: 'progress' })
      const select = levelsField(page).getByRole('combobox')
      await select.scrollIntoViewIfNeeded()
      await select.click()
      const list = page.getByRole('listbox')
      await list.waitFor()
      return around([await box(levelsField(page)), await box(list)], tight, page)
    },
  },
  {
    file: `${chartImages}/visualizations-levels-problem.png`,
    take: async (page) => {
      await openEditor(page, tooManyLevels(), { select: 'dots' })
      const problem = inspector(page).getByText(/^the input has 3 group levels/)
      await problem.waitFor()
      return around([await box(levelsField(page)), await box(problem)], tight, page)
    },
  },
  {
    file: `${chartImages}/visualizations-axes.png`,
    take: async (page) => {
      await openEditor(page, barChart({ axes: { value: { unit: 'ms' } } }), { select: 'bars' })
      const top = inspector(page).locator('legend', { hasText: 'Axes' })
      const bottom = inspector(page).getByText('Log scale for value', { exact: true })
      return inspectorRows(page, top, bottom)
    },
  },
  {
    file: `${chartImages}/visualizations-unit.png`,
    viewport: chartViewport,
    take: async (page) => {
      await openEditor(page, barChart({ axes: { value: { unit: 'ms' } } }), { select: 'bars' })
      return drawnCrop(page)
    },
  },
  {
    file: `${chartImages}/visualizations-unit-problem.png`,
    take: async (page) => {
      await openEditor(page, barChart({ axes: { value: { unit: 'MB' } } }), { select: 'bars' })
      const problem = inspector(page).getByText(/cannot be converted to "MB"/)
      await problem.waitFor()
      const field = settingField(page, 'Unit of value')
      return around([await box(field), await box(problem)], tight, page)
    },
  },
  {
    file: `${chartImages}/visualizations-log.png`,
    viewport: chartViewport,
    take: async (page) => {
      await openEditor(page, panelChart({ axes: { y: { log: true } } }), { select: 'progress' })
      return drawnCrop(page, { grow: true })
    },
  },
]
