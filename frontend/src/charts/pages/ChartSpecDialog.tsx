import { TextField } from '@graphite/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useBlocker } from 'react-router'
import { ApiError } from '../../api/client'
import { ConfirmDialog } from '../../pages/ConfirmDialog'
import { useDebouncedValue } from '../../pages/useDebouncedValue'
import { Alert, Button, Dialog, Spinner, TextArea } from '../../ui'
import { ProblemList } from '../run/ChartRunView'
import {
  type Chart,
  type Spec,
  useChartValidation,
  useCreateChart,
  useUpdateChart,
} from './queries'
import { templateSpec } from './chartModel'
import './chartPages.css'
import type { Saved } from './chartModel'

/** Pause in typing after which the spec is checked. */
const validationDelay = 400

/** What the dialog does: create a chart, change one or save a copy. */
export type SpecDialogMode =
  | { kind: 'create' }
  | { kind: 'edit'; chart: Saved<Chart> }
  | { kind: 'duplicate'; chart: Chart }

type Props = {
  mode: SpecDialogMode
  open: boolean
  onClose: () => void
  onExited?: () => void
  /** Called with the saved chart. */
  onSaved: (chart: Chart) => void
}

// Read out when it changes, without interrupting what is typed.
const politeRole = 'status'

const pretty = (spec: unknown) => JSON.stringify(spec, null, 2)

type Parsed = { spec: Spec } | { error: string }

function parseSpec(text: string): Parsed {
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return { error: 'object' }
    }
    return { spec: value as Spec }
  } catch (error) {
    return { error: (error as Error).message }
  }
}

/**
 * Creates or changes a chart with its spec as JSON (ADR 0022, "Spec").
 * The node graph editor (#33) replaces the JSON field. The server checks
 * the spec while typing: only a well-formed spec can be saved, and one
 * with other problems is saved but cannot run until they are fixed.
 */
