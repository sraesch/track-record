import { describe, expect, it } from 'vitest'
import { colors } from '../render/testData'
import {
  attachmentSeries,
  attachmentSeriesId,
  markerAttachmentId,
  nearAttachmentsHtml,
  nearMarkers,
  xSpan,
  yAt,
} from './markers'

describe('yAt', () => {
  const points = [
    { x: 0, y: 10 },
    { x: 1, y: null },
    { x: 2, y: 30 },
    { x: 4, y: 50 },
    { x: null, y: 99 },
  ]

  it('interpolates between the nearest points with a value', () => {
    expect(yAt(points, 1)).toBe(20)
    expect(yAt(points, 3)).toBe(40)
    expect(yAt(points, 2)).toBe(30)
  })

  it('takes the nearest point beyond the ends', () => {
    expect(yAt(points, -1)).toBe(10)
    expect(yAt(points, 9)).toBe(50)
  })

  it('has no height without points with a value', () => {
    expect(yAt([], 1)).toBeNull()
    expect(yAt([{ x: 1, y: null }], 1)).toBeNull()
  })

  it('takes the first of repeated x values', () => {
    expect(
      yAt(
        [
          { x: 1, y: 60 },
          { x: 1, y: 55 },
        ],
        1,
      ),
    ).toBe(60)
  })
})

describe('attachmentSeries', () => {
  it('draws a pin per marker, named after its attachment', () => {
    const series = attachmentSeries(
      [{ id: 'a1', x: 5.1, y: 30 }],
      colors,
      'Attachments',
    )
    expect(series.id).toBe(attachmentSeriesId)
    expect(series.data).toEqual([{ name: 'a1', value: [5.1, 30] }])
    expect(series.tooltip).toEqual({ show: false })
  })

  it('finds the attachment of an event on a marker only', () => {
    const data = { name: 'a1', value: [1, 2] }
    expect(
      markerAttachmentId({ seriesId: attachmentSeriesId, dataIndex: 0, data }),
    ).toBe('a1')
    expect(markerAttachmentId({ seriesId: 'line:0', dataIndex: 0, data })).toBe(
      undefined,
    )
  })
})

describe('nearMarkers', () => {
  const markers = [
    { id: 'a', x: 10, y: 0, label: 'a.png' },
    { id: 'b', x: 12, y: 0, label: 'b.png' },
    // The same attachment on another line.
    { id: 'b', x: 12, y: 5, label: 'b.png' },
    { id: 'c', x: 9, y: 0, label: 'c.png' },
    { id: 'd', x: 11, y: 0, label: 'd.png' },
    { id: 'e', x: 30, y: 0, label: 'e.png' },
  ]

  it('takes those within the tolerance, nearest first, each once, at most three', () => {
    expect(nearMarkers(markers, 10.2, 2).map((m) => m.id)).toEqual(['a', 'd', 'c'])
    expect(nearMarkers(markers, 12, 0.5).map((m) => m.id)).toEqual(['b'])
    expect(nearMarkers(markers, 20, 2)).toEqual([])
  })

  it('measures the span of x without values that are not finite', () => {
    expect(xSpan([3, Number.NaN, 10, -2])).toBe(12)
    expect(xSpan([5])).toBe(0)
    expect(xSpan([])).toBe(0)
  })

  it('lists them in HTML with their place, escaped', () => {
    expect(nearAttachmentsHtml([], 'Near', String)).toBe('')
    const html = nearAttachmentsHtml(
      [{ id: 'x', x: 1, y: 0, label: '<img src=x>' }],
      'Near & here',
      (x) => `${x} s`,
    )
    expect(html).toContain('Near &amp; here')
    expect(html).toContain('&lt;img src=x&gt;')
    expect(html).toContain('1 s')
    expect(html).not.toContain('<img')
  })
})
