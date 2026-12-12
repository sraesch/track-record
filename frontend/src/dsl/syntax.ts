// The derived metric DSL (ADR 0009) as the editor needs it: its functions,
// how names are written and where the backend's diagnostics point. Pure,
// without CodeMirror, so it is unit-tested and shared with the pages.

/** A function of the DSL; `signature` is code, the description is translated. */
export type DslFunction = {
  name: DslFunctionName
  signature: string
}

export type DslFunctionName =
  | 'abs'
  | 'log10'
  | 'sqrt'
  | 'min'
  | 'max'
  | 'clamp'
  | 'mean'
  | 'auc'
  | 'time_to'
  | 'rate'
  | 'cumsum'
  | 'log10_x'
  | 'moving_avg'
  | 'rekey'

/** Every function the backend knows (track-record-core::dsl::check). */
export const dslFunctions: readonly DslFunction[] = [
  { name: 'abs', signature: 'abs(x)' },
  { name: 'log10', signature: 'log10(x)' },
  { name: 'sqrt', signature: 'sqrt(x)' },
  { name: 'min', signature: 'min(a, b, …) · min(s, from=, to=)' },
  { name: 'max', signature: 'max(a, b, …) · max(s, from=, to=)' },
  { name: 'clamp', signature: 'clamp(v, lo, hi)' },
  { name: 'mean', signature: 'mean(s, from=, to=)' },
  { name: 'auc', signature: 'auc(s, from=, to=, interp=)' },
  { name: 'time_to', signature: 'time_to(s, threshold, from=, interp=)' },
  { name: 'rate', signature: 'rate(s)' },
  { name: 'cumsum', signature: 'cumsum(s)' },
  { name: 'log10_x', signature: 'log10_x(s)' },
  { name: 'moving_avg', signature: 'moving_avg(s, window)' },
  { name: 'rekey', signature: 'rekey(s, by, interp=)' },
]

const functionNames: ReadonlySet<string> = new Set(
  dslFunctions.map((f) => f.name),
)

/**
 * What an expression computes with (docs/rest/chart-spec.md, "Format 1"):
 * - `metric`: metrics of one sample (derived metrics, sources);
 * - `attributes`: numeric attributes of a frame (`param.width`), as derive
 *   expressions read them;
 * - `columns`: the columns of matched inputs (`a`, `a.mean`) and
 *   attributes, as combine expressions read them.
 */
export type DslMode = 'metric' | 'attributes' | 'columns'

/** The functions of attribute and column expressions (`SCALAR_FUNCTIONS`). */
export const scalarFunctions: readonly DslFunctionName[] = [
  'abs',
  'log10',
  'sqrt',
  'min',
  'max',
  'clamp',
]

/** The functions an expression of `mode` can call. */
export function functionsOf(mode: DslMode): readonly DslFunction[] {
  return mode === 'metric'
    ? dslFunctions
    : dslFunctions.filter((f) => scalarFunctions.includes(f.name))
}

/**
 * The first parts of attribute names (`chart::attributes`): `run.id`,
 * `param.width`, `attr.area`. A matched partner's attributes start with its
 * input name (`b.run.id`).
 */
export const attributePrefixes = [
  'run',
  'suite',
  'sut',
  'environment',
  'scenario',
  'device',
  'case_execution',
  'test_case',
  'sample',
  'asset',
  'param',
  'attr',
] as const

/**
 * How an expression names attribute `name`: the part after `param.` or
 * `asset.` in backticks where it is not a plain identifier
 * (``param.`frame size` ``).
 */
export function attributeReference(name: string): string {
  const match = /^((?:[A-Za-z_][A-Za-z0-9_]*\.)*?(?:param|asset)\.)(.*)$/.exec(name)
  if (!match) return name
  const [, head = '', rest = ''] = match
  return head + quoteName(rest)
}

/** Values of the `interp=` argument. */
export const interpolations = ['linear', 'step'] as const

/** Named arguments of the functions. */
export const namedArguments = ['from', 'to', 'interp'] as const

const plainName = /^[A-Za-z_][A-Za-z0-9_]*$/

