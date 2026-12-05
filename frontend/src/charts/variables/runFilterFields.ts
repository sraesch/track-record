// The fields of a run filter that a variable of type `run_filter` can hold
// (docs/rest/chart-spec.md, "Variables"). In step with FIELDS, STATUSES,
// TRIGGERS and VALIDITIES in track-record-core::chart::filter.

export type RunFilterFieldName =
  | 'run_id'
  | 'suite'
  | 'sut_commit'
  | 'sut_branch'
  | 'sut_tag'
  | 'sut_build_config'
  | 'started_after'
  | 'started_before'
  | 'started_within_days'
  | 'latest_runs'
  | 'since_tag'
  | 'since_sut_tag'
  | 'status'
  | 'triggered_by'
  | 'shared_environment_id'
  | 'client_device'
  | 'scenario'
  | 'asset'
  | 'param'
  | 'metric'
  | 'tag'
  | 'validity'

/** Where the suggestions of a text field come from (src/api/lookups.ts). */
export type Lookup =
  | 'suites'
  | 'commits'
  | 'branches'
  | 'sutTags'
  | 'buildConfigs'
  | 'devices'
  | 'scenarios'
  | 'assets'
  | 'metrics'

export type RunFilterField = {
  name: RunFilterFieldName
  type: 'text' | 'time' | 'number'
  list: boolean
  /** The values the server accepts, for an enumeration. */
  options?: readonly string[]
  /** Whole numbers of at least `min`. */
  min?: number
  lookup?: Lookup
}

export const runStatuses = ['running', 'completed', 'failed', 'aborted'] as const
export const runTriggers = ['nightly', 'manual', 'ci'] as const
export const validities = ['valid', 'invalid', 'all'] as const

export const runFilterFields: readonly RunFilterField[] = [
  { name: 'suite', type: 'text', list: false, lookup: 'suites' },
  { name: 'sut_branch', type: 'text', list: false, lookup: 'branches' },
  { name: 'client_device', type: 'text', list: false, lookup: 'devices' },
  { name: 'latest_runs', type: 'number', list: false, min: 1 },
  { name: 'started_within_days', type: 'number', list: false, min: 1 },
  { name: 'started_after', type: 'time', list: false },
  { name: 'started_before', type: 'time', list: false },
  { name: 'since_tag', type: 'text', list: false },
  { name: 'since_sut_tag', type: 'text', list: false, lookup: 'sutTags' },
  { name: 'status', type: 'text', list: true, options: runStatuses },
  { name: 'triggered_by', type: 'text', list: false, options: runTriggers },
  { name: 'validity', type: 'text', list: false, options: validities },
  { name: 'tag', type: 'text', list: true },
  { name: 'sut_commit', type: 'text', list: false, lookup: 'commits' },
  { name: 'sut_tag', type: 'text', list: false, lookup: 'sutTags' },
  {
    name: 'sut_build_config',
    type: 'text',
    list: false,
    lookup: 'buildConfigs',
  },
  { name: 'scenario', type: 'text', list: false, lookup: 'scenarios' },
  { name: 'asset', type: 'text', list: false, lookup: 'assets' },
  { name: 'metric', type: 'text', list: false, lookup: 'metrics' },
  { name: 'param', type: 'text', list: true },
  { name: 'shared_environment_id', type: 'number', list: false },
  { name: 'run_id', type: 'text', list: true },
]

export function runFilterField(name: string): RunFilterField | undefined {
  return runFilterFields.find((field) => field.name === name)
}
