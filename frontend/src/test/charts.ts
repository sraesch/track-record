// Saved charts and dashboards for the tests of their pages.
import type { components } from '../api/schema'
import { frames, trendFrame } from '../charts/render/testData'

type Schemas = components['schemas']
export type Chart = Schemas['Chart']
export type Dashboard = Schemas['Dashboard']

/** A spec: a trend of `load_time` on the branch that `branch` names. */
export const trendSpec = {
  format: 1,
  variables: [{ name: 'branch', type: 'text', default: 'main' }],
  nodes: [
    {
      id: 'runs',
      type: 'source',
      metric: 'load_time',
      filter: { sut_branch: { var: 'branch' } },
    },
    { id: 'stats', type: 'reduce', input: 'runs', functions: ['mean'] },
    { id: 'chart', type: 'line', input: 'stats', x: 'run.started_at', y: 'mean' },
  ],
}

export function chart(id: number, title: string, fields: Partial<Chart> = {}): Chart {
  return {
    id,
    title,
    description: '',
    revision: 1,
    created_at: '2026-11-20T08:00:00Z',
    updated_at: '2026-11-21T08:00:00Z',
    spec: trendSpec,
    valid: true,
    problems: [],
    dashboards: [],
    ...fields,
  }
}

/** A built-in chart (FR-27): addressed by name, without id or revisions. */
export function builtinChart(name: 'trends' | 'compare' | 'series'): Chart {
  return {
    builtin: name,
    title: name,
    description: 'shipped with the server',
    spec: {
      format: 1,
      variables: [{ name: 'metric', type: 'metric' }],
      nodes: [
        { id: 'runs', type: 'source', metric: { var: 'metric' } },
        { id: 'stats', type: 'reduce', input: 'runs', functions: ['mean'] },
        {
          id: 'chart',
          type: 'line',
          input: 'stats',
          x: 'run.started_at',
          y: 'mean',
          annotations: true,
        },
      ],
    },
    valid: true,
    problems: [],
    dashboards: [],
  }
}

/** What a run of the trend returns: one line per device. */
export const trendTree = frames(trendFrame('phone', [1, 2]), trendFrame('tablet', [3, 4]))

export function dashboard(
  id: number,
  title: string,
  fields: Partial<Dashboard> = {},
): Dashboard {
  return {
    id,
    title,
    description: '',
    revision: 1,
    created_at: '2026-11-20T08:00:00Z',
    updated_at: '2026-11-21T08:00:00Z',
    variables: [],
    placements: [],
    charts: [],
    problems: [],
    ...fields,
  }
}

/** The summary of a chart or dashboard, as a list has it. */
export function summary(item: Chart | Dashboard) {
  const { id, title, description, revision, created_at, updated_at } = item
  return { id, title, description, revision, created_at, updated_at }
}

export const created = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 201,
    headers: { 'content-type': 'application/json' },
  })
