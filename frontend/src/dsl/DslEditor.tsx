import {
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  startCompletion,
} from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import {
  Compartment,
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField,
} from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  hoverTooltip,
  keymap,
  placeholder,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view'
import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react'
import { type DslInfo, infoNode } from './info'
import {
  complete,
  type DslCompletionKind,
  type DslCompletionOption,
  type DslMode,
  type DslNames,
  type DslProblem,
  type DslTokenType,
  describeAt,
  tokenize,
} from './syntax'

// The expression editor of the derived metric DSL (ADR 0016): CodeMirror 6
// with the DSL's highlighting, completion of functions and metric names
// (grouped, with units and a description of the selected one), a tooltip
// on functions and names, and the backend's diagnostics underlined. Loaded
// lazily, as its own chunk, through ExpressionField.

export type { DslInfo } from './info'

/** Texts of the editor, translated by the caller. */
export type DslEditorTexts = {
  /** Shown after a name in the completion list, e.g. its unit. */
  detail: (option: DslCompletionOption) => string
  /** Heading of the options of `kind`. */
  section: (kind: DslCompletionKind) => string
  /** What to say about an option or the name under the pointer. */
  info: (option: DslCompletionOption) => DslInfo | null
  /** Shown in the empty editor. */
  placeholder: string
}

/** Puts text at the cursor (in place of the selection), the cursor `back` characters before its end. */
export type DslInsert = (text: string, back?: number) => void

export type DslEditorProps = {
  value: string
  onChange: (value: string) => void
  /** Problems of `value` (not of an older text), by UTF-16 index. */
  problems: readonly DslProblem[]
  /** Names offered by completion. */
  names: DslNames
  /** What the expression computes with; `metric` by default. */
  mode?: DslMode
  /** Id of the visible label. */
  labelledBy: string
  /** Ids of the help text and the list of problems. */
  describedBy?: string
  invalid?: boolean
  texts: DslEditorTexts
  /** Set to a function that inserts text at the cursor, e.g. from a reference. */
  insertRef?: RefObject<DslInsert | null>
}

// Graphite's tokens as CSS variables (graphite/styles/tokens.css), so the
// editor follows the color scheme without being rebuilt. It looks like a
// Graphite input (g-input): same background, border, radius and focus ring.
const theme = EditorView.theme({
  '&': {
    fontSize: '13px',
    color: 'var(--text-primary)',
    backgroundColor: 'var(--bg-100)',
    border: '1px solid var(--border-control)',
    borderRadius: 'var(--radius-sm)',
  },
  '&:hover': { borderColor: 'var(--text-muted)' },
  '&.cm-focused': {
    outline: '2px solid var(--focus-ring)',
    outlineOffset: '1px',
    borderColor: 'var(--accent)',
  },
  '&.dsl-invalid, &.dsl-invalid.cm-focused': {
    borderColor: 'var(--danger)',
  },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '20px' },
  '.cm-content': {
    padding: '4px 0',
    // Three lines.
    minHeight: '68px',
    caretColor: 'var(--text-primary)',
  },
  '.cm-line': { padding: '0 var(--space-2)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--text-primary)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':
    { backgroundColor: 'color-mix(in srgb, var(--accent) 28%, transparent)' },
  '.cm-tooltip': {
    backgroundColor: 'var(--bg-300)',
    color: 'var(--text-primary)',
    border: 'none',
    borderRadius: 'var(--radius-md)',
    boxShadow: 'var(--shadow-popover)',
    fontFamily: 'var(--font-sans)',
    fontSize: '13px',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': {
    fontFamily: 'var(--font-mono)',
    padding: 'var(--space-1)',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
    padding: '2px var(--space-2)',
    borderRadius: 'var(--radius-sm)',
    lineHeight: '20px',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
    backgroundColor: 'var(--bg-400)',
    color: 'var(--text-primary)',
  },
  '.cm-completionDetail': {
    color: 'var(--text-secondary)',
    fontStyle: 'normal',
    marginLeft: '1em',
  },
  '.cm-completionInfo': {
    fontFamily: 'inherit',
    fontSize: '12px',
    lineHeight: '16px',
    maxWidth: '320px',
    padding: 'var(--space-1) var(--space-2)',
  },
  '.cm-placeholder': { color: 'var(--text-muted)' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > completion-section': {
    fontFamily: 'var(--font-sans)',
    fontSize: '11px',
    lineHeight: '16px',
    fontWeight: 600,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
    padding: 'var(--space-2) var(--space-2) 2px',
    borderBottom: 'none',
    opacity: 1,
  },
  '.cm-tooltip.cm-tooltip-hover, .cm-tooltip.cm-completionInfo': {
    padding: 'var(--space-2) var(--space-3)',
    maxWidth: '360px',
  },
  '.dsl-info': {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-1)',
    fontSize: '12px',
    lineHeight: '18px',
  },
  '.dsl-info-head': {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-2)',
    flexWrap: 'wrap',
  },
  '.dsl-info-title': { fontFamily: 'var(--font-mono)', fontWeight: 600 },
  '.dsl-info-signature': {
    fontFamily: 'var(--font-mono)',
    color: 'var(--text-secondary)',
  },
  '.dsl-info-text': { color: 'var(--text-secondary)', margin: 0 },
  '.dsl-info-rows': {
    display: 'grid',
    gridTemplateColumns: 'auto 1fr',
    gap: '0 var(--space-3)',
    margin: 0,
  },
  '.dsl-info-rows dt': { color: 'var(--text-muted)' },
  '.dsl-info-rows dd': { margin: 0, fontFamily: 'var(--font-mono)' },
  '.dsl-kind': {
    fontSize: '10px',
    lineHeight: '16px',
    fontWeight: 500,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    padding: '0 6px',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-secondary)',
    backgroundColor: 'var(--bg-400)',
  },
  '.dsl-kind-series': {
    color: 'var(--chart-1)',
    backgroundColor: 'color-mix(in srgb, var(--chart-1) 14%, transparent)',
  },
  '.dsl-kind-derived': {
    color: 'var(--chart-3)',
    backgroundColor: 'color-mix(in srgb, var(--chart-3) 14%, transparent)',
  },
  '.dsl-kind-function': {
    color: 'var(--chart-7)',
    backgroundColor: 'color-mix(in srgb, var(--chart-7) 14%, transparent)',
  },
  '.dsl-number': { color: 'var(--info)' },
  '.dsl-unit': { color: 'var(--success)' },
  '.dsl-keyword': { color: 'var(--accent-text)', fontWeight: 600 },
  '.dsl-function': { color: 'var(--chart-7)' },
  '.dsl-argument': { color: 'var(--text-secondary)', fontStyle: 'italic' },
  '.dsl-operator': { color: 'var(--text-secondary)' },
  '.dsl-invalid': { color: 'var(--danger)' },
  '.dsl-problem': {
    textDecoration: 'underline wavy var(--danger)',
    textUnderlineOffset: '3px',
    textDecorationSkipInk: 'none',
  },
})

