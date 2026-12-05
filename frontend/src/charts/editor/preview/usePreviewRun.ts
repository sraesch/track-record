import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { type ChartProgress, chartSpecRunPath, runChart } from '../../run/stream'
import type { Values } from '../../variables/variables'
import type { EditorSpec } from '../model/types'

export const previewKeys = {
  all: ['chart-preview'] as const,
  one: (spec: EditorSpec, node: string, values: Values) =>
    ['chart-preview', spec, node, values] as const,
}

type Options = {
  spec: EditorSpec
  node: string | undefined
  values: Values
  /** False while the node cannot run (problems, missing values). */
  enabled: boolean
}

/**
 * Runs the spec being edited up to `node` on a part of the data: each
 * source reads only the latest run of its filter (docs/rest/chart-spec.md,
 * "Evaluation"). The result is marked partial. A changed spec, node or value
 * starts a new run and aborts the old one.
 */
export function usePreviewRun({ spec, node, values, enabled }: Options) {
  const [progress, setProgress] = useState<{ key: string; value: ChartProgress }>()
  const key = JSON.stringify([spec, node, values])
  const run = useQuery({
    queryKey: previewKeys.one(spec, node ?? '', values),
    queryFn: ({ signal }) =>
      runChart(
        chartSpecRunPath,
        { spec, until: node, preview: true, variables: values },
        { signal, onProgress: (value) => setProgress({ key, value }) },
      ),
    enabled: enabled && node !== undefined,
    retry: false,
    refetchOnWindowFocus: false,
    // A preview is for the graph as it is now; older ones are not kept.
    gcTime: 0,
  })
  return { run, progress: progress?.key === key ? progress.value : undefined }
}
