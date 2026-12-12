// Running a chart on the server (docs/rest/chart-spec.md, "Evaluation", NFR-7).
// The run answers with an NDJSON stream: `start`, `progress`, one `result`,
// then `done` or `error`. openapi-fetch reads a body at once, so the stream is
// read here with fetch. Request errors (problem details) come before the
// stream starts and become an ApiError, as everywhere else.
import i18n from '../../i18n'
import { ApiError, type Problem } from '../../api/client'
import type { components } from '../../api/schema'

type Schemas = components['schemas']
export type ChartEvent = Schemas['ChartEvent']
export type RunSavedChart = Schemas['RunSavedChart']
export type RunChart = Schemas['RunChart']
export type ExportFormat = Schemas['ExportFormat']
export type Excluded = Schemas['Excluded']
export type ChartTree = Schemas['ChartTree']
export type Annotation = Schemas['Annotation']
export type ChartAttachment = Schemas['ChartAttachment']

/** What a finished run returns: the tree that reaches the visualization. */
export type ChartResult = {
  tree: ChartTree
  excluded: Record<string, Excluded>
  partial: boolean
  /** For a line that shows them: the annotations it covers (FR-18). */
  annotations?: Annotation[]
  /**
   * For a line or scatter that shows them: the attachments of its samples
   * with their places on x (ADR 0030).
   */
  attachments?: ChartAttachment[]
}

/** How far a run is: samples of its sources read, of all it selected. */
export type ChartProgress = { done: number; total: number }

/** A run that started and then failed, e.g. at a node over the budget. */
export class ChartRunError extends Error {
  readonly code: string
  readonly node: string | undefined
  readonly setting: string | undefined

  constructor(event: Extract<ChartEvent, { type: 'error' }>) {
    super(event.detail)
    this.name = 'ChartRunError'
    this.code = event.code
    this.node = event.node ?? undefined
    this.setting = event.setting ?? undefined
  }
}

/** The path of the run of a saved or built-in chart on the UI port. */
export const chartRunPath = (key: number | string) =>
  `/ui/api/v1/charts/${key}/run`

/** The path of the run of a spec that is not saved, e.g. a preview. */
export const chartSpecRunPath = '/ui/api/v1/charts/run'

/**
 * Runs a read of the network; a failure other than an abort (the server
 * cannot be reached, the connection broke off) becomes an error in words.
 */
async function network<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read()
  } catch (error) {
    if (error instanceof TypeError) throw new Error(i18n.t('chartRun.network'))
    throw error
  }
}

/** Sends a POST with a JSON body to the UI port, as the API client does. */
export function postJson(path: string, body: unknown, signal?: AbortSignal) {
  // A Request, as openapi-fetch sends: the global fetch gets one argument,
  // which tests stub.
  const request = new Request(new URL(path, window.location.origin), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  return network(() => globalThis.fetch(request))
}

/** Throws the problem details of a failed response as an ApiError. */
export async function throwIfFailed(response: Response) {
  if (response.ok) return
  let problem: Partial<Problem> | undefined
  try {
    problem = (await response.json()) as Partial<Problem>
  } catch {
    problem = undefined
  }
  throw new ApiError(response.status, problem)
}

/**
 * Calls `onLine` with each line of an NDJSON body as it arrives. A line
 * may be split across chunks; empty lines are skipped.
 */
export async function readNdjson(
  body: ReadableStream<Uint8Array>,
  onLine: (value: unknown) => void,
) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let rest = ''
  const emit = (line: string) => {
    if (line.trim() === '') return
    let value: unknown
    try {
      value = JSON.parse(line)
    } catch {
      throw new Error(i18n.t('chartRun.badStream'))
    }
    onLine(value)
  }
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      rest += decoder.decode(value, { stream: true })
      const lines = rest.split('\n')
      rest = lines.pop() ?? ''
      lines.forEach(emit)
    }
    emit(rest + decoder.decode())
  } catch (error) {
    // Stop the rest of the body, and so the run on the server.
    void reader.cancel().catch(() => undefined)
    throw error
  }
}

type RunOptions = {
  signal?: AbortSignal
  /** Called with every progress event, and once with 0 at the start. */
  onProgress?: (progress: ChartProgress) => void
}

/**
 * Runs a chart and returns its result. Fails with an ApiError before the
 * run starts (an invalid chart: 422 `invalid_chart`), with a ChartRunError
 * when the run fails, and with an Error when the stream was cut off.
 */
export async function runChart(
  path: string,
  body: RunSavedChart | RunChart,
  { signal, onProgress }: RunOptions = {},
): Promise<ChartResult> {
  const response = await postJson(path, body, signal)
  await throwIfFailed(response)
  if (!response.body) throw new Error(i18n.t('chartRun.cutOff'))
  let result: ChartResult | undefined
  let failed: ChartRunError | undefined
  let done = false
  await network(() => readNdjson(response.body!, (line) => {
    const event = line as ChartEvent
    switch (event.type) {
      case 'start':
        onProgress?.({ done: 0, total: event.total_samples })
        break
      case 'progress':
        onProgress?.({ done: event.done, total: event.total })
        break
      case 'result':
        result = {
          tree: event.tree,
          excluded: event.excluded,
          partial: event.partial,
          ...(event.annotations ? { annotations: event.annotations } : {}),
          ...(event.attachments ? { attachments: event.attachments } : {}),
        }
        break
      case 'error':
        failed = new ChartRunError(event)
        break
      case 'done':
        done = true
        break
    }
  }))
  if (failed) throw failed
  // Neither `done` nor `error`: the server stopped in the middle.
  if (!done || !result) throw new Error(i18n.t('chartRun.cutOff'))
  return result
}

