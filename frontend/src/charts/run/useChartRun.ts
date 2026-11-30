import { hashKey, useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import type { ChartKey } from '../pages/chartModel'
import type { Values } from '../variables/variables'
import { type ChartProgress, chartRunPath, runChart } from './stream'

/**
 * Keys of chart runs. They have their own root: the revision in the key
 * runs a chart again after a change, so saving a chart does not have to
 * refetch the runs of its old revision.
 */
export const chartRunKeys = {
  all: ['chart-runs'] as const,
  ofChart: (key: ChartKey) => ['chart-runs', key] as const,
  one: (key: ChartKey, revision: number, values: Values) =>
    ['chart-runs', key, revision, values] as const,
}

// The progress of the runs under way, by query key. Every view of a run
// reads it here: two placements of one chart with the same values share
// one run and both show how far it is. Each run owns its entry: an older run of the same key that is cancelled
// by a newer one ends without touching the newer one's progress.
const progress = new Map<string, { run: object; value?: ChartProgress }>()
const listeners = new Set<() => void>()

function notify() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

type Options = {
  id: ChartKey
  /**
   * The revision the run is for: a new one runs the chart again. A
   * built-in chart has none (0).
   */
  revision: number
  values: Values
  /** False while the chart cannot run, e.g. without a value it needs. */
  enabled: boolean
}

/**
 * Runs a saved or built-in chart with values for its variables (ADR 0022) and reports
 * its progress (NFR-7). Changing the values or leaving the page stops the
 * run on the server: the request is aborted.
 */
export function useChartRun({ id, revision, values, enabled }: Options) {
  const queryKey = chartRunKeys.one(id, revision, values)
  const key = hashKey(queryKey)
  const run = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const entry: { run: object; value?: ChartProgress } = { run: {} }
      progress.set(key, entry)
      notify()
      try {
        return await runChart(
          chartRunPath(id),
          { variables: values },
          {
            signal,
            onProgress: (value) => {
              if (progress.get(key)?.run !== entry.run) return
              progress.set(key, { ...entry, value })
              notify()
            },
          },
        )
      } finally {
        if (progress.get(key)?.run === entry.run) {
          progress.delete(key)
          notify()
        }
      }
    },
    enabled,
    // A run can take long; it is not repeated on its own when it fails or
    // when the window gets the focus again.
    retry: false,
    refetchOnWindowFocus: false,
  })
  const current = useSyncExternalStore(
    subscribe,
    () => progress.get(key)?.value,
  )
  return { run, progress: current }
}
