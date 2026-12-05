// The screenshots of charts/nodes/filter.md.
import type { Page } from 'playwright'
import {
  around,
  box,
  dock,
  dockUntil,
  fitGraph,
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

/** The loads at 20 Mbit/s: 7 of the 19 frames of the latest run. */
const bandwidth = [{ attribute: 'param.bandwidth', op: '=', value: 20 }]

/** A source of load times, a filter, and a scatter plot over the start of the runs. */
function chart(id: string, filter: Record<string, unknown>) {
  return spec([
    source('loads'),
    { id, type: 'filter', input: 'loads', ...filter },
    { id: 'scatter', type: 'scatter', input: id, x: 'run.started_at', y: 'y' },
  ])
}

/** The Conditions setting of the inspector. */
const conditionsField = (page: Page) =>
  inspector(page).locator('fieldset.tr-editor-list', {
    has: page.locator('legend', { hasText: 'Conditions' }),
  })

/** The Conditions setting down to the Applies to setting below it. */
async function conditionsAndScope(page: Page) {
  const applies = inspector(page).getByText('Applies to', { exact: true }).first()
  const field = await box(conditionsField(page))
  const a = await box(applies)
  const select = await box(inspector(page).getByRole('combobox', { name: 'Applies to' }))
  return around([field, a, select], tight, page)
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/filter-editor.png`,
    viewport: { width: 1600, height: 1000 },
    take: async (page) => {
      await openEditor(page, chart('bandwidth', { conditions: bandwidth }), { select: 'bandwidth' })
      await previewReady(page, 7)
      await fitGraph(page)
      return undefined
    },
  },
  {
    file: `${nodeImages}/filter-conditions.png`,
    take: async (page) => {
      await openEditor(
        page,
        chart('bandwidth', {
          conditions: [...bandwidth, { attribute: 'param.pipeline', op: '=', value: 'draco' }],
        }),
        { select: 'bandwidth' },
      )
      return conditionsAndScope(page)
    },
  },
  {
    file: `${nodeImages}/filter-column-problem.png`,
    take: async (page) => {
      await openEditor(page, chart('slow', { conditions: [{ attribute: 'y', op: '>', value: 10 }] }), {
        select: 'slow',
      })
      await inspector(page).getByText(/is a column/).first().waitFor()
      return conditionsAndScope(page)
    },
  },
  {
    file: `${nodeImages}/filter-points-preview.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(
        page,
        chart('slow', { on: 'points', conditions: [{ attribute: 'y', op: '>', value: 10 }] }),
        { select: 'slow' },
      )
      await dock(page).getByText('1 frame', { exact: true }).waitFor({ timeout: 30_000 })
      await growPreview(page)
      return dockUntil(page, dock(page).locator('table').first())
    },
  },
]
