// Takes the screenshots of the in-app help (ADR 0025) in the light and the
// dark theme: `images/a.png` and its dark twin `images/a.dark.png`, which the
// help shows in the dark theme.
//
//   npm run seed                      once, on an empty database (forward.sh)
//   npm run dev                       the app to photograph, with this code
//   npm run help:screenshots          all images
//   npm run help:screenshots -- source-metric source-units
//                                     only these (names without .png)
//   npm run help:screenshots -- --app http://localhost:8088
//
// The pages describe the seeded data (`npm run seed`): suite
// streaming-nightly, device pixel-8-lab-1, 19 load times in the latest run.
// Run it again after a change to the UI that the help shows, and look at the
// images before committing them.
//
// Needs Playwright's Chromium once: `npx playwright install chromium`.
import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium, type Locator, type Page } from 'playwright'

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    app: { type: 'string', default: 'http://localhost:5173' },
    theme: { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false },
  },
})

if (args.help) {
  console.log(`Usage: npm run help:screenshots -- [--app URL] [--theme light|dark] [name ...]

  --app    the web UI with the seeded data (default http://localhost:5173, npm run dev)
  --theme  only this theme (default both)
  name     only these images, e.g. source-metric (default all)`)
  process.exit(0)
}

const APP = args.app.replace(/\/$/, '')
const THEMES = (['light', 'dark'] as const).filter((t) => !args.theme || t === args.theme)
const HELP = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'help', 'content', 'en')

/** The key under which the app keeps its color mode (src/ui/ColorMode.tsx). */
const colorModeKey = 'track-record.color-mode'

// ---------------------------------------------------------------------------
// Charts the screenshots show

type Spec = { format: 1; variables: unknown[]; nodes: unknown[] }

const filter = {
  latest_runs: 10,
  suite: 'streaming-nightly',
  triggered_by: 'nightly',
  client_device: 'pixel-8-lab-1',
}

function chart(source: Record<string, unknown> = {}, variables: unknown[] = []): Spec {
  return {
    format: 1,
    variables,
    nodes: [
      { id: 'loads', type: 'source', metric: 'load_time', filter, ...source },
      { id: 'scatter', type: 'scatter', input: 'loads', x: 'run.started_at', y: 'y' },
    ],
  }
}

const deviceVariable = { name: 'device', type: 'text', default: 'pixel-8-lab-1' }

// ---------------------------------------------------------------------------
// Driving the editor

