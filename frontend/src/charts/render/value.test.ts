import { describe, expect, it } from 'vitest'
import { frame, frames, t, viz } from './testData'
import { valuePanels } from './value'

describe('single values', () => {
  it('show a value per point with its difference to compare', () => {
    const f = (device: string, v: number | null, ref: number | null) =>
      frame({ 'device.name': device }, ['a:ms', 'b:ms'], [[v, ref]])
    const [panel] = valuePanels(
      viz({ type: 'value', value: 'a', compare: 'b' }),
      frames(f('x', 1200, 1000), f('y', 800, 1000), f('z', null, 1000), f('w', 5, 0)),
      t,
    )
    expect(panel!.tiles.map((tile) => [tile.name, tile.value, tile.compare])).toEqual([
      ['device.name: x', '1,200 ms', { value: '1,000 ms', noValue: false, absolute: '+200 ms', relative: '+20 %' }],
      ['device.name: y', '800 ms', { value: '1,000 ms', noValue: false, absolute: '-200 ms', relative: '-20 %' }],
      // A difference against no value is not computable (FR-12a).
      ['device.name: z', 'no value', { value: '1,000 ms', noValue: false, absolute: null, relative: null }],
      ['device.name: w', '5 ms', { value: '0 ms', noValue: false, absolute: '+5 ms', relative: null }],
    ])
    expect(panel!.tiles[2]!.noValue).toBe(true)
  })

  it('has no difference between values in units that do not convert', () => {
    const [panel] = valuePanels(
      viz({ type: 'value', value: 'a', compare: 'b' }),
      frames(frame({}, ['a:s', 'b:fps'], [[1, 60]])),
      t,
    )
    expect(panel!.tiles[0]!.compare).toEqual({
      value: '60 fps',
      noValue: false,
      absolute: null,
      relative: null,
    })
  })
})