/** A name as the DSL writes it: plain, or in backticks if it has other characters. */
export function quoteName(name: string): string {
  return plainName.test(name) ? name : `\`${name}\``
}

/** How an expression refers to a derived metric. */
export function derivedReference(name: string): string {
  return `derived.${quoteName(name)}`
}

/**
 * Whether the backend accepts `name` for a derived metric: not empty, no
 * spaces around it, no backtick (it could not be quoted).
 */
export function isValidDerivedName(name: string): boolean {
  return name.trim() !== '' && name === name.trim() && !name.includes('`')
}

/**
 * The index into `text` (UTF-16, as JavaScript strings count) of a UTF-8
 * byte offset, which is how the backend's diagnostics point into the
 * expression. Offsets past the end give the length.
 */
export function byteToIndex(text: string, byte: number): number {
  let bytes = 0
  let i = 0
  while (i < text.length && bytes < byte) {
    const code = text.codePointAt(i) ?? 0
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4
    i += code >= 0x10000 ? 2 : 1
  }
  return i
}

/** A problem in an expression, by UTF-16 index. */
export type DslProblem = { from: number; to: number; message: string }

/** The backend's diagnostics (byte offsets) as positions in `text`. */
export function toProblems(
  text: string,
  diagnostics: readonly { start: number; end: number; message: string }[],
): DslProblem[] {
  return diagnostics.map((d) => ({
    from: byteToIndex(text, d.start),
    to: byteToIndex(text, d.end),
    message: d.message,
  }))
}

// Tokens --------------------------------------------------------------------

export type DslTokenType =
  | 'number'
  | 'unit'
  | 'keyword'
  | 'function'
  | 'argument'
  | 'name'
  | 'operator'
  | 'punctuation'
  | 'invalid'

export type DslToken = { type: DslTokenType; from: number; to: number }

const patterns: [DslTokenType | null, RegExp][] = [
  [null, /^\s+/],
  ['number', /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/],
  // A unit annotation, `[ms]`; an unclosed one runs to the end.
  ['unit', /^\[[^\]]*\]?/],
  // A quoted name; an unclosed one runs to the end.
  ['name', /^`[^`]*`?/],
  ['name', /^[A-Za-z_][A-Za-z0-9_]*/],
  ['operator', /^[-+*/^=]/],
  ['punctuation', /^[(),.]/],
]

/**
 * Splits an expression into tokens for highlighting. Names are told apart
 * by what follows: `series.`/`derived.` prefixes are keywords, a name
 * before `(` is a function and one before `=` a named argument. Characters
 * the DSL does not know are `invalid`.
 */
export function tokenize(
  text: string,
  mode: DslMode = 'metric',
  inputs: readonly string[] = [],
): DslToken[] {
  const tokens: DslToken[] = []
  let at = 0
  while (at < text.length) {
    const rest = text.slice(at)
    let matched = false
    for (const [type, pattern] of patterns) {
      const match = pattern.exec(rest)
      if (!match) continue
      const to = at + match[0].length
      if (type) {
        tokens.push({ type: refine(type, match[0], text, to, mode, inputs), from: at, to })
      }
      at = to
      matched = true
      break
    }
    if (!matched) {
      tokens.push({ type: 'invalid', from: at, to: at + 1 })
      at += 1
    }
  }
  return tokens
}

function refine(
  type: DslTokenType,
  word: string,
  text: string,
  end: number,
  mode: DslMode,
  inputs: readonly string[],
): DslTokenType {
  if (type !== 'name' || word.startsWith('`')) return type
  const next = text.slice(end).trimStart()[0]
  // A prefix starts a name; after a dot it is part of one (`b.run.id`).
  const first = !/\.\s*$/.test(text.slice(0, end - word.length))
  if (mode === 'metric') {
    if ((word === 'series' || word === 'derived') && next === '.') {
      return 'keyword'
    }
    if (next === '(' && functionNames.has(word)) return 'function'
    if (next === '=') return 'argument'
    return type
  }
  if (
    first &&
    next === '.' &&
    ((attributePrefixes as readonly string[]).includes(word) ||
      (mode === 'columns' && inputs.includes(word)))
  ) {
    return 'keyword'
  }
  if (next === '(' && (scalarFunctions as readonly string[]).includes(word)) {
    return 'function'
  }
  return type
}

