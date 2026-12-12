import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../../api/client'
import type { components } from '../../api/schema'
import { Alert, Button, ProgressBar, Stack, VisuallyHidden } from '../../ui'
import { ChartView } from '../render/ChartView'
import {
  computedColumns,
  resolveVisualization,
  visualizationOf,
} from '../render/spec'
import { missingValues, type Values, variablesOf } from '../variables/variables'
import { ChartRunError, type ChartProgress } from './stream'
import { useChartRun } from './useChartRun'
import './run.css'
import { keyOf } from '../pages/chartModel'

// Read out when it changes, without interrupting.
const politeRole = 'status'

type Chart = components['schemas']['Chart']
type ChartProblem = components['schemas']['ChartProblem']

type Props = {
  chart: Chart
  /** Values of its variables; the others take their default. */
  values: Values
  /** Values in the URL that do not fit; the chart does not run with them. */
  invalid?: readonly string[]
  /** Height of the chart, e.g. to fill a cell of a dashboard. */
  height?: number
  /**
   * Set when a dashboard places the chart: the chart variables that take a
   * dashboard variable without a value yet, with its name. Values missing
   * for others come from the settings of the dashboard. Without it, missing
   * values come from the form above the chart.
   */
  dashboard?: {
    unset: Readonly<Record<string, string>>
    /** Chart variables taken from a dashboard variable that does not exist. */
    absent: Readonly<Record<string, string>>
  }
}

/**
 * Runs a saved chart and draws its result (ADR 0022), with the progress
 * of the run (NFR-7). A chart that cannot run says why: problems of its
 * spec (e.g. after a metric changed), values it lacks, or the error of
 * the run.
 */
export function ChartRunView({
  chart,
  values,
  invalid = [],
  height,
  dashboard,
}: Props) {
  const { t } = useTranslation()
  const variables = useMemo(() => variablesOf(chart.spec), [chart.spec])
  const missing = useMemo(
    () => missingValues(variables, values),
    [variables, values],
  )
  const viz = useMemo(() => {
    const node = visualizationOf(chart.spec)
    if (!node) return undefined
    try {
      return {
        ...resolveVisualization(node, values, variables),
        computed: computedColumns(chart.spec),
      }
    } catch {
      return undefined
    }
  }, [chart.spec, values, variables])
  // A result that cannot be drawn is not worth running for.
  const canRun =
    chart.valid &&
    missing.length === 0 &&
    invalid.length === 0 &&
    viz !== undefined
  const { run, progress } = useChartRun({
    id: keyOf(chart),
    revision: chart.revision ?? 0,
    values,
    enabled: canRun,
  })

  // Mounted all the time, so that screen readers announce the change.
  const running = canRun && run.isFetching
  return (
    <>
      <VisuallyHidden>
        <span aria-live="polite">{running ? t('chartRun.running') : ''}</span>
      </VisuallyHidden>
      {content()}
    </>
  )

  function content() {
  if (!chart.valid) return <Problems problems={chart.problems} />
  if (invalid.length > 0) {
    return (
      <Alert tone="warning" title={t('chartRun.cannotRun')}>
        {t('chartRun.invalidValues', { names: invalid.join(', ') })}
      </Alert>
    )
  }
  if (missing.length > 0) {
    // Values to enter in the form above: of the chart, or of the dashboard
    // variables that feed it.
    const enter = dashboard
      ? [...new Set(missing.flatMap((name) => dashboard.unset[name] ?? []))]
      : missing
    const gone = dashboard
      ? [...new Set(missing.flatMap((name) => dashboard.absent[name] ?? []))]
      : []
    const unfed = dashboard
      ? missing.filter(
          (name) =>
            dashboard.unset[name] === undefined &&
            dashboard.absent[name] === undefined,
        )
      : []
    return (
      <Alert tone="info" role={politeRole} title={t('chartRun.needsValues')}>
        {enter.length > 0 && (
          <p className="ui-text">
            {t('chartRun.missingValues', {
              count: enter.length,
              names: enter.join(', '),
            })}
          </p>
        )}
        {gone.length > 0 && (
          <p className="ui-text">
            {t('chartRun.missingDashboardVariable', {
              count: gone.length,
              names: gone.join(', '),
            })}
          </p>
        )}
        {unfed.length > 0 && (
          <p className="ui-text">
            {t('chartRun.missingFromDashboard', {
              count: unfed.length,
              names: unfed.join(', '),
            })}
          </p>
        )}
      </Alert>
    )
  }
  if (!viz) {
    return (
      <Alert tone="warning" title={t('chartRun.cannotRun')}>
        {t('chartRun.noVisualization')}
      </Alert>
    )
  }
  if (run.isError) {
    return <RunFailed error={run.error} onRetry={() => run.refetch()} />
  }
  if (!run.data) return <Running progress={progress} />
  return (
    <Stack gap={2}>
      {run.isFetching && <Running progress={progress} />}
      <ChartView
        viz={viz}
        tree={run.data.tree}
        height={height}
        annotations={run.data.annotations}
        attachments={run.data.attachments}
      />
      <ExcludedNote excluded={run.data.excluded} />
    </Stack>
  )
  }
}

