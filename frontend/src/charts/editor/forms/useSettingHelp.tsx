import type { ReactNode } from 'react'
import { useFormContext } from './FormContext'
import { type HelpKey, settingHelpPlace } from './help'
import { LabelHelp } from './SettingHelp'

/**
 * The link to the section that explains a setting of the form's node, or
 * nothing where the help has none. `subject` is the setting's label.
 */
export function useSettingHelp(key: HelpKey, subject: string): ReactNode {
  const { type } = useFormContext()
  const place = type === undefined ? undefined : settingHelpPlace(type, key)
  return place ? <LabelHelp topic={place} subject={subject} /> : undefined
}
