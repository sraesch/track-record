import { RotateCcw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { Button, Stack } from '../../ui'
import { varErrorText } from './errors'
import { VariableInput } from './VariableInput'
import {
  type Draft,
  draftOf,
  emptyDraft,
  isEmptyDraft,
  parseDraft,
  prefix,
  urlDraft,
  type Values,
  type VarError,
  type Variable,
  withValues,
} from './variables'
import './variables.css'

type Props = {
  variables: readonly Variable[]
  /** Names the form for screen readers, e.g. "Variables of Load time". */
  label: string
}

/**
 * The values of the variables of a chart or dashboard (FR-25). They live
 * in the URL (`?v.<name>=`, FR-21): Apply writes them there, which runs
 * the chart again, and a link shows the same view. A value equal to the
 * default is left out of the URL.
 */
export function VariableForm({ variables, label }: Props) {
  const [searchParams] = useSearchParams()
  // The form starts again from the URL whenever its values change there
  // (Apply, Back, a link), and when the variables change (a new revision).
  const key = useMemo(() => {
    const params = new URLSearchParams()
    for (const [name, value] of searchParams) {
      if (name.startsWith(prefix)) params.append(name, value)
    }
    return `${params.toString()} ${JSON.stringify(variables)}`
  }, [searchParams, variables])
  return <Form key={key} variables={variables} label={label} />
}

function initialDraft(variable: Variable, params: URLSearchParams): Draft {
  return (
    urlDraft(variable, params) ??
    (variable.default !== undefined
      ? draftOf(variable, variable.default)
      : emptyDraft(variable))
  )
}

function Form({ variables, label }: Props) {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(
      variables.map((v) => [v.name, initialDraft(v, searchParams)]),
    ),
  )
  // Errors show once Apply was tried, then follow the typing; values in
  // the URL that do not fit show theirs at once.
  const [tried, setTried] = useState(() =>
    variables.some((v) => {
      const draft = urlDraft(v, searchParams)
      return draft !== undefined && 'error' in parseDraft(v, draft)
    }),
  )
  const errors = useMemo(() => {
    const out: Record<string, VarError> = {}
    for (const variable of variables) {
      const draft = drafts[variable.name] ?? ''
      if (variable.default === undefined && isEmptyDraft(variable, draft)) {
        continue
      }
      const parsed = parseDraft(variable, draft)
      if ('error' in parsed) out[variable.name] = parsed.error
    }
    return out
  }, [variables, drafts])
  const hasUrlValues = [...searchParams.keys()].some((key) =>
    key.startsWith(prefix),
  )

  // Fields changed since the form was filled from the URL.
  const [edited, setEdited] = useState<ReadonlySet<string>>(() => new Set())

  const apply = () => {
    setTried(true)
    if (Object.keys(errors).length > 0) return
    const values: Values = {}
    for (const variable of variables) {
      const draft = drafts[variable.name] ?? ''
      // A variable without a default that is left empty gets no value: the
      // chart then asks for one instead of running with an empty one. An
      // empty value the URL gave (e.g. `v.tags=`, the empty list) stays
      // while its field is not edited.
      const fromUrl =
        !edited.has(variable.name) &&
        urlDraft(variable, searchParams) !== undefined
      if (
        variable.default === undefined &&
        !fromUrl &&
        isEmptyDraft(variable, draft)
      ) {
        continue
      }
      const parsed = parseDraft(variable, draft)
      if ('value' in parsed) values[variable.name] = parsed.value
    }
    const next = withValues(searchParams, variables, values)
    // The same values again add no entry to the history.
    if (next.toString() !== searchParams.toString()) setSearchParams(next)
  }

  return (
    <form
      className="tr-variables"
      aria-label={label}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        apply()
      }}
    >
      <div className="tr-variables-fields">
        {variables.map((variable) => {
          const error = errors[variable.name]
          return (
            <div key={variable.name} className="tr-variables-field">
              <VariableInput
                variable={variable}
                draft={drafts[variable.name] ?? emptyDraft(variable)}
                onChange={(draft) => {
                  setEdited((e) => new Set(e).add(variable.name))
                  setDrafts((d) => ({ ...d, [variable.name]: draft }))
                }}
                error={tried && error ? varErrorText(t, error) : undefined}
                required={variable.default === undefined}
              />
            </div>
          )
        })}
      </div>
      <Stack row gap={2}>
        <Button type="submit" variant="primary" size="sm">
          {t('variables.apply')}
        </Button>
        {hasUrlValues && (
          <Button
            variant="ghost"
            size="sm"
            icon={RotateCcw}
            onClick={() => setSearchParams(withValues(searchParams, [], {}))}
          >
            {t('variables.reset')}
          </Button>
        )}
      </Stack>
    </form>
  )
}