/** Opens the chart editor with a spec and selects the source. */
async function openEditor(page: Page, spec: Spec, { collapseNav = true } = {}) {
  await page.goto(`${APP}/charts/new`)
  if (collapseNav) await page.getByRole('button', { name: 'Collapse navigation' }).click()
  await page.getByRole('button', { name: 'Edit as JSON' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Spec (JSON)' }).fill(JSON.stringify(spec, null, 2))
  await dialog.getByRole('button', { name: 'Apply' }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.locator('.tr-palette-node', { hasText: 'loads' }).click()
  await inspector(page).getByRole('heading', { name: 'Source loads' }).waitFor()
}

const inspector = (page: Page) => page.locator('aside.tr-workspace-inspector')
const dock = (page: Page) => page.locator('section.tr-dock')

/** Waits until the preview of the selected node has frames. */
async function previewReady(page: Page, frames: number) {
  await dock(page).getByText(`${frames} frames`, { exact: true }).waitFor({ timeout: 30_000 })
}

/** Makes the preview as tall as the editor allows. */
async function growPreview(page: Page) {
  const handle = page.getByRole('separator', { name: 'Resize the preview' })
  await handle.focus()
  await handle.press('End')
}

/** Replaces the text of the Metric expression field. */
async function typeMetric(page: Page, text: string) {
  const editor = metricField(page).locator('.cm-content')
  await editor.click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
  await page.keyboard.type(text, { delay: 40 })
}

/** The Metric setting of the inspector: label, field, help and switch. */
const metricField = (page: Page) =>
  inspector(page)
    .locator('.tr-editor-varor', { has: page.getByText('Metric', { exact: true }) })
    .last()

/**
 * The Metric setting down to its problem, which the server reports while
 * typing; the setting's box reaches into the next one.
 */
async function metricCrop(page: Page, more: Box[] = []): Promise<Box> {
  const problem = inspector(page).getByText(/^unknown metric/)
  await problem.waitFor()
  const field = await box(metricField(page))
  const p = await box(problem)
  return around([{ ...field, height: p.y + p.height - field.y }, ...more], { x: 16, y: 8 }, page)
}

/** The Run filter setting of the inspector, with its Variable switch. */
const runFilterField = (page: Page) =>
  inspector(page)
    .locator('.tr-editor-varor', { has: page.locator('legend', { hasText: 'Run filter' }) })
    .last()

// ---------------------------------------------------------------------------
// Taking a picture

type Box = { x: number; y: number; width: number; height: number }

async function box(locator: Locator): Promise<Box> {
  await locator.scrollIntoViewIfNeeded()
  const b = await locator.boundingBox()
  if (!b) throw new Error(`not visible: ${locator}`)
  return b
}

type Pad = number | { x: number; y: number }

/** The smallest box around all boxes, grown by `pad` and kept in the page. */
function around(boxes: Box[], pad: Pad, page: Page): Box {
  const view = page.viewportSize()!
  const { x: px, y: py } = typeof pad === 'number' ? { x: pad, y: pad } : pad
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - px)
  const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - py)
  const right = Math.min(view.width, Math.max(...boxes.map((b) => b.x + b.width)) + px)
  const bottom = Math.min(view.height, Math.max(...boxes.map((b) => b.y + b.height)) + py)
  return { x, y, width: right - x, height: bottom - y }
}

/** Waits for fonts and animations, so both themes show the same picture. */
async function settle(page: Page) {
  await page.mouse.move(0, 0)
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(300)
}

/** The full width of the inspector, from the top of one element to the bottom of another. */
async function inspectorRows(page: Page, top: Locator, bottom: Locator): Promise<Box> {
  const t = await box(top)
  const b = await box(bottom)
  const panel = await box(inspector(page).locator('.tr-inspector-panel'))
  return around([{ x: panel.x, y: t.y, width: panel.width, height: b.y + b.height - t.y }], { x: 0, y: 12 }, page)
}

/** The preview from its top to the bottom of an element in it. */
async function dockUntil(page: Page, last: Locator): Promise<Box> {
  const d = await box(dock(page))
  const l = await box(last)
  const bottom = Math.min(page.viewportSize()!.height, l.y + l.height + 12)
  return { ...d, height: bottom - d.y }
}

// ---------------------------------------------------------------------------
// The screenshots, by file name

type Shot = {
  /** The image file next to its page, relative to content/en/. */
  file: string
  /** Viewport in CSS pixels; the picture has twice as many. */
  viewport?: { width: number; height: number }
  /** Prepares the page and returns what to photograph (undefined: the window). */
  take: (page: Page) => Promise<Box | undefined>
}

const nodes = 'charts/nodes/images'

/** Padding of crops from the inspector, clear of the settings above and below. */
const tight = { x: 16, y: 6 }

const shots: Shot[] = [
  {
    file: `${nodes}/source-editor.png`,
    viewport: { width: 1600, height: 1000 },
    take: async (page) => {
      await openEditor(page, chart())
      await previewReady(page, 19)
      await page.getByRole('button', { name: 'Fit the graph' }).click()
      return undefined
    },
  },
  {
    file: `${nodes}/source-add.png`,
    take: async (page) => {
      await openEditor(page, chart())
      const palette = page.locator('.tr-palette')
      const add = page.locator('.tr-palette-heading', { hasText: 'Add node' })
      const resample = page.getByRole('button', { name: 'Add Resample' })
      const [p, a, r] = [await box(palette), await box(add), await box(resample)]
      return around([{ x: p.x, y: a.y, width: p.width, height: r.y + r.height - a.y }], 8, page)
    },
  },
  {
    file: `${nodes}/source-metric.png`,
    take: async (page) => {
      await openEditor(page, chart())
      await typeMetric(page, 'load_t')
      const suggestions = page.locator('.cm-tooltip-autocomplete')
      await suggestions.getByText('load_time').waitFor()
      return metricCrop(page, [await box(suggestions)])
    },
  },
  {
    file: `${nodes}/source-metric-problem.png`,
    take: async (page) => {
      await openEditor(page, chart())
      await typeMetric(page, 'load_tme')
      await page.keyboard.press('Escape')
      return metricCrop(page)
    },
  },
  {
    file: `${nodes}/source-run-filter.png`,
    take: async (page) => {
      await openEditor(page, chart())
      return around([await box(runFilterField(page))], tight, page)
    },
  },
  {
    file: `${nodes}/source-run-filter-fields.png`,
    take: async (page) => {
      await openEditor(page, chart())
      const field = inspector(page).getByRole('combobox', { name: 'Add a condition' })
      await field.scrollIntoViewIfNeeded()
      await field.click()
      const list = page.getByRole('listbox')
      await list.waitFor()
      const label = inspector(page).getByText('Add a condition', { exact: true })
      return around([await box(label), await box(field), await box(list)], { x: 4, y: 8 }, page)
    },
  },
  {
    file: `${nodes}/source-units.png`,
    take: async (page) => {
      await openEditor(page, chart({ unit: 'ms' }))
      const warmup = inspector(page).getByText('Include warmup samples', { exact: true })
      const unitOfX = inspector(page).getByRole('textbox', { name: 'Unit of x' })
      return inspectorRows(page, warmup, unitOfX)
    },
  },
  {
    file: `${nodes}/source-preview-unit.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(page, chart({ unit: 'ms' }))
      await previewReady(page, 19)
      await dock(page).locator('th', { hasText: 'ms' }).first().waitFor()
      await growPreview(page)
      return dockUntil(page, dock(page).locator('table').first())
    },
  },
  {
    file: `${nodes}/source-preview.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(page, chart())
      await previewReady(page, 19)
      await growPreview(page)
      return dockUntil(page, dock(page).locator('table').nth(1))
    },
  },
  {
    file: `${nodes}/source-preview-series.png`,
    viewport: { width: 1600, height: 1300 },
    take: async (page) => {
      await openEditor(page, chart({ metric: 'series.fps' }))
      await previewReady(page, 24)
      await growPreview(page)
      return dockUntil(page, dock(page).getByText(/^and \d+ more$/).first())
    },
  },
  {
    file: `${nodes}/source-variables-tab.png`,
    take: async (page) => {
      await openEditor(page, chart({}, [deviceVariable]))
      await inspector(page).getByRole('tab', { name: /Variables/ }).click()
      const panel = inspector(page).locator('.tr-inspector-panel')
      const last = panel.getByRole('button').last()
      const [p, l] = [await box(panel), await box(last)]
      return around([{ ...p, height: l.y + l.height - p.y }], 0, page)
    },
  },
  {
    file: `${nodes}/source-variable.png`,
    take: async (page) => {
      await openEditor(page, chart({ filter: { ...filter, client_device: { var: 'device' } } }, [deviceVariable]))
      return around([await box(runFilterField(page))], tight, page)
    },
  },
]

// ---------------------------------------------------------------------------

const wanted = new Set(positionals)
const unknown = [...wanted].filter((name) => !shots.some((s) => s.file.endsWith(`/${name}.png`)))
if (unknown.length > 0) {
  console.error(`unknown images: ${unknown.join(', ')}`)
  process.exit(2)
}
const selected = shots.filter((s) => wanted.size === 0 || wanted.has(s.file.replace(/^.*\/|\.png$/g, '')))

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
