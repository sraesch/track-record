// The screenshots of charts/nodes/derive.md.
import type { Page } from 'playwright'
import {
  around,
  box,
  firstFramePoints,
  growPreview,
  inspector,
  inspectorRows,
  latestRunFilter,
  nodeImages,
  openEditor,
  previewReady,
  source,
  spec,
  type Box,
  type Shot,
} from '../lib.ts'

/** The usable share of the link bandwidth, in MB/s. */
const usable = { name: 'usable', expression: 'param.bandwidth * 0.85', unit: 'MB/s' }

/** A source of load times, a derive, and a scatter plot of the load time over the new attribute. */
function chart(settings: Record<string, unknown> = usable) {
  return spec([
    source('loads', { filter: latestRunFilter }),
    { id: 'rate', type: 'derive', input: 'loads', ...settings },
    { id: 'scatter', type: 'scatter', input: 'rate', x: 'attr.usable', y: 'y' },
  ])
}

/** The Expression field of the inspector (CodeMirror). */
const expressionEditor = (page: Page) =>
  inspector(page)
    .locator('.tr-editor-field, .g-field, div', { has: page.getByText('Expression', { exact: true }) })
    .locator('.cm-content')
    .first()

/** Replaces the text of the Expression field. */
async function typeExpression(page: Page, text: string) {
  const editor = expressionEditor(page)
  await editor.click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
  await page.keyboard.type(text, { delay: 40 })
}

/** From the Name label to the bottom of the Expression field and what is below it. */
async function nameToExpression(page: Page, more: Box[] = []): Promise<Box> {
  const name = await box(inspector(page).getByText('Name', { exact: true }).first())
  const editor = await box(inspector(page).locator('.cm-editor').first())
  const panel = await box(inspector(page).locator('.tr-inspector-panel'))
  return around(
    [{ x: panel.x, y: name.y, width: panel.width, height: editor.y + editor.height - name.y }, ...more],
    { x: 0, y: 12 },
    page,
  )
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/derive-settings.png`,
    take: async (page) => {
      await openEditor(page, chart(), { select: 'rate' })
      const name = inspector(page).getByText('Name', { exact: true }).first()
      const unit = inspector(page).getByRole('textbox', { name: 'Unit' })
      return inspectorRows(page, name, unit)
    },
  },
  {
    file: `${nodeImages}/derive-completion.png`,
    take: async (page) => {
      await openEditor(page, chart(), { select: 'rate' })
      await typeExpression(page, 'sample.')
      const suggestions = page.locator('.cm-tooltip-autocomplete')
      await suggestions.getByText('sample.repetition').waitFor()
      // The syntax error below the field is part of the picture: leave it whole.
      const problem = inspector(page).getByText(/expected an attribute name/)
      await problem.waitFor()
      return nameToExpression(page, [await box(suggestions), await box(problem)])
    },
  },
  {
    file: `${nodeImages}/derive-problem.png`,
    take: async (page) => {
      await openEditor(page, chart({ ...usable, expression: 'load_time * 0.85' }), { select: 'rate' })
      const problem = inspector(page).getByText(/is not an attribute/)
      await problem.waitFor()
      return nameToExpression(page, [await box(problem)])
    },
  },
  {
    file: `${nodeImages}/derive-preview.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(page, chart(), { select: 'rate' })
      await previewReady(page)
      await growPreview(page)
      return firstFramePoints(page)
    },
  },
]
