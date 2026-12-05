// The screenshots of charts/nodes/reduce.md.
import {
  dock,
  dockUntil,
  growPreview,
  inspector,
  inspectorRows,
  nodeImages,
  openEditor,
  seededFilter,
  spec,
  type Shot,
} from '../lib.ts'

/** The load times of the smaller model on the seeded device: 12 samples in the latest run. */
const loads = {
  id: 'loads',
  type: 'source',
  metric: 'load_time',
  filter: { ...seededFilter, asset: 'engine-block.glb' },
}

const functions = ['mean', 'ci_low', 'ci_high']

/**
 * The mean load time with its confidence interval per pipeline and
 * bandwidth: group, group, concatenate, reduce, as a bar chart.
 */
const chart = spec([
  loads,
  { id: 'by_bandwidth', type: 'group', input: 'loads', by: ['param.bandwidth'] },
  { id: 'by_pipeline', type: 'group', input: 'by_bandwidth', by: ['param.pipeline'] },
  { id: 'samples', type: 'concatenate', input: 'by_pipeline' },
  { id: 'stats', type: 'reduce', input: 'samples', functions },
  {
    id: 'chart',
    type: 'bar',
    input: 'stats',
    category: 'param.pipeline',
    value: 'mean',
    low: 'ci_low',
    high: 'ci_high',
  },
])

/** The frame rate of each sample, reduced to its mean and maximum. */
const perSample = spec([
  { ...loads, id: 'fps', metric: 'series.fps' },
  { id: 'per_sample', type: 'reduce', input: 'fps', functions: ['mean', 'max'] },
  { id: 'chart', type: 'table', input: 'per_sample', columns: ['param.pipeline', 'mean', 'max'] },
])

export const shots: Shot[] = [
  {
    file: `${nodeImages}/reduce-statistics.png`,
    take: async (page) => {
      await openEditor(page, chart, { select: 'stats' })
      const column = inspector(page).getByText('Column', { exact: true }).first()
      const confidence = inspector(page).getByRole('textbox', { name: 'Confidence' })
      return inspectorRows(page, column, confidence)
    },
  },
  {
    file: `${nodeImages}/reduce-preview.png`,
    viewport: { width: 1600, height: 1400 },
    take: async (page) => {
      await openEditor(page, chart, { select: 'stats' })
      await dock(page).getByText('2 frames', { exact: true }).waitFor({ timeout: 30_000 })
      await growPreview(page)
      return dockUntil(page, dock(page).locator('table').first())
    },
  },
  {
    file: `${nodeImages}/reduce-bar.png`,
    viewport: { width: 1600, height: 1000 },
    take: async (page) => {
      await openEditor(page, chart, { select: 'chart' })
      const panels = dock(page).locator('.tr-charts-panels')
      await panels.locator('.tr-charts-panel').first().waitFor({ timeout: 30_000 })
      return dockUntil(page, panels)
    },
  },
  {
    file: `${nodeImages}/reduce-per-sample.png`,
    viewport: { width: 1600, height: 1400 },
    take: async (page) => {
      await openEditor(page, perSample, { select: 'per_sample' })
      await dock(page).getByText('1 frame', { exact: true }).waitFor({ timeout: 30_000 })
      await growPreview(page)
      return dockUntil(page, dock(page).locator('table').first())
    },
  },
]
