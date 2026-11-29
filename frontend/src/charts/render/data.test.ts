import { describe, expect, it } from 'vitest'
import {
  attributeType,
  axisKind,
  axisValue,
  roleUnits,
  roleValue,
} from './data'
import { frame } from './testData'

describe('attributeType', () => {
  it('knows the fixed and prefixed attributes, also of a partner', () => {
    expect(attributeType('run.started_at')).toBe('time')
    expect(attributeType('sut.id')).toBe('number')
    expect(attributeType('param.codec')).toBe('any')
    expect(attributeType('attr.pixels')).toBe('number')
    expect(attributeType('b.run.started_at')).toBe('time')
    expect(attributeType('ref.param.width')).toBe('any')
    expect(attributeType('nonsense')).toBeUndefined()
  })
})

describe('roleValue', () => {
  const f = frame(
    { 'run.id': 'r1', 'param.size': { value: 10, unit: 'MB' } },
    ['mean:s', 'n'],
    [
      [1.5, 3],
      [null, 2],
    ],
    [{}, { 'run.id': 'r2' }],
  )

  it('reads a column, else an attribute; a point overrides its frame', () => {
    expect(roleValue(f, 0, 'mean')).toEqual({ value: 1.5, unit: 's' })
    expect(roleValue(f, 1, 'mean')).toEqual({ value: null, unit: 's' })
    expect(roleValue(f, 0, 'run.id').value).toBe('r1')
    expect(roleValue(f, 1, 'run.id').value).toBe('r2')
    expect(roleValue(f, 0, 'param.size')).toEqual({ value: 10, unit: 'MB' })
    expect(roleValue(f, 0, 'sut.id').value).toBeNull()
    expect(roleUnits([f], 'param.size')).toEqual(['MB'])
  })
})

describe('axisKind', () => {
  it('makes a time, number or category axis by the type of the values', () => {
    const a = frame({ 'param.w': 10, 'param.codec': 'h264' }, ['y'], [[1]], [
      { 'run.started_at': '2026-11-01T10:00:00Z' },
    ])
    const b = frame({ 'param.w': 20, 'param.codec': 10 }, ['y'], [[2]])
    expect(axisKind([a, b], 'y')).toBe('value')
    expect(axisKind([a, b], 'run.started_at')).toBe('time')
    expect(axisKind([a, b], 'param.w')).toBe('value')
    // A parameter with a text among its values is a category.
    expect(axisKind([a, b], 'param.codec')).toBe('category')
    expect(axisKind([a, b], 'device.name')).toBe('category')
  })

  it('places times in ms and keeps 10 and "10" apart as categories', () => {
    expect(axisValue('time', '2026-11-01T10:00:00Z')).toBe(
      Date.UTC(2026, 10, 1, 10),
    )
    expect(axisValue('category', 10)).not.toBe(axisValue('category', '10'))
    expect(axisValue('value', null)).toBeNull()
  })
})
