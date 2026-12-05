// The screenshots of charts/nodes/concatenate.md.
import {
  dock,
  dockUntil,
  growPreview,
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

/** Load times by bandwidth and pipeline, concatenated per pipeline, as one box per pipeline. */
const chart = spec([
  loads,
  { id: 'by_bandwidth', type: 'group', input: 'loads', by: ['param.bandwidth'] },
  { id: 'by_pipeline', type: 'group', input: 'by_bandwidth', by: ['param.pipeline'] },
  { id: 'samples', type: 'concatenate', input: 'by_pipeline' },
  { id: 'chart', type: 'box', input: 'samples', category: 'param.pipeline', value: 'y' },
])

/** The frame rate of the same samples: all points of each pipeline's series as one box. */
const boxes = spec([
  { ...loads, id: 'fps', metric: 'series.fps' },
  { id: 'by_bandwidth', type: 'group', input: 'fps', by: ['param.bandwidth'] },
  { id: 'by_pipeline', type: 'group', input: 'by_bandwidth', by: ['param.pipeline'] },
  { id: 'samples', type: 'concatenate', input: 'by_pipeline' },
  { id: 'chart', type: 'box', input: 'samples', category: 'param.pipeline', value: 'y' },
])

export const shots: Shot[] = [
  {
    file: `${nodeImages}/concatenate-preview.png`,
    viewport: { width: 1600, height: 1400 },
    take: async (page) => {
      await openEditor(page, chart, { select: 'samples' })
      await dock(page).getByText('2 groups', { exact: true }).waitFor({ timeout: 30_000 })
      await growPreview(page)
      return dockUntil(page, dock(page).locator('table').first())
    },
  },
  {
    file: `${nodeImages}/concatenate-box.png`,
    viewport: { width: 1600, height: 1000 },
    take: async (page) => {
      await openEditor(page, boxes, { select: 'chart' })
      const panels = dock(page).locator('.tr-charts-panels')
      await panels.locator('.tr-charts-panel').first().waitFor({ timeout: 30_000 })
      await growPreview(page)
      return dockUntil(page, panels)
    },
  },
]
