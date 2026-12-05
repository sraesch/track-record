// The screenshots of charts/nodes/table.md.
import { around, box, dock, inspector, inspectorRows, nodeImages, openEditor, spec, type Shot } from '../lib.ts'
import { drawn, drawnCrop, keepMouse, latestRun, nightlySource, roleField } from './visualizations.ts'

/** Statistics of the load time per device and pipeline. */
function stats(table: Record<string, unknown>) {
  return spec([
    nightlySource('loads', 'load_time'),
    { id: 'cases', type: 'group', input: 'loads', by: ['device.name', 'param.pipeline'] },
    { id: 'samples', type: 'concatenate', input: 'cases' },
    { id: 'stats', type: 'reduce', input: 'samples', functions: ['mean', 'median'] },
    { id: 'rows', type: 'table', input: 'stats', ...table },
  ])
}

/** The mean load time per pipeline in the latest run against the run of release v1.5.0. */
function differences() {
  const perPipeline = (id: string, input: string) => [
    { id: `${id}_pipelines`, type: 'group', input, by: ['param.pipeline'] },
    { id: `${id}_mean`, type: 'combine', input: `${id}_pipelines`, functions: ['mean'] },
  ]
  return spec([
    { id: 'latest', type: 'source', metric: 'load_time', filter: latestRun },
    { id: 'reference', type: 'source', metric: 'load_time', filter: { ...latestRun, sut_tag: 'v1.5.0' } },
    ...perPipeline('latest', 'latest'),
    ...perPipeline('reference', 'reference'),
    { id: 'pairs', type: 'match', inputs: { a: 'latest_mean', b: 'reference_mean' }, only: ['param.pipeline'] },
    {
      id: 'differences',
      type: 'combine',
      input: 'pairs',
      expressions: [{ name: 'difference', expression: 'a.mean - b.mean' }],
    },
    {
      id: 'rows',
      type: 'table',
      input: 'differences',
      columns: ['param.pipeline', 'sut.id', 'a.mean', 'b.mean', 'difference'],
      differs: ['sut.id'],
    },
  ])
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/table-chart.png`,
    take: async (page) => {
      await openEditor(page, stats({ columns: ['device.name', 'param.pipeline', 'n', 'n_no_value', 'mean', 'median'] }), {
        select: 'rows',
      })
      return drawnCrop(page)
    },
  },
  {
    file: `${nodeImages}/table-settings.png`,
    take: async (page) => {
      await openEditor(page, stats({ columns: ['device.name', 'mean'], across: 'param.pipeline' }), { select: 'rows' })
      const top = inspector(page).getByText('Columns', { exact: true }).first()
      return inspectorRows(page, top, roleField(page, 'Across'))
    },
  },
  {
    file: `${nodeImages}/table-pivot.png`,
    take: async (page) => {
      await openEditor(page, stats({ columns: ['device.name', 'mean'], across: 'param.pipeline' }), { select: 'rows' })
      return drawnCrop(page)
    },
  },
  {
    file: `${nodeImages}/table-differs.png`,
    take: async (page) => {
      await openEditor(page, differences(), { select: 'rows' })
      const result = await drawn(page)
      const mark = dock(page).locator('.tr-charts-differs-mark').first()
      await mark.hover()
      keepMouse(page)
      const tip = page.getByRole('tooltip')
      await tip.waitFor()
      await page.waitForTimeout(300)
      return around([await box(result), await box(tip)], { x: 12, y: 8 }, page)
    },
  },
]
