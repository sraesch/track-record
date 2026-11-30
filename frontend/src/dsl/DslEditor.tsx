import {
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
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
  keymap,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view'
import { useEffect, useLayoutEffect, useRef } from 'react'
import {
  complete,
  type DslCompletionKind,
  type DslFunctionName,
  type DslMode,
  type DslNames,
  type DslProblem,
  type DslTokenType,
  dslFunctions,
  tokenize,
} from './syntax'

// The expression editor of the derived metric DSL (ADR 0016): CodeMirror 6
// with the DSL's highlighting, completion of functions and metric names,
// and the backend's diagnostics underlined. Loaded lazily, as its own
// chunk, through ExpressionField.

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
  /** Texts of the completion list, translated by the caller. */
  kindLabel: (kind: DslCompletionKind) => string
  functionInfo: (name: DslFunctionName) => string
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

const isFunction = (name: string): name is DslFunctionName =>
  dslFunctions.some((f) => f.name === name)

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
      const { names, kindLabel, functionInfo, mode = 'metric' } = latest.current
      const before = context.state.sliceDoc(0, context.pos)
      const result = complete(before, names, context.explicit, mode)
      if (!result) return null
      return {
        from: result.from,
        options: result.options.map((option): Completion => ({
          label: option.label,
          apply: option.apply,
          type: completionTypes[option.kind],
          detail: kindLabel(option.kind),
          info:
            option.kind === 'function' && isFunction(option.label)
              ? `${dslFunctions.find((f) => f.name === option.label)?.signature ?? ''}\n${functionInfo(option.label)}`
              : undefined,
        })),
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
    return () => {
      editor.destroy()
      view.current = null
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
