import { Paperclip } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AttachmentMeta } from '../../api/client'
import { AttachmentPreview } from '../../attachments/AttachmentPreview'
import { metadataEntries } from '../../attachments/metadata'
import { formatNumber } from '../../format'
import { EmptyState } from '../../pages/EmptyState'
import { Time } from '../../pages/Time'
import { Button } from '../../ui'
import { useAttachmentMarkers } from '../attachments/useAttachmentMarkers'
import type { Annotation, ChartAttachment } from '../run/stream'
import { Chart } from '../Chart'
import { useChartColors } from '../colors'
import { buildCharts, type Drawn, type PanelChart as Built } from './build'
import { ChartTable } from './ChartTable'
import { type ChartTree, framesOf } from './data'
import type { Visualization } from './spec'
import { ValueTiles } from './ValueTiles'
import './render.css'

/** What the note under a chart says about points without a value. */
const noValueNote = {
  line: 'charts.noValueGaps',
  scatter: 'charts.noValueNotDrawn',
  bar: 'charts.noValueNotDrawn',
  box: 'charts.noValueNotDrawn',
  heatmap: 'charts.noValueCells',
} as const

/** Height of a chart alone, and of each of several panels. */
const height = { one: 320, many: 240 }

type Props = {
  /** The visualization of the spec that ran, with its variables bound. */
  viz: Visualization
  /** The tree of the run's result. */
  tree: ChartTree
  /**
   * Height of a chart alone, e.g. to fill a cell of a dashboard. Several
   * panels keep their own height.
   */
  height?: number
  /** For a line that shows them: the annotations it covers (FR-18). */
  annotations?: readonly Annotation[]
  /**
   * For a line or scatter that shows them: the attachments of its samples
   * with their places on x (ADR 0030).
   */
  attachments?: readonly ChartAttachment[]
}

/**
 * The result of a chart run as its visualization shows it (ADR 0022,
 * FR-24): one chart per panel, a table or single values. A line or scatter
 * marks the attachments of its samples; a click on a marker or in the list
 * below opens one in a dialog.
 */
export function ChartView({
  viz,
  tree,
  height: fill,
  annotations,
  attachments,
}: Props) {
  const { t } = useTranslation()
  const [opened, setOpened] = useState<AttachmentMeta>()
  const empty = useMemo(() => framesOf(tree).length === 0, [tree])
  if (empty) return <EmptyState>{t('charts.empty')}</EmptyState>
  switch (viz.type) {
    case 'table':
      return (
        <ChartTable viz={viz} tree={tree} label={t('charts.label.table')} />
      )
    case 'value':
      return (
        <ValueTiles viz={viz} tree={tree} label={t('charts.label.value')} />
      )
    default: {
      const shown =
        (viz.type === 'line' || viz.type === 'scatter') && viz.attachments
          ? (attachments ?? noAttachments)
          : noAttachments
      return (
        <>
          <Panels
            viz={viz}
            tree={tree}
            height={fill}
            annotations={annotations}
            attachments={shown}
            open={setOpened}
          />
          {viz.type === 'line' && annotations && annotations.length > 0 && (
            <AnnotationList annotations={annotations} />
          )}
          {shown.length > 0 && (
            <AttachmentList attachments={shown} open={setOpened} />
          )}
          <AttachmentPreview
            attachment={opened}
            onClose={() => setOpened(undefined)}
          />
        </>
      )
    }
  }
}

/** No attachments: one list, so the charts are not built again (useMemo). */
const noAttachments: readonly ChartAttachment[] = []

/**
 * The attachments a line or scatter shows (ADR 0030), with their places
 * on x: the way to open them from the keyboard, and a list of those that
 * found no point to sit on.
 */
