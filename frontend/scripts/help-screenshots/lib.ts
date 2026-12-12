// What the screenshot modules share (main.ts runs them): charts on the seeded
// data, driving the chart editor, and cropping a picture to part of the page.
// A module for one help page may add helpers of its own; change these only
// in a way that keeps the other modules' pictures as they are.
import type { Locator, Page } from 'playwright'

/** The web UI to photograph, set by main.ts (--app). */
export const app = { url: 'http://localhost:5173' }

// ---------------------------------------------------------------------------
// The screenshots of a page

export type Box = { x: number; y: number; width: number; height: number }

export type Shot = {
  /** The image file next to its page, relative to content/en/, e.g. charts/nodes/images/a.png. */
  file: string
  /** Viewport in CSS pixels (default 1600 x 1400); the picture has twice as many. */
  viewport?: { width: number; height: number }
  /** Prepares the page and returns what to photograph (undefined: the window). */
  take: (page: Page) => Promise<Box | undefined>
}

/** Where the images of the node pages go, relative to content/en/. */
export const nodeImages = 'charts/nodes/images'

/** Where the images of the pages in charts/ go, relative to content/en/. */
export const chartImages = 'charts/images'

// ---------------------------------------------------------------------------
// Charts on the seeded data (npm run seed; describe() in scripts/seed.ts)

export type Spec = { format: 1; variables: unknown[]; nodes: unknown[] }

/** The nightly runs of one device: 19 load times in the latest run. */
export const seededFilter = {
  latest_runs: 10,
  suite: 'streaming-nightly',
  triggered_by: 'nightly',
  client_device: 'pixel-8-lab-1',
}

/**
 * Only the latest of these runs. The examples of the nodes read one run, so
 * that their previews and charts stay small enough to follow.
 */
export const latestRunFilter = { ...seededFilter, latest_runs: 1 }

/** A source of `load_time` in the seeded nightly runs, with settings to change. */
export function source(id = 'loads', settings: Record<string, unknown> = {}) {
  return { id, type: 'source', metric: 'load_time', filter: seededFilter, ...settings }
}

/** A spec of these nodes and variables. */
export function spec(nodes: unknown[], variables: unknown[] = []): Spec {
  return { format: 1, variables, nodes }
}

/** A text variable with the seeded device as default. */
export const deviceVariable = { name: 'device', type: 'text', default: 'pixel-8-lab-1' }

// ---------------------------------------------------------------------------
// Driving the chart editor

/**
 * Opens the chart editor with a spec and selects a node (by id, default the
 * first), so its form is in the inspector and its preview in the dock.
 */
