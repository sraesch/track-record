import { describe, expect, it } from 'vitest'
import i18n from '../i18n'
import { metadataEntries, metadataValue } from './metadata'

const t = i18n.t.bind(i18n)

describe('metadata', () => {
  it('shows quantities with their unit and other values as they are', () => {
    expect(metadataValue({ value: 5.1, unit: 's' }, t)).toBe('5.1 s')
    expect(metadataValue({ unit: 'B', value: 1048576 }, t)).toBe('1,048,576 B')
    expect(metadataValue({ value: 3, unit: '' }, t)).toBe('3')
    expect(metadataValue(312, t)).toBe('312')
    expect(metadataValue('front', t)).toBe('front')
    expect(metadataValue(true, t)).toBe('true')
    expect(metadataValue([1, 'a'], t)).toBe('[1,"a"]')
    expect(metadataValue({ value: 1, unit: 's', note: 'x' }, t)).toBe(
      '{"value":1,"unit":"s","note":"x"}',
    )
  })

  it('lists the entries of an object by key', () => {
    expect(
      metadataEntries({ time: { value: 5.1, unit: 's' }, camera: 'front' }, t),
    ).toEqual([
      { key: 'camera', value: 'front' },
      { key: 'time', value: '5.1 s' },
    ])
    expect(metadataEntries({}, t)).toEqual([])
    expect(metadataEntries(null, t)).toEqual([])
    expect(metadataEntries([1], t)).toEqual([])
  })
})
