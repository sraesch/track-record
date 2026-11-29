import { describe, expect, it } from 'vitest'
import type { Variable } from '../charts/variables/variables'
import {
  clampLayout,
  compactLayouts,
  type Layout,
  moveTo,
  moveToRow,
  type DashboardVariable,
  nextFreeSlot,
  type Placement,
  placementValues,
  readingOrder,
} from './placement'

const layout = { x: 0, y: 0, w: 6, h: 4 }
const chartVars: Variable[] = [
  { name: 'branch', type: 'text' },
  { name: 'metric', type: 'metric', default: 'load_time' },
  { name: 'device', type: 'text' },
  { name: 'n', type: 'number' },
]
const dashboardVars: DashboardVariable[] = [
  { name: 'branch', type: 'text', default: 'main' },
  { name: 'dev', type: 'text' },
]

describe('placementValues', () => {
  it('takes literals, named dashboard variables and those of the same name', () => {
    const placement: Placement = {
      chart: { id: 1 },
      layout,
      variables: { device: { var: 'dev' }, n: 3 },
    }
    expect(
      placementValues(placement, chartVars, dashboardVars, { dev: 'phone' }),
    ).toEqual({
      // branch: the dashboard default; metric: left to the chart's default
      values: { branch: 'main', device: 'phone', n: 3 },
      invalid: [],
      unset: {},
      absent: {},
    })
  })

  it('prefers the value in the URL and leaves out a dashboard variable without one', () => {
    const placement: Placement = {
      chart: { id: 1 },
      layout,
      variables: { device: { var: 'dev' } },
    }
    expect(
      placementValues(placement, chartVars, dashboardVars, { branch: 'dev' }),
    ).toEqual({
      values: { branch: 'dev' },
      invalid: [],
      unset: { device: 'dev' },
      absent: {},
    })
  })

  it('does not count a variable the dashboard lacks as one without a value', () => {
    const placement: Placement = {
      chart: { id: 1 },
      layout,
      variables: { device: { var: 'gone' } },
    }
    const out = placementValues(placement, chartVars, [], {})
    expect(out.unset).toEqual({})
    expect(out.absent).toEqual({ device: 'gone' })
  })

  it('marks chart variables whose dashboard value does not fit', () => {
    const placement: Placement = { chart: { id: 1 }, layout }
    expect(
      placementValues(placement, chartVars, dashboardVars, {}, ['branch']),
    ).toEqual({ values: {}, invalid: ['branch'], unset: {}, absent: {} })
  })
})

