import { describe, expect, it } from 'vitest'
import {
  attributeReference,
  byteToIndex,
  complete,
  type DslMode,
  type DslNames,
  derivedReference,
  describeAt,
  namedEntries,
  seriesFixes,
  isValidDerivedName,
  quoteName,
  toProblems,
  tokenize,
} from './syntax'

const names = {
  metrics: ['load_time', 'load time (cold)'],
  derived: ['throughput', 'time to 90'],
}

const labels = (before: string, explicit = false) =>
  complete(before, names, explicit)?.options.map((o) => o.label)

describe('names', () => {
  it('quotes names that are not plain identifiers', () => {
    expect(quoteName('load_time')).toBe('load_time')
    expect(quoteName('load time (cold)')).toBe('`load time (cold)`')
    expect(quoteName('9lives')).toBe('`9lives`')
    expect(derivedReference('time to 90')).toBe('derived.`time to 90`')
  })

  it('accepts the names the backend accepts', () => {
    expect(isValidDerivedName('throughput')).toBe(true)
    expect(isValidDerivedName('time to 90 %')).toBe(true)
    expect(isValidDerivedName('')).toBe(false)
    expect(isValidDerivedName(' padded')).toBe(false)
    expect(isValidDerivedName('back`tick')).toBe(false)
  })
})

describe('byteToIndex', () => {
  it('maps UTF-8 byte offsets to string indices', () => {
    expect(byteToIndex('a + b', 4)).toBe(4)
    // "é" is 2 bytes, 1 UTF-16 unit.
    expect(byteToIndex('`é` + x', 4)).toBe(3)
    // "€" is 3 bytes, 1 unit; "😀" 4 bytes, 2 units.
    expect(byteToIndex('€x', 3)).toBe(1)
    expect(byteToIndex('😀x', 4)).toBe(2)
    expect(byteToIndex('ab', 99)).toBe(2)
  })

  it('turns diagnostics into problems in the text', () => {
    // y is the 11th character, but two 2-byte characters come before it.
    expect(
      toProblems('`größe` + y', [{ start: 12, end: 13, message: 'unknown y' }]),
    ).toEqual([{ from: 10, to: 11, message: 'unknown y' }])
  })
})

describe('tokenize', () => {
  const types = (text: string) =>
    tokenize(text).map((t) => [text.slice(t.from, t.to), t.type])

  it('tells the kinds of tokens apart', () => {
    expect(
      types('mean(series.fps, from=derived.t0) * 500[ms] + `a b` ^ 2'),
    ).toEqual([
      ['mean', 'function'],
      ['(', 'punctuation'],
      ['series', 'keyword'],
      ['.', 'punctuation'],
      ['fps', 'name'],
      [',', 'punctuation'],
      ['from', 'argument'],
      ['=', 'operator'],
      ['derived', 'keyword'],
      ['.', 'punctuation'],
      ['t0', 'name'],
      [')', 'punctuation'],
      ['*', 'operator'],
      ['500', 'number'],
      ['[ms]', 'unit'],
      ['+', 'operator'],
      ['`a b`', 'name'],
      ['^', 'operator'],
      ['2', 'number'],
    ])
  })

  it('treats unknown functions as names and unknown characters as invalid', () => {
    expect(types('nope(x) $ 1.5e-3')).toEqual([
      ['nope', 'name'],
      ['(', 'punctuation'],
      ['x', 'name'],
      [')', 'punctuation'],
      ['$', 'invalid'],
      ['1.5e-3', 'number'],
    ])
  })

  it('runs unclosed quotes and units to the end', () => {
    expect(types('`open name')).toEqual([['`open name', 'name']])
    expect(types('1[m')).toEqual([
      ['1', 'number'],
      ['[m', 'unit'],
    ])
  })
})

