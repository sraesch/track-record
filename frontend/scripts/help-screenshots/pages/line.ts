// The screenshots of charts/nodes/line.md.
import type { Page } from 'playwright'
import { app, around, box, inspector, inspectorRows, nodeImages, openEditor, spec, type Shot } from '../lib.ts'
import { chartViewport, drawnCrop, loadedBand, roleField } from './visualizations.ts'

/** The median of series.loaded at 20 Mbit/s per pipeline, with the range of the samples. */
function chart(viz: Record<string, unknown> = {}) {
  return spec([
    ...loadedBand(20),
    { id: 'progress', type: 'line', input: 'band', x: 'x', y: 'median', low: 'min', high: 'max', ...viz },
  ])
}

/**
 * The built-in trend of the load time of one case on the seeded device in
 * early November: it runs on all runs, so its marks and annotations show.
 */
const trend = [
  'v.metric=load_time',
  'v.filter.suite=streaming-nightly',
  'v.filter.client_device=pixel-8-lab-1',
  'v.filter.triggered_by=nightly',
  'v.filter.asset=engine-block.glb',
  'v.filter.param=pipeline%3Dmeshopt',
  'v.filter.param=bandwidth%3D20',
  'v.filter.started_after=2026-11-01T00:00:00Z',
  'v.filter.started_before=2026-11-12T00:00:00Z',
].join('&')

async function openTrend(page: Page) {
  await page.goto(`${app.url}/trends?${trend}`)
  const figure = page.locator('figure.tr-charts-panel').first()
  await figure.locator('canvas').waitFor({ timeout: 60_000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(800)
  return figure
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/line-chart.png`,
    viewport: chartViewport,
    take: async (page) => {
      await openEditor(page, chart(), { select: 'progress' })
      return drawnCrop(page)
    },
  },
  {
    file: `${nodeImages}/line-settings.png`,
    take: async (page) => {
      await openEditor(page, chart(), { select: 'progress' })
      return inspectorRows(page, roleField(page, 'x'), roleField(page, 'High'))
    },
  },
  {
    file: `${nodeImages}/line-marks-settings.png`,
    take: async (page) => {
      await openEditor(page, chart({ marks: ['sut.id', 'environment.id', 'device.details'], annotations: true }), {
        select: 'progress',
      })
      const top = inspector(page).getByText('Mark changes of', { exact: true }).first()
      const bottom = inspector(page).getByText('Show annotations', { exact: true })
      return inspectorRows(page, top, bottom)
    },
  },
  {
    file: `${nodeImages}/line-marks.png`,
    viewport: { width: 1600, height: 1100 },
    take: async (page) => {
      const figure = await openTrend(page)
      return around([await box(figure)], 8, page)
    },
  },
]
