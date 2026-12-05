// The screenshots of charts/nodes/combine.md: the comparison of
// charts/nodes/match.md, whose last combine computes the differences.
import type { Page } from 'playwright'
import {
  around,
  box,
  dock,
  dockUntil,
  fitGraph,
  growPreview,
  inspector,
  inspectorRows,
  nodeImages,
  openEditor,
  previewReady,
  type Shot,
  type Spec,
} from '../lib.ts'
import { comparison } from './match.ts'

type Node = { id: string } & Record<string, unknown>

/** The comparison with some nodes changed. */
function changed(edit: (nodes: Node[]) => void): Spec {
  const chart = comparison()
  const nodes = structuredClone(chart.nodes) as Node[]
  edit(nodes)
  return { ...chart, nodes }
}

const node = (nodes: Node[], id: string) => nodes.find((n) => n.id === id)!

/** The comparison of frame rates, with only the experiment's series resampled. */
const unequalX = changed((nodes) => {
  node(nodes, 'experiment').metric = 'series.fps'
  node(nodes, 'baseline').metric = 'series.fps'
  node(nodes, 'change').expressions = [{ name: 'difference', expression: 'a - b.mean' }]
  node(nodes, 'pairs').inputs = { a: 'grid', b: 'means' }
  node(nodes, 'table').columns = ['param.bandwidth', 'param.pipeline', 'x', 'difference']
  nodes.push({
    id: 'grid',
    position: { x: 420, y: -300 },
    type: 'resample',
    input: 'experiment',
    points: 50,
    from: 0,
    to: 40,
  })
})

/** The row of an expression of the combine in the inspector. */
const expressionRow = (page: Page, n: number) => inspector(page).locator('.tr-editor-rowcard').nth(n)

/** Replaces the text of an expression field. */
async function typeExpression(page: Page, n: number, text: string) {
  const editor = expressionRow(page, n).locator('.cm-content')
  await editor.click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
  await page.keyboard.type(text, { delay: 40 })
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/combine-editor.png`,
    viewport: { width: 1800, height: 1000 },
    take: async (page) => {
      await openEditor(page, comparison(), { select: 'change' })
      await previewReady(page, 22)
      await fitGraph(page)
      return undefined
    },
  },
  {
    file: `${nodeImages}/combine-expressions.png`,
    take: async (page) => {
      await openEditor(page, comparison(), { select: 'change' })
      await expressionRow(page, 1).locator('.cm-content').waitFor()
      const mode = inspector(page).getByText('Combine with', { exact: true })
      const add = inspector(page).getByRole('button', { name: 'Add expression' })
      return inspectorRows(page, mode, add)
    },
  },
  {
    file: `${nodeImages}/combine-completion.png`,
    take: async (page) => {
      await openEditor(page, comparison(), { select: 'change' })
      await typeExpression(page, 0, 'a - b.')
      const suggestions = page.locator('.cm-tooltip-autocomplete')
      await suggestions.getByText('b.mean').waitFor()
      return around([await box(expressionRow(page, 0)), await box(suggestions)], { x: 16, y: 2 }, page)
    },
  },
  {
    file: `${nodeImages}/combine-problem.png`,
    take: async (page) => {
      await openEditor(page, comparison(), { select: 'change' })
      await typeExpression(page, 0, 'a + b.n')
      await page.keyboard.press('Escape')
      await inspector(page).getByText(/needs compatible units/).waitFor()
      return around([await box(expressionRow(page, 0))], { x: 16, y: 2 }, page)
    },
  },
  {
    file: `${nodeImages}/combine-preview.png`,
    viewport: { width: 1600, height: 1400 },
    take: async (page) => {
      await openEditor(page, comparison(), { select: 'change' })
      await previewReady(page, 22)
      await growPreview(page)
      return dockUntil(page, dock(page).locator('table').first())
    },
  },
  {
    file: `${nodeImages}/combine-functions.png`,
    take: async (page) => {
      await openEditor(page, comparison(), { select: 'means' })
      const mode = inspector(page).getByText('Combine with', { exact: true })
      const add = inspector(page).getByRole('button', { name: 'Add function' })
      return inspectorRows(page, mode, add)
    },
  },
  {
    file: `${nodeImages}/combine-resample.png`,
    take: async (page) => {
      await openEditor(page, unequalX, { select: 'change' })
      const error = dock(page).getByText(/do not line up point by point/)
      await error.waitFor({ timeout: 30_000 })
      return dockUntil(page, error)
    },
  },
]
