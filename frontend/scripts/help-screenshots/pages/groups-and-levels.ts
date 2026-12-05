// The screenshots of charts/groups-and-levels.md.
import type { Page } from 'playwright'
import {
  around,
  box,
  chartImages,
  dock,
  dockUntil,
  growPreview,
  inspector,
  openEditor,
  seededFilter,
  spec,
  tight,
  type Shot,
} from '../lib.ts'

/** The frame rate of the smaller model on the seeded device: 12 series in the latest run. */
const fps = {
  id: 'fps',
  type: 'source',
  metric: 'series.fps',
  filter: { ...seededFilter, asset: 'engine-block.glb' },
}

/** Two levels, pipeline and bandwidth (and more groups to add), drawn as lines. */
function chart(more: unknown[] = [], viz: Record<string, unknown> = {}) {
  const last = (more.at(-1) as { id: string } | undefined)?.id ?? 'by_bandwidth'
  return spec([
    fps,
    { id: 'by_pipeline', type: 'group', input: 'fps', by: ['param.pipeline'] },
    { id: 'by_bandwidth', type: 'group', input: 'by_pipeline', by: ['param.bandwidth'] },
    ...more,
    { id: 'chart', type: 'line', input: last, x: 'x', y: 'y', ...viz },
  ])
}

/** The Group levels setting of a visualization, with its help or problem. */
const levelsField = (page: Page) =>
  inspector(page)
    .locator('.g-field', { has: page.locator('.g-label', { hasText: 'Group levels' }) })
    .last()

/** The preview of the visualization, from its top to the bottom of its panels. */
async function chartPreview(page: Page) {
  const panels = dock(page).locator('.tr-charts-panels')
  await panels.locator('.tr-charts-panel').first().waitFor({ timeout: 30_000 })
  await growPreview(page)
  return dockUntil(page, panels)
}

export const shots: Shot[] = [
  {
    file: `${chartImages}/groups-and-levels-preview.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(page, chart(), { select: 'by_bandwidth' })
      await dock(page).getByText('2 groups', { exact: true }).first().waitFor({ timeout: 30_000 })
      await growPreview(page)
      return dockUntil(page, dock(page).getByText(/^\d+ frames?$/).first())
    },
  },
  {
    file: `${chartImages}/groups-and-levels-chart.png`,
    viewport: { width: 1600, height: 1100 },
    take: async (page) => {
      await openEditor(page, chart(), { select: 'chart' })
      return chartPreview(page)
    },
  },
  {
    file: `${chartImages}/groups-and-levels-swapped.png`,
    viewport: { width: 1600, height: 1100 },
    take: async (page) => {
      await openEditor(page, chart([], { levels: ['color', 'panel'] }), { select: 'chart' })
      return chartPreview(page)
    },
  },
  {
    file: `${chartImages}/groups-and-levels-levels.png`,
    take: async (page) => {
      await openEditor(page, chart([], { levels: ['color', 'panel'] }), { select: 'chart' })
      return around([await box(levelsField(page))], tight, page)
    },
  },
  {
    file: `${chartImages}/groups-and-levels-too-many.png`,
    take: async (page) => {
      await openEditor(
        page,
        chart([{ id: 'by_repetition', type: 'group', input: 'by_bandwidth', by: ['sample.repetition'] }]),
        { select: 'chart' },
      )
      await inspector(page).getByText(/group levels, but only/).waitFor()
      return around([await box(levelsField(page))], tight, page)
    },
  },
]
