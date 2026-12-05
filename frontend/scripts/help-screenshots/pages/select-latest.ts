// The screenshots of charts/nodes/select-latest.md.
import type { Page } from 'playwright'
import {
  around,
  box,
  fitGraph,
  inspector,
  nodeImages,
  openEditor,
  source,
  spec,
  type Shot,
} from '../lib.ts'

/** Load times by case, the latest run of each case, and a table of them. */
function chart(latest: Record<string, unknown> = {}) {
  return spec([
    source('loads'),
    { id: 'cases', type: 'group', input: 'loads', by: ['case'] },
    { id: 'latest', type: 'select_latest', input: 'cases', ...latest },
    { id: 'table', type: 'table', input: 'latest', columns: ['run.started_at', 'y'] },
  ])
}

/** The Runs setting of the inspector down to Target below it. */
async function runsAndTarget(page: Page) {
  const runs = inspector(page).getByText('Runs', { exact: true }).first()
  const target = inspector(page).getByRole('combobox', { name: 'Target' })
  const panel = await box(inspector(page).locator('.tr-inspector-panel'))
  const r = await box(runs)
  const t = await box(target)
  return around([{ x: panel.x, y: r.y, width: panel.width, height: t.y + t.height - r.y }], { x: 0, y: 12 }, page)
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/select-latest-editor.png`,
    viewport: { width: 1600, height: 1000 },
    take: async (page) => {
      await openEditor(page, chart(), { select: 'latest' })
      await fitGraph(page)
      return undefined
    },
  },
  {
    file: `${nodeImages}/select-latest-settings.png`,
    take: async (page) => {
      await openEditor(page, chart({ runs: 3 }), { select: 'latest' })
      return runsAndTarget(page)
    },
  },
  {
    file: `${nodeImages}/select-latest-problem.png`,
    take: async (page) => {
      await openEditor(page, chart({ runs: 0 }), { select: 'latest' })
      await inspector(page).getByText(/at least/).first().waitFor()
      return runsAndTarget(page)
    },
  },
]
