import { X } from 'lucide-react'
import {
  type CSSProperties,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { HelpLink } from '../help/HelpLink'
import { IconButton, Portal } from '../ui'
import {
  type DslCompletionKind,
  type DslNames,
  dslFunctions,
  namedEntries,
} from './syntax'
import { sidePosition } from './referencePosition'
import { reference, useDslTexts } from './useDslTexts'
import './dsl.css'

export type ReferenceTab = 'metrics' | 'series' | 'derived' | 'functions' | 'syntax'

const tabs: readonly ReferenceTab[] = ['metrics', 'series', 'derived', 'functions', 'syntax']

/** An entry of the reference; `insert` is left out where nothing is inserted. */
export type ReferenceEntry = {
  code: string
  kind: DslCompletionKind | 'syntax'
  unit?: string
  text: string
  insert?: { text: string; back: number }
}

const syntaxExamples = [
  ['load_time', 'metric'],
  ['series.fps', 'series'],
  ['derived.throughput', 'derived'],
  ['`load time (cold)`', 'quoted'],
  ['500[ms]', 'unit'],
  ['+ - * / ^', 'operators'],
  ['from= to= interp=', 'noValue'],
] as const

type Props = {
  names: DslNames
  /** The element the panel goes beside. */
  anchor: RefObject<HTMLElement | null>
  onInsert: (text: string, back: number) => void
  onClose: () => void
}

/**
 * The DSL at a glance, next to an expression (FR-17a): the metrics, series
 * and derived metrics that exist with their units, the functions and the
 * syntax, searchable. Clicking an entry inserts it at the cursor. Not
 * modal: the expression stays editable while it is open.
 */
export function ReferencePanel({ names, anchor, onInsert, onClose }: Props) {
  const { t } = useTranslation()
  const texts = useDslTexts()
  const titleId = useId()
  const [tab, setTab] = useState<ReferenceTab>('metrics')
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDialogElement>(null)
  const [style, setStyle] = useState<CSSProperties>({})

  useLayoutEffect(() => {
    const update = () => {
      const field = anchor.current
      if (!field) return
      const beside = field.closest<HTMLElement>('[role="dialog"]') ?? field
      setStyle(
        sidePosition(beside.getBoundingClientRect(), {
          width: window.innerWidth,
          height: window.innerHeight,
        }),
      )
    }
    update()
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
  }, [anchor])

  useLayoutEffect(() => {
    search.current?.focus()
  }, [])

  // Escape closes the panel only, not a dialog it belongs to: handled on
  // the element, before React passes it up its tree.
  const closeRef = useRef(onClose)
  useLayoutEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    const element = panel.current
    if (!element) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      closeRef.current()
    }
    element.addEventListener('keydown', onKey)
    return () => element.removeEventListener('keydown', onKey)
  }, [])

  const entries = useMemo((): Record<ReferenceTab, ReferenceEntry[]> => {
    const named = namedEntries(names)
    const name = (option: (typeof named.metrics)[number]): ReferenceEntry => {
      const code = reference(option)
      return {
        code,
        kind: option.kind,
        ...(texts.unit(option) !== undefined ? { unit: texts.unit(option) } : {}),
        text:
          option.description ||
          t(
            option.kind === 'series'
              ? 'dsl.reference.series'
              : option.kind === 'derived'
                ? 'dsl.reference.derived'
                : 'dsl.reference.metric',
          ),
        insert: { text: code, back: 0 },
      }
    }
    return {
      metrics: named.metrics.map(name),
      series: named.series.map(name),
      derived: named.derived.map(name),
      functions: dslFunctions.map((f) => ({
        code: f.signature,
        kind: 'function',
        text: t(`dsl.functions.${f.name}`),
        insert: { text: `${f.name}()`, back: 1 },
      })),
      syntax: syntaxExamples.map(([code, key]) => ({
        code,
        kind: 'syntax',
        text: t(`dsl.reference.${key}`),
      })),
    }
  }, [names, t, texts])

  const needle = query.trim().toLowerCase()
  const matches = (entry: ReferenceEntry) =>
    !needle ||
    entry.code.toLowerCase().includes(needle) ||
    entry.text.toLowerCase().includes(needle)
  const shown = entries[tab].filter(matches)

  return (
    <Portal>
      <dialog
        ref={panel}
        open
        aria-labelledby={titleId}
        className="tr-dsl-reference ui-popover"
        style={style}
      >
        <div className="tr-dsl-reference-head">
          <div className="tr-dsl-reference-title">
            <h3 id={titleId} className="title-3 ui-heading">
              {t('dsl.referencePanel.title')}
            </h3>
            <span className="ui-inline-row">
              <HelpLink
                topic="expressionLanguage"
                subject={t('dsl.referencePanel.help')}
                newTab
              />
              <IconButton
                icon={X}
                size="sm"
                label={t('dsl.referencePanel.close')}
                onClick={onClose}
              />
            </span>
          </div>
          <input
            ref={search}
            type="search"
            className="g-input"
            aria-label={t('dsl.referencePanel.search')}
            placeholder={t('dsl.referencePanel.searchPlaceholder')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div role="tablist" className="tr-dsl-reference-tabs">
            {tabs.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className="tr-dsl-reference-tab"
                onClick={() => setTab(key)}
              >
                {t(`dsl.referencePanel.tabs.${key}`)}
                <span className="tr-dsl-reference-count">
                  {entries[key].filter(matches).length}
                </span>
              </button>
            ))}
          </div>
        </div>
        <ul role="tabpanel" className="tr-dsl-reference-list">
          {shown.map((entry) => (
            <li key={entry.code}>
              <Entry entry={entry} onInsert={onInsert} />
            </li>
          ))}
          {shown.length === 0 && (
            <li className="tr-dsl-reference-empty body ui-secondary">
              {needle
                ? t('dsl.referencePanel.empty', { query: query.trim() })
                : t('dsl.referencePanel.none')}
            </li>
          )}
        </ul>
        <p className="tr-dsl-reference-hint small ui-secondary">
          {t('dsl.referencePanel.hint')}
        </p>
      </dialog>
    </Portal>
  )
}

function Entry({
  entry,
  onInsert,
}: {
  entry: ReferenceEntry
  onInsert: (text: string, back: number) => void
}) {
  const { t } = useTranslation()
  const content = (
    <>
      <span className="tr-dsl-reference-line">
        <code className="tr-dsl-reference-code">{entry.code}</code>
        {entry.unit !== undefined && (
          <span className="tr-dsl-reference-unit">{entry.unit}</span>
        )}
        {entry.kind !== 'syntax' && (
          <span className={`tr-dsl-kind tr-dsl-kind-${entry.kind}`}>
            {t(`dsl.kinds.${entry.kind}`)}
          </span>
        )}
      </span>
      <span className="tr-dsl-reference-text">{entry.text}</span>
    </>
  )
  const insert = entry.insert
  if (!insert) return <div className="tr-dsl-reference-entry">{content}</div>
  return (
    <button
      type="button"
      className="tr-dsl-reference-entry"
      title={t('dsl.referencePanel.insert', { code: insert.text })}
      onClick={() => onInsert(insert.text, insert.back)}
    >
      {content}
    </button>
  )
}