function AttachmentList({
  attachments,
  open,
}: {
  attachments: readonly ChartAttachment[]
  open: (attachment: AttachmentMeta) => void
}) {
  const { t } = useTranslation()
  return (
    <section
      className="tr-charts-annotations"
      aria-label={t('charts.attachments.title')}
    >
      <h3 className="title-3 ui-heading">{t('charts.attachments.title')}</h3>
      <ul>
        {attachments.map(({ attachment, places }) => (
          <li key={attachment.id} className="tr-charts-attachment">
            <Button
              variant="ghost"
              size="sm"
              icon={Paperclip}
              onClick={() => open(attachment)}
              aria-label={t('charts.attachments.open', {
                file: attachment.file_name,
              })}
            >
              {attachment.file_name}
            </Button>
            <span className="ui-secondary small">
              {[
                ...places.map((p) =>
                  t('charts.attachments.place', {
                    dimension: p.dimension,
                    value: p.unit
                      ? t('common.valueWithUnit', {
                          value: formatNumber(p.x),
                          unit: p.unit,
                        })
                      : formatNumber(p.x),
                  }),
                ),
                ...metadataEntries(attachment.metadata, t)
                  .filter((e) => !places.some((p) => p.dimension === e.key))
                  .map((e) => t('attachments.metadataEntry', e)),
              ].join(t('attachments.metadataSeparator'))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * The annotations a line covers (FR-18): of its runs, its test cases and
 * its time range. Runs and times are marked on the line as well.
 */
function AnnotationList({
  annotations,
}: {
  annotations: readonly Annotation[]
}) {
  const { t } = useTranslation()
  return (
    <section className="tr-charts-annotations" aria-label={t('charts.annotations.title')}>
      <h3 className="title-3 ui-heading">{t('charts.annotations.title')}</h3>
      <ul>
        {annotations.map((a) => (
          <li key={a.id} className="tr-charts-annotation">
            <span className="ui-secondary">
              <Time iso={a.occurred_at ?? a.created_at} />
              {' · '}
              {a.run_id
                ? t('charts.annotations.run')
                : a.test_case_id !== null && a.test_case_id !== undefined
                  ? t('charts.annotations.testCase')
                  : t('charts.annotations.time')}
            </span>{' '}
            <span className="tr-charts-annotation-body">{a.body}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Panels({
  viz,
  tree,
  height: fill,
  annotations,
  attachments,
  open,
}: {
  viz: Drawn
  tree: ChartTree
  height?: number
  annotations?: readonly Annotation[]
  attachments: readonly ChartAttachment[]
  open: (attachment: AttachmentMeta) => void
}) {
  const { t } = useTranslation()
  const colors = useChartColors()
  const charts = useMemo(
    () => buildCharts(viz, tree, { colors, t, annotations, attachments }),
    [viz, tree, colors, t, annotations, attachments],
  )
  const byId = useMemo(
    () => new Map(attachments.map((a) => [a.attachment.id, a.attachment])),
    [attachments],
  )
  const find = useCallback((id: string) => byId.get(id), [byId])
  const many = charts.length > 1
  return (
    <div
      className={many ? 'tr-charts-panels tr-charts-panels-many' : 'tr-charts-panels'}
    >
      {charts.map((chart) => (
        <figure key={chart.id} className="tr-charts-panel">
          {chart.title && (
            <figcaption className="title-3">{chart.title}</figcaption>
          )}
          <PanelChart
            chart={chart}
            height={many ? height.many : (fill ?? height.one)}
            find={find}
            open={open}
          />
          {chart.skipped.noValue > 0 && (
            <p className="tr-charts-note">
              {t(noValueNote[viz.type], { count: chart.skipped.noValue })}
            </p>
          )}
          {chart.skipped.missing > 0 && (
            <p className="tr-charts-note">
              {t('charts.missing', { count: chart.skipped.missing })}
            </p>
          )}
          {chart.skipped.offScale > 0 && (
            <p className="tr-charts-note">
              {t('charts.offScale', { count: chart.skipped.offScale })}
            </p>
          )}
          {chart.skipped.offScaleBox > 0 && (
            <p className="tr-charts-note">
              {t('charts.offScaleBox', { count: chart.skipped.offScaleBox })}
            </p>
          )}
          {chart.skipped.offScaleRange > 0 && viz.type === 'line' && (
            <p className="tr-charts-note">
              {t('charts.offScaleBand', { count: chart.skipped.offScaleRange })}
            </p>
          )}
          {chart.skipped.offScaleRange > 0 && viz.type === 'bar' && (
            <p className="tr-charts-note">
              {t('charts.offScaleErrorBar', {
                count: chart.skipped.offScaleRange,
              })}
            </p>
          )}
        </figure>
      ))}
    </div>
  )
}

/**
 * The chart of one panel, with the card of the attachment whose marker is
 * under the mouse.
 */
function PanelChart({
  chart,
  height,
  find,
  open,
}: {
  chart: Built
  height: number
  find: (id: string) => AttachmentMeta | undefined
  open: (attachment: AttachmentMeta) => void
}) {
  const markers = useAttachmentMarkers(find, open)
  return (
    <Chart
      option={chart.option}
      height={height}
      label={chart.label}
      onEvents={markers.onEvents}
      overlay={markers.overlay}
    />
  )
}
