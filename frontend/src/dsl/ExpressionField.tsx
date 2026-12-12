import { BookOpen, TriangleAlert } from 'lucide-react'
import { lazy, Suspense, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorBoundary } from '../pages/ErrorBoundary'
import { Button, Skeleton } from '../ui'
import type { DslEditorProps, DslInsert } from './DslEditor'
import { ReferencePanel } from './ReferencePanel'
import {
  type DslMode,
  type DslNames,
  type DslProblem,
  seriesFixes,
} from './syntax'
import { useDslTexts } from './useDslTexts'
import './dsl.css'

// CodeMirror is loaded with the first expression editor a page shows, as
// its own chunk (ADR 0016, vite.config.ts).
const DslEditor = lazy(() =>
  import('./DslEditor').then((module) => ({ default: module.DslEditor })),
)

/** Height of the editor with three lines, for its placeholder. */
const editorHeight = 70

type Props = {
  label: string
  value: string
  onChange: (value: string) => void
  problems: readonly DslProblem[]
  names: DslNames
  /** What the expression computes with; `metric` by default. */
  mode?: DslMode
  /** Help below the editor. */
  helperText?: string
  /** Id of more elements that describe the field, e.g. its problems. */
  describedBy?: string
  invalid?: boolean
}

/**
 * A DSL expression with a visible label (FR-17a), laid out like a Graphite
 * field. Metric expressions get a reference of what can be written, and a
 * fix where a metric stored as a series is written as a scalar. If the
 * editor cannot be loaded (e.g. after a release replaced its chunk), a
 * plain text area takes its place, so the expression can still be edited.
 */
export function ExpressionField({
  label,
  value,
  onChange,
  problems,
  names,
  mode,
  helperText,
  describedBy,
  invalid,
}: Props) {
  const { t } = useTranslation()
  const texts = useDslTexts()
  const labelId = useId()
  const helperId = useId()
  const fixId = useId()
  const field = useRef<HTMLDivElement>(null)
  const insertRef = useRef<DslInsert | null>(null)
  const [reference, setReference] = useState(false)
  const metric = (mode ?? 'metric') === 'metric'

  // Fixes only where the server sees a problem too.
  const fixes = useMemo(
    () =>
      metric
        ? seriesFixes(value, names).filter((fix) =>
            problems.some((p) => p.from < fix.to && fix.from < Math.max(p.to, p.from + 1)),
          )
        : [],
    [metric, value, names, problems],
  )

  const describedByIds =
    [helperText ? helperId : undefined, fixes.length > 0 ? fixId : undefined, describedBy]
      .filter(Boolean)
      .join(' ') || undefined

  const insert = (text: string, back: number) => {
    if (insertRef.current) insertRef.current(text, back)
    // The plain text area (no editor): at the end.
    else onChange(value + text)
  }

  const editorProps: DslEditorProps = {
    value,
    onChange,
    problems,
    names,
    mode,
    labelledBy: labelId,
    describedBy: describedByIds,
    invalid,
    texts,
    insertRef,
  }

  return (
    <div ref={field} className="g-field">
      <div className="tr-dsl-label-row">
        <div id={labelId} className="g-label">
          {label}
        </div>
        {metric && (
          <Button
            variant="ghost"
            size="sm"
            icon={BookOpen}
            aria-expanded={reference}
            onClick={() => setReference((open) => !open)}
          >
            {t('dsl.referencePanel.open')}
          </Button>
        )}
      </div>
      <ErrorBoundary
        fallback={() => (
          <span
            className="g-input ui-textarea ui-mono-input"
            {...(invalid ? { 'data-invalid': '' } : {})}
          >
            <textarea
              rows={3}
              value={value}
              onChange={(event) => onChange(event.target.value)}
              aria-labelledby={labelId}
              aria-describedby={describedByIds}
              aria-invalid={invalid || undefined}
              spellCheck={false}
            />
          </span>
        )}
      >
        <Suspense
          fallback={
            <Skeleton height={editorHeight} label={t('common.loading')} />
          }
        >
          <DslEditor {...editorProps} />
        </Suspense>
      </ErrorBoundary>
      {fixes.length > 0 && (
        <div className="tr-dsl-fix small">
          <TriangleAlert size={14} aria-hidden />
          <span id={fixId}>{t('dsl.fix.series', { name: fixes[0]?.name })}</span>
          {fixes.map((fix) => (
            <Button
              key={fix.from}
              size="sm"
              onClick={() =>
                onChange(value.slice(0, fix.from) + fix.replacement + value.slice(fix.to))
              }
            >
              {t('dsl.fix.apply', { replacement: fix.replacement })}
            </Button>
          ))}
        </div>
      )}
      {helperText && (
        <span id={helperId} className="g-help">
          {helperText}
        </span>
      )}
      {reference && (
        <ReferencePanel
          names={names}
          anchor={field}
          onInsert={insert}
          onClose={() => setReference(false)}
        />
      )}
    </div>
  )
}
