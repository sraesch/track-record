import { TextField } from '@graphite/react'
import { ArrowLeft, Braces, Save, Settings2 } from 'lucide-react'
import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useBlocker, useNavigate } from 'react-router'
import { ApiError } from '../../api/client'
import { useMetrics } from '../../metrics/queries'
import { useDerivedMetrics } from '../../derived/queries'
import { ConfirmDialog } from '../../pages/ConfirmDialog'
import { CopyButton } from '../../pages/CopyButton'
import { PageHeader } from '../../pages/PageHeader'
import { Section } from '../../pages/Section'
import { useDebouncedValue } from '../../pages/useDebouncedValue'
import { Alert, AnchorButton, Button, LinkButton, Spinner, Stack, TextArea } from '../../ui'
import { ProblemList } from '../run/ChartRunView'
import type { Saved } from '../pages/chartModel'
import { chartHref } from '../pages/paths'
import { type Chart, useChartValidation, useCreateChart, useUpdateChart } from '../pages/queries'
import { editorReducer, initialState, nodesHeading, saved } from './editorState'
import { NodeForm } from './forms/NodeForm'
import { VariablesPanel } from './forms/VariablesPanel'
import { GraphView } from './graph/GraphView'
import {
  addNode,
  connect,
  findNode,
  moveNode,
  removeNode,
  renameVariable,
  setVariables,
  withoutPositions,
} from './model/graph'
import { indexProblems, noProblems } from './model/problems'
import type { EditorSpec, NodeType } from './model/types'
import { NodeList } from './NodeList'
import { type Checked, Preview } from './preview/Preview'
import { SpecJsonDialog } from './SpecJsonDialog'
import './editor.css'

/** Pause in editing after which the spec is checked. */
const validationDelay = 400

type Props = {
  /** The chart being changed; a new one has none. */
  base?: Saved<Chart>
  initial: { title: string; description: string; spec: EditorSpec }
  /** Where Cancel goes. */
  back: string
}

/**
 * The editor of a chart (FR-23, ADR 0024): the graph on a canvas and as a
 * list, the form of the selected node, the chart's title, description and
 * variables, and the preview of the selected node. The server validates
 * the graph while it is edited; problems are shown at their node and
 * setting. Saving sends the revision the edit is based on (FR-26).
 */