describe('complete', () => {
  it('offers metrics, derived metrics, functions and prefixes for a word', () => {
    const result = complete('2 * lo', names)
    expect(result?.from).toBe(4)
    expect(result?.options.map((o) => [o.label, o.kind])).toEqual([
      // Without metricInfo, a metric can be a series or a scalar.
      ['load_time', 'series'],
      ['load time (cold)', 'series'],
      ['load_time', 'metric'],
      ['load time (cold)', 'metric'],
      ['throughput', 'derived'],
      ['time to 90', 'derived'],
      ...[
        'abs',
        'log10',
        'sqrt',
        'min',
        'max',
        'clamp',
        'mean',
        'auc',
        'time_to',
        'rate',
        'cumsum',
        'log10_x',
        'moving_avg',
        'rekey',
      ].map((f) => [f, 'function']),
      ['series.', 'keyword'],
      ['derived.', 'keyword'],
    ])
    const option = (label: string, kind: string) =>
      result?.options.find((o) => o.label === label && o.kind === kind)?.apply
    expect(option('mean', 'function')).toBe('mean(')
    expect(option('load time (cold)', 'metric')).toBe('`load time (cold)`')
    expect(option('load_time', 'series')).toBe('series.load_time')
    expect(option('time to 90', 'derived')).toBe('derived.`time to 90`')
  })

  it('offers metrics after series. and derived metrics after derived.', () => {
    expect(labels('mean(series.')).toEqual(['load_time', 'load time (cold)'])
    expect(complete('mean(series.lo', names)?.from).toBe(12)
    expect(labels('1 + derived.th')).toEqual(['throughput', 'time to 90'])
    expect(
      complete('derived.', names)?.options.find((o) => o.label === 'time to 90')
        ?.apply,
    ).toBe('`time to 90`')
  })

  it('completes a quoted name after its backtick', () => {
    const result = complete('x + `load t', names)
    expect(result?.from).toBe(5)
    expect(result?.options.map((o) => o.apply)).toEqual([
      'load_time`',
      'load time (cold)`',
    ])
    expect(complete('derived.`time', names)?.options[1]?.apply).toBe(
      'time to 90`',
    )
    // A closed quote is not open any more.
    expect(complete('`a b` + ', names)).toBeNull()
  })

  it('offers the interpolations after interp=', () => {
    expect(labels('auc(series.fps, interp=')).toEqual(['linear', 'step'])
    expect(complete('auc(s, interp=st', names)?.from).toBe(14)
  })

  it('offers nothing inside numbers and units, and everything on request', () => {
    expect(complete('1e', names)).toBeNull()
    expect(complete('500[m', names)).toBeNull()
    expect(complete('a + ', names)).toBeNull()
    expect(labels('a + ', true)).toContain('series.')
  })
})

const known: DslNames = {
  metrics: ['load_time', 'fps', 'both', 'fresh'],
  derived: ['throughput'],
  metricInfo: {
    load_time: { unit: 's', description: 'Until loaded.', measurements: true, seriesX: [] },
    fps: { unit: 'fps', description: 'Frame rate.', measurements: false, seriesX: ['s'] },
    both: { unit: '', description: '', measurements: true, seriesX: ['s', 'B'] },
    // No results yet: either.
    fresh: { unit: 'ms', description: '', measurements: false, seriesX: [] },
  },
  derivedInfo: { throughput: { unit: 'Mbit/s', description: 'Download rate.' } },
}

describe('metrics by how they are stored', () => {
  const by = (kind: string, before: string, explicit = false) =>
    complete(before, known, explicit)
      ?.options.filter((o) => o.kind === kind)
      .map((o) => o.apply)

  it('offers series with series. and scalars bare', () => {
    expect(by('series', 'f')).toEqual(['series.fps', 'series.both', 'series.fresh'])
    expect(by('metric', 'f')).toEqual(['load_time', 'both', 'fresh'])
    expect(by('derived', 'f')).toEqual(['derived.throughput'])
  })

  it('offers only series after series.', () => {
    expect(complete('mean(series.', known)?.options.map((o) => o.label)).toEqual([
      'fps',
      'both',
      'fresh',
    ])
  })

  it('carries units and descriptions', () => {
    const { series, metrics, derived } = namedEntries(known)
    expect(series[0]).toMatchObject({ unit: 'fps', xUnits: ['s'], description: 'Frame rate.' })
    expect(metrics[0]).toMatchObject({ unit: 's', description: 'Until loaded.' })
    expect(metrics[0]?.xUnits).toBeUndefined()
    expect(derived[0]).toMatchObject({ unit: 'Mbit/s', description: 'Download rate.' })
  })

  it('offers everything for an empty field on request', () => {
    expect(complete('', known)).toBeNull()
    expect(complete('', known, true)?.options).toHaveLength(3 + 3 + 1 + 14 + 2)
  })
})

