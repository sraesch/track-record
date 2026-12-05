// The screenshots of charts/nodes/match.md.
import type { Page } from 'playwright'
import {
  around,
  box,
  dock,
  dockUntil,
  fitGraph,
  growPreview,
  inspector,
  inspectorRows,
  nodeImages,
  openEditor,
  spec,
  type Shot,
} from '../lib.ts'

/**
 * The experiment run against the baseline run on the same device: the
 * baseline is reduced to one mean per case, matched to every sample of
 * the experiment and compared in a combine.
 */
export function comparison(match: Record<string, unknown> = {}, baseline: Record<string, unknown> = {}) {
  return spec([
    { id: 'experiment', position: { x: 420, y: 0 }, type: 'source', metric: 'load_time', filter: { tag: ['experiment'] } },
    {
      id: 'baseline',
      position: { x: 0, y: 300 },
      type: 'source',
      metric: 'load_time',
      filter: { tag: ['baseline'], client_device: 'macbook-m3-lab-1', ...baseline },
    },
    { id: 'cases', position: { x: 420, y: 300 }, type: 'group', input: 'baseline', by: ['case'] },
    { id: 'means', position: { x: 840, y: 300 }, type: 'combine', input: 'cases', functions: ['mean'] },
    {
      id: 'pairs',
      position: { x: 1260, y: 150 },
      type: 'match',
      inputs: { a: 'experiment', b: 'means' },
      except: ['run', 'sample'],
      ...match,
    },
    {
      id: 'change',
      position: { x: 1680, y: 0 },
      type: 'combine',
      input: 'pairs',
      expressions: [
        { name: 'difference', expression: 'a - b.mean' },
        { name: 'relative', expression: '(a - b.mean) / b.mean', unit: '%' },
      ],
    },
    {
      id: 'table',
      position: { x: 1680, y: 300 },
      type: 'table',
      input: 'change',
      columns: ['param.bandwidth', 'param.pipeline', 'sample.repetition', 'a', 'b.mean', 'difference', 'relative'],
    },
  ])
}

async function openMatch(page: Page, match: Record<string, unknown> = {}, baseline: Record<string, unknown> = {}) {
  await openEditor(page, comparison(match, baseline), { select: 'pairs' })
}

/** Waits until the preview of the match has this many groups. */
async function groupsReady(page: Page, groups: number) {
  await dock(page).getByText(`${groups} groups`, { exact: true }).waitFor({ timeout: 30_000 })
}

export const shots: Shot[] = [
  {
    file: `${nodeImages}/match-editor.png`,
    viewport: { width: 1800, height: 1000 },
    take: async (page) => {
      await openMatch(page)
      await groupsReady(page, 22)
      await fitGraph(page)
      return undefined
    },
  },
  {
    file: `${nodeImages}/match-inputs.png`,
    take: async (page) => {
      await openMatch(page)
      const legend = inspector(page).locator('legend', { hasText: 'Inputs' })
      const add = inspector(page).getByRole('button', { name: 'Add input' })
      return inspectorRows(page, legend, add)
    },
  },
  {
    file: `${nodeImages}/match-key.png`,
    take: async (page) => {
      await openMatch(page)
      const key = inspector(page).getByText('Key', { exact: true }).first()
      const add = inspector(page).getByRole('combobox', { name: 'Add to Except' })
      return inspectorRows(page, key, add)
    },
  },
  {
    file: `${nodeImages}/match-unmatched.png`,
    take: async (page) => {
      await openMatch(page)
      const field = inspector(page).getByRole('combobox', { name: 'Frames without a partner' })
      await field.scrollIntoViewIfNeeded()
      await field.click()
      const list = page.getByRole('listbox')
      await list.waitFor()
      const label = inspector(page).getByText('Frames without a partner', { exact: true })
      return around([await box(label), await box(field), await box(list)], { x: 16, y: 8 }, page)
    },
  },
  {
    file: `${nodeImages}/match-preview.png`,
    viewport: { width: 1600, height: 2000 },
    take: async (page) => {
      await openMatch(page)
      await groupsReady(page, 22)
      await growPreview(page)
      return dockUntil(page, dock(page).locator('table').nth(1))
    },
  },
  {
    file: `${nodeImages}/match-keep.png`,
    viewport: { width: 1600, height: 1600 },
    take: async (page) => {
      await openMatch(page, { unmatched: 'keep' }, { param: ['bandwidth=100'] })
      await groupsReady(page, 22)
      await growPreview(page)
      // Down to the heading of the frame, which says where it comes from.
      const heading = dock(page).getByText('from input a').first()
      const [d, h] = [await box(dock(page)), await box(heading)]
      return { ...d, height: h.y + h.height + 8 - d.y }
    },
  },
  {
    file: `${nodeImages}/match-two-partners.png`,
    take: async (page) => {
      await openMatch(page, { inputs: { a: 'experiment', b: 'baseline' } })
      const error = dock(page).getByText(/two frames with the key/)
      await error.waitFor({ timeout: 30_000 })
      return dockUntil(page, error)
    },
  },
]
