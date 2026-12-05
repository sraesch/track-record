import { CancelledError, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  type ChartProgress,
  ChartRunError,
  chartSpecRunPath,
  type Excluded,
  runChartPart,
} from '../../run/stream'
import type { Values } from '../../variables/variables'
import type { EditorSpec } from '../model/types'
import {
  addPart,
  buildRows,
  emptyStore,
  hasPart,
  initiallyOpen,
  type PartRequest,
  pageSize,
  partKey,
  type Row,
  type Store,
} from './treeModel'

/** Parts loaded at the same time; each evaluates the chart on the server. */
export const partsAtOnce = 2

type Options = {
  spec: EditorSpec
  node: string | undefined
  values: Values
  /** False while the node cannot run (problems, missing values). */
  enabled: boolean
}

type State = {
  /** The preview this state belongs to: spec, node and values. */
  key: string
  /** Counts loads of the root; answers of an earlier one are dropped. */
  generation: number
  store: Store
  open: Set<string>
  fingerprint: string | undefined
  excluded: Record<string, Excluded> | undefined
  /** Parts that failed, by `partKey`; the root's error is `root`. */
  errors: Map<string, unknown>
  progress: ChartProgress | undefined
}

const root: PartRequest = { path: [], page: 0 }

const fresh = (key: string, generation: number): State => ({
  key,
  generation,
  store: emptyStore(),
  open: new Set(),
  fingerprint: undefined,
  excluded: undefined,
  errors: new Map(),
  progress: undefined,
})

/** What the preview tree shows and how it loads more (ADR 0027). */
export type PreviewTree = {
  /** Loading the root, with its progress (NFR-7). */
  pending: boolean
  progress: ChartProgress | undefined
  /** Why the root could not be loaded. */
  error: unknown
  excluded: Record<string, Excluded> | undefined
  rows: Row[]
  open: ReadonlySet<string>
  /** Why a part could not be loaded, by `partKey`. */
  errors: ReadonlyMap<string, unknown>
  toggle: (id: string) => void
  /** Loads the parts that rows in view wait for, a few at a time. */
  load: (parts: readonly PartRequest[]) => void
  /** Tries a failed part again; the root reloads the whole preview. */
  retry: (part?: PartRequest) => void
}

/**
 * Runs the spec being edited up to `node` on all runs and loads its
 * output in parts (docs/rest/charts.md, "Parts of a node's output"): the
 * root with its first path, then the pages and points that the rows in
 * view need. A changed spec, node or value starts again; so does an
 * answer that says the output changed since the root (`preview_changed`).
 */
export function usePreviewTree({ spec, node, values, enabled }: Options): PreviewTree {
  const queryClient = useQueryClient()
  const key = JSON.stringify([spec, node, values])
  const [state, setState] = useState<State>(() => fresh(key, 0))
  const loading = useRef(new Set<string>())
  // What a request sends; read when it starts, so that a spec or values
  // equal to the last ones but new objects start nothing.
  const request = useRef({ spec, node, values })
  request.current = { spec, node, values }
  // The load of the root that has started: `key` and generation.
  const started = useRef<string>(undefined)
  // The state of this preview, also during the render that changes the key.
  const current = state.key === key ? state : fresh(key, state.generation + 1)

  const fetchPart = useCallback(
    (part: PartRequest, generation: number, fingerprint: string | undefined) => {
      const id = partKey(part)
      loading.current.add(id)
      const isRoot = id === partKey(root)
      const view = {
        path: part.path,
        offset: part.page * pageSize,
        limit: pageSize,
        ...(part.frame === undefined ? {} : { frame: part.frame }),
        ...(fingerprint ? { fingerprint } : {}),
      }
      queryClient
        .fetchQuery({
          queryKey: ['chart-preview-part', key, generation, id],
          queryFn: ({ signal }) =>
            runChartPart(
              chartSpecRunPath,
              {
                spec: request.current.spec,
                until: request.current.node,
                variables: request.current.values,
                view,
              },
              {
                signal,
                onProgress: isRoot
                  ? (progress) =>
                      setState((s) => (s.key === key && s.generation === generation ? { ...s, progress } : s))
                  : undefined,
              },
            ),
          retry: false,
          staleTime: Infinity,
          gcTime: 0,
        })
        .then((answer) => {
          setState((s) => {
            if (s.key !== key || s.generation !== generation) return s
            const store = addPart(s.store, part, answer)
            return {
              ...s,
              store,
              fingerprint: s.fingerprint ?? answer.fingerprint,
              excluded: answer.kind === 'level' && isRoot ? answer.excluded : s.excluded,
              open: isRoot ? initiallyOpen(store) : s.open,
            }
          })
        })
        .catch((error: unknown) => {
          setState((s) => {
            if (s.key !== key || s.generation !== generation) return s
            // Stopped because the preview changed or went away.
            if (error instanceof CancelledError) return s
            // The data changed since the root: load the preview again.
            if (error instanceof ChartRunError && error.code === 'preview_changed') {
              return fresh(key, s.generation + 1)
            }
            const errors = new Map(s.errors)
            errors.set(isRoot ? 'root' : id, error)
            return { ...s, errors }
          })
        })
        .finally(() => loading.current.delete(id))
    },
    [queryClient, key],
  )

  // A new preview, or a reload: drop what was loaded and load the root.
  useEffect(() => {
    if (state.key !== current.key || state.generation !== current.generation) setState(current)
    if (!enabled || node === undefined) return
    const id = `${key}#${current.generation}`
    if (started.current === id) return
    started.current = id
    loading.current = new Set()
    fetchPart(root, current.generation, undefined)
    // `current` is new on every render while the key changes; its key and
    // generation say when to start again.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [key, current.generation, enabled, node, fetchPart])

  // Stop what is loading for a preview that is left.
  useEffect(() => {
    const generation = current.generation
    return () => {
      started.current = undefined
      void queryClient.cancelQueries({ queryKey: ['chart-preview-part', key, generation] })
    }
  }, [key, current.generation, queryClient])

  const rows = useMemo(() => buildRows(current.store, current.open), [current.store, current.open])

  const load = useCallback(
    (parts: readonly PartRequest[]) => {
      if (!current.fingerprint) return
      for (const part of parts) {
        if (loading.current.size >= partsAtOnce) return
        const id = partKey(part)
        if (loading.current.has(id) || current.errors.has(id) || hasPart(current.store, part)) continue
        fetchPart(part, current.generation, current.fingerprint)
      }
    },
    [current, fetchPart],
  )

  const toggle = useCallback(
    (id: string) =>
      setState((s) => {
        if (s.key !== key) return s
        const open = new Set(s.open)
        if (!open.delete(id)) open.add(id)
        return { ...s, open }
      }),
    [key],
  )

  const retry = useCallback(
    (part?: PartRequest) =>
      setState((s) => {
        if (s.key !== key) return s
        if (!part) return fresh(key, s.generation + 1)
        const errors = new Map(s.errors)
        errors.delete(partKey(part))
        return { ...s, errors }
      }),
    [key],
  )

  const loaded = current.store.levels.size > 0
  return {
    pending: !loaded && !current.errors.has('root'),
    progress: current.progress,
    error: current.errors.get('root'),
    excluded: current.excluded,
    rows,
    open: current.open,
    errors: current.errors,
    toggle,
    load,
    retry,
  }
}
