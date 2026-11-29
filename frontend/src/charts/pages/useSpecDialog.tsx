import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { ChartSpecDialog, type SpecDialogMode } from './ChartSpecDialog'
import { builtinTitle } from '../../dashboards/builtin'
import { type ChartKey, keyOf } from './chartModel'
import { chartHref } from './paths'
import { type Chart, chartKeys, fetchChart } from './queries'

type SpecState = { mode: SpecDialogMode; open: boolean; key: number }

/**
 * The dialog that creates, changes or duplicates a chart, and how to open
 * it. A new chart is opened on its page.
 */
export function useSpecDialog() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [state, setState] = useState<SpecState>()
  const [loading, setLoading] = useState<ChartKey>()
  const [loadError, setLoadError] = useState<Error>()

  const open = (mode: SpecDialogMode) =>
    setState((s) => ({ mode, open: true, key: (s?.key ?? 0) + 1 }))

  /** Duplicates a chart from a list, which has no spec: it is loaded first. */
  const duplicate = async (key: ChartKey) => {
    setLoading(key)
    setLoadError(undefined)
    try {
      const chart = await queryClient.fetchQuery({
        queryKey: chartKeys.one(key),
        queryFn: () => fetchChart(key),
      })
      // A built-in chart is named in the language of the app.
      open({
        kind: 'duplicate',
        chart:
          typeof key === 'string'
            ? {
                ...chart,
                title: builtinTitle(t, key),
                description: t(`pages.${key}.description`),
              }
            : chart,
      })
    } catch (error) {
      setLoadError(
        new Error(
          t('chartPages.duplicateFailed', { message: (error as Error).message }),
        ),
      )
    } finally {
      setLoading(undefined)
    }
  }

  const dialog = state && (
    <ChartSpecDialog
      key={state.key}
      mode={state.mode}
      open={state.open}
      onClose={() => setState({ ...state, open: false })}
      onExited={() => setState(undefined)}
      onSaved={(chart: Chart) => {
        setState({ ...state, open: false })
        // A changed chart stays where it is, with the values in the URL.
        if (state.mode.kind !== 'edit') navigate(chartHref(keyOf(chart)))
      }}
    />
  )
  return { open, duplicate, loading, loadError, dialog }
}
