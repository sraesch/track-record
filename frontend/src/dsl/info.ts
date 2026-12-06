import type { DslCompletionKind } from './syntax'

/** What a tooltip or the completion list says about a function or name. */
export type DslInfo = {
  /** How it is written, e.g. `series.fps`. */
  title: string
  kind: DslCompletionKind
  kindLabel: string
  signature?: string
  text?: string
  /** Label and value, e.g. the unit. */
  rows: readonly (readonly [string, string])[]
}

function element(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** A tooltip's content: what it is, its kind, signature, text and rows. */
export function infoNode(info: DslInfo): HTMLElement {
  const root = element('div', 'dsl-info')
  const head = element('div', 'dsl-info-head')
  head.append(
    element('span', 'dsl-info-title', info.title),
    element('span', `dsl-kind dsl-kind-${info.kind}`, info.kindLabel),
  )
  root.append(head)
  if (info.signature) {
    root.append(element('div', 'dsl-info-signature', info.signature))
  }
  if (info.text) root.append(element('p', 'dsl-info-text', info.text))
  if (info.rows.length > 0) {
    const rows = element('dl', 'dsl-info-rows')
    for (const [label, value] of info.rows) {
      rows.append(element('dt', '', label), element('dd', '', value))
    }
    root.append(rows)
  }
  return root
}
