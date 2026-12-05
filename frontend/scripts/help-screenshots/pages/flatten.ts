// The screenshots of charts/nodes/flatten.md.
import type { Page } from 'playwright'
import {
  around,
  box,
  dock,
  dockUntil,
  growPreview,
  inspector,
  nodeImages,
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

/** Grouped by pipeline and bandwidth, then flattened with these settings. */
function chart(flatten: Record<string, unknown> = {}) {
  return spec([
    fps,
    { id: 'by_pipeline', type: 'group', input: 'fps', by: ['param.pipeline'] },
    { id: 'by_bandwidth', type: 'group', input: 'by_pipeline', by: ['param.bandwidth'] },
    { id: 'flat', type: 'flatten', input: 'by_bandwidth', ...flatten },
    { id: 'chart', type: 'line', input: 'flat', x: 'x', y: 'y' },
  ])
}

const select = 'flat'

/** The Group levels setting of the flatten, with All levels and its help or problem. */
const levelsRow = (page: Page) =>
  inspector(page).locator('.tr-editor-row', { has: page.locator('.g-label', { hasText: 'Group levels' }) })

/** The preview from its top to the line that counts the first frames. */
async function untilFrames(page: Page) {
  await growPreview(page)
  return dockUntil(page, dock(page).getByText(/^\d+ frames?$/).first())
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/flatten-levels.png`,
    take: async (page) => {
      await openEditor(page, chart(), { select })
      return around([await box(levelsRow(page))], tight, page)
    },
  },
  {
    file: `${nodeImages}/flatten-preview.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(page, chart(), { select })
      await dock(page).getByText('2 groups', { exact: true }).waitFor({ timeout: 30_000 })
      return untilFrames(page)
    },
  },
  {
    file: `${nodeImages}/flatten-all.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(page, chart({ levels: 'all' }), { select })
      await dock(page).getByText('12 frames', { exact: true }).waitFor({ timeout: 30_000 })
      return untilFrames(page)
    },
  },
  {
    file: `${nodeImages}/flatten-problem.png`,
    take: async (page) => {
      await openEditor(page, chart({ levels: 3 }), { select })
      await inspector(page).getByText(/only 2 group levels/).waitFor()
      return around([await box(levelsRow(page))], tight, page)
    },
  },
]