// Completion ----------------------------------------------------------------

/** What is known about an uploaded metric (from `GET /metrics`). */
export type DslMetricInfo = {
  unit: string
  description: string
  /** Scalar measurements are stored: it is written as `name`. */
  measurements: boolean
  /** Units of x of its stored series: it is written as `series.name`. */
  seriesX: readonly string[]
}

/** What is known about a derived metric. */
export type DslDerivedInfo = { unit: string; description: string }

export type DslNames = {
  /** Uploaded metrics (scalar and series). */
  metrics: readonly string[]
  /** Saved derived metrics. */
  derived: readonly string[]
  /**
   * Units, descriptions and how the metrics are stored, by name. Without
   * it every metric is offered as a scalar and after `series.`.
   */
  metricInfo?: Readonly<Record<string, DslMetricInfo>>
  /** Units and descriptions of the derived metrics, by name. */
  derivedInfo?: Readonly<Record<string, DslDerivedInfo>>
  /**
   * Attributes the expression can read (attribute and column modes);
   * `param.*` and `asset.*` stand for every parameter and asset.
   */
  attributes?: readonly string[]
  /**
   * Names of numeric parameters (the editor puts them after `param.` into
   * `attributes` for derive and combine).
   */
  parameters?: readonly string[]
  /** Matched inputs with their columns (column mode). */
  inputs?: readonly { name: string; columns: readonly string[] }[]
}

export type DslCompletionKind =
  | 'function'
  | 'metric'
  | 'series'
  | 'derived'
  | 'keyword'
  | 'value'
  | 'attribute'
  | 'column'

export type DslCompletionOption = {
  label: string
  /** Text inserted in place of the typed word. */
  apply: string
  kind: DslCompletionKind
  /** Unit of a metric, series (of y) or derived metric; `""` for none. */
  unit?: string
  /** Units of x of a series. */
  xUnits?: readonly string[]
  /** Description of a metric or derived metric. */
  description?: string
}

export type DslCompletion = {
  /** Start of the word the options replace. */
  from: number
  options: DslCompletionOption[]
}

/**
 * How a metric can be written: as a scalar (`name`), as a series
 * (`series.name`) or both. One that has no results yet, or of which
 * nothing is known, can be either.
 */
function storedAs(
  name: string,
  names_: DslNames,
): { scalar: boolean; series: boolean } {
  const info = names_.metricInfo?.[name]
  if (!info || (!info.measurements && info.seriesX.length === 0)) {
    return { scalar: true, series: true }
  }
  return { scalar: info.measurements, series: info.seriesX.length > 0 }
}

/** A metric as an option of `kind`, with what is known about it. */
function metricOption(
  name: string,
  kind: 'metric' | 'series',
  apply: string,
  names_: DslNames,
): DslCompletionOption {
  const info = names_.metricInfo?.[name]
  return {
    label: name,
    apply,
    kind,
    ...(info
      ? {
          unit: info.unit,
          description: info.description,
          ...(kind === 'series' ? { xUnits: info.seriesX } : {}),
        }
      : {}),
  }
}

function derivedOption(
  name: string,
  apply: string,
  names_: DslNames,
): DslCompletionOption {
  const info = names_.derivedInfo?.[name]
  return {
    label: name,
    apply,
    kind: 'derived',
    ...(info ? { unit: info.unit, description: info.description } : {}),
  }
}

/**
 * Names as options. In an open backtick the option completes the quoted
 * name (and closes it); otherwise it is quoted where it needs to be.
 */
const quotedOrNot = (name: string, quoted: boolean) =>
  quoted ? `${name}\`` : quoteName(name)

/**
 * The series a metric expression can name after `series.`, the scalars
 * it can name bare and the derived metrics after `derived.`, with what is
 * known about them. Shared by completion and the reference.
 */