describe('describeAt', () => {
  const text = 'max(series.fps, from=derived.throughput) / load_time + nope'
  const at = (word: string, nth = 0) => {
    let i = -1
    for (let n = 0; n <= nth; n++) i = text.indexOf(word, i + 1)
    return describeAt(text, i + 1, known)
  }

  it('describes functions, series, derived metrics and metrics', () => {
    expect(at('max')).toMatchObject({ kind: 'function', label: 'max', from: 0, to: 3 })
    expect(at('fps')).toMatchObject({ kind: 'series', label: 'fps', unit: 'fps' })
    expect(at('throughput')).toMatchObject({ kind: 'derived', unit: 'Mbit/s' })
    expect(at('load_time')).toMatchObject({ kind: 'metric', unit: 's' })
  })

  it('describes nothing else', () => {
    expect(at('series')).toBeNull()
    expect(at('from')).toBeNull()
    expect(at('nope')).toBeNull()
    expect(describeAt(text, text.length + 5, known)).toBeNull()
  })
})

describe('seriesFixes', () => {
  it('finds series written as scalars', () => {
    expect(seriesFixes('mean(fps) + load_time + series.fps', known)).toEqual([
      { from: 5, to: 8, name: 'fps', replacement: 'series.fps' },
    ])
  })

  it('leaves metrics stored both ways or not known alone', () => {
    expect(seriesFixes('both + fresh + other + fps(1)', known)).toEqual([])
  })
})

describe('attribute and column expressions', () => {
  const types = (text: string, mode: DslMode, inputs: string[] = []) =>
    tokenize(text, mode, inputs).map((t) => [text.slice(t.from, t.to), t.type])

  it('marks attribute prefixes and scalar functions only', () => {
    expect(types('sqrt(param.width) + mean(attr.run)', 'attributes')).toEqual([
      ['sqrt', 'function'],
      ['(', 'punctuation'],
      ['param', 'keyword'],
      ['.', 'punctuation'],
      ['width', 'name'],
      [')', 'punctuation'],
      ['+', 'operator'],
      ['mean', 'name'],
      ['(', 'punctuation'],
      ['attr', 'keyword'],
      ['.', 'punctuation'],
      ['run', 'name'],
      [')', 'punctuation'],
    ])
  })

  it('marks input names in column expressions, not after a dot', () => {
    expect(types('b.run.id - a', 'columns', ['a', 'b'])).toEqual([
      ['b', 'keyword'],
      ['.', 'punctuation'],
      ['run', 'name'],
      ['.', 'punctuation'],
      ['id', 'name'],
      ['-', 'operator'],
      ['a', 'name'],
    ])
    expect(types('series.fps', 'attributes')[0]).toEqual(['series', 'name'])
  })

  it('writes parameters with other characters in backticks', () => {
    expect(attributeReference('param.width')).toBe('param.width')
    expect(attributeReference('param.frame size')).toBe('param.`frame size`')
    expect(attributeReference('b.asset.scene 1')).toBe('b.asset.`scene 1`')
    expect(attributeReference('run.started_at')).toBe('run.started_at')
  })

  it('offers scalar functions, attributes and prefixes for a dotted word', () => {
    const result = complete(
      '2 * param.w',
      { ...names, attributes: ['run.id', 'param.frame size', 'param.*'] },
      false,
      'attributes',
    )
    expect(result?.from).toBe(4)
    expect(result?.options.map((o) => [o.label, o.apply, o.kind])).toEqual([
      ['abs', 'abs(', 'function'],
      ['log10', 'log10(', 'function'],
      ['sqrt', 'sqrt(', 'function'],
      ['min', 'min(', 'function'],
      ['max', 'max(', 'function'],
      ['clamp', 'clamp(', 'function'],
      ['run.id', 'run.id', 'attribute'],
      ['param.frame size', 'param.`frame size`', 'attribute'],
      ['param.', 'param.', 'keyword'],
    ])
  })

  it('offers the inputs and their columns in column expressions', () => {
    const result = complete(
      'a',
      { ...names, inputs: [{ name: 'a', columns: ['x', 'mean', 'p99.9'] }] },
      false,
      'columns',
    )
    expect(result?.options.filter((o) => o.kind === 'column').map((o) => o.apply)).toEqual([
      'a',
      'a.mean',
      'a.`p99.9`',
    ])
  })

  it('offers nothing in quotes and units, and everything on request', () => {
    expect(complete('param.`fr', names, false, 'attributes')).toBeNull()
    expect(complete('1[m', names, false, 'attributes')).toBeNull()
    expect(complete('1 + ', names, false, 'attributes')).toBeNull()
    expect(complete('1 + ', names, true, 'attributes')?.options).toHaveLength(6)
  })
})
