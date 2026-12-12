// The screenshots of api-tokens.md. The tokens are not created: the app
// gets the list and the new token from fake answers to its requests, so
// taking the pictures leaves the database as it was and shows no real
// secret.
import type { Page } from 'playwright'
import type { components } from '../../../src/api/schema.d.ts'
import { around, app, box, settle, type Shot } from '../lib.ts'

/** Where the images of the pages at the top of the help go. */
const images = 'images'

type ApiToken = components['schemas']['ApiToken']
type CreatedToken = components['schemas']['CreatedToken']

// Typed as the API answers, so that a change to it fails tsc here rather
// than giving wrong pictures (src/api/schema.d.ts, npm run generate:api).
const tokens: ApiToken[] = [
  {
    id: '00000000-0000-4000-8000-000000000004',
    name: 'cleanup job',
    scope: 'delete',
    created_at: '2026-11-30T10:15:00Z',
    last_used_at: null,
    revoked_at: null,
  },
  {
    id: '00000000-0000-4000-8000-000000000003',
    name: 'chart agent',
    scope: 'write',
    created_at: '2026-11-18T14:02:00Z',
    last_used_at: '2026-12-01T16:40:00Z',
    revoked_at: null,
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    name: 'claude-code laptop',
    scope: 'annotate',
    created_at: '2026-11-04T09:30:00Z',
    last_used_at: '2026-12-02T11:05:00Z',
    revoked_at: null,
  },
  {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'nightly harness',
    scope: 'write',
    created_at: '2026-10-12T08:00:00Z',
    last_used_at: '2026-12-03T02:14:00Z',
    revoked_at: null,
  },
]

/** The new token; the secret has the form of a real one, but is made up. */
const created: CreatedToken = {
  id: '00000000-0000-4000-8000-000000000005',
  name: 'report agent',
  scope: 'write',
  created_at: '2026-12-03T09:00:00Z',
  last_used_at: null,
  revoked_at: null,
  secret: 'trk_Xq3vR8mKp2LsN7tYw4BzH6cJd9FgA1eUo5iQ0rTkVnM',
}

/** Opens the tokens page with the fake list; creating answers with the fake token. */
async function open(page: Page) {
  await page.route('**/ui/api/v1/tokens', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: tokens })
      : route.fulfill({ status: 201, json: created }),
  )
  await page.goto(`${app.url}/tokens`)
  await page.getByRole('button', { name: 'Collapse navigation' }).click()
  await page.getByRole('table', { name: 'API tokens' }).waitFor()
}

/** Fills in the create dialog for the report agent and returns it. */
async function fillCreate(page: Page) {
  await page.getByRole('button', { name: 'Create token' }).click()
  const dialog = page.getByRole('dialog', { name: 'Create API token' })
  await dialog.getByRole('textbox', { name: 'Name' }).fill('report agent')
  await dialog.getByRole('radio', { name: /^Write/ }).check()
  return dialog
}

export const shots: Shot[] = [
  {
    file: `${images}/api-tokens-list.png`,
    viewport: { width: 1400, height: 700 },
    take: async (page) => {
      await open(page)
      await settle(page)
      // From the page's title to the count below the table.
      const header = await box(page.getByRole('heading', { name: 'API tokens', level: 1 }))
      const count = await box(page.locator('.tr-tokens-count'))
      const main = await box(page.locator('main'))
      return around(
        [{ x: main.x, y: header.y, width: main.width, height: count.y + count.height - header.y }],
        { x: 0, y: 24 },
        page,
      )
    },
  },
  {
    file: `${images}/api-tokens-create.png`,
    viewport: { width: 1400, height: 1000 },
    take: async (page) => {
      await open(page)
      const dialog = await fillCreate(page)
      await settle(page)
      return around([await box(dialog)], 16, page)
    },
  },
  {
    file: `${images}/api-tokens-created.png`,
    viewport: { width: 1400, height: 1000 },
    take: async (page) => {
      await open(page)
      const dialog = await fillCreate(page)
      await dialog.getByRole('button', { name: 'Create', exact: true }).click()
      const done = page.getByRole('dialog', { name: 'Token report agent created' })
      await done.waitFor()
      // The secret gets the focus and is selected; a blur shows it plainly.
      await done.getByRole('heading').first().click()
      await settle(page)
      return around([await box(done)], 16, page)
    },
  },
]
