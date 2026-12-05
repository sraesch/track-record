// The screenshots of charts/nodes/value.md.
import { inspectorRows, nodeImages, openEditor, spec, type Shot } from '../lib.ts'
import { drawnCrop, latestRun, roleField } from './visualizations.ts'

/** The mean load time of the latest run per pipeline. */
function tiles() {
  return spec([
    { id: 'loads', type: 'source', metric: 'load_time', filter: latestRun },
    { id: 'pipelines', type: 'group', input: 'loads', by: ['param.pipeline'] },
    { id: 'means', type: 'combine', input: 'pipelines', functions: ['mean'] },
    { id: 'tile', type: 'value', input: 'means', value: 'mean' },
  ])
}

/** The mean load time of the latest run against the run of release v1.5.0. */
function compared() {
  return spec([
    { id: 'latest', type: 'source', metric: 'load_time', filter: latestRun },
    { id: 'reference', type: 'source', metric: 'load_time', filter: { ...latestRun, sut_tag: 'v1.5.0' } },
    { id: 'latest_mean', type: 'combine', input: 'latest', functions: ['mean'] },
    { id: 'reference_mean', type: 'combine', input: 'reference', functions: ['mean'] },
    { id: 'pairs', type: 'match', inputs: { a: 'latest_mean', b: 'reference_mean' }, only: ['device.name'] },
    { id: 'side', type: 'combine', input: 'pairs', expressions: [] },
    { id: 'tile', type: 'value', input: 'side', value: 'a.mean', compare: 'b.mean' },
  ])
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/value-tiles.png`,
    take: async (page) => {
      await openEditor(page, tiles(), { select: 'tile' })
      return drawnCrop(page)
    },
  },
  {
    file: `${nodeImages}/value-compare.png`,
    take: async (page) => {
      await openEditor(page, compared(), { select: 'tile' })
      return drawnCrop(page)
    },
  },
  {
    file: `${nodeImages}/value-settings.png`,
    take: async (page) => {
      await openEditor(page, compared(), { select: 'tile' })
      return inspectorRows(page, roleField(page, 'Value'), roleField(page, 'Compare with'))
    },
  },
]
