// The screenshots of charts/nodes/scatter.md.
import { inspectorRows, nodeImages, openEditor, spec, type Shot } from '../lib.ts'
import { chartViewport, drawnCrop, nightlySource, roleField } from './visualizations.ts'

/** Mean and standard deviation of the load time of each case and device, per pipeline. */
function chart(viz: Record<string, unknown> = {}) {
  return spec([
    nightlySource('loads', 'load_time'),
    { id: 'pipelines', type: 'group', input: 'loads', by: ['param.pipeline'] },
    { id: 'cases', type: 'group', input: 'pipelines', by: ['case', 'device.name'] },
    { id: 'samples', type: 'concatenate', input: 'cases' },
    { id: 'stats', type: 'reduce', input: 'samples', functions: ['mean', 'stddev'] },
    { id: 'dots', type: 'scatter', input: 'stats', x: 'mean', y: 'stddev', ...viz },
  ])
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/scatter-chart.png`,
    viewport: chartViewport,
    take: async (page) => {
      await openEditor(page, chart(), { select: 'dots' })
      return drawnCrop(page)
    },
  },
  {
    file: `${nodeImages}/scatter-settings.png`,
    take: async (page) => {
      await openEditor(page, chart(), { select: 'dots' })
      return inspectorRows(page, roleField(page, 'x'), roleField(page, 'y'))
    },
  },
]