export function namedEntries(
  names_: DslNames,
  quoted = false,
): {
  series: DslCompletionOption[]
  metrics: DslCompletionOption[]
  derived: DslCompletionOption[]
} {
  const series = names_.metrics
    .filter((name) => storedAs(name, names_).series)
    .map((name) =>
      metricOption(name, 'series', quotedOrNot(name, quoted), names_),
    )
  const metrics = names_.metrics
    .filter((name) => storedAs(name, names_).scalar)
    .map((name) =>
      metricOption(name, 'metric', quotedOrNot(name, quoted), names_),
    )
  const derived = names_.derived.map((name) =>
    derivedOption(name, quotedOrNot(name, quoted), names_),
  )
  return { series, metrics, derived }
}

/** The functions as options, inserted with their opening parenthesis. */
const functionOptions = (mode: DslMode): DslCompletionOption[] =>
  functionsOf(mode).map((f) => ({
    label: f.name,
    apply: `${f.name}(`,
    kind: 'function' as const,
  }))

/**
 * What to offer at the end of `before` (the text left of the cursor):
 * after `series.` the metrics stored as series, after `derived.` the
 * derived metrics, after `interp=` its values, in an open backtick the
 * metric names, and for a word everything a name can be: series (inserted
 * with `series.`), scalar metrics, derived metrics (with `derived.`),
 * functions and the prefixes. `explicit` (Ctrl+Space, or the focus on an
 * empty field) offers them without a word. `from` is where the typed text
 * starts that the options are matched against: after an open backtick.
 */
