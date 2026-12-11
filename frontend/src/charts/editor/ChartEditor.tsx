import { dslNames } from '../../dsl/names'
import { cx, Tabs, TextField } from '@graphite/react'
import {
  ArrowLeft,
  Braces,
  CircleCheck,
  PanelRightClose,
  PanelRightOpen,
  Save,
  SlidersHorizontal,
  TriangleAlert,
  Variable,
  Info,
} from 'lucide-react'
import { useEffect, useId, useMemo, useReducer, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useBlocker, useNavigate } from 'react-router'
import { ApiError } from '../../api/client'
import { HelpLink } from '../../help/HelpLink'
import { useNumericParameterNames } from '../../api/lookups'
import { useMetrics } from '../../metrics/queries'
import { useDerivedMetrics } from '../../derived/queries'
import { ConfirmDialog } from '../../pages/ConfirmDialog'
import { CopyButton } from '../../pages/CopyButton'
import { useDebouncedValue } from '../../pages/useDebouncedValue'
import { Alert, AnchorButton, Button, IconButton, LinkButton, Spinner, Stack, TextArea } from '../../ui'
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
  resizeNode,
  renameVariable,
  setVariables,
  withoutPositions,
} from './model/graph'
import { indexProblems, noProblems } from './model/problems'
import type { EditorSpec, NodeShape, NodeType, Position } from './model/types'
import { NodeList } from './NodeList'
import type { Checked } from './preview/Preview'
import { PreviewDock } from './preview/PreviewDock'
import { SpecJsonDialog } from './SpecJsonDialog'
import './editor.css'

/** What the panel on the right shows. */
type InspectorTab = 'node' | 'chart' | 'variables'

/** The icon of each tab, which stands for it in the collapsed rail. */
const tabIcons = { node: SlidersHorizontal, chart: Info, variables: Variable } as const

