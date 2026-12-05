import { describe, expect, it } from 'vitest'
import type { NodeShape } from '../model/types'
import {
  attributeOptions,
  formatLiteral,
  functionColumn,
  keyOptions,
  levelOptions,
  matchInputs,
  numericAttributes,
  parseLiteral,
  roleOptions,
  variablesFor,
} from './options'

const shape: NodeShape = {
  attributes: ['run.id', 'param.*', 'device.name'],
  columns: [{ name: 'x', unit: 's' }, { name: 'y', unit: 'ms' }],
  levels: [],
}

describe('options from shapes', () => {
  it('offers attributes with prefixes for parameters', () => {
    expect(attributeOptions(shape)).toEqual(['run.id', 'param.', 'device.name'])
    expect(attributeOptions(undefined)).toEqual([])
  })

  it('offers columns, attributes or both for a role', () => {
    expect(roleOptions(shape, 'column')).toEqual(['x', 'y'])
    expect(roleOptions(shape, 'attribute')).toEqual(['run.id', 'param.', 'device.name'])
    expect(roleOptions(shape, 'any')).toHaveLength(5)
  })

  it('offers families in keys, and columns for tables', () => {
    expect(keyOptions(shape)).toEqual([
      'run',
      'case',
      'device',
      'sample',
      'source',
      'run.id',
      'param.',
      'device.name',
    ])
    expect(keyOptions(shape, true).slice(0, 2)).toEqual(['x', 'y'])
  })

  it('finds the inputs of a match', () => {
    const matched: NodeShape = {
      ...shape,
      levels: [
        {
          kind: 'match',
          inputs: [{ name: 'a', columns: [{ name: 'mean', unit: 'ms' }], attributes: ['run.id'] }],
        },
      ],
    }
    expect(matchInputs(matched)).toEqual([
      { name: 'a', columns: ['mean'], attributes: ['run.id'] },
    ])
    expect(matchInputs(shape)).toEqual([])
  })
})

describe('variablesFor', () => {
  it('keeps the variables of the type a setting takes', () => {
    const variables = [
      { name: 'm', type: 'metric' as const },
      { name: 'along', type: 'attribute' as const, list: true },
      { name: 'n', type: 'number' as const },
    ]
    expect(variablesFor(variables, { type: 'metric', list: false }).map((v) => v.name)).toEqual(['m'])
    expect(variablesFor(variables, { type: 'attribute', list: true }).map((v) => v.name)).toEqual([
      'along',
    ])
    expect(variablesFor(variables, 'value').map((v) => v.name)).toEqual(['n'])
  })
})

describe('literals', () => {
  it('keeps the JSON type of values', () => {
    expect(parseLiteral('10')).toBe(10)
    expect(parseLiteral('true')).toBe(true)
    expect(parseLiteral('["a", 1]')).toEqual(['a', 1])
    expect(parseLiteral('main')).toBe('main')
    expect(parseLiteral('{"a": 1}')).toBe('{"a": 1}')
    expect(parseLiteral('null')).toBe('null')
  })

  it('writes values so that they read back the same', () => {
    for (const value of [10, true, 'main', '10', 'true', ['a', 1]]) {
      expect(parseLiteral(formatLiteral(value))).toEqual(value)
    }
  })

  it('names the column of a function', () => {
    expect(functionColumn('mean')).toBe('mean')
    expect(functionColumn({ function: 'percentile', p: 95 })).toBe('p95')
  })
})

describe('numericAttributes', () => {
  it('keeps the attributes an expression can compute with', () => {
    expect(
      numericAttributes([
        'run.id',
        'run.started_at',
        'sample.id',
        'sample.warmup',
        'sample.repetition',
        'sut.id',
        'asset.*',
        'attr.area',
        'b.run.id',
        'b.sample.repetition',
      ]),
    ).toEqual(['sample.repetition', 'sut.id', 'attr.area', 'b.sample.repetition'])
  })

  it('adds the names of numeric parameters after param.', () => {
    expect(numericAttributes(['param.*', 'b.param.*'], ['bandwidth', 'frame size'])).toEqual([
      'param.*',
      'param.bandwidth',
      'param.frame size',
      'b.param.*',
      'b.param.bandwidth',
      'b.param.frame size',
    ])
  })
})

describe('levelOptions', () => {
  it('offers panels and colors, and only panels for a heatmap', () => {
    expect(levelOptions(undefined)).toEqual({
      current: '',
      choices: ['panel,color', 'color,panel', 'panel', 'color', 'none'],
    })
    expect(levelOptions([], true)).toEqual({ current: 'none', choices: ['panel', 'none'] })
    // A choice the field does not offer stays, so that it can be changed.
    expect(levelOptions(['panel', 'color'], true)).toEqual({
      current: 'panel,color',
      choices: ['panel', 'none', 'panel,color'],
    })
  })
})
