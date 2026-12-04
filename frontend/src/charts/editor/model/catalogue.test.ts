import { describe, expect, it } from 'vitest'
import { editedInNode, nodeLayout, nodeTypeInfo, nodeTypes } from './catalogue'

describe('nodeLayout', () => {
  it('puts every optional setting into a section and shows required ones', () => {
    for (const type of nodeTypes) {
      const { fields } = nodeTypeInfo(type)
      const { required, sections } = nodeLayout(type)
      expect(required.every((f) => f.required)).toBe(true)
      expect(fields.filter((f) => !f.required).every((f) => f.section !== undefined)).toBe(true)
      const laidOut = [...required, ...sections.flatMap((s) => s.fields)].map((f) => f.name)
      expect(laidOut.sort()).toEqual(fields.map((f) => f.name).sort())
    }
  })

  it('groups the optional settings of a source', () => {
    const { required, sections } = nodeLayout('source')
    expect(required.map((f) => f.name)).toEqual(['metric'])
    expect(sections.map((s) => [s.name, s.fields.map((f) => f.name)])).toEqual([
      ['runs', ['filter', 'include_warmup']],
      ['units', ['unit', 'x_unit']],
    ])
  })

  it('keeps the sections of a line chart in the order of their fields', () => {
    expect(nodeLayout('line').sections.map((s) => s.name)).toEqual(['band', 'marks', 'layout'])
  })
})

describe('editedInNode', () => {
  it('edits simple settings in the node and lists in a dialog', () => {
    expect(editedInNode('text')).toBe(true)
    expect(editedInNode('role')).toBe(true)
    expect(editedInNode('choice')).toBe(true)
    expect(editedInNode('metric')).toBe(false)
    expect(editedInNode('conditions')).toBe(false)
    expect(editedInNode('runFilter')).toBe(false)
  })
})
