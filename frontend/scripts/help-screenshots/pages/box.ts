// The screenshots of charts/nodes/box.md.
import type { Page } from 'playwright'
import { around, box, nodeImages, openEditor, spec, type Box, type Shot } from '../lib.ts'
import { chartViewport, drawn, drawnCrop, keepMouse, perDevice } from './visualizations.ts'

/** The load times of each device, a box per pipeline in its color. */
function chart() {
  return spec([
    ...perDevice(),
    { id: 'boxes', type: 'box', input: 'samples', category: 'device.name', value: 'y', levels: ['color'] },
  ])
}

/**
 * Moves the mouse over the chart until ECharts shows the tooltip of a box,
 * and returns the chart with it.
 */
async function hoverBox(page: Page): Promise<Box> {
  const result = await drawn(page)
  const canvas = result.locator('canvas').first()
  const c = await box(canvas)
  const tooltip = result.locator('div', { hasText: /^.*Median/ }).last()
  for (let y = c.y + c.height * 0.85; y > c.y + c.height * 0.4; y -= 8) {
    for (let x = c.x + c.width * 0.08; x < c.x + c.width * 0.4; x += 6) {
      await page.mouse.move(x, y)
      if (await tooltip.isVisible()) {
        await page.waitForTimeout(400)
        keepMouse(page)
        return around([await box(result)], { x: 12, y: 4 }, page)
      }
    }
  }
  throw new Error('no box found under the mouse')
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/box-chart.png`,
    viewport: chartViewport,
    take: async (page) => {
      await openEditor(page, chart(), { select: 'boxes' })
      return drawnCrop(page)
    },
  },
  {
    file: `${nodeImages}/box-tooltip.png`,
    viewport: chartViewport,
    take: async (page) => {
      await openEditor(page, chart(), { select: 'boxes' })
      return hoverBox(page)
    },
  },
]
