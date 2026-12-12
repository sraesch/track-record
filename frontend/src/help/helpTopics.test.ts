import { describe, expect, it } from 'vitest'
import { helpContent } from './content'
import { helpTopics, topicUrl } from './helpTopics'

describe('help topics', () => {
  const content = helpContent('en')

  it.each(Object.entries(helpTopics))('%s leads to a page and section that exist', (_, topic) => {
    const section = 'section' in topic ? topic.section : ''
    const slugs = content.pages.get(topic.page)?.sections.map((s) => s.slug) ?? []
    expect(slugs, `page ${topic.page}`).toContain(section)
  })

  it('have URLs under /help', () => {
    expect(topicUrl('start')).toBe('/help')
    expect(topicUrl('variableInSetting')).toBe('/help/charts/variables#use-a-variable-in-a-setting')
    expect(topicUrl({ page: 'charts/nodes/sort', section: 'by' })).toBe('/help/charts/nodes/sort#by')
  })
})
