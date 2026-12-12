import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, Spinner, Stack } from '../../../ui'
import { ChartView } from '../../render/ChartView'
import {
  computedColumns,
  resolveVisualization,
  type VisualizationNode,
} from '../../render/spec'
import { ExcludedNote, ProblemList, RunFailed, Running } from '../../run/ChartRunView'
import { varErrorText } from '../../variables/errors'
import { VariableInput } from '../../variables/VariableInput'
import {
  type Draft,
  emptyDraft,
  isEmptyDraft,
  missingValues,
  parseDraft,
  type Values,
  type VarError,
  type Variable,
} from '../../variables/variables'
import { isVisualization } from '../model/catalogue'
import { findNode } from '../model/graph'
import { blocksPreview, type ProblemIndex } from '../model/problems'
import type { EditorSpec } from '../model/types'
import { TreePreview } from './TreePreview'
import { usePreviewTree } from './usePreviewTree'
import { usePreviewRun } from './usePreviewRun'

/** Where the editor stands with the spec it shows. */
export type Checked =
  /** Validation of the current spec is under way. */
  | { state: 'checking' }
  /** Validation could not be done. */
  | { state: 'failed' }
  /**
   * Validation is done. `previewable`: nodes can be previewed, the spec is
   * well-formed or only lacks its visualization.
   */
  | { state: 'done'; wellFormed: boolean; previewable: boolean; index: ProblemIndex }

type Props = {
  /** The spec that was validated last; the preview runs it. */
  spec: EditorSpec
  node: string | undefined
  checked: Checked
  /** Height of a drawn chart in pixels. */
  height?: number
}

const previewHeight = 320

/**
 * What the selected node produces on all runs (FR-23,
 * docs/rest/chart-spec.md, "Evaluation"). A visualization is drawn as the
 * chart page draws it; any other node as a tree of its groups and frames
 * that loads its parts on demand (ADR 0027).
 */
export function Preview({ spec, node, checked, height = previewHeight }: Props) {
  const { t } = useTranslation()
  const variables = useMemo(() => spec.variables ?? [], [spec.variables])
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  // Values for the variables the preview needs and that have no default.
  const { values, errors } = useMemo(() => previewValues(variables, drafts), [variables, drafts])
  const missing = missingValues(variables, values)
  const target = node === undefined ? undefined : findNode(spec, node)
  const ready =
    target !== undefined &&
    checked.state === 'done' &&
    checked.previewable &&
    !blocksPreview(spec, checked.index, target.id) &&
    missing.length === 0
  const drawn = target !== undefined && isVisualization(target.type)
  // A visualization comes whole, as the chart page draws it; any other
  // node as a tree that loads its parts on demand (ADR 0027).
  const { run, progress } = usePreviewRun({ spec, node: target?.id, values, enabled: ready && drawn })
  const tree = usePreviewTree({ spec, node: target?.id, values, enabled: ready && !drawn })

  const needed = variables.filter((v) => v.default === undefined && !v.optional)

  let body
  if (node === undefined) {
    body = <p className="ui-text ui-secondary">{t('chartEditor.preview.select')}</p>
  } else if (!target || checked.state === 'checking') {
    body = (
      <p className="ui-text ui-secondary ui-inline-row">
        <Spinner size={14} /> {t('chartPages.spec.checking')}
      </p>
    )
  } else if (checked.state === 'failed') {
    body = <Alert tone="warning">{t('chartEditor.preview.checkFailed')}</Alert>
  } else if (!checked.previewable) {
    body = (
      <Alert tone="info" title={t('chartEditor.preview.notWellFormed')}>
        <ProblemList problems={[...checked.index.spec, ...[...checked.index.byNode.values()].flat()]} />
      </Alert>
    )
  } else if (blocksPreview(spec, checked.index, target.id)) {
    body = <Alert tone="info">{t('chartEditor.preview.blocked', { node: target.id })}</Alert>
  } else if (missing.length > 0) {
    body = <p className="ui-text ui-secondary">{t('chartEditor.preview.needsValues')}</p>
  } else if (!drawn) {
    body = <TreePreview key={target.id} tree={tree} />
  } else if (run.isPending) {
    body = <Running progress={progress} />
  } else if (run.isError) {
    body = <RunFailed error={run.error} onRetry={() => run.refetch()} />
  } else {
    const result = run.data
    const viz = safeVisualization(target as unknown as VisualizationNode, values, variables, spec)
    body = (
      <Stack gap={2}>
        {viz && (
          <ChartView
            viz={viz}
            tree={result.tree}
            height={height}
            annotations={result.annotations}
            attachments={result.attachments}
          />
        )}
        <ExcludedNote excluded={result.excluded} />
        {run.isFetching && (
          <p className="ui-text ui-secondary ui-inline-row">
            <Spinner size={14} /> {t('chartRun.running')}
          </p>
        )}
      </Stack>
    )
  }

  return (
    <Stack gap={3}>
      {needed.length > 0 && (
        <fieldset className="tr-editor-list">
          <legend className="g-label">{t('chartEditor.preview.values')}</legend>
          {needed.map((variable) => (
            <VariableInput
              key={`${variable.name}:${variable.type}:${variable.list === true}`}
              variable={variable}
              draft={drafts[variable.name] ?? emptyDraft(variable)}
              onChange={(draft) => setDrafts({ ...drafts, [variable.name]: draft })}
              error={errors[variable.name] && varErrorText(t, errors[variable.name] as VarError)}
              required
            />
          ))}
        </fieldset>
      )}
      <div aria-live="polite">{body}</div>
    </Stack>
  )
}

function previewValues(
  variables: readonly Variable[],
  drafts: Readonly<Record<string, Draft>>,
): { values: Values; errors: Record<string, VarError> } {
  const values: Values = {}
  const errors: Record<string, VarError> = {}
  for (const variable of variables) {
    if (variable.default !== undefined || variable.optional) continue
    // The input shows the empty draft until it is changed (an unchecked
    // box is `false`).
    const draft = drafts[variable.name] ?? emptyDraft(variable)
    if (isEmptyDraft(variable, draft)) continue
    const parsed = parseDraft(variable, draft)
    if ('value' in parsed) values[variable.name] = parsed.value
    else errors[variable.name] = parsed.error
  }
  return { values, errors }
}

/** The visualization with its variables bound, or undefined if one has no value. */
function safeVisualization(
  node: VisualizationNode,
  values: Values,
  variables: readonly Variable[],
  spec: EditorSpec,
) {
  try {
    return { ...resolveVisualization(node, values, variables), computed: computedColumns(spec) }
  } catch {
    return undefined
  }
}
