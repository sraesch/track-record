// Takes the screenshots of the in-app help (ADR 0025) in the light and the
// dark theme: `images/a.png` and its dark twin `images/a.dark.png`, which the
// help shows in the dark theme.
//
//   npm run seed                      once, on an empty database (forward.sh)
//   npm run dev                       the app to photograph, with this code
//   npm run help:screenshots          all images
//   npm run help:screenshots -- source-metric source-units
//                                     only these (names without .png)
//   npm run help:screenshots -- --page source
//                                     only the images of pages/source.ts
//   npm run help:screenshots -- --app http://localhost:8088
//
// Each help page with screenshots has a module in pages/ that exports its
// `shots` (lib.ts has what they share); this script finds them by itself.
// The pages describe the seeded data (`npm run seed`). Run it again after a
// change to the UI that the help shows, and look at the images before
// committing them.
//
// Needs Playwright's Chromium once: `npx playwright install chromium`.
import { mkdir, readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { app, settle, type Shot } from './lib.ts'

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    app: { type: 'string', default: 'http://localhost:5173' },
    theme: { type: 'string' },
    page: { type: 'string', multiple: true },
    help: { type: 'boolean', short: 'h', default: false },
  },
})

if (args.help) {
  console.log(`Usage: npm run help:screenshots -- [--app URL] [--theme light|dark] [--page module ...] [name ...]

  --app    the web UI with the seeded data (default http://localhost:5173, npm run dev)
  --theme  only this theme (default both)
  --page   only the images of this module in pages/, e.g. source (repeatable)
  name     only these images, e.g. source-metric (default all)`)
  process.exit(0)
}

app.url = args.app.replace(/\/$/, '')
const THEMES = (['light', 'dark'] as const).filter((t) => !args.theme || t === args.theme)
const here = dirname(fileURLToPath(import.meta.url))
const HELP = join(here, '..', '..', 'src', 'help', 'content', 'en')

/** The key under which the app keeps its color mode (src/ui/ColorMode.tsx). */
const colorModeKey = 'track-record.color-mode'

/** The shots of every module in pages/, by module name. */
async function loadShots(): Promise<Map<string, Shot[]>> {
  const dir = join(here, 'pages')
  const modules = (await readdir(dir)).filter((f) => f.endsWith('.ts')).sort()
  const byPage = new Map<string, Shot[]>()
  for (const file of modules) {
    const module = (await import(pathToFileURL(join(dir, file)).href)) as { shots?: Shot[] }
    if (!Array.isArray(module.shots)) throw new Error(`pages/${file} exports no shots`)
    byPage.set(file.replace(/\.ts$/, ''), module.shots)
  }
  return byPage
}

const byPage = await loadShots()
const all = [...byPage.values()].flat()
const nameOf = (shot: Shot) => shot.file.replace(/^.*\/|\.png$/g, '')

const files = all.map((s) => s.file)
const twice = files.filter((f, i) => files.indexOf(f) !== i)
if (twice.length > 0) {
  console.error(`images taken twice: ${twice.join(', ')}`)
  process.exit(2)
}

const pages = args.page ?? []
const unknownPages = pages.filter((p) => !byPage.has(p))
const wanted = new Set(positionals)
const unknown = [...wanted].filter((name) => !all.some((s) => nameOf(s) === name))
if (unknownPages.length > 0 || unknown.length > 0) {
  if (unknownPages.length > 0) console.error(`unknown pages: ${unknownPages.join(', ')}`)
  if (unknown.length > 0) console.error(`unknown images: ${unknown.join(', ')}`)
  process.exit(2)
}
const pool = pages.length > 0 ? pages.flatMap((p) => byPage.get(p)!) : all
const selected = pool.filter((s) => wanted.size === 0 || wanted.has(nameOf(s)))

const browser = await chromium.launch()
let failed = 0
try {
  for (const theme of THEMES) {
    for (const shot of selected) {
      const viewport = shot.viewport ?? { width: 1600, height: 1400 }
      const context = await browser.newContext({
        viewport,
        deviceScaleFactor: 2,
        colorScheme: theme,
        locale: 'en-US',
        timezoneId: 'UTC',
      })
      await context.addInitScript({
        content: `localStorage.setItem(${JSON.stringify(colorModeKey)}, ${JSON.stringify(theme)})`,
      })
      const page = await context.newPage()
      const file = theme === 'light' ? shot.file : shot.file.replace(/\.png$/, '.dark.png')
      try {
        const clip = await shot.take(page)
        await settle(page)
        const path = join(HELP, file)
        await mkdir(dirname(path), { recursive: true })
        await page.screenshot({ path, clip, animations: 'disabled', caret: 'hide' })
        console.log(`${file}`)
      } catch (error) {
        failed++
        console.error(`${file}: ${error instanceof Error ? error.message : String(error)}`)
      } finally {
        await context.close()
      }
    }
  }
} finally {
  await browser.close()
}
process.exit(failed > 0 ? 1 : 0)
