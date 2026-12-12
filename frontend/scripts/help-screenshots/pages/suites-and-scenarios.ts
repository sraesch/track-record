// The screenshots of suites-and-scenarios.md, on the seeded suites and
// scenarios (scripts/seed.ts): progressive-load has two versions, and the
// test cases of city-block.glb are tagged heavy, the first one annotated.
// Tags and annotations are only shown, never changed: writes are refused.
import type { Page } from 'playwright'
import { app, around, box, settle, type Shot } from '../lib.ts'

/** Where the images of the pages at the top of the help go. */
const images = 'images'

const api = (path: string) => `${app.url}/ui/api/v1${path}`

/** Opens the page at this query, refusing every change. */
async function open(page: Page, query: string) {
  await page.route('**/ui/api/v1/**', (route) =>
    route.request().method() === 'GET' ? route.continue() : route.abort(),
  )
  await page.goto(`${app.url}/suites?${query}`)
  await page.getByRole('button', { name: 'Collapse navigation' }).click()
}

/** The section with this title. */
const section = (page: Page, title: string) =>
  page.locator('section', { has: page.getByRole('heading', { name: title, exact: true }) })

/** The annotated test case: the first of city-block.glb in version 1, as the seed picks it. */
async function annotatedTestCase(page: Page): Promise<number> {
  type TestCase = { id: number; scenario_version: number; assets: { name: string }[] }
  const all = (await (await page.request.get(api('/test-cases'))).json()) as TestCase[]
  const found = all.find((tc) => tc.assets.some((a) => a.name === 'city-block.glb'))
  if (!found || found.scenario_version !== 1) {
    throw new Error('no test case of city-block.glb in version 1: seed the stack first (npm run seed)')
  }
  return found.id
}

export const shots: Shot[] = [
  {
    file: `${images}/suites-versions.png`,
    viewport: { width: 1400, height: 1000 },
    take: async (page) => {
      await open(page, 'tab=scenarios&name=progressive-load')
      const definition = section(page, 'Definition of version 2')
      await definition.getByText('Version 1: orbit').waitFor()
      await settle(page)
      // From the page's title to the end of the definition.
      const header = await box(page.getByRole('heading', { name: 'Suites & scenarios', level: 1 }))
      const end = await box(definition)
      const main = await box(page.locator('main'))
      const shot = around(
        [{ x: main.x, y: header.y, width: main.width, height: end.y + end.height - header.y }],
        { x: 0, y: 24 },
        page,
      )
      // Little room below: the test cases follow closely.
      return { ...shot, height: end.y + end.height + 12 - shot.y }
    },
  },
  {
    file: `${images}/suites-test-cases.png`,
    viewport: { width: 1400, height: 1400 },
    take: async (page) => {
      await open(page, 'tab=scenarios&name=progressive-load&version=2')
      const cases = section(page, 'Test cases of version 2')
      await cases.getByRole('table').waitFor()
      await cases.scrollIntoViewIfNeeded()
      await settle(page)
      return around([await box(cases)], 16, page)
    },
  },
  {
    file: `${images}/suites-test-case.png`,
    viewport: { width: 1400, height: 1000 },
    take: async (page) => {
      const id = await annotatedTestCase(page)
      await open(page, `tab=scenarios&name=progressive-load&version=1&case=${id}`)
      const panel = page.locator('.tr-suites-case')
      await panel.getByText(/run out of memory/).waitFor()
      await panel.scrollIntoViewIfNeeded()
      await settle(page)
      return around([await box(panel)], 16, page)
    },
  },
]
