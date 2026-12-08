// The screenshots of metrics.md, on the seeded metrics (scripts/seed.ts).
// Saving, renaming and deleting metrics are refused, so taking them changes
// nothing.
import type { Page } from 'playwright'
import { app, around, box, settle, type Shot } from '../lib.ts'

/** Where the images of the pages at the top of the help go. */
const images = 'images'

/** Opens the Metrics page at this query, refusing every change. */
async function open(page: Page, query = '') {
  await page.route('**/ui/api/v1/metrics/**', (route) =>
    route.request().method() === 'GET' ? route.continue() : route.abort(),
  )
  await page.goto(`${app.url}/metrics${query}`)
  await page.getByRole('button', { name: 'Collapse navigation' }).click()
}

/** From the page's title down to the bottom of `last`. */
async function fromTitle(page: Page, last: { x: number; y: number; width: number; height: number }) {
  const header = await box(page.getByRole('heading', { name: 'Metrics', level: 1 }))
  const main = await box(page.locator('main'))
  return around(
    [{ x: main.x, y: header.y, width: main.width, height: last.y + last.height - header.y }],
    { x: 0, y: 24 },
    page,
  )
}

export const shots: Shot[] = [
  {
    file: `${images}/metrics-list.png`,
    viewport: { width: 1400, height: 900 },
    take: async (page) => {
      await open(page)
      await page.getByRole('table', { name: 'Metric definitions' }).waitFor()
      await settle(page)
      return fromTitle(page, await box(page.getByText('8 metrics')))
    },
  },
  {
    file: `${images}/metrics-edit.png`,
    viewport: { width: 1400, height: 1000 },
    take: async (page) => {
      await open(page)
      await page.getByRole('button', { name: 'Edit metric load_time' }).click()
      const dialog = page.getByRole('dialog', { name: 'Edit load_time' })
      await dialog.getByRole('combobox', { name: 'Unit' }).fill('ms')
      // Away from the field, so its suggestions close.
      await dialog.getByRole('heading', { name: 'Edit load_time' }).click()
      await dialog.getByText(/The new unit also applies/).waitFor()
      await settle(page)
      return around([await box(dialog)], 16, page)
    },
  },
  {
    file: `${images}/metrics-units.png`,
    viewport: { width: 1400, height: 900 },
    take: async (page) => {
      await open(page, '?tab=units')
      // The section of the quantity time, with its title and base unit.
      const section = page.locator('section', { has: page.getByRole('table', { name: 'Time' }) })
      await section.scrollIntoViewIfNeeded()
      await settle(page)
      // Hardly any room below: the count of units follows closely.
      const s = await box(section)
      const shot = around([s], 16, page)
      return { ...shot, height: s.y + s.height + 2 - shot.y }
    },
  },
]
