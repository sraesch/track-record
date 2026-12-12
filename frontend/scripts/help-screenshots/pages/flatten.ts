// The screenshots of charts/nodes/flatten.md.
import type { Locator, Page } from 'playwright'
import {
  around,
  box,
  closeFirstFrame,
  groupRows,
  inspector,
  latestRunFilter,
  nodeImages,
  openEditor,
  previewReady,
  spec,
  tight,
  treeRow,
  treeUntil,
  type Shot,
} from '../lib.ts'

/** The frame rate of the smaller model on the seeded device: 12 series in the latest run. */
const fps = {
  id: 'fps',
  type: 'source',
  metric: 'series.fps',
  filter: { ...latestRunFilter, asset: 'engine-block.glb' },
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

/** The preview with its first frame closed, down to this row. */
async function untilRow(page: Page, row: (page: Page) => Locator) {
  await closeFirstFrame(page)
  return treeUntil(page, row(page))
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
      await previewReady(page)
      return untilRow(page, (p) => groupRows(p).last())
    },
  },
  {
    file: `${nodeImages}/flatten-all.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(page, chart({ levels: 'all' }), { select })
      await previewReady(page)
      return untilRow(page, (p) => treeRow(p, /^Frame 12\b/))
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