/** The progress of a run: samples read of all its sources selected. */
export function Running({ progress }: { progress: ChartProgress | undefined }) {
  const { t } = useTranslation()
  const known = progress !== undefined && progress.total > 0
  return (
    <div className="tr-chart-run-progress">
      <ProgressBar
        label={t('chartRun.running')}
        value={known ? progress.done / progress.total : undefined}
      />
      <p className="ui-text ui-secondary">
        {known
          ? t('chartRun.progress', {
              done: progress.done,
              total: progress.total,
            })
          : t('chartRun.running')}
      </p>
    </div>
  )
}

/** Why a chart cannot run: the problems of its spec, per node and setting. */
export function Problems({ problems }: { problems: readonly ChartProblem[] }) {
  const { t } = useTranslation()
  return (
    <Alert tone="warning" title={t('chartRun.cannotRun')}>
      <p className="ui-text">{t('chartRun.problemsIntro')}</p>
      <ProblemList problems={problems} />
    </Alert>
  )
}

/** Problems of a spec, each with the node and setting it is about. */
export function ProblemList({
  problems,
}: {
  problems: readonly ChartProblem[]
}) {
  return (
    <ul className="tr-chart-run-problems">
      {problems.map((problem, i) => (
        <li key={i}>
          {problem.node || problem.setting ? (
            <code className="ui-code">
              {[problem.node, problem.setting].filter(Boolean).join(' · ')}
            </code>
          ) : null}{' '}
          {problem.message}
        </li>
      ))}
    </ul>
  )
}

export function RunFailed({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const { t } = useTranslation()
  const where =
    error instanceof ChartRunError && error.node
      ? t('chartRun.atNode', { node: error.node })
      : undefined
  // A 422 is a chart that cannot run with these values; running it again
  // does not help, other errors may pass.
  const final = error instanceof ApiError && error.status === 422
  return (
    <Alert
      tone="error"
      title={final ? t('chartRun.cannotRun') : t('chartRun.failed')}
      action={
        final ? undefined : (
          <Button variant="ghost" size="sm" onClick={onRetry}>
            {t('common.retry')}
          </Button>
        )
      }
    >
      {where && <p className="ui-text">{where}</p>}
      <p className="ui-text">{error.message}</p>
    </Alert>
  )
}

type ExcludedMap = Record<string, components['schemas']['Excluded']>

/** Samples a source left out because its metric did not apply to them. */
export function ExcludedNote({ excluded }: { excluded: ExcludedMap }) {
  const { t } = useTranslation()
  const notes = Object.entries(excluded).filter(
    ([, e]) => e.missing > 0 || e.errors > 0,
  )
  if (notes.length === 0) return null
  return (
    <ul className="tr-chart-run-excluded ui-secondary">
      {notes.map(([source, e]) => (
        <li key={source}>
          {t('chartRun.excluded', {
            source,
            missing: e.missing,
            errors: e.errors,
          })}
          {e.first_error ? ` ${t('chartRun.firstError', { error: e.first_error })}` : ''}
        </li>
      ))}
    </ul>
  )
}