const tokenMarks: Record<DslTokenType, Decoration | null> = {
  number: Decoration.mark({ class: 'dsl-number' }),
  unit: Decoration.mark({ class: 'dsl-unit' }),
  keyword: Decoration.mark({ class: 'dsl-keyword' }),
  function: Decoration.mark({ class: 'dsl-function' }),
  argument: Decoration.mark({ class: 'dsl-argument' }),
  operator: Decoration.mark({ class: 'dsl-operator' }),
  invalid: Decoration.mark({ class: 'dsl-invalid' }),
  name: null,
  punctuation: null,
}

type Highlight = { mode: DslMode; inputs: readonly string[] }

function highlightTokens(text: string, how: Highlight): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>()
  for (const token of tokenize(text, how.mode, how.inputs)) {
    const mark = tokenMarks[token.type]
    if (mark) builder.add(token.from, token.to, mark)
  }
  return builder.finish()
}

/** Asks the highlighting to run again: the mode or the inputs changed. */
const rehighlight = StateEffect.define<null>()

/**
 * Highlighting with the DSL's tokenizer (syntax.ts), on every change of the
 * text, and when the mode or the names of the inputs change (they arrive
 * with the validation of the graph, after the editor is shown).
 */
const highlighting = (how: () => Highlight) =>
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) {
        this.decorations = highlightTokens(view.state.doc.toString(), how())
      }
      update(update: ViewUpdate) {
        const again = update.transactions.some((tr) =>
          tr.effects.some((e) => e.is(rehighlight)),
        )
        if (update.docChanged || again) {
          this.decorations = highlightTokens(update.state.doc.toString(), how())
        }
      }
    },
    { decorations: (plugin) => plugin.decorations },
  )

const highlightOf = (props: DslEditorProps): Highlight => ({
  mode: props.mode ?? 'metric',
  inputs: (props.names.inputs ?? []).map((i) => i.name),
})

const setProblems = StateEffect.define<readonly DslProblem[]>()

/** The problems underlined, at least one character each. */
function problemMarks(
  length: number,
  problems: readonly DslProblem[],
): DecorationSet {
  if (length === 0) return Decoration.none
  return Decoration.set(
    problems.map((problem) => {
      let from = Math.min(problem.from, length)
      let to = Math.min(Math.max(problem.to, from), length)
      if (from === to) {
        if (to < length) to += 1
        else from -= 1
      }
      return Decoration.mark({
        class: 'dsl-problem',
        attributes: { title: problem.message },
      }).range(from, to)
    }),
    true,
  )
}

const problemField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, transaction) {
    let next = marks.map(transaction.changes)
    for (const effect of transaction.effects) {
      if (effect.is(setProblems)) {
        next = problemMarks(transaction.state.doc.length, effect.value)
      }
    }
    return next
  },
  provide: (field) => EditorView.decorations.from(field),
})

