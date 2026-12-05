import { describe, expect, it } from 'vitest'
import { frame, frames, group, groups } from '../../render/testData'
import type { ChartPart } from '../../run/stream'
import { chartViewEvents } from '../../../test/preview'
import {
  addPart,
  buildRows,
  emptyStore,
  hasPart,
  initiallyOpen,
  keyTarget,
  type PartRequest,
  pageSize,
  pendingParts,
  type Row,
  type Store,
} from './treeModel'

const sample = (run: string, device: string, ys: number[]) =>
  frame({ 'suite.name': 'nightly', 'device.name': device, 'run.id': run }, ['y:ms'], ys.map((y) => [y]))

const output = groups(
  group({ 'device.name': 'pixel' }, frames(sample('r1', 'pixel', [1, 2]), sample('r2', 'pixel', [3]))),
  group({ 'device.name': 'mac' }, frames(sample('r3', 'mac', [4]))),
)

/** The part the server gives for `request` of `tree`. */
function answer(tree: typeof output, request: PartRequest): ChartPart {
  const event = chartViewEvents(tree, {
    path: request.path,
    offset: request.page * pageSize,
    limit: pageSize,
    ...(request.frame === undefined ? {} : { frame: request.frame }),
  })[1] as Record<string, unknown>
  return event.type === 'level'
    ? ({ kind: 'level', fingerprint: 'p', level: event.level, excluded: {} } as ChartPart)
    : ({ kind: 'points', fingerprint: 'p', points: event.points } as ChartPart)
}

const load = (store: Store, request: PartRequest, tree = output) => addPart(store, request, answer(tree, request))

const outline = (rows: readonly Row[]) =>
  rows.map((r) => `${'  '.repeat(r.depth)}${r.kind} ${r.pos}/${r.size}`)

describe('the rows of a preview', () => {
  it('start with the root and its first path, and points still to load', () => {
    const store = load(emptyStore(), { path: [], page: 0 })
    const open = initiallyOpen(store)
    expect([...open]).toEqual(['g:0', 'f:0:0', 'a:0:0', 'p:0:0'])
    expect(outline(buildRows(store, open))).toEqual([
      'shared 1/3',
      'group 2/3',
      '  frame 1/2',
      '    attributes 1/2',
      '      attribute 1/1',
      '    points 2/2',
      '      pointsHeader 1/3',
      '      pending 2/3',
      '      pending 3/3',
      '  frame 2/2',
      'group 3/3',
    ])
    expect(hasPart(store, { path: [0], page: 0 })).toBe(true)
    expect(hasPart(store, { path: [1], page: 0 })).toBe(false)
  })

  it('name frames by their own attributes and load points and levels when asked', () => {
    let store = load(emptyStore(), { path: [], page: 0 })
    const open = new Set([...initiallyOpen(store), 'g:1'])
    let rows = buildRows(store, open)
    const frameRow = rows.find((r) => r.kind === 'frame')!
    expect(frameRow.kind === 'frame' && frameRow.named.map((a) => a.name)).toEqual(['run.id'])
    expect(pendingParts(rows)).toEqual([
      { path: [0], frame: 0, page: 0 },
      { path: [1], page: 0 },
    ])
    store = load(store, { path: [0], frame: 0, page: 0 })
    store = load(store, { path: [1], page: 0 })
    rows = buildRows(store, open)
    expect(rows.filter((r) => r.kind === 'point').map((r) => r.kind === 'point' && r.point.values)).toEqual([[1], [2]])
    // The single frame of mac has no name; device.name is the key.
    const mac = rows.filter((r) => r.kind === 'frame').at(-1)!
    expect(mac.kind === 'frame' && mac.named).toEqual([])
    expect(pendingParts(rows)).toEqual([])
  })

  it('stand in for every child of a long level until its page is loaded', () => {
    const many = frames(...Array.from({ length: pageSize + 5 }, (_, i) => sample(`r${i}`, 'pixel', [i])))
    const store = load(emptyStore(), { path: [], page: 0 }, many)
    const rows = buildRows(store, new Set())
    // Shared, 105 frames: 100 loaded, 5 waiting for page 1.
    expect(rows).toHaveLength(1 + pageSize + 5)
    expect(rows.at(-1)).toMatchObject({ kind: 'pending', pos: pageSize + 6, size: pageSize + 6 })
    expect(pendingParts(rows)).toEqual([{ path: [], page: 1 }])
  })
})

describe('keyTarget', () => {
  const store = load(emptyStore(), { path: [], page: 0 })
  const open = new Set(['g:0'])
  const rows = buildRows(store, open)
  const ids = rows.map((r) => r.id)

  it('moves up and down, home and end', () => {
    expect(keyTarget('ArrowDown', rows, ids[0], open)).toEqual({ focus: ids[1] })
    expect(keyTarget('ArrowUp', rows, ids[1], open)).toEqual({ focus: ids[0] })
    expect(keyTarget('End', rows, ids[0], open)).toEqual({ focus: ids.at(-1) })
    expect(keyTarget('Home', rows, ids.at(-1), open)).toEqual({ focus: ids[0] })
  })

  it('opens and enters with right, closes and leaves with left', () => {
    expect(keyTarget('ArrowRight', rows, 's:', open)).toEqual({ toggle: 's:' })
    expect(keyTarget('ArrowRight', rows, 'g:0', open)).toEqual({ focus: 'f:0:0' })
    expect(keyTarget('ArrowLeft', rows, 'f:0:0', open)).toEqual({ focus: 'g:0' })
    expect(keyTarget('ArrowLeft', rows, 'g:0', open)).toEqual({ toggle: 'g:0' })
    expect(keyTarget('Enter', rows, 'g:1', open)).toEqual({ toggle: 'g:1' })
    expect(keyTarget('a', rows, 'g:1', open)).toBeUndefined()
  })
})