const noShapes: Readonly<Record<string, NodeShape>> = {}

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
 * The editor of a chart (FR-23, ADR 0024), a workspace that fills the
 * window: the nodes as a list and the palette of node types on the left,
 * the graph on a canvas with the preview of the selected node docked below
 * it, and on the right tabs with the form of the selected node, the
 * chart's title and description, and its variables. The server validates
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
        ? {
            state: 'done',
            wellFormed: result.well_formed,
            previewable: result.previewable,
            index,
          }
        : { state: 'checking' }

  const metrics = useMetrics()
  const derived = useDerivedMetrics()
  const parameters = useNumericParameterNames()
  const names = useMemo(
    () => ({
      ...dslNames(metrics.data, derived.data),
      parameters: parameters.data ?? [],
    }),
    [metrics.data, derived.data, parameters.data],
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
  // Without a title, Save leads to the field; only an incomplete graph or
  // a running save disables it.
  const canSave = !notWellFormed && !pending
  const titleField = useRef<HTMLInputElement>(null)
  /** Set once Save asked for the title, so the field says what is missing. */
  const [titleAsked, setTitleAsked] = useState(false)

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
    if (titleMissing) {
      askForTitle()
      return
    }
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

  // The inspector shows the form of a node as soon as one is selected.
  const tabsId = useId()
  const inspectorId = useId()
  const [tab, setTab] = useState<InspectorTab>('chart')
  // Like the side menu, the inspector collapses to a rail of icons; a tab's
  // icon opens it on that tab.
  const [inspectorOpen, setInspectorOpen] = useState(true)
  /** Shows the title field, which may be on another tab or far below. */
  const askForTitle = () => {
    setTitleAsked(true)
    setTab('chart')
    setInspectorOpen(true)
    // Focusing scrolls it into view, also where the inspector sits below.
    requestAnimationFrame(() => titleField.current?.focus())
  }
  const [shownSelection, setShownSelection] = useState(state.selected)
  if (shownSelection !== state.selected) {
    setShownSelection(state.selected)
    if (state.selected !== undefined) setTab('node')
  }

  const change = (spec: EditorSpec, selected?: string | null) =>
    dispatch({ type: 'spec', spec, selected })
  const select = (id: string | undefined) => dispatch({ type: 'select', id })
  const add = (type: NodeType, at?: Position) => {
    const added = addNode(state.spec, type, state.selected, at)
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

  const title = base ? t('chartEditor.editTitle', { title: base.title }) : t('chartEditor.newTitle')
  const variableCount = state.spec.variables?.length ?? 0
  const inspectorTabs = [
    { value: 'node' as const, label: t('chartEditor.tabs.node') },
    { value: 'chart' as const, label: t('chartEditor.tabs.chart') },
    {
      value: 'variables' as const,
      label: t('chartEditor.tabs.variables'),
      ...(variableCount > 0 ? { count: variableCount } : {}),
    },
  ]

  return (
    <div className="tr-workspace">
      {/* React puts it into <head>: "<title> · Track Record". */}
      <title>{`${title} · ${t('app.name')}`}</title>
      <header className="tr-workspace-bar">
        <LinkButton to={back} variant="ghost" size="sm" icon={ArrowLeft}>
          {base ? t('chartEditor.backToChart') : t('chartPages.back')}
        </LinkButton>
        <span className="tr-workspace-divider" aria-hidden />
        <h1 className="title-2 ui-heading tr-workspace-title">{title}</h1>
        <ValidationStatus
          pending={!current}
          failed={validation.isError}
          wellFormed={result?.well_formed}
          valid={result?.valid}
          count={result?.problems.length ?? 0}
        />
        <span className="ui-grow" />
        {notWellFormed ? (
          <output className="ui-text ui-secondary tr-workspace-note">{t('chartEditor.saveNeedsWellFormed')}</output>
        ) : (
          titleMissing && (
            <output className="ui-text tr-workspace-note">
              <button type="button" className="ui-btn-link" onClick={askForTitle}>
                {t('chartEditor.saveNeedsTitle')}
              </button>
            </output>
          )
        )}
        <Stack row gap={1} wrap align="center">
          {/* A new tab: leaving the editor would ask to discard the work. */}
          <HelpLink topic="chartEditor" subject={t('chartEditor.helpSubject')} newTab />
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
      </header>

      {conflict ? (
        <div className="tr-workspace-alerts">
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
        </div>
      ) : (
        saveError && (
          <div className="tr-workspace-alerts">
            <Alert tone="error">{saveError.message}</Alert>
          </div>
        )
      )}

      <div className={cx('tr-workspace-body', !inspectorOpen && 'tr-workspace-body-rail')}>
        <aside className="tr-workspace-palette" aria-label={t('chartEditor.paletteLabel')}>
          <NodeList
            spec={state.spec}
            selected={state.selected}
            problemCounts={problemCounts}
            onSelect={select}
            onAdd={add}
          />
        </aside>

        <div className="tr-workspace-center">
          <div className="tr-workspace-canvas">
            <GraphView
              spec={state.spec}
              selected={state.selected}
              problemCounts={problemCounts}
              shapes={result?.nodes ?? noShapes}
              problems={index.byNode}
              names={names}
              onChange={change}
              onSelect={select}
              onMove={(id, position) => change(moveNode(state.spec, id, position))}
              onResize={(id, width) => change(resizeNode(state.spec, id, width))}
              onConnect={(from, to, input) => change(connect(state.spec, from, to, input))}
              onRemove={remove}
              onDrop={add}
              label={t('chartEditor.graph.label')}
            />
          </div>
          <PreviewDock spec={debounced} node={state.selected} checked={checked} />
        </div>

        <aside
          id={inspectorId}
          className={cx('tr-workspace-inspector', !inspectorOpen && 'tr-inspector-rail')}
          aria-label={t('chartEditor.inspectorLabel')}
        >
          {inspectorOpen ? (
            <div className="tr-inspector-head">
              <Tabs<InspectorTab>
                className="tr-inspector-tabs"
                items={inspectorTabs}
                value={tab}
                onChange={setTab}
                idPrefix={tabsId}
                aria-label={t('chartEditor.inspectorLabel')}
              />
              <IconButton
                icon={PanelRightClose}
                label={t('chartEditor.inspector.collapse')}
                aria-expanded
                aria-controls={inspectorId}
                size="sm"
                onClick={() => setInspectorOpen(false)}
              />
            </div>
          ) : (
            <>
              <IconButton
                icon={PanelRightOpen}
                label={t('chartEditor.inspector.expand')}
                aria-expanded={false}
                aria-controls={inspectorId}
                size="sm"
                onClick={() => setInspectorOpen(true)}
              />
              {inspectorTabs.map((item) => (
                <IconButton
                  key={item.value}
                  icon={tabIcons[item.value]}
                  label={t('chartEditor.inspector.open', { tab: item.label })}
                  size="sm"
                  onClick={() => {
                    setTab(item.value)
                    setInspectorOpen(true)
                  }}
                />
              ))}
            </>
          )}
          {inspectorOpen && (
          <div
            role="tabpanel"
            id={`${tabsId}-panel-${tab}`}
            aria-labelledby={`${tabsId}-tab-${tab}`}
            className="tr-inspector-panel"
          >
            {tab === 'node' &&
              (selectedNode ? (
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
              ) : (
                <p className="ui-text ui-secondary">{t('chartEditor.selectNode')}</p>
              ))}
            {tab === 'chart' && (
              <section className="tr-editor-form" aria-labelledby={`${tabsId}-tab-chart`}>
                <TextField
                  ref={titleField}
                  label={t('chartPages.columns.title')}
                  error={titleAsked && titleMissing ? t('chartEditor.titleMissing') : undefined}
                  value={state.title}
                  onChange={(event) => dispatch({ type: 'title', value: event.target.value })}
                  required
                  autoComplete="off"
                />
                <TextArea
                  label={t('chartPages.columns.description')}
                  value={state.description}
                  onChange={(event) => dispatch({ type: 'description', value: event.target.value })}
                  rows={3}
                />
                {index.spec.length > 0 && (
                  <Alert tone="warning" title={t('chartEditor.specProblems')}>
                    <ProblemList problems={index.spec} />
                  </Alert>
                )}
              </section>
            )}
            {tab === 'variables' && (
              <div className="tr-editor-form">
                <VariablesPanel
                  variables={state.spec.variables ?? []}
                  onChange={(variables) => change(setVariables(state.spec, variables))}
                  onRename={(name, next) => change(renameVariable(state.spec, name, next))}
                  problems={index.spec}
                />
              </div>
            )}
          </div>
          )}
        </aside>
      </div>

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
    </div>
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
  let tone: 'ok' | 'warning' | 'danger' | undefined
  let text
  if (pending) {
    text = (
      <>
        <Spinner size={14} /> {t('chartPages.spec.checking')}
      </>
    )
  } else if (failed) {
    tone = 'danger'
    text = t('chartEditor.status.failed')
  } else if (wellFormed === false) {
    tone = 'danger'
    text = t('chartEditor.status.notWellFormed', { count })
  } else if (valid === false) {
    tone = 'warning'
    text = t('chartEditor.status.invalid', { count })
  } else if (valid) {
    tone = 'ok'
    text = t('chartEditor.status.valid')
  }
  const Icon = tone === 'ok' ? CircleCheck : tone ? TriangleAlert : undefined
  return (
    <output className="ui-text ui-inline-row tr-editor-status" data-tone={tone}>
      {Icon && <Icon size={14} aria-hidden />}
      {text}
    </output>
  )
}
