import { TextField } from '@graphite/react'
import { Plus, Settings2, X } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useBlocker, useSearchParams } from 'react-router'
import { ApiError } from '../api/client'
import type { Chart, ChartSummary } from '../charts/pages/queries'
import { useCharts } from '../charts/pages/queries'
import { type VarError, variablesOf } from '../charts/variables/variables'
import { HelpLink } from '../help/HelpLink'
import { ConfirmDialog } from '../pages/ConfirmDialog'
import { PageHeader } from '../pages/PageHeader'
import { Section } from '../pages/Section'
import { Alert, Button, Combobox, IconButton, Stack, TextArea } from '../ui'
import {
  type EditorDraft,
  type EditorPlacement,
  canonical,
  editorDraft,
  rowErrors,
  savedPlacement,
  savedVariables,
  withRows,
} from './dashboardModel'
import { builtinTitle } from './builtin'
import { DashboardGrid } from './grid/DashboardGrid'
import {
  compactLayouts,
  defaultSize,
  moveToRow,
  nextFreeSlot,
  type Placement,
  placedChart,
  placedId,
  placedKey,
  placedKeys,
} from './placement'
import { editParam } from './paths'
import { Card } from './PlacementCard'
import { PlacementPanel } from './PlacementPanel'
import { type Dashboard, usePlacedCharts, useUpdateDashboard } from './queries'
import { VariablesEditor } from './VariablesEditor'
import './dashboards.css'
import { knownKey } from '../charts/pages/chartModel'

type Props = { dashboard: Dashboard; back: ReactNode }

const gridKey = (uid: number) => `u${uid}`

/** The draft with its placements as the grid draws them (ADR 0023). */
function compacted(draft: EditorDraft): EditorDraft {
  const placements = compactLayouts(draft.placements)
  return placements.every((p, i) => p === draft.placements[i])
    ? draft
    : { ...draft, placements }
}

/**
 * Edits a dashboard (FR-25, ADR 0023): its title, its variables and the
 * charts it places. Charts are moved and resized on the grid, or with the
 * fields of the selected chart, which also says where each of its
 * variables takes its value from. Saving adds a revision (FR-26).
 *
 * The editor works on the dashboard as it was when editing started: a
 * newer revision saved meanwhile does not replace what is being edited,
 * and the save is rejected (`dashboard_changed`) instead.
 */
