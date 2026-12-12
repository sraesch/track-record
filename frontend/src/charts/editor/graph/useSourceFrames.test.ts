import { describe, expect, it } from 'vitest'
import { countSpec } from './useSourceFrames'

describe('countSpec', () => {
  it('keeps the source and the variables and reads it with an empty table', () => {
    const spec = {
      format: 1,
      variables: [{ name: 'm', type: 'metric', default: 'load_time' }],
      nodes: [
        { id: 'runs', type: 'source' as const, metric: { var: 'm' }, position: { x: 1, y: 2 } },
        { id: 'chart', type: 'table' as const, input: 'runs' },
      ],
    }
    expect(countSpec(spec as never, spec.nodes[0]!)).toEqual({
      format: 1,
      variables: spec.variables,
      nodes: [
        { id: 'runs', type: 'source', metric: { var: 'm' } },
        { id: 'runs_count', type: 'table', input: 'runs', columns: [] },
      ],
    })
  })
})
