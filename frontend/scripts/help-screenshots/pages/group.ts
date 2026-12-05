// The screenshots of charts/nodes/group.md.
import type { Page } from 'playwright'
import {
  around,
  box,
  dock,
  dockUntil,
  fitGraph,
  growPreview,
  nodeImages,
  openEditor,
  previewReady,
  seededFilter,
  settingField,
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

/** The frame rate, grouped by pipeline (or `group`), drawn with one color per group. */
function chart(group: Record<string, unknown> = { by: ['param.pipeline'] }) {
  return spec([
    fps,
    { id: 'by_pipeline', type: 'group', input: 'fps', ...group },
    { id: 'chart', type: 'line', input: 'by_pipeline', x: 'x', y: 'y', levels: ['color'] },
  ])
}

const select = 'by_pipeline'

/** The preview of the selected node from its top to the line that counts the frames of the first group. */
async function firstGroup(page: Page) {
  await growPreview(page)
  return dockUntil(page, dock(page).getByText(/^\d+ frames?$/).first())
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/group-editor.png`,
    viewport: { width: 1600, height: 1000 },
    take: async (page) => {
      await openEditor(page, chart(), { select })
      await dock(page).getByText('2 groups', { exact: true }).waitFor({ timeout: 30_000 })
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
      await dock(page).getByText('2 groups', { exact: true }).waitFor({ timeout: 30_000 })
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
      await previewReady(page, 12)
      return firstGroup(page)
    },
  },
]
