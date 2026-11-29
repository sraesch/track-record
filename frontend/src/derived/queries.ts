import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  api,
  type EvaluateRequest,
  expectOk,
  type EvaluateResponse,
  type SaveDerivedMetric,
  unwrap,
  type ValidateExpression,
} from '../api/client'
import { chartKeys } from '../charts/pages/queries'
import { chartRunKeys } from '../charts/run/useChartRun'
import { dashboardKeys } from '../dashboards/queries'
import { sortDerived } from './derivedModel'

// Everything about derived metrics starts with `derivedKeys.all`, so saving
// one refreshes the list, validations and evaluations at once: other
// expressions may use the saved metric.
export const derivedKeys = {
  all: ['derived-metrics'] as const,
  list: ['derived-metrics', 'list'] as const,
  validate: (request: ValidateExpression) =>
    ['derived-metrics', 'validate', request] as const,
  evaluate: (request: EvaluateRequest) =>
    ['derived-metrics', 'evaluate', request] as const,
}

/**
 * After a derived metric was saved, renamed or deleted: the derived
 * metrics, and the charts and dashboards that may use it. A rename saves a
 * new revision of each of them; a save changes whether they are valid and
 * what their runs return.
 */
function useRefreshDerived() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all(
      [derivedKeys.all, chartKeys.all, dashboardKeys.all, chartRunKeys.all].map(
        (queryKey) => queryClient.invalidateQueries({ queryKey }),
      ),
    )
}

/** All derived metrics, sorted by name (FR-17). */
export function useDerivedMetrics() {
  return useQuery({
    queryKey: derivedKeys.list,
    queryFn: async ({ signal }) =>
      unwrap(await api.GET('/ui/api/v1/derived-metrics', { signal })),
    select: sortDerived,
  })
}

/**
 * Checks an expression (FR-17a): syntax, references, units and, with a
 * name, cycles. Undefined checks nothing. The previous result stays while
 * the next one loads, so the page does not flicker while typing.
 */
export function useValidation(request: ValidateExpression | undefined) {
  return useQuery({
    queryKey: derivedKeys.validate(request ?? { expression: '' }),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.POST('/ui/api/v1/derived-metrics/validate', {
          body: request ?? { expression: '' },
          signal,
        }),
      ),
    enabled: request !== undefined,
    placeholderData: keepPreviousData,
  })
}

const evaluate = async (request: EvaluateRequest, signal: AbortSignal) =>
  unwrap(
    await api.POST('/ui/api/v1/derived-metrics/evaluate', {
      body: request,
      signal,
    }),
  )

/** Evaluates an expression or a saved metric on the samples of a case execution. */
export function useEvaluation(request: EvaluateRequest | undefined) {
  return useQuery({
    queryKey: derivedKeys.evaluate(
      request ?? { case_execution_id: '', expression: '' },
    ),
    queryFn: ({ signal }) => evaluate(request!, signal),
    enabled: request !== undefined,
    placeholderData: keepPreviousData,
  })
}

/** One evaluation of several requests, e.g. every saved metric on one case. */
export type EvaluationResult = {
  data: EvaluateResponse | undefined
  error: Error | null
  isPending: boolean
}

/**
 * Evaluates several requests at once. `live` refetches them regularly,
 * while the run is still uploading samples.
 */
export function useEvaluations(
  requests: readonly EvaluateRequest[],
  refetchInterval: number | false,
): EvaluationResult[] {
  return useQueries({
    queries: requests.map((request) => ({
      queryKey: derivedKeys.evaluate(request),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        evaluate(request, signal),
      refetchInterval,
    })),
    combine: (results) =>
      results.map((result) => ({
        data: result.data,
        error: result.error,
        isPending: result.isPending,
      })),
  })
}

/**
 * Saves a derived metric (FR-17): creates it, or changes its definition.
 * There are no versions, so a change applies to every analysis and to the
 * derived metrics built on it.
 */
export function useSaveDerivedMetric() {
  const refresh = useRefreshDerived()
  return useMutation({
    mutationFn: async ({
      name,
      body,
    }: {
      name: string
      body: SaveDerivedMetric
    }) =>
      unwrap(
        await api.PUT('/ui/api/v1/derived-metrics/{name}', {
          params: { path: { name } },
          body,
        }),
      ),
    onSuccess: refresh,
  })
}

/**
 * Renames a derived metric. The server changes the expressions of the
 * derived metrics that use it to the new name.
 */
export function useRenameDerivedMetric() {
  const refresh = useRefreshDerived()
  return useMutation({
    mutationFn: async ({ name, newName }: { name: string; newName: string }) =>
      unwrap(
        await api.POST('/ui/api/v1/derived-metrics/{name}/rename', {
          params: { path: { name } },
          body: { name: newName },
        }),
      ),
    onSuccess: refresh,
  })
}

/** Deletes a derived metric that no other derived metric uses. */
export function useDeleteDerivedMetric() {
  const refresh = useRefreshDerived()
  return useMutation({
    mutationFn: async (name: string) =>
      expectOk(
        await api.DELETE('/ui/api/v1/derived-metrics/{name}', {
          params: { path: { name } },
        }),
      ),
    onSuccess: refresh,
  })
}