export function complete(
  before: string,
  names_: DslNames,
  explicit = false,
  mode: DslMode = 'metric',
): DslCompletion | null {
  if (mode !== 'metric') return completeNames(before, names_, explicit, mode)
  // Inside a quoted name, the text left of the cursor has an odd number of
  // backticks.
  const quoted = before.split('`').length % 2 === 0
  const quotedWord = quoted ? (/`([^`]*)$/.exec(before)?.[1] ?? '') : ''

  const prefixed =
    /(?<![\w`])(series|derived)\s*\.\s*(`[^`]*|[A-Za-z_][A-Za-z0-9_]*)?$/.exec(
      before,
    )
  if (prefixed) {
    const word = quoted ? quotedWord : (prefixed[2] ?? '')
    const entries = namedEntries(names_, quoted)
    return {
      from: before.length - word.length,
      options: prefixed[1] === 'series' ? entries.series : entries.derived,
    }
  }

  if (quoted) {
    return {
      from: before.length - quotedWord.length,
      options: names_.metrics.map((name) =>
        metricOption(name, 'metric', `${name}\``, names_),
      ),
    }
  }

  const interp = /interp\s*=\s*([A-Za-z_]*)$/.exec(before)
  if (interp) {
    return {
      from: before.length - (interp[1] ?? '').length,
      options: interpolations.map((value) => ({
        label: value,
        apply: value,
        kind: 'value' as const,
      })),
    }
  }

  // In a unit annotation nothing is offered.
  if (/\[[^\]]*$/.test(before)) return null
  // A word not right after a dot or inside a number.
  const word = /(?<![.\w`])[A-Za-z_][A-Za-z0-9_]*$/.exec(before)?.[0]
  if (word === undefined && !explicit) return null
  const entries = namedEntries(names_)
  return {
    from: before.length - (word?.length ?? 0),
    options: [
      ...entries.series.map((o) => ({ ...o, apply: `series.${o.apply}` })),
      ...entries.metrics,
      ...entries.derived.map((o) => ({ ...o, apply: `derived.${o.apply}` })),
      ...functionOptions('metric'),
      { label: 'series.', apply: 'series.', kind: 'keyword' },
      { label: 'derived.', apply: 'derived.', kind: 'keyword' },
    ],
  }
}

// Hover and fixes -----------------------------------------------------------

/** The function or name under `pos`, described as a completion option. */
export type DslHover = DslCompletionOption & { from: number; to: number }

/**
 * What the token at `pos` is, for a tooltip: a function, or in metric
 * expressions a series (`series.fps`), derived metric or metric known by
 * name. Nothing for other tokens and unknown names.
 */
export function describeAt(
  text: string,
  pos: number,
  names_: DslNames,
  mode: DslMode = 'metric',
): DslHover | null {
  const tokens = tokenize(text, mode)
  const index = tokens.findIndex((t) => t.from <= pos && pos <= t.to)
  const token = tokens[index]
  if (!token) return null
  const word = text.slice(token.from, token.to)
  const at = { from: token.from, to: token.to }
  if (token.type === 'function') {
    return { ...at, label: word, apply: word, kind: 'function' }
  }
  if (mode !== 'metric' || token.type !== 'name') return null
  const name = word.startsWith('`') ? word.replace(/^`|`$/g, '') : word
  const dot = tokens[index - 1]
  const prefix = tokens[index - 2]
  const after =
    dot && prefix && text.slice(dot.from, dot.to) === '.' && prefix.type === 'keyword'
      ? text.slice(prefix.from, prefix.to)
      : undefined
  if (after === 'derived') {
    return names_.derived.includes(name)
      ? { ...at, ...derivedOption(name, word, names_) }
      : null
  }
  if (!names_.metrics.includes(name)) return null
  return {
    ...at,
    ...metricOption(name, after === 'series' ? 'series' : 'metric', word, names_),
  }
}

/** A bare name of a metric that is stored only as a series. */
export type DslSeriesFix = {
  from: number
  to: number
  name: string
  /** The text that replaces it: `series.name`. */
  replacement: string
}

/**
 * Names in a metric expression that are written as scalars but are stored
 * only as series (`mean(fps)` for `mean(series.fps)`), with the fix.
 */
export function seriesFixes(text: string, names_: DslNames): DslSeriesFix[] {
  const tokens = tokenize(text)
  return tokens.flatMap((token, i) => {
    if (token.type !== 'name') return []
    const word = text.slice(token.from, token.to)
    const name = word.startsWith('`') ? word.replace(/^`|`$/g, '') : word
    const previous = tokens[i - 1]
    if (previous && text.slice(previous.from, previous.to) === '.') return []
    // A call or a named argument is no metric.
    if (/^\s*[(=.]/.test(text.slice(token.to))) return []
    const info = names_.metricInfo?.[name]
    if (!info || info.measurements || info.seriesX.length === 0) return []
    return [{ from: token.from, to: token.to, name, replacement: `series.${word}` }]
  })
}

/**
 * Completion in attribute and column expressions: a dotted word is
 * matched against the attribute names (and, for columns, the inputs and
 * their columns) and the scalar functions. `param.*` and `asset.*` are
 * offered as their prefix; the name after it is typed.
 */
function completeNames(
  before: string,
  names_: DslNames,
  explicit: boolean,
  mode: DslMode,
): DslCompletion | null {
  // Inside a quoted name or a unit annotation nothing is offered.
  if (before.split('`').length % 2 === 0) return null
  if (/\[[^\]]*$/.test(before)) return null
  const word = /(?<![\w`.])[A-Za-z_][A-Za-z0-9_.]*$/.exec(before)?.[0]
  if (word === undefined && !explicit) return null
  const attributes = names_.attributes ?? []
  const named = attributes.flatMap((name): DslCompletionOption[] =>
    name.endsWith('.*')
      ? [{ label: name.slice(0, -1), apply: name.slice(0, -1), kind: 'keyword' }]
      : [{ label: name, apply: attributeReference(name), kind: 'attribute' }],
  )
  const columns =
    mode === 'columns'
      ? (names_.inputs ?? []).flatMap((input): DslCompletionOption[] => [
          { label: input.name, apply: input.name, kind: 'column' },
          ...input.columns
            .filter((c) => c !== 'x')
            .map((c) => ({
              label: `${input.name}.${c}`,
              apply: `${input.name}.${quoteName(c)}`,
              kind: 'column' as const,
            })),
        ])
      : []
  return {
    from: before.length - (word?.length ?? 0),
    options: [
      ...functionsOf(mode).map((f) => ({
        label: f.name,
        apply: `${f.name}(`,
        kind: 'function' as const,
      })),
      ...columns,
      ...named,
    ],
  }
}
