import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { AttachmentMeta, SampleDetail } from '../../api/client'
import { type Marker, yAt } from '../../charts/attachments/markers'
import { useAttachmentMarkers } from '../../charts/attachments/useAttachmentMarkers'
import { Chart, ChartPlaceholder } from '../../charts/Chart'
import { useChartColors } from '../../charts/colors'
import { formatNumber } from '../../format'
import { ErrorAlert } from '../../pages/ErrorAlert'
import { useSeriesPoints } from '../queries'
import {
  type ChartLine,
  groupSeries,
  type SeriesGroup,
  seriesChartOption,
  seriesDisplayPoints,
} from './seriesChart'
import './case.css'

const chartHeight = 300

/** No attachments while the run's list loads. */
const noAttachments: readonly AttachmentMeta[] = []

/**
 * A chart per series metric of a case execution. The attachments of a
 * sample that sit on its series (ADR 0030) are marked on its line; the
 * mouse on a marker shows the file, a click opens it.
 */
export function SeriesCharts({
  runId,
  samples,
  attachments = noAttachments,
  openAttachment,
}: {
  runId: string
  samples: readonly SampleDetail[]
  /** The attachments of the case execution, to mark on the lines. */
  attachments?: readonly AttachmentMeta[]
  openAttachment?: (attachment: AttachmentMeta) => void
}) {
  const groups = useMemo(() => groupSeries(samples), [samples])
  const byId = useMemo(
    () => new Map(attachments.map((a) => [a.id, a])),
    [attachments],
  )
  const find = useCallback((id: string) => byId.get(id), [byId])
  return (
    <div className="tr-case-charts">
      {groups.map((group) => (
        <SeriesChart
          key={group.key}
          runId={runId}
          group={group}
          title={group.metric}
          find={find}
          open={openAttachment}
        />
      ))}
    </div>
  )
}

const ignore = () => {}

function SeriesChart({
  runId,
  group,
  title,
  find,
  open = ignore,
}: {
  runId: string
  group: SeriesGroup
  title: string
  find: (id: string) => AttachmentMeta | undefined
  open?: (attachment: AttachmentMeta) => void
}) {
  const { t } = useTranslation()
  const colors = useChartColors()
  const markerEvents = useAttachmentMarkers(find, open)
  const seriesIds = useMemo(
    () => group.lines.map((line) => line.series.id),
    [group.lines],
  )
  const { points, isPending, error, retry } = useSeriesPoints(
    runId,
    seriesIds,
    seriesDisplayPoints,
  )

  const xName = group.xUnit
    ? t('caseExecution.series.xWithUnit', {
        dimension: group.xDimension,
        unit: group.xUnit,
      })
    : group.xDimension
  const { option, markers } = useMemo(() => {
    const withUnit = (unit: string) => (value: number) =>
      unit
        ? t('common.valueWithUnit', { value: formatNumber(value), unit })
        : formatNumber(value)
    const lines = group.lines.flatMap(
      ({ sample, colorIndex }, i): ChartLine[] => {
        const data = points[i]
        if (!data) return []
        return [
          {
            name: sample.is_warmup
              ? t('caseExecution.series.lineWarmup', {
                  repetition: sample.repetition,
                })
              : t('caseExecution.series.line', {
                  repetition: sample.repetition,
                }),
            colorIndex,
            warmup: sample.is_warmup,
            x: data.x,
            y: data.y,
          },
        ]
      },
    )
    // On the line of its sample, at the height of the line there.
    const markers = group.lines.flatMap(({ series }, i): Marker[] => {
      const data = points[i]
      if (!data) return []
      const drawn = data.x.map((x, j) => ({ x, y: data.y[j] ?? null }))
      return series.attachments.flatMap(({ attachment_id: id, x }) => {
        const file = find(id)
        const y = file ? yAt(drawn, x) : null
        return y === null ? [] : [{ id, x, y, label: file?.file_name }]
      })
    })
    return {
      markers: markers.length,
      option: seriesChartOption({
        lines,
        xName,
        yName: group.unit,
        formatTick: formatNumber,
        formatX: withUnit(group.xUnit),
        formatY: withUnit(group.unit),
        colors,
        attachments: {
          markers,
          name: t('charts.attachments.series'),
          near: t('charts.attachments.near'),
        },
      }),
    }
  }, [group, points, xName, colors, t, find])

  return (
    <figure className="tr-case-chart">
      <figcaption className="title-3">{title}</figcaption>
      {error ? (
        <ErrorAlert
          message={t('caseExecution.series.pointsError', {
            message: error.message,
          })}
          onRetry={retry}
        />
      ) : isPending ? (
        <ChartPlaceholder height={chartHeight} />
      ) : (
        <Chart
          option={option}
          height={chartHeight}
          label={[
            t('caseExecution.series.chartLabel', {
              metric: title,
              x: xName,
              count: group.lines.length,
            }),
            ...(markers > 0
              ? [t('caseExecution.series.attachmentsMarked', { count: markers })]
              : []),
          ].join(t('charts.labelSeparator'))}
          onEvents={markerEvents.onEvents}
          overlay={markerEvents.overlay}
        />
      )}
    </figure>
  )
}
