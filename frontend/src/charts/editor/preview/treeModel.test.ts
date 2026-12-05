import { describe, expect, it } from 'vitest'
import { frame, frames, group, groups } from '../../render/testData'
import {
  buildTree,
  framesShown,
  initiallyOpen,
  keyTarget,
  sharedAttributes,
  type TreeNode,
  visibleRows,
} from './treeModel'

const sample = (run: string, device: string, y: number) =>
  frame({ 'suite.name': 'nightly', 'device.name': device, 'run.id': run }, ['y:ms'], [[y]])

/** Kind and id of each node, children indented. */
function outline(nodes: readonly TreeNode[], depth = 0): string[] {
  return nodes.flatMap((n) => [
    `${'  '.repeat(depth)}${n.kind} ${n.id}`,
    ...(n.kind === 'group' || n.kind === 'frame' ? outline(n.children, depth + 1) : []),
  ])
}

describe('sharedAttributes', () => {
  it('takes what every frame has with one value and unit', () => {
    const a = frame({ x: 1, y: { value: 2, unit: 'ms' }, z: 3 }, [], [])
    const b = frame({ x: 1, y: { value: 2, unit: 's' } }, [], [])
    expect(sharedAttributes([a, b]).map((s) => s.name)).toEqual(['x'])
    expect(sharedAttributes([a])).toEqual([])
  })
})

describe('buildTree', () => {
  it('hoists shared attributes and names frames by the rest', () => {
    const nodes = buildTree(frames(sample('r1', 'pixel', 1), sample('r2', 'pixel', 2)))
    expect(outline(nodes)).toEqual([
      'shared shared',
      'frame f0',
      '  attributes f0/attributes',
      '  points f0/points',
      'frame f1',
      '  attributes f1/attributes',
      '  points f1/points',
    ])
    const shared = nodes[0] as Extract<TreeNode, { kind: 'shared' }>
    expect(shared.frames).toBe(2)
    expect(shared.attributes.map((a) => a.name)).toEqual(['device.name', 'suite.name'])
    const f0 = nodes[1] as Extract<TreeNode, { kind: 'frame' }>
    expect(f0.named.map((a) => a.name)).toEqual(['run.id'])
  })

  it('hoists per group what the level above did not, and leaves out the key', () => {
    const nodes = buildTree(
      groups(
        group({ 'device.name': 'pixel' }, frames(sample('r1', 'pixel', 1), sample('r2', 'pixel', 2))),
        group({ 'device.name': 'mac' }, frames(sample('r1', 'mac', 3), sample('r3', 'mac', 4))),
      ),
    )
    expect(outline(nodes).filter((l) => !l.includes('/f'))).toEqual(['shared shared', 'group g0', 'group g1'])
    const top = nodes[0] as Extract<TreeNode, { kind: 'shared' }>
    expect(top.attributes.map((a) => a.name)).toEqual(['suite.name'])
    // device.name is the key of the group, run.id differs: nothing more to hoist.
    const g0 = nodes[1] as Extract<TreeNode, { kind: 'group' }>
    expect(g0.children.map((c) => c.kind)).toEqual(['frame', 'frame'])
    expect(g0.frames).toBe(2)
    const f = g0.children[0] as Extract<TreeNode, { kind: 'frame' }>
    expect(f.named.map((a) => a.name)).toEqual(['run.id'])
  })

  it('shows a single frame with all its attributes and no name', () => {
    const [only] = buildTree(frames(sample('r1', 'pixel', 1)))
    expect(only).toMatchObject({ kind: 'frame', named: [] })
    const children = (only as Extract<TreeNode, { kind: 'frame' }>).children
    expect(children[0]).toMatchObject({ kind: 'attributes' })
    expect((children[0] as Extract<TreeNode, { kind: 'attributes' }>).attributes).toHaveLength(3)
  })

  it('counts frames beyond the limit', () => {
    const many = frames(...Array.from({ length: framesShown + 3 }, (_, i) => sample(`r${i}`, 'pixel', i)))
    expect(buildTree(many).at(-1)).toEqual({ kind: 'more', id: 'more', count: 3 })
  })
})

describe('initiallyOpen and visibleRows', () => {
  it('opens the first path; rows follow what is open', () => {
    const nodes = buildTree(
      groups(
        group({ 'device.name': 'pixel' }, frames(sample('r1', 'pixel', 1), sample('r2', 'pixel', 2))),
        group({ 'device.name': 'mac' }, frames(sample('r1', 'mac', 3))),
      ),
    )
    const open = initiallyOpen(nodes)
    expect([...open]).toEqual(['g0', 'g0/f0', 'g0/f0/attributes', 'g0/f0/points'])
    expect(visibleRows(nodes, open).map((r) => r.id)).toEqual([
      'shared',
      'g0',
      'g0/f0',
      'g0/f0/attributes',
      'g0/f0/attributes/@run.id',
      'g0/f0/points',
      'g0/f1',
      'g1',
    ])
  })
})

describe('keyTarget', () => {
  const nodes = buildTree(frames(sample('r1', 'pixel', 1), sample('r2', 'pixel', 2)))
  const open = new Set(['f0'])
  const rows = visibleRows(nodes, open)

  it('moves up and down, home and end', () => {
    expect(keyTarget('ArrowDown', rows, 'shared', open)).toEqual({ focus: 'f0' })
    expect(keyTarget('ArrowUp', rows, 'f0', open)).toEqual({ focus: 'shared' })
    expect(keyTarget('End', rows, 'shared', open)).toEqual({ focus: 'f1' })
    expect(keyTarget('Home', rows, 'f1', open)).toEqual({ focus: 'shared' })
  })

  it('opens and enters with right, closes and leaves with left', () => {
    expect(keyTarget('ArrowRight', rows, 'shared', open)).toEqual({ toggle: 'shared' })
    expect(keyTarget('ArrowRight', rows, 'f0', open)).toEqual({ focus: 'f0/attributes' })
    expect(keyTarget('ArrowLeft', rows, 'f0/attributes', open)).toEqual({ focus: 'f0' })
    expect(keyTarget('ArrowLeft', rows, 'f0', open)).toEqual({ toggle: 'f0' })
    expect(keyTarget('Enter', rows, 'f1', open)).toEqual({ toggle: 'f1' })
    expect(keyTarget('a', rows, 'f1', open)).toBeUndefined()
  })
})