export function DashboardEditor({ dashboard: current, back }: Props) {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const [dashboard] = useState(current)
  const [initial] = useState(() => compacted(editorDraft(dashboard)))
  const [draft, setDraftState] = useState<EditorDraft>(initial)
  const setDraft = (update: (d: EditorDraft) => EditorDraft) =>
    setDraftState((d) => compacted(update(d)))
  const [selected, setSelected] = useState<number | undefined>(
    initial.placements[0]?.uid,
  )
  const [tried, setTried] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const [adding, setAdding] = useState<ChartSummary | null>(null)
  const save = useUpdateDashboard()
  const allCharts = useCharts()

  const keys = useMemo(() => placedKeys(draft.placements), [draft.placements])
  const charts = usePlacedCharts(keys)
  const chartOf = (placement: Placement): Chart | undefined => {
    const key = placedKey(placement.chart)
    return key === undefined ? undefined : charts[keys.indexOf(key)]?.data
  }

  const variableErrors = useMemo(
    () => rowErrors(draft.variables),
    [draft.variables],
  )
  const placementErrors: Record<number, Record<string, VarError>> = {}
  const saved: Placement[] = []
  for (const placement of draft.placements) {
    const chart = chartOf(placement)
    const result = savedPlacement(
      placement,
      chart ? variablesOf(chart.spec) : undefined,
      draft.variables,
    )
    if ('errors' in result) placementErrors[placement.uid] = result.errors
    else saved.push(result.placement)
  }
  const variables = savedVariables(draft.variables)
  const hasErrors =
    draft.title.trim() === '' ||
    variables === undefined ||
    Object.keys(placementErrors).length > 0
  const dirty = canonical(draft) !== canonical(initial)

  // Leaving with changes asks first: the back link, the side menu and the
  // browser's Back. Cancel and Save leave on purpose.
  const leaving = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  // Reloading or closing the tab with changes asks too.
  useEffect(() => {
    if (!dirty) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [dirty])
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      !leaving.current &&
      (currentLocation.pathname !== nextLocation.pathname ||
        new URLSearchParams(nextLocation.search).get(editParam) !== '1'),
  )
  const close = () => {
    leaving.current = true
    const next = new URLSearchParams(searchParams)
    next.delete(editParam)
    setSearchParams(next, { replace: true })
  }
  const submit = () => {
    setTried(true)
    if (hasErrors || !variables) return
    // Saving it unchanged would only add a copy of its revision.
    if (!dirty) {
      close()
      return
    }
    // Leaving edit mode unmounts this editor, which would drop the
    // callbacks of `mutate`; the promise ends the editing.
    save
      .mutateAsync({
        id: dashboard.id,
        body: {
          based_on: dashboard.revision,
          title: draft.title.trim(),
          description: draft.description.trim(),
          variables,
          placements: saved,
        },
      })
      // Not after the page was left meanwhile: that would rewrite the
      // URL of another page.
      .then(() => mounted.current && close(), () => {
        // The error shows above the form (save.error).
      })
  }
  const setPlacement = (next: EditorPlacement) =>
    setDraft((d) => {
      const before = d.placements.find((p) => p.uid === next.uid)
      // A new place from the fields moves the charts in the way, as
      // dragging does. `moveToRow` gets the chart where it was, so that it
      // knows which way it moves.
      const placements =
        before && JSON.stringify(before.layout) !== JSON.stringify(next.layout)
          ? moveToRow(d.placements, before, next.layout)
          : d.placements
      return {
        ...d,
        // Where it ended up: past a taller chart, further than typed.
        placements: placements.map((p) =>
          p.uid === next.uid ? { ...next, layout: p.layout } : p,
        ),
      }
    })
  const remove = (uid: number) => {
    setDraft((d) => ({
      ...d,
      placements: d.placements.filter((p) => p.uid !== uid),
    }))
    if (selected === uid) setSelected(undefined)
  }
  const add = (chart: ChartSummary) => {
    const uid = Math.max(-1, ...draft.placements.map((p) => p.uid)) + 1
    const layout = nextFreeSlot(
      draft.placements.map((p) => p.layout),
      defaultSize.w,
      defaultSize.h,
    )
    setDraft((d) => ({
      ...d,
      placements: [
        ...d.placements,
        { uid, chart: placedChart(chart), layout, refs: {}, drafts: {} },
      ],
    }))
    setSelected(uid)
    setAdding(null)
  }

  const titleOf = (placement: Placement) => {
    if ('builtin' in placement.chart) {
      return builtinTitle(t, placement.chart.builtin)
    }
    return (
      chartOf(placement)?.title ??
      allCharts.data?.find((c) => c.id === placedId(placement.chart))?.title ??
      t('dashboards.chartNumber', { id: placedId(placement.chart) })
    )
  }

  const items = draft.placements.map((placement) => ({
    key: gridKey(placement.uid),
    layout: placement.layout,
    content: (
      <Card
        level={3}
        handle
        selected={placement.uid === selected}
        title={titleOf(placement)}
        actions={
          <>
            <IconButton
              size="sm"
              icon={Settings2}
              label={t('dashboards.placement.select', {
                title: titleOf(placement),
              })}
              aria-pressed={placement.uid === selected}
              onClick={() => setSelected(placement.uid)}
            />
            <IconButton
              size="sm"
              icon={X}
              label={t('dashboards.placement.removeNamed', {
                title: titleOf(placement),
              })}
              onClick={() => remove(placement.uid)}
            />
          </>
        }
      >
        {tried && placementErrors[placement.uid] && (
          <Alert tone="error" role="none">
            {t('dashboards.placement.hasErrors')}
          </Alert>
        )}
      </Card>
    ),
  }))
  const picked = draft.placements.find((p) => p.uid === selected)

  return (
    <>
      <PageHeader
        title={t('dashboards.editTitle', { title: dashboard.title })}
        before={back}
        actions={
          <Stack row gap={1}>
            <HelpLink
              topic="editDashboard"
              subject={t('nav.items.dashboards')}
              newTab
            />
            <Button
              variant="ghost"
              onClick={() => (dirty ? setDiscarding(true) : close())}
              disabled={save.isPending}
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={submit}
              loading={save.isPending}
              disabled={tried && hasErrors}
            >
              {t('common.save')}
            </Button>
          </Stack>
        }
      />
      <Stack gap={4}>
        {save.isError && (
          <Alert tone="error">
            {save.error instanceof ApiError &&
            save.error.code === 'dashboard_changed'
              ? t('dashboards.changed')
              : save.error.message}
          </Alert>
        )}
        {tried && hasErrors && (
          <Alert tone="error">{t('dashboards.fixErrors')}</Alert>
        )}
        <Section title={t('dashboards.details')}>
          <div className="tr-dashboard-details">
            <TextField
              label={t('chartPages.columns.title')}
              value={draft.title}
              onChange={(event) =>
                setDraft((d) => ({ ...d, title: event.target.value }))
              }
              error={
                tried && draft.title.trim() === ''
                  ? t('dashboards.titleRequired')
                  : undefined
              }
              required
              autoComplete="off"
            />
            <TextArea
              label={t('chartPages.columns.description')}
              value={draft.description}
              onChange={(event) =>
                setDraft((d) => ({ ...d, description: event.target.value }))
              }
              rows={2}
            />
          </div>
        </Section>
        <Section title={t('variables.title')}>
          <VariablesEditor
            rows={draft.variables}
            onChange={(rows) => setDraft((d) => withRows(d, rows))}
            errors={variableErrors}
            showErrors={tried}
          />
        </Section>
        <Section
          title={t('dashboards.charts')}
          actions={
            <form
              className="tr-dashboard-add"
              onSubmit={(event) => {
                event.preventDefault()
                if (adding) add(adding)
              }}
            >
              <Combobox<ChartSummary>
                label={t('dashboards.addChart')}
                hideLabel
                placeholder={t('dashboards.addChartPlaceholder')}
                value={adding}
                onChange={setAdding}
                options={(allCharts.data ?? []).filter(
                  (c) => knownKey(c) !== undefined,
                )}
                getOptionLabel={(c) =>
                  c.builtin ? builtinTitle(t, c.builtin) : c.title
                }
                getOptionKey={(c) => String(knownKey(c))}
                loading={allCharts.isPending}
              />
              <Button type="submit" icon={Plus} size="sm" disabled={!adding}>
                {t('dashboards.add')}
              </Button>
            </form>
          }
        >
          {items.length === 0 ? (
            <p className="ui-text ui-secondary">{t('dashboards.noChartsYet')}</p>
          ) : (
            <div className="tr-dashboard-editor">
              <div className="tr-dashboard-editor-grid">
                <p className="ui-text ui-secondary">{t('dashboards.dragHelp')}</p>
                <DashboardGrid
                  items={items}
                  editable
                  onLayout={(layouts) =>
                    setDraft((d) => ({
                      ...d,
                      placements: d.placements.map((p) => ({
                        ...p,
                        layout: layouts[gridKey(p.uid)] ?? p.layout,
                      })),
                    }))
                  }
                />
              </div>
              <aside
                className="tr-dashboard-editor-panel"
                aria-label={
                  picked
                    ? t('dashboards.placement.title', { title: titleOf(picked) })
                    : t('dashboards.placement.none')
                }
              >
                {picked ? (
                  <>
                    <h3 className="title-3 ui-heading">
                      {t('dashboards.placement.title', {
                        title: titleOf(picked),
                      })}
                    </h3>
                    <PlacementPanel
                      key={picked.uid}
                      placement={picked}
                      chart={chartOf(picked)}
                      dashboardVariables={draft.variables}
                      onChange={setPlacement}
                      onRemove={() => remove(picked.uid)}
                      errors={tried ? placementErrors[picked.uid] : undefined}
                    />
                  </>
                ) : (
                  <p className="ui-text ui-secondary">
                    {t('dashboards.placement.none')}
                  </p>
                )}
              </aside>
            </div>
          )}
        </Section>
      </Stack>
      <ConfirmDialog
        open={discarding || blocker.state === 'blocked'}
        title={t('dashboards.discardTitle')}
        confirmLabel={t('dashboards.discard')}
        destructive
        onClose={() => {
          setDiscarding(false)
          if (blocker.state === 'blocked') blocker.reset()
        }}
        onConfirm={() => {
          setDiscarding(false)
          if (blocker.state === 'blocked') blocker.proceed()
          else close()
        }}
      >
        <p className="ui-text">{t('dashboards.discardText')}</p>
      </ConfirmDialog>
    </>
  )
}
