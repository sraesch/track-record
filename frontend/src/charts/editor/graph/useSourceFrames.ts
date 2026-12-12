import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { chartSpecRunPath, sourceFrames } from '../../run/stream'
import type { EditorSpec, SpecNode } from '../model/types'

/** How long a source stays unchanged before its frames are counted again. */
export const countDelay = 400

/** `value`, once it has stayed the same for `delay` ms. */
function useSettled<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return settled
}

type Options = {
  spec: EditorSpec
  node: SpecNode
  /** False while the source has problems or no metric. */
  enabled: boolean
}

/**
 * The chart that counts the frames of `node`: the source alone, with the
 * chart's variables, and a table to read it (a chart needs a
 * visualization). The rest of the graph is left out, so an unfinished
 * node elsewhere cannot keep the server from running it.
 */
export function countSpec(spec: EditorSpec, node: SpecNode): EditorSpec {
  const { position: _position, ...source } = node
  return {
    format: spec.format,
    ...(spec.variables ? { variables: spec.variables } : {}),
    nodes: [source, { id: `${node.id}_count`, type: 'table', input: node.id, columns: [] }],
  }
}

/**
 * The frames a source provides: the samples its run filter selects that
 * have every input of its metric (FR-22, docs/rest/chart-spec.md,
 * "source"), counted by the server without reading any series. Only the source and the chart's variables
 * decide it, so moving other nodes does not count again.
 */
export function useSourceFrames({ spec, node, enabled }: Options) {
  // The key is the request itself, so a count always matches what it asked.
  const key = JSON.stringify(countSpec(spec, node))
  const settled = useSettled(key, countDelay)
  return useQuery({
    queryKey: ['chart-source-frames', node.id, settled],
    queryFn: ({ signal }) =>
      sourceFrames(
        chartSpecRunPath,
        { spec: JSON.parse(settled) as EditorSpec, until: node.id },
        node.id,
        signal,
      ),
    enabled: enabled && settled === key,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  })
}