const completionTypes: Record<DslCompletionKind, string> = {
  function: 'function',
  metric: 'variable',
  series: 'variable',
  derived: 'variable',
  keyword: 'keyword',
  value: 'constant',
  attribute: 'property',
  column: 'variable',
}

/** Order of the groups in the completion list. */
const sectionRank: Record<DslCompletionKind, number> = {
  value: 0,
  series: 1,
  metric: 2,
  derived: 3,
  column: 4,
  attribute: 5,
  function: 6,
  keyword: 7,
}

function contentAttributes(props: DslEditorProps) {
  const attributes: Record<string, string> = {
    'aria-labelledby': props.labelledBy,
    'aria-invalid': props.invalid ? 'true' : 'false',
    spellcheck: 'false',
    autocapitalize: 'off',
    autocorrect: 'off',
  }
  if (props.describedBy) attributes['aria-describedby'] = props.describedBy
  return [
    EditorView.contentAttributes.of(attributes),
    EditorView.editorAttributes.of({
      class: props.invalid ? 'dsl-invalid' : '',
    }),
  ]
}

export function DslEditor(props: DslEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const attributes = useRef(new Compartment())
  // Read by the editor's callbacks, so they always see the latest props
  // without reconfiguring the editor.
  const latest = useRef(props)
  useLayoutEffect(() => {
    latest.current = props
  })

  useEffect(() => {
    const source = (context: CompletionContext): CompletionResult | null => {
      const { names, texts, mode = 'metric' } = latest.current
      const before = context.state.sliceDoc(0, context.pos)
      const result = complete(before, names, context.explicit, mode)
      if (!result) return null
      return {
        from: result.from,
        options: result.options.map((option): Completion => {
          const info = texts.info(option)
          return {
            label: option.label,
            apply: option.apply,
            type: completionTypes[option.kind],
            detail: texts.detail(option),
            section: {
              name: texts.section(option.kind),
              rank: sectionRank[option.kind],
            },
            ...(info ? { info: () => infoNode(info) } : {}),
          }
        }),
        // Attribute names have dots (`run.started_at`).
        validFor: mode === 'metric' ? /^[\w ]*$/ : /^[\w.]*$/,
      }
    }

    const editor = new EditorView({
      parent: host.current ?? undefined,
      state: EditorState.create({
        doc: latest.current.value,
        extensions: [
          history(),
          closeBrackets(),
          autocompletion({ override: [source], icons: false }),
          // What can be written shows when the empty field gets the focus.
          EditorView.domEventHandlers({
            focus: (_event, view) => {
              if (view.state.doc.length === 0) {
                setTimeout(() => startCompletion(view))
              }
            },
          }),
          hoverTooltip((view, pos) => {
            const { names, texts, mode = 'metric' } = latest.current
            const hover = describeAt(view.state.doc.toString(), pos, names, mode)
            const info = hover && texts.info(hover)
            if (!hover || !info) return null
            return {
              pos: hover.from,
              end: hover.to,
              above: true,
              create: () => ({ dom: infoNode(info) }),
            }
          }),
          placeholder(latest.current.texts.placeholder),
          keymap.of([
            ...closeBracketsKeymap,
            ...completionKeymap,
            ...historyKeymap,
            ...defaultKeymap,
          ]),
          EditorView.lineWrapping,
          highlighting(() => highlightOf(latest.current)),
          problemField,
          theme,
          attributes.current.of(contentAttributes(latest.current)),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              latest.current.onChange(update.state.doc.toString())
            }
          }),
        ],
      }),
    })
    view.current = editor
    const insertRef = latest.current.insertRef
    if (insertRef) {
      insertRef.current = (text, back = 0) => {
        const { from, to } = editor.state.selection.main
        editor.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length - back },
          scrollIntoView: true,
        })
      }
    }
    return () => {
      editor.destroy()
      view.current = null
      if (insertRef) insertRef.current = null
    }
  }, [])

  // Text set from outside (a version to start from, a reset).
  const { value, problems, labelledBy, describedBy, invalid } = props
  useEffect(() => {
    const editor = view.current
    if (!editor) return
    const current = editor.state.doc.toString()
    if (value !== current) {
      editor.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      })
    }
  }, [value])

  useEffect(() => {
    view.current?.dispatch({ effects: setProblems.of(problems) })
  }, [problems])

  const how = highlightOf(props)
  const howKey = `${how.mode}:${how.inputs.join(',')}`
  useEffect(() => {
    view.current?.dispatch({ effects: rehighlight.of(null) })
  }, [howKey])

  useEffect(() => {
    view.current?.dispatch({
      effects: attributes.current.reconfigure(
        contentAttributes(latest.current),
      ),
    })
  }, [labelledBy, describedBy, invalid])

  return <div ref={host} style={{ minWidth: 0 }} />
}
