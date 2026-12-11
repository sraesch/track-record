// The screenshots of charts/nodes/group.md.
import type { Page } from 'playwright'
import {
  around,
  box,
  closeFirstFrame,
  dock,
  dockUntil,
  fitGraph,
  groupRows,
  latestRunFilter,
  nodeImages,
  openEditor,
  previewReady,
  settingField,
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

/** The frame rate, grouped by pipeline (or `group`), drawn with one color per group. */
function chart(group: Record<string, unknown> = { by: ['param.pipeline'] }) {
  return spec([
    fps,
    { id: 'by_pipeline', type: 'group', input: 'fps', ...group },
    { id: 'chart', type: 'line', input: 'by_pipeline', x: 'x', y: 'y', levels: ['color'] },
  ])
}

const select = 'by_pipeline'

/** The preview of the selected node: its groups, the first one open with its frames. */
async function firstGroup(page: Page) {
  await closeFirstFrame(page)
  return treeUntil(page, groupRows(page).last())
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/group-editor.png`,
    viewport: { width: 1600, height: 1000 },
    take: async (page) => {
      await openEditor(page, chart(), { select })
      await previewReady(page)
      await fitGraph(page)
      return undefined
    },
  },
  {
    file: `${nodeImages}/group-by.png`,
    take: async (page) => {
      await openEditor(page, chart(), { select })
      const field = settingField(page, 'By')
      const input = field.getByRole('combobox')
      await input.click()
      await input.fill('dev')
      const list = page.getByRole('listbox')
      await list.getByRole('option', { name: 'device.name' }).waitFor()
      await page.waitForTimeout(300)
      return around([await box(field), await box(list)], tight, page)
    },
  },
  {
    file: `${nodeImages}/group-except.png`,
    take: async (page) => {
      await openEditor(page, chart({ by: ['case'], except: ['param.bandwidth'] }), { select })
      const by = settingField(page, 'By')
      const except = settingField(page, 'Except')
      return around([await box(by), await box(except)], tight, page)
    },
  },
  {
    file: `${nodeImages}/group-preview.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(page, chart(), { select })
      await previewReady(page)
      return firstGroup(page)
    },
  },
  {
    file: `${nodeImages}/group-chart.png`,
    viewport: { width: 1600, height: 1000 },
    take: async (page) => {
      await openEditor(page, chart(), { select: 'chart' })
      const panel = dock(page).locator('.tr-charts-panel').first()
      await panel.waitFor({ timeout: 30_000 })
      return dockUntil(page, panel)
    },
  },
  {
    file: `${nodeImages}/group-missing.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(page, chart({ by: ['param.codec'] }), { select })
      await previewReady(page)
      await closeFirstFrame(page)
      return treeUntil(page, treeRow(page, /^Frame 4\b/))
    },
  },
]
