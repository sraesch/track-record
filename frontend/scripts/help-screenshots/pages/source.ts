// The screenshots of charts/nodes/source.md.
import type { Page } from 'playwright'
import {
  around,
  box,
  deviceVariable,
  fitGraph,
  growPreview,
  inspector,
  inspectorRows,
  nodeImages,
  openEditor,
  pointRow,
  previewReady,
  seededFilter,
  settingField,
  source,
  spec,
  tight,
  toggleRow,
  treeRow,
  treeUntil,
  type Box,
  type Shot,
} from '../lib.ts'

/** A source of load times, drawn as a scatter plot over the start of the runs. */
function chart(settings: Record<string, unknown> = {}, variables: unknown[] = []) {
  return spec(
    [source('loads', settings), { id: 'scatter', type: 'scatter', input: 'loads', x: 'run.started_at', y: 'y' }],
    variables,
  )
}

/** Replaces the text of the Metric expression field. */
async function typeMetric(page: Page, text: string) {
  const editor = settingField(page, 'Metric').locator('.cm-content')
  await editor.click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
  await page.keyboard.type(text, { delay: 40 })
}

/**
 * The Metric setting down to its problem, which the server reports while
 * typing; the setting's box reaches into the next one.
 */
async function metricCrop(page: Page, more: Box[] = []): Promise<Box> {
  const problem = inspector(page).getByText(/^unknown metric/)
  await problem.waitFor()
  const field = await box(settingField(page, 'Metric'))
  const p = await box(problem)
  return around([{ ...field, height: p.y + p.height - field.y }, ...more], { x: 16, y: 8 }, page)
}

/** The Run filter setting of the inspector, with its Variable switch. */
const runFilterField = (page: Page) =>
  inspector(page)
    .locator('.tr-editor-varor', { has: page.locator('legend', { hasText: 'Run filter' }) })
    .last()

export const shots: Shot[] = [
  {
    file: `${nodeImages}/source-editor.png`,
    viewport: { width: 1600, height: 1000 },
    take: async (page) => {
      await openEditor(page, chart())
      await previewReady(page)
      await fitGraph(page)
      return undefined
    },
  },
  {
    file: `${nodeImages}/source-add.png`,
    take: async (page) => {
      await openEditor(page, chart())
      const palette = page.locator('.tr-palette')
      const add = page.locator('.tr-palette-heading', { hasText: 'Add node' })
      const resample = page.getByRole('button', { name: 'Add Resample' })
      const [p, a, r] = [await box(palette), await box(add), await box(resample)]
      return around([{ x: p.x, y: a.y, width: p.width, height: r.y + r.height - a.y }], 8, page)
    },
  },
  {
    file: `${nodeImages}/source-metric.png`,
    take: async (page) => {
      await openEditor(page, chart())
      await typeMetric(page, 'load_t')
      const suggestions = page.locator('.cm-tooltip-autocomplete')
      await suggestions.getByText('load_time').first().waitFor()
      return metricCrop(page, [await box(suggestions)])
    },
  },
  {
    file: `${nodeImages}/source-metric-problem.png`,
    take: async (page) => {
      await openEditor(page, chart())
      await typeMetric(page, 'load_tme')
      await page.keyboard.press('Escape')
      return metricCrop(page)
    },
  },
  {
    file: `${nodeImages}/source-run-filter.png`,
    take: async (page) => {
      await openEditor(page, chart())
      return around([await box(runFilterField(page))], tight, page)
    },
  },
  {
    file: `${nodeImages}/source-run-filter-fields.png`,
    take: async (page) => {
      await openEditor(page, chart())
      const field = inspector(page).getByRole('combobox', { name: 'Add a condition' })
      await field.scrollIntoViewIfNeeded()
      await field.click()
      const list = page.getByRole('listbox')
      await list.waitFor()
      const label = inspector(page).getByText('Add a condition', { exact: true })
      return around([await box(label), await box(field), await box(list)], { x: 4, y: 8 }, page)
    },
  },
  {
    file: `${nodeImages}/source-units.png`,
    take: async (page) => {
      await openEditor(page, chart({ unit: 'ms' }))
      const warmup = inspector(page).getByText('Include warmup samples', { exact: true })
      const unitOfX = inspector(page).getByRole('textbox', { name: 'Unit of x' })
      return inspectorRows(page, warmup, unitOfX)
    },
  },
  {
    file: `${nodeImages}/source-preview-unit.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(page, chart({ unit: 'ms' }))
      await previewReady(page)
      await growPreview(page)
      await toggleRow(page, treeRow(page, /^Attributes/))
      return treeUntil(page, pointRow(page))
    },
  },
  {
    file: `${nodeImages}/source-preview.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(page, chart())
      await previewReady(page)
      await growPreview(page)
      return treeUntil(page, treeRow(page, /^Frame 3\b/))
    },
  },
  {
    file: `${nodeImages}/source-preview-series.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(page, chart({ metric: 'series.fps' }))
      await previewReady(page)
      await growPreview(page)
      await toggleRow(page, treeRow(page, /^Attributes/))
      return treeUntil(page, pointRow(page, 7))
    },
  },
  {
    file: `${nodeImages}/source-variables-tab.png`,
    take: async (page) => {
      await openEditor(page, chart({}, [deviceVariable]))
      await inspector(page).getByRole('tab', { name: /Variables/ }).click()
      const panel = inspector(page).locator('.tr-inspector-panel')
      const last = panel.getByRole('button').last()
      const [p, l] = [await box(panel), await box(last)]
      return around([{ ...p, height: l.y + l.height - p.y }], 0, page)
    },
  },
  {
    file: `${nodeImages}/source-variable.png`,
    take: async (page) => {
      await openEditor(page, chart({ filter: { ...seededFilter, client_device: { var: 'device' } } }, [deviceVariable]))
      return around([await box(runFilterField(page))], tight, page)
    },
  },
]
