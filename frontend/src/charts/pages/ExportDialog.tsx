import { RadioGroup } from '@graphite/react'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '../../pages/ConfirmDialog'
import { chartRunPath, type ExportFormat, exportChart } from '../run/stream'
import type { Values } from '../variables/variables'

const formats: readonly ExportFormat[] = ['csv', 'json', 'parquet']

type Props = {
  chartId: number
  title: string
  values: Values
  open: boolean
  onClose: () => void
}

/**
 * Exports the data of a chart as a file (FR-20): one row per point that
 * reaches the visualization, with its attributes and columns, for the
 * values of the variables the page shows.
 */
export function ExportDialog({ chartId, title, values, open, onClose }: Props) {
  const { t } = useTranslation()
  const [format, setFormat] = useState<ExportFormat>('csv')
  const download = useMutation({
    mutationFn: (chosen: ExportFormat) =>
      exportChart(chartRunPath(chartId), values, chosen),
  })
  return (
    <ConfirmDialog
      open={open}
      title={t('chartPages.export.title', { title })}
      confirmLabel={t('chartPages.export.download')}
      pending={download.isPending}
      error={download.error}
      onClose={onClose}
      onExited={() => download.reset()}
      onConfirm={() => download.mutate(format, { onSuccess: onClose })}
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
    </ConfirmDialog>
  )
}
