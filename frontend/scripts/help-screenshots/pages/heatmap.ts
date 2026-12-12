// The screenshots of charts/nodes/heatmap.md.
import { nodeImages, openEditor, spec, type Shot } from '../lib.ts'
import { chartViewport, drawnCrop, nightlySource } from './visualizations.ts'

/**
 * The median time until city-block.glb is fully loaded, per device and
 * bandwidth, in a panel per pipeline: a derived metric without a value where
 * loading never finished.
 */
function chart() {
  return spec([
    nightlySource('loads', 'derived.time_to_full'),
    {
      id: 'city',
      type: 'filter',
      input: 'loads',
      conditions: [{ attribute: 'asset.city-block.glb', op: 'exists' }],
    },
    { id: 'pipelines', type: 'group', input: 'city', by: ['param.pipeline'] },
    { id: 'groups', type: 'group', input: 'pipelines', by: ['device.name', 'param.bandwidth'] },
    { id: 'medians', type: 'combine', input: 'groups', functions: ['median'] },
    { id: 'heat', type: 'heatmap', input: 'medians', x: 'device.name', y: 'param.bandwidth', value: 'median' },
  ])
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/heatmap-chart.png`,
    viewport: chartViewport,
    take: async (page) => {
      await openEditor(page, chart(), { select: 'heat' })
      return drawnCrop(page, { grow: true })
    },
  },
]