export function ChartSpecDialog({
  mode,
  open,
  onClose,
  onExited,
  onSaved,
}: Props) {
  const { t } = useTranslation()
  const initial = useMemo(() => {
    switch (mode.kind) {
      case 'create':
        return { title: '', description: '', spec: pretty(templateSpec) }
      case 'edit':
        return {
          title: mode.chart.title,
          description: mode.chart.description,
          spec: pretty(mode.chart.spec),
        }
      case 'duplicate':
        return {
          title: t('chartPages.copyOf', { title: mode.chart.title }),
          description: mode.chart.description,
          spec: pretty(mode.chart.spec),
        }
    }
  }, [mode, t])
  const [title, setTitle] = useState(initial.title)
  const [description, setDescription] = useState(initial.description)
  const [text, setText] = useState(initial.spec)
  const [discarding, setDiscarding] = useState(false)
  const create = useCreateChart()
  const update = useUpdateChart()
  const save = mode.kind === 'edit' ? update : create

  const parsed = useMemo(() => parseSpec(text), [text])
  const debounced = useDebouncedValue(parsed, validationDelay)
  const validation = useChartValidation(
    'spec' in debounced ? debounced.spec : undefined,
  )
  const checked = validation.data
  // The result is for the text as it is now, not for an earlier one.
  const current = debounced === parsed && !validation.isPlaceholderData

  const dirty =
    title !== initial.title ||
    description !== initial.description ||
    text !== initial.spec
  // Leaving the page with changes asks first, as closing the dialog does:
  // the browser's Back, reloading or closing the tab. Saving leaves on
  // purpose.
  const guarded = open && dirty
  const leaving = useRef(false)
  useEffect(() => {
    if (!guarded) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [guarded])
  const blocker = useBlocker(() => guarded && !leaving.current)
  const saved = (chart: Chart) => {
    leaving.current = true
    onSaved(chart)
  }

  const notWellFormed = current && checked?.well_formed === false
  const canSave =
    title.trim() !== '' && 'spec' in parsed && !notWellFormed && !save.isPending

  const submit = () => {
    if (!canSave || !('spec' in parsed)) return
    // Saving a chart unchanged would only add a copy of its revision.
    if (
      mode.kind === 'edit' &&
      title.trim() === mode.chart.title &&
      description.trim() === mode.chart.description &&
      JSON.stringify(parsed.spec) === JSON.stringify(mode.chart.spec)
    ) {
      onClose()
      return
    }
    const body = {
      title: title.trim(),
      description: description.trim(),
      spec: parsed.spec,
    }
    if (mode.kind === 'edit') {
      update.mutate(
        { id: mode.chart.id, body: { ...body, based_on: mode.chart.revision } },
        { onSuccess: saved },
      )
    } else {
      create.mutate(body, { onSuccess: saved })
    }
  }
  const close = () => (dirty ? setDiscarding(true) : onClose())

  const titleText =
    mode.kind === 'edit'
      ? t('chartPages.spec.editTitle', { title: mode.chart.title })
      : mode.kind === 'duplicate'
        ? t('chartPages.spec.duplicateTitle', { title: mode.chart.title })
        : t('chartPages.spec.createTitle')

  return (
    <>
      <Dialog
        open={open}
        title={titleText}
        size="lg"
        onClose={save.isPending ? undefined : close}
        onExited={onExited}
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
        actions={
          <>
            <Button variant="ghost" onClick={close} disabled={save.isPending}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!canSave}
              loading={save.isPending}
            >
              {t('common.save')}
            </Button>
          </>
        }
      >
        <TextField
          label={t('chartPages.columns.title')}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
          autoComplete="off"
        />
        <TextArea
          label={t('chartPages.columns.description')}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={2}
        />
        <TextArea
          label={t('chartPages.spec.label')}
          help={t('chartPages.spec.help')}
          error={
            'error' in parsed
              ? parsed.error === 'object'
                ? t('chartPages.spec.notObject')
                : t('chartPages.spec.notJson', { message: parsed.error })
              : undefined
          }
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={16}
          spellCheck={false}
          className="ui-mono-input tr-chart-spec"
        />
        <SpecCheck
          pending={'spec' in parsed && (!current || validation.isFetching)}
          wellFormed={checked?.well_formed}
          valid={checked?.valid}
          problems={current ? (checked?.problems ?? []) : []}
          show={'spec' in parsed && checked !== undefined}
        />
        {'spec' in parsed && validation.isError && (
          <Alert tone="warning">
            {t('chartPages.spec.checkFailed', { message: validation.error.message })}
          </Alert>
        )}
        {save.isError && (
          <Alert tone="error">
            {save.error instanceof ApiError &&
            save.error.code === 'chart_changed'
              ? t('chartPages.changed')
              : save.error.message}
          </Alert>
        )}
      </Dialog>
      <ConfirmDialog
        open={discarding || blocker.state === 'blocked'}
        title={t('chartPages.spec.discardTitle')}
        confirmLabel={t('chartPages.spec.discard')}
        destructive
        onClose={() => {
          setDiscarding(false)
          if (blocker.state === 'blocked') blocker.reset()
        }}
        onConfirm={() => {
          setDiscarding(false)
          if (blocker.state === 'blocked') {
            leaving.current = true
            blocker.proceed()
          }
          onClose()
        }}
      >
        <p className="ui-text">{t('chartPages.spec.discardText')}</p>
      </ConfirmDialog>
    </>
  )
}

type CheckProps = {
  pending: boolean
  wellFormed: boolean | undefined
  valid: boolean | undefined
  problems: Parameters<typeof ProblemList>[0]['problems']
  show: boolean
}

/** What the server says about the spec: whether it can be saved and run. */
function SpecCheck({ pending, wellFormed, valid, problems, show }: CheckProps) {
  const { t } = useTranslation()
  if (pending) {
    return (
      <p className="ui-text ui-secondary ui-inline-row">
        <Spinner size={14} /> {t('chartPages.spec.checking')}
      </p>
    )
  }
  if (!show) return null
  if (wellFormed === false) {
    return (
      <Alert tone="error" title={t('chartPages.spec.malformed')}>
        <ProblemList problems={problems} />
      </Alert>
    )
  }
  if (valid === false) {
    return (
      <Alert tone="warning" title={t('chartPages.spec.invalid')}>
        <ProblemList problems={problems} />
      </Alert>
    )
  }
  return (
    <Alert tone="success" role={politeRole}>
      {t('chartPages.spec.valid')}
    </Alert>
  )
}
