// The screenshots of charts/nodes/bar.md.
import { inspectorRows, nodeImages, openEditor, spec, type Shot } from '../lib.ts'
import { chartViewport, drawnCrop, perDevice, roleField } from './visualizations.ts'

/** The mean load time per device and pipeline, with its confidence interval. */
function chart(viz: Record<string, unknown> = {}) {
  return spec([
    ...perDevice(),
    { id: 'stats', type: 'reduce', input: 'samples', functions: ['mean', 'ci_low', 'ci_high'] },
    {
      id: 'bars',
      type: 'bar',
      input: 'stats',
      category: 'device.name',
      value: 'mean',
      low: 'ci_low',
      high: 'ci_high',
      ...viz,
    },
  ])
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/bar-chart.png`,
    viewport: chartViewport,
    take: async (page) => {
      await openEditor(page, chart(), { select: 'bars' })
      return drawnCrop(page)
    },
  },
  {
    file: `${nodeImages}/bar-settings.png`,
    take: async (page) => {
      await openEditor(page, chart(), { select: 'bars' })
      return inspectorRows(page, roleField(page, 'Category'), roleField(page, 'High'))
    },
  },
]
