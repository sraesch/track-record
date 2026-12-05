// The screenshots of charts/nodes/sort.md.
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
  previewReady,
  source,
  spec,
  tight,
  type Shot,
} from '../lib.ts'

/** The groups of the latest run by bandwidth and pipeline. */
const group = { id: 'cases', type: 'group', input: 'loads', by: ['param.bandwidth', 'param.pipeline'] }

/** Pipelines from meshopt to draco, then the higher bandwidth first. */
const keys = [
  { key: 'param.pipeline', desc: true },
  { key: 'param.bandwidth', desc: true },
]

/** A source of load times, nodes after it, and a scatter plot of what the last one gives. */
function chart(nodes: Record<string, unknown>[], settings: Record<string, unknown> = {}) {
  const last = nodes[nodes.length - 1]!.id
  return spec([
    source('loads', settings),
    ...nodes,
    { id: 'scatter', type: 'scatter', input: last, x: 'run.started_at', y: 'y' },
  ])
}

/** The By setting of the inspector down to Target below it. */
async function byAndTarget(page: Page) {
  const by = inspector(page).locator('fieldset.tr-editor-list', {
    has: page.locator('legend', { hasText: 'By' }),
  })
  const target = inspector(page).getByRole('combobox', { name: 'Target' })
  return around([await box(by), await box(target)], tight, page)
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/sort-keys.png`,
    take: async (page) => {
      await openEditor(
        page,
        chart([group, { id: 'order', type: 'sort', input: 'cases', target: 'groups', by: keys }]),
        { select: 'order' },
      )
      return byAndTarget(page)
    },
  },
  {
    file: `${nodeImages}/sort-groups-preview.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(
        page,
        chart([group, { id: 'order', type: 'sort', input: 'cases', target: 'groups', by: keys }]),
        { select: 'order' },
      )
      await dock(page).getByText('4 groups', { exact: true }).waitFor({ timeout: 30_000 })
      await growPreview(page)
      // The first group is open; close it so that all four keys show.
      const groups = dock(page).locator('[role="treeitem"][aria-level="1"] > .tr-tree-row')
      await dock(page).locator('[role="treeitem"][aria-level="1"][aria-expanded="true"] > .tr-tree-row').first().click()
      return dockUntil(page, groups.last())
    },
  },
  {
    file: `${nodeImages}/sort-column-problem.png`,
    take: async (page) => {
      await openEditor(page, chart([{ id: 'order', type: 'sort', input: 'loads', by: [{ key: 'y' }] }]), {
        select: 'order',
      })
      await inspector(page).getByText(/is a column/).first().waitFor()
      return byAndTarget(page)
    },
  },
  {
    file: `${nodeImages}/sort-points-preview.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(
        page,
        chart([{ id: 'order', type: 'sort', input: 'loads', target: 'points', by: [{ key: 'y', desc: true }] }], {
          metric: 'series.fps',
        }),
        { select: 'order' },
      )
      await previewReady(page, 24)
      await growPreview(page)
      // The preview down to the sixth point, without a part of the seventh.
      const d = await box(dock(page))
      const row = await box(dock(page).locator('table tbody tr').nth(5))
      return { ...d, height: row.y + row.height + 2 - d.y }
    },
  },
]
