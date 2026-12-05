import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { frame, frames, group, groups } from '../../render/testData'
import { TreePreview } from './TreePreview'

const sample = (run: string, device: string, ys: number[]) =>
  frame({ 'suite.name': 'nightly', 'device.name': device, 'run.id': run }, ['y:ms'], ys.map((y) => [y]))

const tree = groups(
  group({ 'device.name': 'pixel' }, frames(sample('r1', 'pixel', [1, 2]), sample('r2', 'pixel', [3]))),
  group({ 'device.name': 'mac' }, frames(sample('r3', 'mac', [4]))),
)

const item = (name: RegExp) => screen.getByRole('treeitem', { name })

describe('TreePreview', () => {
  it('shows groups, shared attributes and the first path open', () => {
    render(<TreePreview tree={tree} />)
    expect(screen.getByRole('tree', { name: 'Groups and frames the node produces' })).toBeInTheDocument()
    expect(item(/^Shared by all 3 frames/)).toHaveAttribute('aria-expanded', 'false')
    expect(item(/^device.name: pixel/)).toHaveAttribute('aria-expanded', 'true')
    expect(item(/^device.name: mac/)).toHaveAttribute('aria-expanded', 'false')
    // The first frame is named by what sets it apart and shows its points.
    const first = item(/^Frame 1 run.id: r1/)
    expect(first).toHaveAttribute('aria-expanded', 'true')
    expect(within(first).getByRole('table', { name: 'Points of frame 1' })).toBeInTheDocument()
    expect(item(/^Frame 2 run.id: r2/)).toHaveAttribute('aria-expanded', 'false')
    // Shared attributes are not repeated in a frame.
    expect(within(first).queryByText('suite.name')).not.toBeInTheDocument()
  })

  it('opens and closes rows by click and keyboard', async () => {
    const user = userEvent.setup()
    render(<TreePreview tree={tree} />)
    const shared = item(/^Shared by all 3 frames/)
    await user.click(screen.getByText('Shared by all 3 frames'))
    expect(shared).toHaveAttribute('aria-expanded', 'true')
    expect(item(/^suite.name nightly/)).toBeInTheDocument()

    // One row takes the tab; arrows move and open.
    expect(shared).toHaveFocus()
    await user.keyboard('{ArrowLeft}')
    expect(shared).toHaveAttribute('aria-expanded', 'false')
    await user.keyboard('{End}')
    const mac = item(/^device.name: mac/)
    expect(mac).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(mac).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard('{ArrowRight}')
    expect(item(/^Frame 1 1 point$/)).toHaveFocus()
  })

  it('says when the node produces nothing', () => {
    render(<TreePreview tree={frames()} />)
    expect(screen.getByText('The node produces no frames.')).toBeInTheDocument()
  })
})
