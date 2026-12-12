import { describe, expect, it } from 'vitest'
import { axisName, frameNames } from './labels'
import { frame, t } from './testData'

describe('axisName', () => {
  it('names the columns a function made after the metric', () => {
    const frames = [frame({ metric: 'load_time' }, ['mean:ms', 'p95:ms', 'y:ms'], [[1, 2, 3]])]
    expect(axisName(frames, 'y', 'ms', t)).toBe('load_time (ms)')
    expect(axisName(frames, 'mean', 'ms', t)).toBe('mean of load_time (ms)')
    expect(axisName(frames, 'p95', 'ms', t)).toBe('p95 of load_time (ms)')
  })

  it('names other columns by themselves', () => {
    const frames = [frame({ metric: 'load_time' }, ['spread:ms'], [[1]])]
    expect(axisName(frames, 'spread', 'ms', t)).toBe('spread (ms)')
  })

  it('names the columns of a combine of matched frames by themselves', () => {
    // `b` holds b.mean of another metric; the frame keeps the metric of a.
    const frames = [
      frame(
        { metric: 'load_time', 'b.metric': 'bytes_transferred' },
        ['a:s', 'b:MB', 'mean:s'],
        [[1, 2, 3]],
      ),
    ]
    expect(axisName(frames, 'b', 'MB', t)).toBe('b (MB)')
    expect(axisName(frames, 'mean', 's', t)).toBe('mean (s)')
  })
})

describe('frameNames', () => {
  it('leaves out a partner attribute that equals the own one', () => {
    const frames = [
      frame({ 'param.pipeline': 'draco', 'b.param.pipeline': 'draco' }, ['b'], [[1]]),
      frame({ 'param.pipeline': 'meshopt', 'b.param.pipeline': 'meshopt' }, ['b'], [[2]]),
    ]
    expect(frameNames(frames, t)).toEqual(['param.pipeline: draco', 'param.pipeline: meshopt'])
  })

  it('keeps a partner attribute that differs from the own one', () => {
    const frames = [
      frame({ 'run.id': 'r1', 'b.run.id': 'r0' }, ['b'], [[1]]),
      frame({ 'run.id': 'r2', 'b.run.id': 'r1' }, ['b'], [[2]]),
    ]
    expect(frameNames(frames, t)).toEqual(['b.run.id: r0, run.id: r1', 'b.run.id: r1, run.id: r2'])
  })

  it('names frames by the attributes every frame has', () => {
    // A trend line across runs that differ in environment and status lacks
    // those attributes; the line of a single run has them.
    const across = frame(
      { 'device.name': 'pixel-8', 'scenario.version': 1 },
      ['a.mean'],
      [[1], [2]],
    )
    const single = frame(
      {
        'device.details': 545,
        'device.name': 'pixel-8',
        'environment.id': 404,
        'run.status': 'completed',
        'scenario.version': 2,
        'test_case.id': 609,
      },
      ['a.mean'],
      [[3]],
    )
    expect(frameNames([across, single], t)).toEqual([
      'scenario.version: 1',
      'scenario.version: 2',
    ])
  })

  it('adds attributes only some frames have where the others tell no frames apart', () => {
    const frames = [
      frame({ 'param.size': 1 }, ['y'], [[1]]),
      frame({ 'param.size': 1, 'param.codec': 'av1' }, ['y'], [[2]]),
      frame({ 'param.size': 2 }, ['y'], [[3]]),
    ]
    expect(frameNames(frames, t)).toEqual([
      'param.codec: —, param.size: 1',
      'param.codec: av1, param.size: 1',
      'param.codec: —, param.size: 2',
    ])
  })

  it('tells frames apart within their panel', () => {
    const frames = [
      frame({ 'param.size': 1 }, ['y'], [[1]]),
      frame({ 'param.size': 2 }, ['y'], [[2]]),
      frame({ 'param.size': 1, 'run.status': 'completed' }, ['y'], [[3]]),
      frame({ 'param.size': 2 }, ['y'], [[4]]),
    ]
    const names = ['param.size: 1', 'param.size: 2', 'param.size: 1', 'param.size: 2']
    expect(frameNames(frames, t, new Set(), ['a', 'a', 'b', 'b'])).toEqual(names)
    // In one panel, the first and the third need run.status.
    expect(frameNames(frames, t)).toEqual([
      'param.size: 1, run.status: —',
      'param.size: 2, run.status: —',
      'param.size: 1, run.status: completed',
      'param.size: 2, run.status: —',
    ])
  })
})