export function ChartEditor({ base, initial, back }: Props) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [state, dispatch] = useReducer(editorReducer, initial, (i) =>
    initialState(i.title, i.description, i.spec),
  )
  // `initial` is frozen by the page, so the baseline of "changed" stays.
  const start = useMemo(() => saved(initialState(initial.title, initial.description, initial.spec)), [initial])
  const dirty = saved(state) !== start
  const [jsonOpen, setJsonOpen] = useState<number>()

  // Validation of the spec while it is edited. Positions do not change
  // what a chart computes: moving a node neither validates nor previews
  // again.
  const logicalKey = JSON.stringify(withoutPositions(state.spec))
  const logical = useMemo(() => JSON.parse(logicalKey) as EditorSpec, [logicalKey])
  const debounced = useDebouncedValue(logical, validationDelay)
  const validation = useChartValidation(debounced)
  const result = validation.data
  // The result is for the spec as it is now (a refetch of the same spec, e.g.
  // when the window gets the focus, keeps it).
  const current = debounced === logical && !validation.isPlaceholderData
  // Problems of the last check are shown while the next one runs, so they
  // do not flicker with every key.
  const index = useMemo(
    () => (result ? indexProblems(state.spec, result.problems) : noProblems),
    [result, state.spec],
  )
  const problemCounts = useMemo(
    () => Object.fromEntries([...index.byNode].map(([id, list]) => [id, list.length])),
    [index],
  )
  const checked: Checked =
    validation.isError && current
      ? { state: 'failed' }
      : current && result
        ? { state: 'done', wellFormed: result.well_formed, index }
        : { state: 'checking' }

  const metrics = useMetrics()
  const derived = useDerivedMetrics()
  const names = useMemo(
    () => ({
      metrics: metrics.data?.map((m) => m.name) ?? [],
      derived: derived.data?.map((m) => m.name) ?? [],
    }),
    [metrics.data, derived.data],
  )

  // Leaving with changes asks first; saving leaves on purpose.
  const leaving = useRef(false)
  useEffect(() => {
    if (!dirty) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [dirty])
  const blocker = useBlocker(() => dirty && !leaving.current)

  const create = useCreateChart()
  const update = useUpdateChart()
  const pending = create.isPending || update.isPending
  const conflict = update.error instanceof ApiError && update.error.code === 'chart_changed'
  const titleMissing = state.title.trim() === ''
  const notWellFormed = current && result?.well_formed === false
  const canSave = !titleMissing && !notWellFormed && !pending

  const leave = (chart: Chart) => {
    leaving.current = true
    navigate(chartHref(chart.id ?? 0))
  }
  const body = () => ({
    title: state.title.trim(),
    description: state.description.trim(),
    spec: state.spec,
  })
  const save = async () => {
    if (!canSave) return
    create.reset()
    try {
      if (base) {
        // A chart saved unchanged would only get a copy of its revision.
        if (!dirty) {
          leaving.current = true
          navigate(chartHref(base.id))
          return
        }
        leave(await update.mutateAsync({ id: base.id, body: { ...body(), based_on: base.revision } }))
      } else {
        leave(await create.mutateAsync(body()))
      }
    } catch {
      // Shown from the state of the mutation.
    }
  }
  /** After a conflict: the work is kept as a chart of its own. */
  const saveAsNew = async () => {
    if (titleMissing || notWellFormed || pending) return
    try {
      leave(
        await create.mutateAsync({
          ...body(),
          title: t('chartPages.copyOf', { title: state.title.trim() }),
        }),
      )
    } catch {
      // Shown from the state of the mutation.
    }
  }

  const change = (spec: EditorSpec, selected?: string | null) =>
    dispatch({ type: 'spec', spec, selected })
  const add = (type: NodeType) => {
    const added = addNode(state.spec, type, state.selected)
    change(added.spec, added.id)
  }
  const remove = (id: string) => change(removeNode(state.spec, id), null)
  /** Removed from its form: the focus goes to the list of nodes, not the page. */
  const removeFromForm = (id: string) => {
    remove(id)
    requestAnimationFrame(() => document.getElementById(nodesHeading)?.focus())
  }
  const selectedNode = state.selected ? findNode(state.spec, state.selected) : undefined
  const saveError = (base ? update : create).error ?? create.error

  return (
    <>
      <PageHeader
        title={base ? t('chartEditor.editTitle', { title: base.title }) : t('chartEditor.newTitle')}
        before={
          <LinkButton to={back} variant="ghost" size="sm" icon={ArrowLeft} className="tr-chart-back">
            {base ? t('chartEditor.backToChart') : t('chartPages.back')}
          </LinkButton>
        }
        actions={
          <Stack row gap={1} wrap>
            <Button icon={Braces} onClick={() => setJsonOpen((n) => (n ?? 0) + 1)}>
              {t('chartEditor.json.action')}
            </Button>
            <LinkButton to={back} variant="ghost">
              {t('common.cancel')}
            </LinkButton>
            <Button variant="primary" icon={Save} onClick={save} disabled={!canSave} loading={pending}>
              {t('common.save')}
            </Button>
          </Stack>
        }
      />
      <Stack gap={3}>
        {(titleMissing || notWellFormed) && (
          <output className="ui-text ui-secondary tr-editor-note">
            {titleMissing ? t('chartEditor.saveNeedsTitle') : t('chartEditor.saveNeedsWellFormed')}
          </output>
        )}
        {conflict ? (
          <Alert tone="error" title={t('chartEditor.conflict.title')}>
            <p className="ui-text">{t('chartEditor.conflict.text')}</p>
            <Stack row gap={1} wrap align="center">
              <Button
                size="sm"
                onClick={saveAsNew}
                loading={create.isPending}
                disabled={titleMissing || notWellFormed}
              >
                {t('chartEditor.conflict.saveAsNew')}
              </Button>
              {base && (
                <AnchorButton size="sm" variant="ghost" href={chartHref(base.id)} target="_blank" rel="noopener">
                  {t('chartEditor.conflict.openLatest')}
                </AnchorButton>
              )}
              <span className="ui-inline-row">
                {t('chartEditor.conflict.copy')}
                <CopyButton text={JSON.stringify(state.spec, null, 2)} label={t('chartEditor.conflict.copy')} />
              </span>
            </Stack>
            {create.error && <p className="ui-text">{create.error.message}</p>}
          </Alert>
        ) : (
          saveError && <Alert tone="error">{saveError.message}</Alert>
        )}

        <div className="tr-editor">
          <div className="tr-editor-main">
            <GraphView
              spec={state.spec}
              selected={state.selected}
              problemCounts={problemCounts}
              onSelect={(id) => dispatch({ type: 'select', id })}
              onMove={(id, position) => change(moveNode(state.spec, id, position))}
              onConnect={(from, to, input) => change(connect(state.spec, from, to, input))}
              onRemove={remove}
              label={t('chartEditor.graph.label')}
            />
            <ValidationStatus
              pending={!current}
              failed={validation.isError}
              wellFormed={result?.well_formed}
              valid={result?.valid}
              count={result?.problems.length ?? 0}
            />
            <NodeList
              spec={state.spec}
              selected={state.selected}
              problemCounts={problemCounts}
              onSelect={(id) => dispatch({ type: 'select', id })}
              onAdd={add}
            />
          </div>
          <div className="tr-editor-side">
            {selectedNode ? (
              <>
                <div>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={Settings2}
                    onClick={() => dispatch({ type: 'select', id: undefined })}
                  >
                    {t('chartEditor.chartSettings')}
                  </Button>
                </div>
                <NodeForm
                  // Another node starts a new form, so fields keep no text of
                  // another. Keyed by its place, so a rename keeps the form
                  // and the focus.
                  key={state.spec.nodes.indexOf(selectedNode)}
                  spec={state.spec}
                  node={selectedNode}
                  shapes={result?.nodes ?? {}}
                  problems={index.byNode.get(selectedNode.id) ?? []}
                  names={names}
                  onChange={change}
                  onRemove={() => removeFromForm(selectedNode.id)}
                />
              </>
            ) : (
              <section className="tr-editor-form" aria-labelledby="tr-editor-chart-title">
                <h2 id="tr-editor-chart-title" className="title-3 ui-heading">
                  {t('chartEditor.chartSettings')}
                </h2>
                <TextField
                  label={t('chartPages.columns.title')}
                  value={state.title}
                  onChange={(event) => dispatch({ type: 'title', value: event.target.value })}
                  required
                  autoComplete="off"
                />
                <TextArea
                  label={t('chartPages.columns.description')}
                  value={state.description}
                  onChange={(event) => dispatch({ type: 'description', value: event.target.value })}
                  rows={2}
                />
                <VariablesPanel
                  variables={state.spec.variables ?? []}
                  onChange={(variables) => change(setVariables(state.spec, variables))}
                  onRename={(name, next) => change(renameVariable(state.spec, name, next))}
                  problems={index.spec}
                />
                {index.spec.length > 0 && (
                  <Alert tone="warning" title={t('chartEditor.specProblems')}>
                    <ProblemList problems={index.spec} />
                  </Alert>
                )}
              </section>
            )}
          </div>
        </div>

        <Section title={t('chartEditor.preview.title')}>
          <Preview spec={debounced} node={state.selected} checked={checked} />
        </Section>
      </Stack>

      {jsonOpen !== undefined && (
        <SpecJsonDialog
          key={jsonOpen}
          open
          spec={state.spec}
          onClose={() => setJsonOpen(undefined)}
          onApply={(spec) => {
            dispatch({ type: 'replace', spec })
            setJsonOpen(undefined)
          }}
        />
      )}
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title={t('chartPages.spec.discardTitle')}
        confirmLabel={t('chartPages.spec.discard')}
        destructive
        onClose={() => blocker.reset?.()}
        onConfirm={() => {
          leaving.current = true
          blocker.proceed?.()
        }}
      >
        <p className="ui-text">{t('chartEditor.discardText')}</p>
      </ConfirmDialog>
    </>
  )
}

/** What the last check of the graph found, read out when it changes. */
function ValidationStatus({
  pending,
  failed,
  wellFormed,
  valid,
  count,
}: {
  pending: boolean
  failed: boolean
  wellFormed: boolean | undefined
  valid: boolean | undefined
  count: number
}) {
  const { t } = useTranslation()
  let text
  if (pending) {
    text = (
      <>
        <Spinner size={14} /> {t('chartPages.spec.checking')}
      </>
    )
  } else if (failed) {
    text = t('chartEditor.status.failed')
  } else if (wellFormed === false) {
    text = t('chartEditor.status.notWellFormed', { count })
  } else if (valid === false) {
    text = t('chartEditor.status.invalid', { count })
  } else if (valid) {
    text = t('chartEditor.status.valid')
  }
  return (
    <output className="ui-text ui-secondary ui-inline-row tr-editor-status">{text}</output>
  )
}
