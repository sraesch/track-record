import { describe, expect, it } from 'vitest'
import type { AttachmentMeta } from '../../api/client'
import type { ChartOption } from '../echarts'
import { attachmentSeriesId } from '../attachments/markers'
import type { ChartAttachment } from '../run/stream'
import { buildCharts } from './build'
import { ctx, frame, frames, viz } from './testData'

/** An attachment of `sample` with places on x. */
function attached(
  id: string,
  sample: string,
  places: ChartAttachment['places'],
): ChartAttachment {
  const attachment: AttachmentMeta = {
    id,
    run_id: 'r1',
    case_execution_id: 'ce1',
    sample_id: sample,
    file_name: `${id}.png`,
    content_type: 'image/png',
    size_bytes: 10,
    sha256: 'ab',
    created_at: '2026-11-20T03:44:00Z',
    metadata: {},
  }
  return { attachment, places }
}

/** The series of `sample.id`, over time in ms. */
const fps = (sample: string, ys: (number | null)[]) =>
  frame(
    { 'sample.id': sample, metric: 'series.fps' },
    ['x:ms:time', 'y:fps'],
    ys.map((y, i) => [i * 1000, y]),
  )

const markers = (option: ChartOption) =>
  [option.series ?? []]
    .flat()
    .filter((s) => s.id === attachmentSeriesId)
    .flatMap((s) => (s.data as { name: string; value: number[] }[]) ?? [])

const at = (x: number) => [{ dimension: 'time', unit: 'ms', x }]

describe('attachments on charts', () => {
  const tree = frames(fps('s1', [10, 30, 50]), fps('s2', [100, 100, 100]))
  const attachments = [
    attached('a1', 's1', at(1500)),
    attached('a2', 's2', at(0)),
    // Another dimension, another unit, another sample: no place.
    attached('a3', 's1', [{ dimension: 'bytes', unit: 'ms', x: 1 }]),
    attached('a4', 's1', [{ dimension: 'time', unit: 's', x: 1 }]),
    attached('a5', 's9', at(1000)),
  ]

  it('puts a pin on the line of its sample, at its height there', () => {
    const [chart] = buildCharts(
      viz({ type: 'line', x: 'x', y: 'y', attachments: true }),
      tree,
      { ...ctx, attachments },
    )
    expect(markers(chart!.option)).toEqual([
      { name: 'a1', value: [1500, 40] },
      { name: 'a2', value: [0, 100] },
    ])
  })

  it('puts a pin on the dots of its sample in a scatter plot', () => {
    const [chart] = buildCharts(
      viz({ type: 'scatter', x: 'x', y: 'y', attachments: true }),
      tree,
      { ...ctx, attachments },
    )
    expect(markers(chart!.option)).toEqual([
      { name: 'a1', value: [1500, 40] },
      { name: 'a2', value: [0, 100] },
    ])
  })

  it('draws none without the setting, or where x keeps no dimension', () => {
    const [plain] = buildCharts(viz({ type: 'line', x: 'x', y: 'y' }), tree, {
      ...ctx,
      attachments,
    })
    expect(markers(plain!.option)).toEqual([])
    const noDimension = frames(
      frame({ 'sample.id': 's1' }, ['x:ms', 'y:fps'], [[1000, 1], [2000, 2]]),
    )
    const [chart] = buildCharts(
      viz({ type: 'line', x: 'x', y: 'y', attachments: true }),
      noDimension,
      { ...ctx, attachments },
    )
    expect(markers(chart!.option)).toEqual([])
  })

  it('places a pin by the samples of the points of a merged frame', () => {
    const merged = frame(
      { metric: 'series.fps' },
      ['x:ms:time', 'y:fps'],
      [
        [0, 10],
        [1000, 20],
        [0, 70],
        [1000, 90],
      ],
      [{ 'sample.id': 's1' }, { 'sample.id': 's1' }, { 'sample.id': 's2' }, { 'sample.id': 's2' }],
    )
    const [chart] = buildCharts(
      viz({ type: 'scatter', x: 'x', y: 'y', attachments: true }),
      frames(merged),
      { ...ctx, attachments: [attached('a6', 's2', at(500))] },
    )
    expect(markers(chart!.option)).toEqual([{ name: 'a6', value: [500, 80] }])
  })

  it('lists the attachments near the mouse in the tooltip of a line', () => {
    const [chart] = buildCharts(
      viz({ type: 'line', x: 'x', y: 'y', attachments: true }),
      tree,
      { ...ctx, attachments },
    )
    const formatter = (chart!.option.tooltip as { formatter: (p: unknown) => string }).formatter
    const at = (x: number) => [
      { seriesId: 'line:0', seriesName: 's1', value: [x, 30, null, null, 30, 'ms'] },
    ]
    // 2.5 % of 2,000 ms: within 50 ms.
    expect(formatter(at(1480))).toContain('a1.png')
    expect(formatter(at(1480))).not.toContain('a2.png')
    expect(formatter(at(1000))).not.toContain('a1.png')
    expect(chart!.label).toContain('2 attachments marked')
  })
})
