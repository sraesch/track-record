import { QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { createQueryClient } from '../../api/queryClient'
import { chartRunEvents } from '../../test/api'
import { trendTree } from '../../test/charts'
import { chartRunKeys, useChartRun } from './useChartRun'

/** A response body the test writes NDJSON events into. */
function controlledRun() {
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c
    },
  })
  const encoder = new TextEncoder()
  return {
    response: new Response(body, {
      headers: { 'content-type': 'application/x-ndjson' },
    }),
    send(event: object) {
      controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
    },
    end() {
      try {
        controller.close()
      } catch {
        // Already cancelled by the abort.
      }
    },
  }
}

const progress = (done: number) => ({ type: 'progress', done, total: 10 })

describe('useChartRun', () => {
  it('keeps the progress of a newer run of the same key when an older one ends', async () => {
    const runs: ReturnType<typeof controlledRun>[] = []
    vi.stubGlobal('fetch', async () => {
      const run = controlledRun()
      runs.push(run)
      return run.response
    })
    const queryClient = createQueryClient({ retry: false })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
    const options = { id: 1, revision: 1, values: {}, enabled: true }
    // Two views of one run (e.g. two placements) share its progress.
    const { result } = renderHook(
      () => [useChartRun(options), useChartRun(options)] as const,
      { wrapper },
    )
    await waitFor(() => expect(runs).toHaveLength(1))
    act(() => runs[0]!.send(progress(2)))
    await waitFor(() => expect(result.current[0].progress).toEqual({ done: 2, total: 10 }))
    expect(result.current[1].progress).toEqual({ done: 2, total: 10 })
    act(() => {
      for (const event of chartRunEvents(trendTree)) runs[0]!.send(event)
      runs[0]!.end()
    })
    await waitFor(() => expect(result.current[0].run.isSuccess).toBe(true))
    expect(result.current[0].progress).toBeUndefined()

    // An invalidation (e.g. a saved derived metric) runs it again, and
    // another one cancels that run for a newer one.
    const invalidate = () =>
      act(() => {
        void queryClient.invalidateQueries({ queryKey: chartRunKeys.all })
      })
    await invalidate()
    await waitFor(() => expect(runs).toHaveLength(2))
    act(() => runs[1]!.send(progress(3)))
    await waitFor(() => expect(result.current[0].progress).toEqual({ done: 3, total: 10 }))
    await invalidate()
    await waitFor(() => expect(runs).toHaveLength(3))
    act(() => runs[2]!.send(progress(1)))
    await waitFor(() => expect(result.current[0].progress).toEqual({ done: 1, total: 10 }))

    // The cancelled run ends late: it neither shows its progress nor
    // removes the newer one's.
    act(() => {
      runs[1]!.send(progress(9))
      runs[1]!.end()
    })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(result.current[0].progress).toEqual({ done: 1, total: 10 })
    expect(result.current[1].progress).toEqual({ done: 1, total: 10 })
    runs[2]!.end()
  })
})
