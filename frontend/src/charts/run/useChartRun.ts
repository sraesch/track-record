import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import type { Values } from '../variables/variables'
import { type ChartProgress, chartRunPath, runChart } from './stream'

/** Keys of chart runs; under `charts`, so a change to a chart runs it again. */
export const chartRunKey = (id: number, revision: number, values: Values) =>
  ['charts', 'run', id, revision, values] as const

type Options = {
  id: number
  /** The revision the run is for: a new one runs the chart again. */
  revision: number
  values: Values
  /** False while the chart cannot run, e.g. without a value it needs. */
  enabled: boolean
}

/**
 * Runs a saved chart with values for its variables (ADR 0022) and reports
 * its progress (NFR-7). Changing the values or leaving the page stops the
 * run on the server: the request is aborted.
 */
export function useChartRun({ id, revision, values, enabled }: Options) {
  const [progress, setProgress] = useState<ChartProgress>()
  const run = useQuery({
    queryKey: chartRunKey(id, revision, values),
    queryFn: ({ signal }) => {
      setProgress(undefined)
      return runChart(
        chartRunPath(id),
        { variables: values },
        { signal, onProgress: setProgress },
      )
    },
    enabled,
    // A run can take long; it is not repeated on its own when it fails or
    // when the window gets the focus again.
    retry: false,
    refetchOnWindowFocus: false,
  })
  return { run, progress }
}
