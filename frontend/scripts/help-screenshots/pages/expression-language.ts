// The screenshots of expression-language.md, in the editor of a new derived
// metric (derived-metrics.ts opens it; nothing is saved).
import { around, box, settle, type Shot } from '../lib.ts'
import { images, openNew, typeExpression } from './derived-metrics.ts'

export const shots: Shot[] = [
  {
    file: `${images}/expression-language-problem.png`,
    viewport: { width: 1400, height: 1000 },
    take: async (page) => {
      await openNew(page)
      await typeExpression(page, 'max(fps) + load_time')
      const panel = page.getByRole('region', { name: 'New derived metric' })
      const problem = panel.getByText('max needs a series here', { exact: false })
      await problem.waitFor()
      await panel.getByRole('button', { name: 'Use series.fps' }).waitFor()
      await settle(page)
      const label = await box(panel.getByText('Expression', { exact: true }).first())
      const p = await box(problem)
      const field = await box(panel)
      return around(
        [{ x: field.x, y: label.y, width: field.width, height: p.y + p.height - label.y }],
        { x: 0, y: 12 },
        page,
      )
    },
  },
  {
    file: `${images}/expression-language-reference.png`,
    viewport: { width: 1400, height: 900 },
    take: async (page) => {
      await openNew(page)
      await typeExpression(page, 'max(series.fps)')
      await page.getByRole('button', { name: 'Reference' }).click()
      const reference = page.getByRole('dialog', { name: 'Reference' })
      await reference.getByRole('tab', { name: /Functions/ }).click()
      await settle(page)
      // The panel alone, with its shadow: the side menu is right next to it.
      const r = await box(reference)
      return { x: r.x - 4, y: r.y - 4, width: r.width + 8, height: r.height + 8 }
    },
  },
]
