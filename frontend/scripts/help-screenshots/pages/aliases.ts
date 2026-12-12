// The screenshots of aliases.md. The list of aliases comes from a fake
// answer, the same two aliases the seed sets (scripts/seed.ts), so the
// pictures do not depend on aliases changed since; saving is refused, so
// taking them changes nothing. The suggestions of the dialog are the
// seeded values.
import type { Page } from 'playwright'
import type { components } from '../../../src/api/schema.d.ts'
import { app, around, box, settle, type Shot } from '../lib.ts'

/** Where the images of the pages at the top of the help go. */
const images = 'images'

// Typed as the API answers, so that a change to it fails tsc here rather
// than giving wrong pictures (src/api/schema.d.ts, npm run generate:api).
// The schema leaves the values open (any JSON scalar); these are texts.
type Alias = Omit<components['schemas']['Alias'], 'source' | 'target'> & {
  source: string
  target: string | null
}
const aliases: Alias[] = [
  {
    id: 1,
    dimension: 'client_device',
    source: 'pixel8-lab1',
    target: 'pixel-8-lab-1',
    version: 1,
    updated_at: '2026-11-23T07:55:00Z',
  },
  {
    id: 2,
    dimension: 'parameter:pipeline',
    source: 'meshopt-v1',
    target: 'meshopt',
    version: 1,
    updated_at: '2026-11-23T07:55:00Z',
  },
]

/** Opens the aliases page with the fake list. */
async function open(page: Page) {
  await page.route('**/ui/api/v1/aliases', (route) =>
    route.request().method() === 'GET' ? route.fulfill({ json: aliases }) : route.abort(),
  )
  await page.goto(`${app.url}/aliases`)
  await page.getByRole('button', { name: 'Collapse navigation' }).click()
  await page.getByRole('table', { name: 'Aliases' }).waitFor()
}

/** Types into a combobox of the dialog and closes its suggestions. */
async function enter(page: Page, name: string, text: string) {
  const dialog = page.getByRole('dialog', { name: 'Add alias' })
  await dialog.getByRole('combobox', { name }).fill(text)
  await dialog.getByRole('heading', { name: 'Add alias' }).click()
}

export const shots: Shot[] = [
  {
    file: `${images}/aliases-list.png`,
    viewport: { width: 1400, height: 700 },
    take: async (page) => {
      await open(page)
      await settle(page)
      // From the page's title to the count below the table.
      const header = await box(page.getByRole('heading', { name: 'Aliases', level: 1 }))
      const count = await box(page.getByText('2 aliases'))
      const main = await box(page.locator('main'))
      return around(
        [{ x: main.x, y: header.y, width: main.width, height: count.y + count.height - header.y }],
        { x: 0, y: 24 },
        page,
      )
    },
  },
  {
    file: `${images}/aliases-add.png`,
    viewport: { width: 1400, height: 1000 },
    take: async (page) => {
      await open(page)
      await page.getByRole('button', { name: 'Add alias' }).click()
      const dialog = page.getByRole('dialog', { name: 'Add alias' })
      await dialog.getByRole('button', { name: 'Parameter' }).click()
      await enter(page, 'Parameter name', 'pipeline')
      await enter(page, 'From', 'draco')
      await enter(page, 'To', 'meshopt-v1')
      await dialog.getByText(/has an alias itself/).waitFor()
      await settle(page)
      return around([await box(dialog)], 16, page)
    },
  },
]
