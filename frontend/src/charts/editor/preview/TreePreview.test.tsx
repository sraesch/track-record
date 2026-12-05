import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { createQueryClient } from '../../../api/queryClient'
import { mockApi, ndjson } from '../../../test/api'
import { chartViewEvents, previewRun } from '../../../test/preview'
import { frame, frames, group, groups } from '../../render/testData'
import type { EditorSpec } from '../model/types'
import { TreePreview } from './TreePreview'
import { usePreviewTree } from './usePreviewTree'

const sample = (run: string, device: string, ys: number[]) =>
  frame({ 'suite.name': 'nightly', 'device.name': device, 'run.id': run }, ['y:ms'], ys.map((y) => [y]))

const output = groups(
  group({ 'device.name': 'pixel' }, frames(sample('r1', 'pixel', [1, 2]), sample('r2', 'pixel', [3]))),
  group({ 'device.name': 'mac' }, frames(sample('r3', 'mac', [4]))),
)

const run = '/ui/api/v1/charts/run'
const spec = { nodes: {} } as unknown as EditorSpec

function Harness() {
  const tree = usePreviewTree({ spec, node: 'n', values: {}, enabled: true })
  return <TreePreview tree={tree} />
}

function show() {
  render(
    <QueryClientProvider client={createQueryClient({ retry: false })}>
      <Harness />
    </QueryClientProvider>,
  )
}

const item = (name: RegExp) => screen.getByRole('treeitem', { name })
const views = (seen: Record<string, unknown>[]) => seen.map((b) => b.view)

describe('TreePreview', () => {
  it('loads the root with its first path, then the points it shows', async () => {
    const seen: Record<string, unknown>[] = []
    mockApi({ [run]: previewRun(output, seen) })
    show()
    expect(await screen.findByRole('tree', { name: 'Groups and frames the node produces' })).toBeInTheDocument()
    expect(item(/^Shared by all 3 frames/)).toHaveAttribute('aria-expanded', 'false')
    expect(item(/^device.name: pixel/)).toHaveAttribute('aria-expanded', 'true')
    expect(item(/^device.name: mac/)).toHaveAttribute('aria-expanded', 'false')
    expect(item(/^Frame 1 run.id: r1/)).toHaveAttribute('aria-expanded', 'true')
    expect(item(/^Frame 2 run.id: r2/)).toHaveAttribute('aria-expanded', 'false')
    // The points of the open frame are a request of their own.
    expect(await screen.findByRole('treeitem', { name: /^2$/ })).toBeInTheDocument()
    expect(views(seen)).toEqual([
      { path: [], offset: 0, limit: 100 },
      { path: [0], offset: 0, limit: 100, frame: 0, fingerprint: 'print' },
    ])
    expect(seen.every((b) => b.until === 'n' && !('preview' in b))).toBe(true)
  })

  it('loads a group when it is opened, by click and keyboard', async () => {
    const user = userEvent.setup()
    const seen: Record<string, unknown>[] = []
    mockApi({ [run]: previewRun(output, seen) })
    show()
    const shared = await screen.findByRole('treeitem', { name: /^Shared by all 3 frames/ })
    await user.click(screen.getByText('Shared by all 3 frames'))
    expect(shared).toHaveAttribute('aria-expanded', 'true')
    expect(item(/^suite.name nightly/)).toBeInTheDocument()

    expect(shared).toHaveFocus()
    await user.keyboard('{ArrowLeft}')
    expect(shared).toHaveAttribute('aria-expanded', 'false')
    await user.keyboard('{End}')
    const mac = item(/^device.name: mac/)
    expect(mac).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(mac).toHaveAttribute('aria-expanded', 'true')
    const frame = await screen.findByRole('treeitem', { name: /^Frame 1 1 point$/ })
    await user.keyboard('{ArrowRight}')
    expect(frame).toHaveFocus()
    expect(views(seen)).toContainEqual({ path: [1], offset: 0, limit: 100, fingerprint: 'print' })
  })

  it('loads the preview again when its output changed', async () => {
    let calls = 0
    mockApi({
      [run]: async (_, request) => {
        const { view } = (await request.json()) as { view: { frame?: number } }
        calls++
        // The points of the first load find the output changed.
        if (calls === 2) {
          return ndjson([
            { type: 'start', node: 'n', partial: false, sources: [], total_samples: 2 },
            { type: 'error', status: 409, code: 'preview_changed', detail: 'changed' },
            { type: 'done' },
          ])
        }
        return ndjson(chartViewEvents(output, view as never))
      },
    })
    show()
    expect(await screen.findByRole('treeitem', { name: /^2$/ })).toBeInTheDocument()
    await waitFor(() => expect(calls).toBe(4))
  })

  it('says when the node produces nothing', async () => {
    mockApi({ [run]: previewRun(frames()) })
    show()
    expect(await screen.findByText('The node produces no frames.')).toBeInTheDocument()
  })
})
