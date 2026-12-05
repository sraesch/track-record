// The screenshots of charts/variables.md.
import type { Page } from 'playwright'
import {
  app,
  around,
  box,
  chartImages,
  dock,
  dockUntil,
  inspector,
  openEditor,
  seededFilter,
  settingField,
  spec,
  tight,
  type Shot,
} from '../lib.ts'

/** The variables of the example chart: one of each kind the page explains. */
const variables = [
  { name: 'device', type: 'text', default: 'pixel-8-lab-1' },
  { name: 'metric', type: 'metric' },
  { name: 'split', type: 'attribute', list: true, default: ['device.name'] },
  { name: 'unit', type: 'text', optional: true },
]

/**
 * A source whose metric, unit and client device are variables, grouped by
 * the case and the attributes of `split`, drawn as a scatter plot.
 */
function chart(vars: unknown[] = variables) {
  return spec(
    [
      {
        id: 'loads',
        type: 'source',
        metric: { var: 'metric' },
        unit: { var: 'unit' },
        filter: { ...seededFilter, client_device: { var: 'device' } },
      },
      { id: 'lines', type: 'group', input: 'loads', by: ['case', { var: 'split' }] },
      { id: 'scatter', type: 'scatter', input: 'lines', x: 'run.started_at', y: 'y' },
    ],
    vars,
  )
}

/** The Run filter setting of the inspector, with its Variable switch. */
const runFilterField = (page: Page) =>
  inspector(page)
    .locator('.tr-editor-varor', { has: page.locator('legend', { hasText: 'Run filter' }) })
    .last()

export const shots: Shot[] = [
  {
    file: `${chartImages}/variables-tab.png`,
    take: async (page) => {
      await openEditor(page, chart())
      await inspector(page).getByRole('tab', { name: /Variables/ }).click()
      const panel = inspector(page).locator('.tr-inspector-panel')
      const last = panel.getByRole('button', { name: 'Add variable' })
      const [p, l] = [await box(panel), await box(last)]
      return around([{ ...p, height: l.y + l.height - p.y }], 0, page)
    },
  },
  {
    file: `${chartImages}/variables-switch.png`,
    take: async (page) => {
      await openEditor(page, chart())
      const field = settingField(page, 'Unit of x')
      await field.getByRole('switch').click()
      const select = field.getByRole('combobox', { name: 'Unit of x' })
      await select.click()
      const list = page.getByRole('listbox')
      await list.waitFor()
      return around([await box(field), await box(list)], tight, page)
    },
  },
  {
    file: `${chartImages}/variables-list-entry.png`,
    take: async (page) => {
      await openEditor(page, chart(), { select: 'lines' })
      return around([await box(settingField(page, 'By'))], tight, page)
    },
  },
  {
    file: `${chartImages}/variables-node.png`,
    take: async (page) => {
      await openEditor(page, chart())
      const node = page.locator('.tr-editor-node', { hasText: 'loads' }).first()
      await node.getByText('$metric').waitFor()
      return around([await box(node)], 12, page)
    },
  },
  {
    file: `${chartImages}/variables-problem.png`,
    take: async (page) => {
      // The variable "device" removed: the condition still names it.
      await openEditor(page, chart(variables.filter((v) => v.name !== 'device')))
      const field = runFilterField(page)
      await field.getByText('there is no variable "device"').first().waitFor({ timeout: 15_000 })
      return around([await box(field)], tight, page)
    },
  },
  {
    file: `${chartImages}/variables-preview.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(page, chart())
      const metric = dock(page).getByRole('combobox', { name: 'metric' })
      await metric.fill('load_time')
      await page.keyboard.press('Escape')
      await metric.blur()
      const frames = dock(page).getByText(/^\d+ frames$/)
      await frames.waitFor({ timeout: 30_000 })
      return dockUntil(page, frames)
    },
  },
  {
    file: `${chartImages}/variables-chart-page.png`,
    viewport: { width: 1200, height: 1400 },
    take: async (page) => {
      const query = new URLSearchParams([
        ['v.metric', 'load_time'],
        ['v.filter.suite', 'streaming-nightly'],
        ['v.filter.client_device', 'pixel-8-lab-1'],
        ['v.filter.latest_runs', '10'],
      ])
      await page.goto(`${app.url}/trends?${query}`)
      await page.getByRole('button', { name: 'Collapse navigation' }).click()
      const form = page.getByRole('form', { name: 'Variables of Trends' })
      await form.getByRole('button', { name: 'Apply' }).waitFor()
      const heading = page.getByRole('heading', { name: 'Variables', exact: true })
      const [h, f] = [await box(heading), await box(form)]
      return around([h, f], 16, page)
    },
  },
]