export type ViewRequest = Schemas['ViewRequest']
export type ChartLevel = Schemas['ChartLevel']
export type ChartPoints = Schemas['ChartPoints']

/** A part of a node's output (ADR 0027): a page of a level, or of points. */
export type ChartPart =
  | { kind: 'level'; fingerprint: string; level: ChartLevel; excluded: Record<string, Excluded> }
  | { kind: 'points'; fingerprint: string; points: ChartPoints }

/**
 * Runs a chart up to a node and returns the part of its output that
 * `body.view` asks for (docs/rest/charts.md, "Parts of a node's output").
 * Fails as `runChart` does; a changed output since the fingerprint is a
 * ChartRunError with the code `preview_changed`.
 */
export async function runChartPart(
  path: string,
  body: RunChart & { view: ViewRequest },
  { signal, onProgress }: RunOptions = {},
): Promise<ChartPart> {
  const response = await postJson(path, body, signal)
  await throwIfFailed(response)
  if (!response.body) throw new Error(i18n.t('chartRun.cutOff'))
  let part: ChartPart | undefined
  let failed: ChartRunError | undefined
  let done = false
  await network(() => readNdjson(response.body!, (line) => {
    const event = line as ChartEvent
    switch (event.type) {
      case 'start':
        onProgress?.({ done: 0, total: event.total_samples })
        break
      case 'progress':
        onProgress?.({ done: event.done, total: event.total })
        break
      case 'level':
        part = { kind: 'level', fingerprint: event.fingerprint, level: event.level, excluded: event.excluded }
        break
      case 'points':
        part = { kind: 'points', fingerprint: event.fingerprint, points: event.points }
        break
      case 'error':
        failed = new ChartRunError(event)
        break
      case 'done':
        done = true
        break
    }
  }))
  if (failed) throw failed
  if (!done || !part) throw new Error(i18n.t('chartRun.cutOff'))
  return part
}

/** Thrown inside `readNdjson` to stop reading once the answer is known. */
const enoughRead = Symbol('enough')

/**
 * How many frames a source provides, as the `start` event of a run up to
 * that source says (`frames`): the samples its run filter selects that
 * have every measurement and series its metric reads, counted by the
 * server without reading points. The run is cancelled right after the
 * event, before any point is read.
 */
export async function sourceFrames(
  path: string,
  body: RunChart,
  source: string,
  signal?: AbortSignal,
): Promise<number> {
  const response = await postJson(path, body, signal)
  await throwIfFailed(response)
  if (!response.body) throw new Error(i18n.t('chartRun.cutOff'))
  let frames: number | undefined
  try {
    await network(() =>
      readNdjson(response.body!, (line) => {
        const event = line as ChartEvent
        if (event.type !== 'start') return
        frames = event.sources.find((s) => s.id === source)?.frames ?? undefined
        throw enoughRead
      }),
    )
  } catch (error) {
    if (error !== enoughRead) throw error
  }
  if (frames === undefined) throw new Error(i18n.t('chartRun.cutOff'))
  return frames
}

const extensions: Record<ExportFormat, string> = {
  csv: 'csv',
  json: 'ndjson',
  parquet: 'parquet',
}

/** The file name a response names in its Content-Disposition, if any. */
export function fileNameOf(response: Response, format: ExportFormat) {
  const header = response.headers.get('content-disposition') ?? ''
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header)
  const name = match?.[1] ? decodeURIComponent(match[1].trim()) : ''
  return name || `track-record-chart.${extensions[format]}`
}

/**
 * Exports the data that reaches the visualization of a chart as a file
 * (FR-20) and hands it to the browser to save. The server streams it;
 * `onBytes` follows how much has arrived (NFR-7), and the browser saves it
 * once it has all of it.
 */
export async function exportChart(
  path: string,
  variables: Record<string, unknown>,
  format: ExportFormat,
  { signal, onBytes }: { signal?: AbortSignal; onBytes?: (bytes: number) => void } = {},
) {
  const response = await postJson(path, { variables, format }, signal)
  await throwIfFailed(response)
  const chunks: BlobPart[] = []
  let received = 0
  if (response.body) {
    const reader = response.body.getReader()
    for (;;) {
      const { done, value } = await network(() => reader.read())
      if (done) break
      chunks.push(value)
      received += value.byteLength
      onBytes?.(received)
    }
  }
  const blob = new Blob(chunks, {
    type: response.headers.get('content-type') ?? 'application/octet-stream',
  })
  const url = URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = fileNameOf(response, format)
    document.body.append(link)
    link.click()
    link.remove()
  } finally {
    // Some browsers read the file after the click returns; give them time
    // before the URL goes.
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
}
