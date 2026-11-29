import { RadioGroup } from '@graphite/react'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatBytes } from '../../format'
import { Alert, Button, Dialog, ProgressBar } from '../../ui'
import { chartRunPath, type ExportFormat, exportChart } from '../run/stream'
import type { ChartKey } from './chartModel'
import type { Values } from '../variables/variables'
import '../run/run.css'

const formats: readonly ExportFormat[] = ['csv', 'json', 'parquet']

type Props = {
  chartId: ChartKey
  title: string
  values: Values
  open: boolean
  onClose: () => void
}

/**
 * Exports the data of a chart as a file (FR-20): one row per point that
 * reaches the visualization, with its attributes and columns, for the
 * values of the variables the page shows. While it downloads, the dialog
 * shows how much has arrived (NFR-7); Cancel stops it.
 */
export function ExportDialog({ chartId, title, values, open, onClose }: Props) {
  const { t } = useTranslation()
  const [format, setFormat] = useState<ExportFormat>('csv')
  const [received, setReceived] = useState(0)
  const controller = useRef<AbortController>(undefined)
  const download = useMutation({
    mutationFn: (chosen: ExportFormat) => {
      controller.current = new AbortController()
      setReceived(0)
      return exportChart(chartRunPath(chartId), values, chosen, {
        signal: controller.current.signal,
        onBytes: setReceived,
      })
    },
  })
  // Leaving the page stops a download under way.
  useEffect(() => () => controller.current?.abort(), [])

  const cancel = () => {
    controller.current?.abort()
    onClose()
  }
  return (
    <Dialog
      open={open}
      title={t('chartPages.export.title', { title })}
      size="md"
      onClose={cancel}
      onExited={() => download.reset()}
      onSubmit={(event) => {
        event.preventDefault()
        if (!download.isPending) download.mutate(format, { onSuccess: onClose })
      }}
      actions={
        <>
          <Button variant="ghost" onClick={cancel}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="primary" loading={download.isPending}>
            {t('chartPages.export.download')}
          </Button>
        </>
      }
    >
      <p className="ui-text">{t('chartPages.export.text')}</p>
      <RadioGroup<ExportFormat>
        label={t('chartPages.export.format')}
        showLabel
        value={format}
        onChange={setFormat}
        options={formats.map((value) => ({
          value,
          label: t(`chartPages.export.formats.${value}`),
        }))}
      />
      {download.isPending && (
        <div className="tr-chart-run-progress">
          <ProgressBar label={t('chartPages.export.downloading')} />
          <p className="ui-text ui-secondary">
            {t('chartPages.export.received', { size: formatBytes(received) })}
          </p>
        </div>
      )}
      {download.isError && download.error.name !== 'AbortError' && (
        <Alert tone="error">{download.error.message}</Alert>
      )}
    </Dialog>
  )
}
