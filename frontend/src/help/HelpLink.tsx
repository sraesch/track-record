import { CircleHelp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { IconLinkButton } from '../ui'
import { type HelpPlace, type HelpTopic, topicUrl } from './helpTopics'

type Props = {
  /** A named topic, or a page and section (e.g. of a chart node's setting). */
  topic: HelpTopic | HelpPlace
  /** What the help explains, e.g. "Source"; the link reads "Help: Source". */
  subject: string
  /**
   * Open the help in a new tab, for views with work that would be lost on
   * leaving them, such as the chart editor.
   */
  newTab?: boolean
}

/** A small "?" that opens the help at the section about something (ADR 0025). */
export function HelpLink({ topic, subject, newTab = false }: Props) {
  const { t } = useTranslation()
  return (
    <IconLinkButton
      icon={CircleHelp}
      size="sm"
      label={t('help.open', { topic: subject })}
      to={topicUrl(topic)}
      {...(newTab ? { target: '_blank', rel: 'noopener' } : {})}
    />
  )
}
