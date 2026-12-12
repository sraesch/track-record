import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { HelpLink } from '../../help/HelpLink'
import { useDebouncedValue } from '../../pages/useDebouncedValue'
import { Alert, Button, Dialog, Spinner, TextArea } from '../../ui'
import { useChartValidation } from '../pages/queries'
import { ProblemList } from '../run/ChartRunView'
import { toEditorSpec } from './model/graph'
import type { ChartProblem, EditorSpec } from './model/types'

/** Pause in typing after which the spec is checked. */
const validationDelay = 400

// Read out when it changes, without interrupting what is typed.
const politeRole = 'status'

type Parsed =
  | { spec: EditorSpec }
  | { error: 'json'; message: string }
  | { error: 'chart' }
  | { error: 'duplicate'; id: string }

function parseSpec(text: string): Parsed {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    return { error: 'json', message: (error as Error).message }
  }
  const spec = toEditorSpec(value)
  if (!spec) return { error: 'chart' }
  // The editor finds nodes by id: two of one id could not be told apart in
  // the forms (renaming or removing one would change both).
  const seen = new Set<string>()
  for (const node of spec.nodes) {
    if (seen.has(node.id)) return { error: 'duplicate', id: node.id }
    seen.add(node.id)
  }
  return { spec }
}

type Props = {
  open: boolean
  spec: EditorSpec
  onClose: () => void
  onExited?: () => void
  /** The spec as typed; the editor takes it as its graph. */
  onApply: (spec: EditorSpec) => void
}

/**
 * The spec of the chart being edited as JSON (docs/rest/chart-spec.md, "Spec"),
 * checked by the server while typing. Applying it replaces the graph in the
 * editor; saving is still the editor's.
 */
export function SpecJsonDialog({ open, spec, onClose, onExited, onApply }: Props) {
  const { t } = useTranslation()
  const initial = useMemo(() => JSON.stringify(spec, null, 2), [spec])
  const [text, setText] = useState(initial)
  const parsed = useMemo(() => parseSpec(text), [text])
  const debounced = useDebouncedValue(parsed, validationDelay)
  const validation = useChartValidation('spec' in debounced ? debounced.spec : undefined)
  const checked = validation.data
  // The result is for the text as it is now, not for an earlier one.
  const current = debounced === parsed && !validation.isPlaceholderData

  return (
    <Dialog
      open={open}
      title={t('chartEditor.json.title')}
      size="lg"
      onClose={onClose}
      onExited={onExited}
      onSubmit={(event) => {
        event.preventDefault()
        if ('spec' in parsed) onApply(parsed.spec)
      }}
      actions={
        <>
          {/* A new tab: the text in the dialog would be lost. */}
          <HelpLink topic="chartSpec" subject={t('chartEditor.json.specHelp')} newTab />
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={!('spec' in parsed)}>
            {t('chartEditor.json.apply')}
          </Button>
        </>
      }
    >
      <TextArea
        label={t('chartPages.spec.label')}
        help={t('chartEditor.json.help')}
        error={
          'error' in parsed
            ? parsed.error === 'chart'
              ? t('chartEditor.json.notChart')
              : parsed.error === 'duplicate'
                ? t('chartEditor.json.duplicateId', { id: parsed.id })
                : t('chartPages.spec.notJson', { message: parsed.message })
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
    </Dialog>
  )
}

type CheckProps = {
  pending: boolean
  wellFormed: boolean | undefined
  valid: boolean | undefined
  problems: readonly ChartProblem[]
  show: boolean
}

/** What the server says about the spec: whether it can be saved and run. */
export function SpecCheck({ pending, wellFormed, valid, problems, show }: CheckProps) {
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
