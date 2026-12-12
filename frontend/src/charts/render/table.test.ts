import { describe, expect, it } from 'vitest'
import { tableModels } from './table'
import { frame, frames, group, groups, t, viz } from './testData'

const texts = (rows: { cells: { text: string }[] }[]) =>
  rows.map((r) => r.cells.map((c) => c.text))

describe('tables', () => {
  const f = (device: string, codec: string, mean: number | null, sut = 1, refSut = 1) =>
    frame(
      { 'device.name': device, 'param.codec': codec, 'sut.id': sut, 'b.sut.id': refSut },
      ['mean:ms', 'n', 'n_no_value'],
      [[mean, mean === null ? 0 : 3, mean === null ? 3 : 0]],
    )

  it('list a row per point with no value as such', () => {
    const [table] = tableModels(
      viz({ type: 'table', columns: ['device.name', 'mean', 'n', 'n_no_value'] }),
      frames(f('a', 'h264', 1500), f('b', 'h264', null)),
      t,
    )
    expect(table!.headers.map((h) => [h.name, h.unit])).toEqual([
      ['device.name', ''],
      ['mean', 'ms'],
      ['n', ''],
      ['n_no_value', ''],
    ])
    expect(texts(table!.rows)).toEqual([
      ['a', '1,500', '3', '0'],
      ['b', 'no value', '0', '3'],
    ])
    expect(table!.rows[1]!.cells[1]).toMatchObject({ noValue: true, numeric: true })
    expect(table!.rows[0]!.cells[1]!.exact).toBe('1,500')
  })

  it('show a computed column without a value as not computable', () => {
    const diff = frame(
      { 'device.name': 'a' },
      ['a.mean:ms', 'b.mean:ms', 'difference:ms'],
      [
        [1500, null, null],
        [1500, 1400, 100],
      ],
    )
    const [table] = tableModels(
      {
        ...viz({ type: 'table', columns: ['a.mean', 'b.mean', 'difference'] }),
        computed: ['difference'],
      },
      frames(diff),
      t,
    )
    expect(texts(table!.rows)).toEqual([
      ['1,500', 'no value', 'not computable'],
      ['1,500', '1,400', '100'],
    ])
  })

  it('show a column listed twice once', () => {
    const [table] = tableModels(
      viz({ type: 'table', columns: ['device.name', 'mean', 'device.name'] }),
      frames(f('a', 'h264', 1500)),
      t,
    )
    expect(table!.headers.map((h) => h.name)).toEqual(['device.name', 'mean'])
  })

  it('pivot an attribute into columns in the order it appears', () => {
    const [table] = tableModels(
      viz({ type: 'table', columns: ['device.name', 'mean'], across: 'param.codec' }),
      frames(f('a', 'h264', 1), f('a', 'av1', 2), f('b', 'av1', 3)),
      t,
    )
    expect(table!.headers.map((h) => h.name)).toEqual(['device.name', 'h264', 'av1'])
    expect(texts(table!.rows)).toEqual([
      ['a', '1', '2'],
      ['b', '—', '3'],
    ])
  })

  it('pivot the same number in two units into two columns', () => {
    const g = (size: number, unit: string, v: number) =>
      frame({ 'device.name': 'a', 'param.size': { value: size, unit } }, ['mean'], [[v]])
    const [table] = tableModels(
      viz({ type: 'table', columns: ['device.name', 'mean'], across: 'param.size' }),
      frames(g(10, 'MB', 1), g(10, 'kB', 2)),
      t,
    )
    expect(table!.headers.map((h) => h.name)).toEqual(['device.name', '10 MB', '10 kB'])
    expect(texts(table!.rows)).toEqual([['a', '1', '2']])
  })

  it('fill repeated rows of a pivot before opening another', () => {
    const [table] = tableModels(
      viz({ type: 'table', columns: ['device.name', 'mean'], across: 'param.codec' }),
      frames(f('a', 'h264', 1), f('a', 'h264', 2), f('a', 'av1', 3), f('a', 'av1', 4)),
      t,
    )
    expect(texts(table!.rows)).toEqual([
      ['a', '1', '3'],
      ['a', '2', '4'],
    ])
  })

  it('show the unit in each cell of a column with several', () => {
    const g = (unit: string, v: number) => frame({}, [`y:${unit}`], [[v]])
    const [table] = tableModels(
      viz({ type: 'table', columns: ['y'] }),
      frames(g('s', 1.5), g('fps', 60), g('s', 2)),
      t,
    )
    expect(table!.headers[0]!.unit).toBe('')
    expect(texts(table!.rows)).toEqual([['1.5 s'], ['60 fps'], ['2 s']])
  })

  it('show units in the cells of a column with and without one', () => {
    const [table] = tableModels(
      viz({ type: 'table', columns: ['y'] }),
      frames(frame({}, ['y:ms'], [[5]]), frame({}, ['y'], [[7]])),
      t,
    )
    expect(table!.headers[0]!.unit).toBe('')
    expect(texts(table!.rows)).toEqual([['5 ms'], ['7']])
  })

  it('mark an attribute that differs from the matched partner', () => {
    const [table] = tableModels(
      viz({ type: 'table', columns: ['device.name', 'sut.id', 'mean'], differs: ['sut.id'] }),
      frames(f('a', 'h264', 1, 1, 1), f('b', 'h264', 2, 2, 1)),
      t,
    )
    expect(table!.rows[0]!.cells[1]!.differences).toEqual([])
    expect(table!.rows[1]!.cells[1]!.differences).toEqual([
      { name: 'sut.id', value: '2', partner: 'b.sut.id', partnerValue: '1' },
    ])
  })

  it('make a table per panel and a column for the color group', () => {
    const tree = groups(
      group({ 'device.name': 'a' }, groups(
        group({ 'param.codec': 'h264' }, frames(f('a', 'h264', 1))),
      )),
      group({ 'device.name': 'b' }, groups(
        group({ 'param.codec': 'av1' }, frames(f('b', 'av1', 2))),
      )),
    )
    const tables = tableModels(viz({ type: 'table', columns: ['mean'] }), tree, t)
    expect(tables.map((x) => x.title)).toEqual(['device.name: a', 'device.name: b'])
    expect(tables[0]!.headers.map((h) => h.name)).toEqual(['Group', 'mean'])
    expect(texts(tables[1]!.rows)).toEqual([['param.codec: av1', '2']])
  })
})