export async function openEditor(
  page: Page,
  chart: Spec,
  { select, collapseNav = true }: { select?: string; collapseNav?: boolean } = {},
) {
  await page.goto(`${app.url}/charts/new`)
  if (collapseNav) await page.getByRole('button', { name: 'Collapse navigation' }).click()
  await page.getByRole('button', { name: 'Edit as JSON' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Spec (JSON)' }).fill(JSON.stringify(chart, null, 2))
  await dialog.getByRole('button', { name: 'Apply' }).click()
  await dialog.waitFor({ state: 'hidden' })
  const id = select ?? (chart.nodes[0] as { id: string }).id
  await selectNode(page, id)
}

/** Selects a node in the node list and waits for its form. */
export async function selectNode(page: Page, id: string) {
  await page.locator('.tr-palette-node', { hasText: id }).first().click()
  const title = new RegExp(` ${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
  await inspector(page).getByRole('heading', { name: title }).first().waitFor()
}

export const inspector = (page: Page) => page.locator('aside.tr-workspace-inspector')
export const dock = (page: Page) => page.locator('section.tr-dock')

/**
 * Waits until the preview of the selected node shows its tree of groups and
 * frames. It reads all runs (ADR 0027), so the counts follow the seeded data.
 */
export async function previewReady(page: Page) {
  await dock(page).getByRole('treeitem').first().waitFor({ timeout: 60_000 })
  await treeLoaded(page)
}

/** Waits until no row of the preview tree is still loading. */
export async function treeLoaded(page: Page) {
  await page.waitForLoadState('networkidle')
  await dock(page).locator('.tr-tree-pending').first().waitFor({ state: 'detached', timeout: 60_000 })
}

/** A row of the preview tree, by its text (the first that has it). */
export const treeRow = (page: Page, text: string | RegExp) =>
  dock(page).getByRole('treeitem').filter({ hasText: text }).first()

/** A point of the open frames of the preview tree (the first by default). */
export const pointRow = (page: Page, n = 0) => dock(page).locator('[role="treeitem"][data-kind="point"]').nth(n)

/** The preview down to the last point of the first open frame. */
export async function firstFramePoints(page: Page): Promise<Box> {
  await pointRow(page).waitFor({ timeout: 30_000 })
  await treeLoaded(page)
  const count = await dock(page)
    .getByRole('treeitem')
    .evaluateAll((rows) => {
      const first = rows.findIndex((r) => r.getAttribute('data-kind') === 'point')
      let n = 0
      while (rows[first + n]?.getAttribute('data-kind') === 'point') n++
      return n
    })
  return treeUntil(page, pointRow(page, count - 1))
}

/** The groups of a level of the preview tree (1 is the outermost). */
export const groupRows = (page: Page, level = 1) =>
  dock(page).locator(`[role="treeitem"][data-kind="group"][aria-level="${level}"]`)

/**
 * Closes the first frame, which the tree opens with all its attributes and
 * points, so that the groups and frames around it fit into a picture.
 */
export async function closeFirstFrame(page: Page) {
  await growPreview(page)
  await toggleRow(page, treeRow(page, /^Frame 1\b/))
}

/** Opens or closes a row of the preview tree and waits for what it shows. */
export async function toggleRow(page: Page, row: Locator) {
  await row.click()
  await treeLoaded(page)
}

/**
 * The preview dock down to a row of its tree: a locator, or the index of a
 * row among those drawn.
 */
export async function treeUntil(page: Page, row: Locator | number): Promise<Box> {
  const last = typeof row === 'number' ? dock(page).getByRole('treeitem').nth(row) : row
  await last.waitFor({ timeout: 30_000 })
  await treeLoaded(page)
  // Rows follow each other without a gap: end at the row, not after it.
  const d = await box(dock(page))
  const l = await box(last)
  return { ...d, height: Math.min(page.viewportSize()!.height, l.y + l.height + 2) - d.y }
}

/** Makes the preview as tall as the editor allows. */
export async function growPreview(page: Page) {
  const handle = page.getByRole('separator', { name: 'Resize the preview' })
  await handle.focus()
  await handle.press('End')
}

/** Fits the whole graph into the canvas. */
export async function fitGraph(page: Page) {
  await page.getByRole('button', { name: 'Fit the graph' }).click()
}

/** A setting of the inspector by its label, with its Variable switch. */
export const settingField = (page: Page, label: string) =>
  inspector(page)
    .locator('.tr-editor-varor', { has: page.getByText(label, { exact: true }) })
    .last()

// ---------------------------------------------------------------------------
// Cropping

/** The box of an element, scrolled into view. */
export async function box(locator: Locator): Promise<Box> {
  // A form can draw an element again while it is measured; try a few times.
  for (let attempt = 0; attempt < 3; attempt++) {
    await locator.waitFor({ state: 'visible', timeout: 30_000 })
    await locator.scrollIntoViewIfNeeded()
    const b = await locator.boundingBox()
    if (b) return b
    await locator.page().waitForTimeout(500)
  }
  throw new Error(`not visible: ${locator}`)
}

export type Pad = number | { x: number; y: number }

/** Padding of crops from the inspector, clear of the settings above and below. */
export const tight = { x: 16, y: 6 }

/** The smallest box around all boxes, grown by `pad` and kept in the page. */
export function around(boxes: Box[], pad: Pad, page: Page): Box {
  const view = page.viewportSize()!
  const { x: px, y: py } = typeof pad === 'number' ? { x: pad, y: pad } : pad
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - px)
  const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - py)
  const right = Math.min(view.width, Math.max(...boxes.map((b) => b.x + b.width)) + px)
  const bottom = Math.min(view.height, Math.max(...boxes.map((b) => b.y + b.height)) + py)
  return { x, y, width: right - x, height: bottom - y }
}

/** The full width of the inspector, from the top of one element to the bottom of another. */
export async function inspectorRows(page: Page, top: Locator, bottom: Locator): Promise<Box> {
  const t = await box(top)
  const b = await box(bottom)
  const panel = await box(inspector(page).locator('.tr-inspector-panel'))
  return around([{ x: panel.x, y: t.y, width: panel.width, height: b.y + b.height - t.y }], { x: 0, y: 12 }, page)
}

/** The preview from its top to the bottom of an element in it. */
export async function dockUntil(page: Page, last: Locator): Promise<Box> {
  const d = await box(dock(page))
  const l = await box(last)
  const bottom = Math.min(page.viewportSize()!.height, l.y + l.height + 12)
  return { ...d, height: bottom - d.y }
}

/** Waits for fonts and animations, so both themes show the same picture. */
export async function settle(page: Page) {
  await page.mouse.move(0, 0)
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(300)
}
