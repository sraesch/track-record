import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { mockApi, ndjson, problem } from '../../test/api'
import { ChartRunError, fileNameOf, readNdjson, runChart, sourceFrames } from './stream'

const path = '/ui/api/v1/charts/7/run'

/** A body that arrives in the given chunks. */
function chunked(chunks: string[]) {
  const encoder = new TextEncoder()
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
}

describe('readNdjson', () => {
  it('reads lines split across chunks and skips empty ones', async () => {
    const lines: unknown[] = []
    await readNdjson(
      chunked(['{"a":', '1}\n\n{"b"', ':2}\n{"c":3}']),
      (line) => lines.push(line),
    )
    expect(lines).toEqual([{ a: 1 }, { b: 2 }, { c: 3 }])
  })

  it('stops reading at a line that is not JSON', async () => {
    let cancelled = false
    const encoder = new TextEncoder()
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('{"a":1}\nnot json\n'))
      },
      cancel() {
        cancelled = true
      },
    })
    await expect(readNdjson(body, () => undefined)).rejects.toThrow(
      'The server sent a run result that cannot be read.',
    )
    expect(cancelled).toBe(true)
  })
})

describe('runChart', () => {
  it('returns the result and reports progress', async () => {
    const tree = { frames: [] }
    mockApi({
      [path]: () =>
        ndjson([
          { type: 'start', node: 'chart', partial: false, sources: [], total_samples: 4 },
          { type: 'progress', done: 2, total: 4 },
          { type: 'result', node: 'chart', partial: false, tree, excluded: {} },
          { type: 'done' },
        ]),
    })
    const onProgress = vi.fn<(progress: { done: number; total: number }) => void>()
    const result = await runChart(path, { variables: {} }, { onProgress })
    expect(result.tree).toEqual(tree)
    expect(onProgress.mock.calls).toEqual([
      [{ done: 0, total: 4 }],
      [{ done: 2, total: 4 }],
    ])
  })

  it('returns the annotations and attachments of the result', async () => {
    const attachments = [{ attachment: { id: 'a1' }, places: [] }]
    const annotations = [{ id: 'n1', body: 'note' }]
    mockApi({
      [path]: () =>
        ndjson([
          { type: 'start', node: 'chart', partial: false, sources: [], total_samples: 0 },
          {
            type: 'result',
            node: 'chart',
            partial: false,
            tree: { frames: [] },
            excluded: {},
            annotations,
            attachments,
          },
          { type: 'done' },
        ]),
    })
    const result = await runChart(path, { variables: {} })
    expect(result.attachments).toEqual(attachments)
    expect(result.annotations).toEqual(annotations)
  })

  it('sends the values of the variables', async () => {
    let body: unknown
    mockApi({
      [path]: async (_, request) => {
        body = await request.json()
        return ndjson([
          { type: 'result', node: 'chart', partial: false, tree: {}, excluded: {} },
          { type: 'done' },
        ])
      },
    })
    await runChart(path, { variables: { branch: 'main' } })
    expect(body).toEqual({ variables: { branch: 'main' } })
  })

  it('fails with the error of the run and its node', async () => {
    mockApi({
      [path]: () =>
        ndjson([
          { type: 'start', node: 'chart', partial: false, sources: [], total_samples: 1 },
          { type: 'error', status: 422, code: 'chart_failed', detail: 'over the budget', node: 'stats' },
        ]),
    })
    const error = await runChart(path, {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ChartRunError)
    expect(error).toMatchObject({ code: 'chart_failed', node: 'stats', message: 'over the budget' })
  })

  it('fails when the stream ends without done or error', async () => {
    mockApi({
      [path]: () =>
        ndjson([{ type: 'start', node: 'chart', partial: false, sources: [], total_samples: 1 }]),
    })
    await expect(runChart(path, {})).rejects.toThrow(/ended before the chart was done/)
  })

  it('fails with the problem details sent before the stream', async () => {
    mockApi({ [path]: () => problem(422, 'invalid_chart', 'variable "x" has no value') })
    const error = await runChart(path, {}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 422, code: 'invalid_chart' })
  })
})

describe('fileNameOf', () => {
  it('takes the name from Content-Disposition, else one by format', () => {
    const named = new Response('', {
      headers: { 'content-disposition': 'attachment; filename="track-record-chart.csv"' },
    })
    expect(fileNameOf(named, 'csv')).toBe('track-record-chart.csv')
    expect(fileNameOf(new Response(''), 'json')).toBe('track-record-chart.ndjson')
  })
})

describe('sourceFrames', () => {
  const start = {
    type: 'start',
    node: 'runs',
    partial: true,
    sources: [
      { id: 'other', samples: 7 },
      { id: 'runs', samples: 50, frames: 42 },
    ],
    total_samples: 49,
  }

  it('reads the frames of the source from the start event and stops there', async () => {
    mockApi({ '/ui/api/v1/charts/run': () => ndjson([start, { type: 'done' }]) })
    const spec = { format: 1, nodes: [] }
    await expect(sourceFrames('/ui/api/v1/charts/run', { spec, until: 'runs' }, 'runs')).resolves.toBe(42)
  })

  it('fails with the problem of a request that is refused', async () => {
    mockApi({ '/ui/api/v1/charts/run': () => problem(422, 'invalid_chart', 'No metric.') })
    const spec = { format: 1, nodes: [] }
    await expect(
      sourceFrames('/ui/api/v1/charts/run', { spec, until: 'runs' }, 'runs'),
    ).rejects.toBeInstanceOf(ApiError)
  })
})
