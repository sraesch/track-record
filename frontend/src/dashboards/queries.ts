import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { ApiError, api, expectOk, unwrap } from '../api/client'
import type { components } from '../api/schema'
import type { ChartKey } from '../charts/pages/chartModel'
import { chartKeys, fetchChart } from '../charts/pages/queries'

type Schemas = components['schemas']
export type Dashboard = Schemas['Dashboard']
export type DashboardSummary = Schemas['DashboardSummary']
export type DashboardRevision = Schemas['DashboardRevision']
export type CreateDashboard = Schemas['CreateDashboard']
export type UpdateDashboard = Schemas['UpdateDashboard']

// Everything about dashboards starts with `dashboardKeys.all`. Charts list
// the dashboards that place them, so a save refreshes charts too.
export const dashboardKeys = {
  all: ['dashboards'] as const,
  list: ['dashboards', 'list'] as const,
  one: (id: number) => ['dashboards', 'one', id] as const,
  revisions: (id: number) => ['dashboards', 'revisions', id] as const,
}

/** The saved dashboards, sorted by title (FR-25, FR-26). */
export function useDashboards() {
  return useQuery({
    queryKey: dashboardKeys.list,
    queryFn: async ({ signal }) =>
      unwrap(await api.GET('/ui/api/v1/dashboards', { signal })),
  })
}

export async function fetchDashboard(id: number) {
  return unwrap(
    await api.GET('/ui/api/v1/dashboards/{dashboard_id}', {
      params: { path: { dashboard_id: id } },
    }),
  )
}

/** One dashboard with its variables, placements and their problems. */
export function useDashboard(id: number | undefined) {
  return useQuery({
    queryKey: dashboardKeys.one(id ?? 0),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/ui/api/v1/dashboards/{dashboard_id}', {
          params: { path: { dashboard_id: id ?? 0 } },
          signal,
        }),
      ),
    // A path without a valid id names no dashboard.
    enabled: id !== undefined,
  })
}

/** The charts a dashboard places, each loaded once, in `keys` order. */
export function usePlacedCharts(keys: readonly ChartKey[]) {
  return useQueries({
    queries: keys.map((key) => ({
      queryKey: chartKeys.one(key),
      queryFn: () => fetchChart(key),
    })),
  })
}

/** The revisions of a dashboard, newest first (FR-26). */
export function useDashboardRevisions(id: number, enabled: boolean) {
  return useQuery({
    queryKey: dashboardKeys.revisions(id),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/ui/api/v1/dashboards/{dashboard_id}/revisions', {
          params: { path: { dashboard_id: id } },
          signal,
        }),
      ),
    enabled,
  })
}

/**
 * After a save based on an old revision (409, `dashboard_changed`), loads
 * the dashboard and its history again, so the next try is based on the
 * latest.
 */
function useRefreshOnConflict() {
  const queryClient = useQueryClient()
  return (error: Error, id: number) => {
    if (error instanceof ApiError && error.code === 'dashboard_changed') {
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.one(id) })
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.revisions(id) })
    }
  }
}

function useRefresh() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: dashboardKeys.all }),
      queryClient.invalidateQueries({ queryKey: chartKeys.all }),
    ])
}

export function useCreateDashboard() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (body: CreateDashboard) =>
      unwrap(await api.POST('/ui/api/v1/dashboards', { body })),
    onSuccess: refresh,
  })
}

/**
 * Saves a new revision of a dashboard. It names the revision it is based
 * on; the server rejects it (409, `dashboard_changed`) if that is no longer
 * the latest.
 */
export function useUpdateDashboard() {
  const refresh = useRefresh()
  const onConflict = useRefreshOnConflict()
  return useMutation({
    mutationFn: async ({ id, body }: { id: number; body: UpdateDashboard }) =>
      unwrap(
        await api.PUT('/ui/api/v1/dashboards/{dashboard_id}', {
          params: { path: { dashboard_id: id } },
          body,
        }),
      ),
    onSuccess: refresh,
    onError: (error, { id }) => onConflict(error, id),
  })
}

/** Deletes a dashboard; the charts it places stay. */
export function useDeleteDashboard() {
  const queryClient = useQueryClient()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (id: number) =>
      expectOk(
        await api.DELETE('/ui/api/v1/dashboards/{dashboard_id}', {
          params: { path: { dashboard_id: id } },
        }),
      ),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: dashboardKeys.one(id) })
      return refresh()
    },
  })
}

/**
 * Saves an old revision of a dashboard as a new one. A revision that
 * places a chart deleted since is rejected (422, `reference_not_found`).
 */
export function useRestoreDashboard() {
  const refresh = useRefresh()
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
        await api.POST('/ui/api/v1/dashboards/{dashboard_id}/restore', {
          params: { path: { dashboard_id: id } },
          body: { revision, based_on: basedOn },
        }),
      ),
    onSuccess: refresh,
    onError: (error, { id }) => onConflict(error, id),
  })
}
