import { describe, expect, it } from 'vitest'
import { layoutPanels } from './layout'
import { frame, frames, group, groups, t } from './testData'

const f = (device: string, codec: string) =>
  frame({ 'device.name': device, 'param.codec': codec }, ['y'], [[1]])

describe('layoutPanels', () => {
  it('makes the outer level panels and the inner one colors', () => {
    const tree = groups(
      group({ 'device.name': 'a' }, groups(
        group({ 'param.codec': 'h264' }, frames(f('a', 'h264'))),
        group({ 'param.codec': 'av1' }, frames(f('a', 'av1'))),
      )),
      group({ 'device.name': 'b' }, groups(
        group({ 'param.codec': 'av1' }, frames(f('b', 'av1'))),
      )),
    )
    const panels = layoutPanels(tree, ['panel', 'color'], { t })
    expect(panels.map((p) => p.title)).toEqual([
      'device.name: a',
      'device.name: b',
    ])
    expect(
      panels.map((p) => p.series.map((s) => [s.name, s.colorIndex])),
    ).toEqual([
      [
        ['param.codec: h264', 0],
        ['param.codec: av1', 1],
      ],
      // A color group keeps its color in every panel.
      [['param.codec: av1', 1]],
    ])
  })

  it('takes the roles outermost first, also colors before panels', () => {
    const tree = groups(
      group({ 'param.codec': 'h264' }, frames(f('a', 'h264'))),
      group({ 'param.codec': 'av1' }, frames(f('a', 'av1'))),
    )
    const panels = layoutPanels(tree, ['color'], { t })
    expect(panels).toHaveLength(1)
    expect(panels[0]!.title).toBe('')
    expect(panels[0]!.series.map((s) => s.name)).toEqual([
      'param.codec: h264',
      'param.codec: av1',
    ])
  })

  it('names frames without a color level by what sets them apart', () => {
    const panels = layoutPanels(
      frames(f('a', 'h264'), f('b', 'h264'), f('b', 'h264')),
      ['panel', 'color'],
      { t },
    )
    expect(panels[0]!.series.map((s) => [s.name, s.colorIndex])).toEqual([
      ['device.name: a', 0],
      ['device.name: b', 1],
      ['device.name: b', 1],
    ])
    // A single frame has no name.
    expect(
      layoutPanels(frames(f('a', 'h264')), ['panel'], { t })[0]!.series[0]!
        .name,
    ).toBe('')
  })

  it('numbers frames within their panel, so colors match across panels', () => {
    const g = (device: string) => frame({ 'device.name': device }, ['y'], [[1]])
    const tree = groups(
      group({ 'device.name': 'a' }, frames(g('a'), g('a'))),
      group({ 'device.name': 'b' }, frames(g('b'), g('b'))),
    )
    const panels = layoutPanels(tree, ['panel'], { t })
    expect(
      panels.map((p) => p.series.map((s) => [s.name, s.colorIndex])),
    ).toEqual([
      [
        ['#1', 0],
        ['#2', 1],
      ],
      [
        ['#1', 0],
        ['#2', 1],
      ],
    ])
  })

  it('names no frame when each panel has only one', () => {
    const g = (device: string) => frame({ 'device.name': device }, ['y'], [[1]])
    const tree = groups(
      group({ 'device.name': 'a' }, frames(g('a'))),
      group({ 'device.name': 'b' }, frames(g('b'))),
    )
    const panels = layoutPanels(tree, ['panel'], { t })
    expect(
      panels.map((p) => p.series.map((s) => [s.name, s.colorIndex])),
    ).toEqual([[['', 0]], [['', 0]]])

    // One panel with two frames: the frame of the other is still `#1`, so
    // it has the color of the first frame there.
    const mixed = groups(
      group({ 'device.name': 'a' }, frames(g('a'), g('a'))),
      group({ 'device.name': 'b' }, frames(g('b'))),
    )
    expect(
      layoutPanels(mixed, ['panel'], { t }).map((p) =>
        p.series.map((s) => s.name),
      ),
    ).toEqual([['#1', '#2'], ['#1']])
  })

  it('leaves the attributes of the panel out of the names of lines', () => {
    const tree = groups(
      group({ 'device.name': 'a' }, frames(f('a', 'h264'), f('a', 'av1'))),
      group({ 'device.name': 'b' }, frames(f('b', 'h264'))),
    )
    const panels = layoutPanels(tree, ['panel'], { t })
    expect(panels.map((p) => p.series.map((s) => s.name))).toEqual([
      ['param.codec: h264', 'param.codec: av1'],
      ['param.codec: h264'],
    ])
  })

  it('names lines without the attributes that vary within one of them', () => {
    // The built-in Trends: one line per case and device, one point per
    // run. Version 1 spans runs in other environments; version 2 one run.
    const line = (attributes: Record<string, unknown>) =>
      frame({ 'device.name': 'pixel-8', ...attributes }, ['a.mean'], [[1]])
    const panels = layoutPanels(
      frames(
        line({ 'scenario.version': 1 }),
        line({ 'scenario.version': 2, 'environment.id': 404, 'run.status': 'completed' }),
      ),
      ['panel', 'color'],
      { t },
    )
    expect(panels[0]!.series.map((s) => [s.name, s.colorIndex])).toEqual([
      ['scenario.version: 1', 0],
      ['scenario.version: 2', 1],
    ])
  })
})
