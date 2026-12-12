// Links from the settings of a node's form to the help (ADR 0025): the
// small "?" of HelpLink next to a setting's label, opening in a new tab so
// that the chart being edited stays open.
import type { ReactNode } from 'react'
import { HelpLink } from '../../../help/HelpLink'
import type { HelpPlace, HelpTopic } from '../../../help/helpTopics'

/** A "?" to a place in the help, laid out to sit in a label's line. */
export function LabelHelp({ topic, subject }: { topic: HelpTopic | HelpPlace; subject: string }) {
  return (
    <span className="tr-editor-help">
      <HelpLink topic={topic} subject={subject} newTab />
    </span>
  )
}

/**
 * A field laid out as Graphite's `g-field` (label, control, help) with a
 * link next to its label: the field's parts become cells of a grid whose
 * first row is the label and the link (editor.css, `tr-editor-helped`).
 */
export function WithHelp({ link, children }: { link: ReactNode; children: ReactNode }) {
  if (!link) return children
  return (
    <div className="tr-editor-helped">
      {children}
      {link}
    </div>
  )
}
