// The screenshot of getting-started.md: the app with its side menu open,
// on the list of the seeded runs.
import { app, type Shot } from '../lib.ts'

export const shots: Shot[] = [
  {
    file: 'images/getting-started-app.png',
    viewport: { width: 1600, height: 1000 },
    take: async (page) => {
      await page.goto(`${app.url}/runs`)
      await page.getByRole('table').getByRole('row').nth(10).waitFor()
      return undefined
    },
  },
]