describe('layout', () => {
  it('finds the first free place, row by row', () => {
    expect(nextFreeSlot([])).toEqual({ x: 0, y: 0, w: 6, h: 5 })
    expect(nextFreeSlot([{ x: 0, y: 0, w: 6, h: 4 }])).toEqual({ x: 6, y: 0, w: 6, h: 5 })
    expect(
      nextFreeSlot([
        { x: 0, y: 0, w: 6, h: 4 },
        { x: 6, y: 0, w: 6, h: 2 },
      ]),
    ).toEqual({ x: 6, y: 2, w: 6, h: 5 })
    expect(nextFreeSlot([{ x: 0, y: 0, w: 12, h: 3 }], 6, 4)).toEqual({ x: 0, y: 3, w: 6, h: 4 })
  })

  it('keeps a layout on the grid', () => {
    expect(clampLayout({ x: 10, y: -1, w: 20, h: 0 })).toEqual({ x: 0, y: 0, w: 12, h: 1 })
    expect(clampLayout({ x: 9, y: 2.4, w: 6, h: Number.NaN })).toEqual({ x: 6, y: 2, w: 6, h: 1 })
    expect(clampLayout({ x: 0, y: 0, w: 6, h: 1e9 }).h).toBe(100)
  })

  it('orders placements by row, then column', () => {
    const items = [
      { id: 'c', layout: { x: 0, y: 4, w: 6, h: 4 } },
      { id: 'b', layout: { x: 6, y: 0, w: 6, h: 4 } },
      { id: 'a', layout: { x: 0, y: 0, w: 6, h: 4 } },
    ]
    expect(readingOrder(items).map((i) => i.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('compactLayouts', () => {
  const at = (id: string, x: number, y: number, w = 6, h = 4) => ({
    id,
    layout: { x, y, w, h },
  })
  const layouts = (items: { id: string; layout: object }[]) =>
    Object.fromEntries(items.map((i) => [i.id, i.layout]))

  it('moves charts up into free rows and below the ones they overlap', () => {
    expect(
      layouts(compactLayouts([at('a', 0, 3), at('b', 6, 10), at('c', 0, 2)])),
    ).toEqual({
      c: { x: 0, y: 0, w: 6, h: 4 },
      a: { x: 0, y: 4, w: 6, h: 4 },
      b: { x: 6, y: 0, w: 6, h: 4 },
    })
  })

  it('keeps the items of a compact layout as they are', () => {
    const items = [at('a', 0, 0), at('b', 6, 0)]
    const out = compactLayouts(items)
    expect(out[0]).toBe(items[0])
    expect(out[1]).toBe(items[1])
  })
})

describe('moveTo', () => {
  const a = { id: 'a', layout: { x: 0, y: 0, w: 6, h: 5 } }
  const b = { id: 'b', layout: { x: 0, y: 5, w: 6, h: 5 } }
  const order = (items: (typeof a)[]) =>
    readingOrder(compactLayouts(items)).map((i) => `${i.id}${i.layout.y}`)

  it('puts a chart above the one it moves onto, as dragging does', () => {
    expect(order(moveTo([a, b], b, { ...b.layout, y: 0 }))).toEqual(['b0', 'a5'])
    expect(order(moveTo([a, b], b, { ...b.layout, y: 2 }))).toEqual(['b0', 'a5'])
  })

  it('puts a chart below the one it moves down onto, as dragging does', () => {
    for (const y of [5, 6, 9, 10]) {
      expect(order(moveTo([a, b], a, { ...a.layout, y }))).toEqual(['b0', 'a5'])
    }
  })

  it('pushes the chart moved onto down when there is no room above', () => {
    const c = { id: 'c', layout: { x: 0, y: 10, w: 6, h: 5 } }
    // a moves onto c; b fills the room above c, so c goes below a.
    expect(order(moveTo([a, b, c], a, { ...a.layout, y: 12 }))).toEqual([
      'b0',
      'a5',
      'c10',
    ])
  })

  it('leaves charts out of the way where they are', () => {
    const c = { id: 'c', layout: { x: 6, y: 0, w: 6, h: 5 } }
    const moved = moveTo([a, c], a, { ...a.layout, y: 1 })
    expect(moved[1]).toBe(c)
  })
})

describe('moveToRow', () => {
  const stack = (...heights: number[]) => {
    let y = 0
    return heights.map((h, i) => {
      const item = { id: 'abc'[i]!, layout: { x: 0, y, w: 6, h } }
      y += h
      return item
    })
  }
  const order = (items: { id: string; layout: Layout }[]) =>
    readingOrder(compactLayouts(items)).map((i) => `${i.id}${i.layout.y}`)

  it('moves a chart down past several, as dragging does', () => {
    const [a, b, c] = stack(5, 5, 5)
    const items = [a!, b!, c!]
    expect(order(moveToRow(items, a!, { ...a!.layout, y: 10 }))).toEqual(['b0', 'c5', 'a10'])
    expect(order(moveToRow(items, a!, { ...a!.layout, y: 5 }))).toEqual(['b0', 'a5', 'c10'])
  })

  it('moves a short chart below a taller one at its row', () => {
    const [a, b] = stack(3, 5)
    expect(order(moveToRow([a!, b!], a!, { ...a!.layout, y: 3 }))).toEqual(['b0', 'a5'])
  })

  it('moves up at once', () => {
    const [a, b, c] = stack(5, 5, 5)
    expect(order(moveToRow([a!, b!, c!], c!, { ...c!.layout, y: 0 }))).toEqual([
      'c0',
      'a5',
      'b10',
    ])
  })

  it('sends a chart to the bottom for any row past it, at once', () => {
    const [a, b, c] = stack(5, 5, 5)
    const started = performance.now()
    expect(order(moveToRow([a!, b!, c!], a!, { ...a!.layout, y: 1e15 }))).toEqual([
      'b0',
      'c5',
      'a10',
    ])
    expect(performance.now() - started).toBeLessThan(1000)
  })

  it('sends a chart below full-width charts with any row past them', () => {
    const a = { id: 'a', layout: { x: 0, y: 0, w: 6, h: 5 } }
    const b = { id: 'b', layout: { x: 6, y: 0, w: 6, h: 5 } }
    const c = { id: 'c', layout: { x: 0, y: 5, w: 12, h: 8 } }
    const d = { id: 'd', layout: { x: 0, y: 13, w: 12, h: 5 } }
    const items = [a, b, c, d]
    for (const y of [18, 99, 1e9]) {
      expect(order(moveToRow(items, a, { ...a.layout, y }))).toEqual(['b0', 'c5', 'd13', 'a18'])
    }
    expect(order(moveToRow(items, a, { ...a.layout, y: 13 }))).toEqual([
      'b0',
      'c5',
      'a13',
      'd18',
    ])
  })

  it('passes a full-width chart below charts side by side', () => {
    const a = { id: 'a', layout: { x: 0, y: 0, w: 6, h: 5 } }
    const b = { id: 'b', layout: { x: 6, y: 0, w: 6, h: 5 } }
    const c = { id: 'c', layout: { x: 0, y: 5, w: 12, h: 5 } }
    expect(order(moveToRow([a, b, c], a, { ...a.layout, y: 5 }))).toEqual([
      'b0',
      'c5',
      'a10',
    ])
  })

  it('stops at the bottom when there is nothing to pass', () => {
    const [a] = stack(5)
    expect(order(moveToRow([a!], a!, { ...a!.layout, y: 7 }))).toEqual(['a0'])
  })
})
