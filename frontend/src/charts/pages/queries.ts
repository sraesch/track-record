import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { ApiError, api, expectOk, unwrap } from '../../api/client'
import type { components } from '../../api/schema'
import { chartRunKeys } from '../run/useChartRun'
import type { ChartKey } from './chartModel'

type Schemas = components['schemas']
export type Chart = Schemas['Chart']
export type ChartSummary = Schemas['ChartSummary']
export type ChartRevision = Schemas['ChartRevision']
export type ChartValidation = Schemas['ChartValidation']
export type CreateChart = Schemas['CreateChart']
export type UpdateChart = Schemas['UpdateChart']
export type Spec = Chart['spec']

// Everything about charts starts with `chartKeys.all`: a save refreshes
// the list, the chart and its history; the new revision runs it again
// (chartRunKeys). Dashboards show the titles of their charts, so they are
// refreshed too.
export const chartKeys = {
  all: ['charts'] as const,
  list: ['charts', 'list'] as const,
  one: (key: ChartKey) => ['charts', 'one', key] as const,
  revisions: (id: number) => ['charts', 'revisions', id] as const,
  validate: (spec: Spec) => ['charts', 'validate', spec] as const,
}

const dashboardKeys = ['dashboards'] as const

/** The built-in charts, then the saved ones sorted by title (FR-26, FR-27). */
export function useCharts() {
  return useQuery({
    queryKey: chartKeys.list,
    queryFn: async ({ signal }) =>
      unwrap(await api.GET('/ui/api/v1/charts', { signal })),
  })
}

/** One chart with its spec, whether it can run and the dashboards using it. */
export function useChart(key: ChartKey | undefined) {
  return useQuery({
    queryKey: chartKeys.one(key ?? 0),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/ui/api/v1/charts/{chart_id}', {
          params: { path: { chart_id: String(key ?? 0) } },
          signal,
        }),
      ),
    // A path without a valid key names no chart.
    enabled: key !== undefined,
  })
}

/** Loads a chart once, e.g. to duplicate it. */
export async function fetchChart(key: ChartKey) {
  return unwrap(
    await api.GET('/ui/api/v1/charts/{chart_id}', {
      params: { path: { chart_id: String(key) } },
    }),
  )
}

/** The revisions of a chart, newest first (FR-26). */
export function useChartRevisions(id: number, enabled: boolean) {
  return useQuery({
    queryKey: chartKeys.revisions(id),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/ui/api/v1/charts/{chart_id}/revisions', {
          params: { path: { chart_id: String(id) } },
          signal,
        }),
      ),
    enabled,
  })
}

/**
 * Checks a spec: well-formed (it can be saved) and valid (it can run).
 * Undefined checks nothing; the last result stays while the next loads.
 */
export function useChartValidation(spec: Spec | undefined) {
  return useQuery({
    queryKey: chartKeys.validate(spec ?? {}),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.POST('/ui/api/v1/charts/validate', {
          body: { spec: spec ?? {} },
          signal,
        }),
      ),
    enabled: spec !== undefined,
    placeholderData: keepPreviousData,
  })
}

/**
 * After a save based on an old revision (409, `chart_changed`), loads the
 * chart and its history again, so the next try is based on the latest.
 */
function useRefreshOnConflict() {
  const queryClient = useQueryClient()
  return (error: Error, id: number) => {
    if (error instanceof ApiError && error.code === 'chart_changed') {
      void queryClient.invalidateQueries({ queryKey: chartKeys.one(id) })
      void queryClient.invalidateQueries({ queryKey: chartKeys.revisions(id) })
    }
  }
}

function useRefreshCharts() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: chartKeys.all }),
      queryClient.invalidateQueries({ queryKey: dashboardKeys }),
    ])
}

/** Creates a chart; its spec must be well-formed. */
export function useCreateChart() {
  const refresh = useRefreshCharts()
  return useMutation({
    mutationFn: async (body: CreateChart) =>
      unwrap(await api.POST('/ui/api/v1/charts', { body })),
    onSuccess: refresh,
  })
}

/**
 * Saves a new revision of a chart. It names the revision it is based on;
 * the server rejects it (409, `chart_changed`) if that is no longer the
 * latest.
 */
export function useUpdateChart() {
  const refresh = useRefreshCharts()
  const onConflict = useRefreshOnConflict()
  return useMutation({
    mutationFn: async ({ id, body }: { id: number; body: UpdateChart }) =>
      unwrap(
        await api.PUT('/ui/api/v1/charts/{chart_id}', {
          params: { path: { chart_id: String(id) } },
          body,
        }),
      ),
    onSuccess: refresh,
    onError: (error, { id }) => onConflict(error, id),
  })
}

/** Deletes a chart that no dashboard places (409, `chart_in_use`). */
export function useDeleteChart() {
  const queryClient = useQueryClient()
  const refresh = useRefreshCharts()
  return useMutation({
    mutationFn: async (id: number) =>
      expectOk(
        await api.DELETE('/ui/api/v1/charts/{chart_id}', {
          params: { path: { chart_id: String(id) } },
        }),
      ),
    onSuccess: (_, id) => {
      // Gone: it is not loaded again while its page closes.
      queryClient.removeQueries({ queryKey: chartKeys.one(id) })
      queryClient.removeQueries({ queryKey: chartRunKeys.ofChart(id) })
      return refresh()
    },
  })
}

/** Saves an old revision of a chart as a new one; the history only grows. */
export function useRestoreChart() {
  const refresh = useRefreshCharts()
  const onConflict = useRefreshOnConflict()
  return useMutation({
    mutationFn: async ({
      id,
      revision,
      basedOn,
    }: {
      id: number
      revision: number
      basedOn: number
    }) =>
      unwrap(
        await api.POST('/ui/api/v1/charts/{chart_id}/restore', {
          params: { path: { chart_id: String(id) } },
          body: { revision, based_on: basedOn },
        }),
      ),
    onSuccess: refresh,
    onError: (error, { id }) => onConflict(error, id),
  })
}
