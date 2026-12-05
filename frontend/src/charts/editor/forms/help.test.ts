import { describe, expect, it } from 'vitest'
import { helpContent } from '../../../help/content'
import { nodeTypeInfo, nodeTypes } from '../model/catalogue'
import { type HelpKey, helpParts, settingHelp, settingHelpPlace } from './help'

describe('help on settings', () => {
  const content = helpContent('en')
  const entries = nodeTypes.flatMap((type) =>
    Object.keys(settingHelp[type]).map((key) => [type, key as HelpKey] as const),
  )

  /** What the form of a node type links to the help: its settings, or their parts. */
  const keysOf = (type: (typeof nodeTypes)[number]): HelpKey[] => {
    const info = nodeTypeInfo(type)
    return [
      ...(info.inputs === 'named' ? (['inputs'] as const) : []),
      ...info.fields.flatMap((f) => helpParts[f.name] ?? [f.name]),
    ]
  }

  it.each(entries)('%s %s leads to a page and section that exist', (type, key) => {
    const place = settingHelpPlace(type, key)
    const slugs = content.pages.get(place?.page ?? '')?.sections.map((s) => s.slug) ?? []
    expect(slugs, `page ${place?.page}`).toContain(place?.section)
  })

  it.each(entries)('%s %s is a setting of the node type', (type, key) => {
    expect(keysOf(type)).toContain(key)
  })

  it.each(nodeTypes)('every setting of %s has a section', (type) => {
    expect(keysOf(type).filter((key) => settingHelp[type][key] === undefined)).toEqual([])
  })

  it('point at the node page or at an overview page', () => {
    expect(settingHelpPlace('source', 'filter')).toEqual({ page: 'charts/nodes/source', section: 'run-filter' })
    expect(settingHelpPlace('line', 'levels')).toEqual({
      page: 'charts/groups-and-levels',
      section: 'choose-what-each-level-becomes',
    })
    expect(settingHelpPlace('concatenate', 'column')).toBeUndefined()
  })
})
