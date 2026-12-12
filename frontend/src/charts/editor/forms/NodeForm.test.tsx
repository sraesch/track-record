import { screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { mockApi } from '../../../test/api'
import { chart } from '../../../test/charts'
import { enterText } from '../../../test/input'
import { renderApp } from '../../../test/render'

const spec = {
  format: 1,
  variables: [
    { name: 'm', type: 'metric', default: 'fps' },
    { name: 'along', type: 'attribute', list: true, default: ['run'] },
  ],
  nodes: [
    { id: 'runs', type: 'source', metric: 'load_time', position: { x: 0, y: 0 } },
    { id: 'stats', type: 'reduce', input: 'runs', functions: ['mean'], position: { x: 240, y: 0 } },
    { id: 'chart', type: 'table', input: 'stats', columns: ['mean'], position: { x: 480, y: 0 } },
  ],
}

const shapes = {
  runs: { attributes: ['run.id', 'device.name', 'param.*'], columns: [{ name: 'y', unit: 'ms' }], levels: [] },
  stats: { attributes: ['run.id', 'device.name'], columns: [{ name: 'mean', unit: 'ms' }], levels: [] },
}

function open(saved: Record<string, unknown> = spec) {
  mockApi({
    '/ui/api/v1/charts/1': () => chart(1, 'Load time', { spec: saved }),
    '/ui/api/v1/charts/validate': () => ({ well_formed: true, previewable: true, valid: true, problems: [], nodes: shapes }),
  })
  const user = userEvent.setup()
  renderApp('/charts/1/edit')
  return user
}

async function select(user: UserEvent, id: string) {
  const nodes = await screen.findByRole('region', { name: 'Nodes' })
  await user.click(within(nodes).getByRole('button', { name: new RegExp(`^${id}`) }))
}

async function add(user: UserEvent, type: string) {
  await user.click(screen.getByRole('button', { name: `Add ${type}` }))
}

async function choose(user: UserEvent, name: string, option: string) {
  await user.click(screen.getByRole('combobox', { name }))
  await user.click(await screen.findByRole('option', { name: option }))
}

/** The spec in the editor, as the JSON dialog shows it. */
async function shownSpec(user: UserEvent) {
  await user.click(screen.getByRole('button', { name: 'Edit as JSON' }))
  const dialog = screen.getByRole('dialog', { name: 'Spec as JSON' })
  const value = (within(dialog).getByLabelText(/^Spec/) as HTMLTextAreaElement).value
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  return JSON.parse(value) as typeof spec & { nodes: Record<string, unknown>[] }
}

describe('node forms', () => {
  it('link to the help of every node and of its settings in a new tab', async () => {
    const user = open()
    await select(user, 'runs')
    const help = await screen.findByRole('link', { name: 'Help: Source' })
    expect(help).toHaveAttribute('href', '/help/charts/nodes/source')
    expect(help).toHaveAttribute('target', '_blank')
    const setting = (name: string) => screen.getByRole('link', { name: `Help: ${name}` })
    expect(setting('Run filter')).toHaveAttribute('href', '/help/charts/nodes/source#run-filter')
    expect(setting('Run filter')).toHaveAttribute('target', '_blank')
    expect(setting('Metric')).toHaveAttribute('href', '/help/charts/nodes/source#metric')
    expect(setting('Include warmup samples')).toHaveAttribute(
      'href',
      '/help/charts/nodes/source#include-warmup-samples',
    )
    expect(setting('Unit of x')).toHaveAttribute('href', '/help/charts/nodes/source#unit-and-unit-of-x')
    await select(user, 'stats')
    expect(await screen.findByRole('link', { name: 'Help: Reduce' })).toHaveAttribute(
      'href',
      '/help/charts/nodes/reduce',
    )
    expect(screen.queryByRole('link', { name: 'Help: Run filter' })).not.toBeInTheDocument()
    expect(setting('Column')).toHaveAttribute('href', '/help/charts/nodes/reduce#column')
    expect(setting('Functions')).toHaveAttribute('href', '/help/charts/nodes/reduce#functions')
    await select(user, 'chart')
    expect(await screen.findByRole('link', { name: 'Help: Table' })).toBeInTheDocument()
    expect(setting('Columns')).toHaveAttribute('href', '/help/charts/nodes/table#columns')
    expect(setting('Group levels')).toHaveAttribute('href', '/help/charts/nodes/table#group-levels')
  })

  it('lets a variable of a fitting type stand for a setting', async () => {
    const user = open()
    await select(user, 'runs')
    expect(screen.queryByRole('link', { name: 'Help: Variable' })).not.toBeInTheDocument()
    await user.click(await screen.findByRole('switch', { name: 'Use a variable for Metric' }))
    expect(screen.getByRole('combobox', { name: 'Metric' })).toHaveTextContent('m')
    // The setting keeps its help, and the switch links to how variables work.
    expect(screen.getByRole('link', { name: 'Help: Metric' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Help: Variable' })).toHaveAttribute(
      'href',
      '/help/charts/variables#use-a-variable-in-a-setting',
    )
    expect((await shownSpec(user)).nodes[0]).toMatchObject({ metric: { var: 'm' } })
    await user.click(screen.getByRole('switch', { name: 'Use a variable for Metric' }))
    expect((await shownSpec(user)).nodes[0]).toMatchObject({ metric: '' })
  })

  it('says how to get a variable where none fits, not the server\'s problem', async () => {
    mockApi({
      '/ui/api/v1/charts/1': () => chart(1, 'Load time', { spec: { ...spec, variables: [] } }),
      '/ui/api/v1/charts/validate': () => ({
        well_formed: true, previewable: true,
        valid: false,
        problems: [{ node: 'runs', setting: 'metric', message: 'there is no variable ""' }],
        nodes: shapes,
      }),
    })
    const user = userEvent.setup()
    renderApp('/charts/1/edit')
    await select(user, 'runs')
    await user.click(await screen.findByRole('switch', { name: 'Use a variable for Metric' }))
    expect(
      await screen.findByText('No variable of this type yet; add one under Variables.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('there is no variable ""')).not.toBeInTheDocument()
  })

  it('adds a node after the selected one and builds its key from suggestions and variables', async () => {
    const user = open()
    await select(user, 'runs')
    await add(user, 'Group')
    const field = await screen.findByRole('combobox', { name: 'Add to By' })
    await user.type(field, 'device')
    await user.click(await screen.findByRole('option', { name: 'device.name' }))
    await choose(user, 'Add a variable to By', 'along')
    expect(screen.getByText('variable along')).toBeInTheDocument()
    const group = (await shownSpec(user)).nodes.at(-1)
    expect(group).toMatchObject({
      id: 'group',
      type: 'group',
      input: 'runs',
      by: ['device.name', { var: 'along' }],
    })
  })

  it('keeps the JSON type of condition values', async () => {
    const user = open()
    await select(user, 'runs')
    await add(user, 'Filter')
    await user.click(await screen.findByRole('button', { name: 'Add condition' }))
    await enterText(user, screen.getByRole('combobox', { name: /Attribute or column 1/ }), 'param.size')
    await choose(user, 'Operator 1', '≥ at least')
    await enterText(user, screen.getByLabelText('Value 1'), '10')
    expect((await shownSpec(user)).nodes.at(-1)).toMatchObject({
      conditions: [{ attribute: 'param.size', op: '>=', value: 10 }],
    })
  })

  it('leaves run filter conditions without a value out of the spec', async () => {
    // Issue 52: "" filtered for runs with an empty value.
    const user = open()
    await select(user, 'runs')
    await choose(user, 'Add a condition', 'Since the run tagged')
    const field = screen.getByLabelText('Since the run tagged')
    expect((await shownSpec(user)).nodes[0]?.filter).toBeUndefined()

    await enterText(user, field, 'v1.0')
    expect((await shownSpec(user)).nodes[0]?.filter).toEqual({ since_tag: 'v1.0' })

    await user.clear(screen.getByLabelText('Since the run tagged'))
    // The row stays, so that a value can be typed again.
    expect(screen.getByLabelText('Since the run tagged')).toBeInTheDocument()
    expect((await shownSpec(user)).nodes[0]?.filter).toEqual({})

    const variable = screen.getByRole('switch', { name: 'Use a variable for Since the run tagged' })
    await user.click(variable)
    await user.click(variable)
    expect((await shownSpec(user)).nodes[0]?.filter).toEqual({})

    await user.click(screen.getByRole('button', { name: 'Remove the condition on Since the run tagged' }))
    expect(screen.queryByLabelText('Since the run tagged')).not.toBeInTheDocument()
  })

  it('binds a run filter condition to a variable, switches back and removes it', async () => {
    const user = open({
      ...spec,
      variables: [...spec.variables, { name: 'branch', type: 'text', default: 'main' }],
    })
    await select(user, 'runs')
    await choose(user, 'Add a condition', 'Branch')
    await enterText(user, screen.getByLabelText('Branch'), 'main')
    // A number that does not parse is kept, so that the server says why.
    await choose(user, 'Add a condition', 'Latest runs')
    await enterText(user, screen.getByLabelText('Latest runs'), 'ten')
    expect((await shownSpec(user)).nodes[0]?.filter).toEqual({
      sut_branch: 'main',
      latest_runs: 'ten',
    })

    const variable = screen.getByRole('switch', { name: 'Use a variable for Branch' })
    await user.click(variable)
    expect((await shownSpec(user)).nodes[0]?.filter).toMatchObject({
      sut_branch: { var: 'branch' },
    })
    await user.click(screen.getByRole('switch', { name: 'Use a variable for Branch' }))
    expect((await shownSpec(user)).nodes[0]?.filter).toEqual({ latest_runs: 'ten' })

    await user.click(
      screen.getByRole('button', { name: 'Remove the condition on Latest runs' }),
    )
    expect((await shownSpec(user)).nodes[0]?.filter).toEqual({})
  })

  it('says when no variable fits a setting that is switched to one', async () => {
    const user = open()
    await select(user, 'runs')
    await choose(user, 'Add a condition', 'Since the run tagged')
    await user.click(
      screen.getByRole('switch', { name: 'Use a variable for Since the run tagged' }),
    )
    expect(screen.getByText(/No variable of this type yet/)).toBeInTheDocument()
    expect((await shownSpec(user)).nodes[0]?.filter).toEqual({ since_tag: { var: '' } })
  })

  it('keeps the place and the focus of a run filter condition that is cleared', async () => {
    const user = open()
    await select(user, 'runs')
    await choose(user, 'Add a condition', 'Since the run tagged')
    await enterText(user, screen.getByLabelText('Since the run tagged'), 'v1.0')
    await choose(user, 'Add a condition', 'Latest runs')
    await enterText(user, screen.getByLabelText('Latest runs'), '5')
    expect((await shownSpec(user)).nodes[0]?.filter).toEqual({ since_tag: 'v1.0', latest_runs: 5 })

    const tag = screen.getByLabelText('Since the run tagged')
    await user.click(tag)
    await user.keyboard('{Backspace}{Backspace}{Backspace}{Backspace}')
    // Still the first row, still focused: the next keys go into it.
    const order = screen
      .getByLabelText('Since the run tagged')
      .compareDocumentPosition(screen.getByLabelText('Latest runs'))
    expect(order & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByLabelText('Since the run tagged')).toHaveFocus()
    await user.keyboard('v2')
    expect((await shownSpec(user)).nodes[0]?.filter).toEqual({ since_tag: 'v2', latest_runs: 5 })
  })

  it('connects the inputs of a match by name', async () => {
    const user = open()
    await select(user, 'stats')
    await add(user, 'Match')
    expect(await screen.findByText('stats → match (a)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add input' }))
    expect(screen.getByText('runs → match (b)')).toBeInTheDocument()
    const name = screen.getByLabelText('Name of input b')
    await user.clear(name)
    await user.type(name, 'sut{Enter}')
    expect(screen.getByText(/This name is taken by attributes/)).toBeInTheDocument()
    await user.clear(name)
    await user.type(name, 'ref{Enter}')
    expect(screen.getByText('runs → match (ref)')).toBeInTheDocument()
  })

  it('switches a combine between functions and expressions', async () => {
    const user = open()
    await select(user, 'stats')
    await add(user, 'Combine')
    expect(screen.getByRole('link', { name: 'Help: Functions' })).toHaveAttribute(
      'href',
      '/help/charts/nodes/combine#functions',
    )
    await user.click(await screen.findByRole('button', { name: 'Expressions' }))
    expect(screen.getByLabelText('Expression 1')).toHaveValue('a - b')
    expect(screen.getByRole('link', { name: 'Help: Expressions' })).toHaveAttribute(
      'href',
      '/help/charts/nodes/combine#expressions',
    )
    const node = (await shownSpec(user)).nodes.at(-1)
    expect(node).toMatchObject({ expressions: [{ name: 'difference', expression: 'a - b' }] })
    expect(node).not.toHaveProperty('functions')
  })

  it('renames a node with the inputs that read it, and removes one', async () => {
    const user = open()
    await select(user, 'stats')
    const id = await screen.findByLabelText('Id')
    await user.clear(id)
    await user.type(id, 'runs')
    expect(screen.getByText('Another node has this id.')).toBeInTheDocument()
    await user.clear(id)
    await user.type(id, 'means')
    // Leaving the field renames; the form stays, so the focus moves on.
    await user.tab()
    expect(screen.getByText('means → chart')).toBeInTheDocument()
    expect(screen.getByLabelText('Id')).toBe(id)
    expect(document.activeElement).not.toBe(document.body)

    await user.click(screen.getByRole('button', { name: 'Remove means' }))
    expect(screen.queryByText(/means/)).not.toBeInTheDocument()
    expect(screen.queryByText('runs → means')).not.toBeInTheDocument()
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Nodes' })),
    )
  })

  it('shows the problems of a list that no row shows', async () => {
    mockApi({
      '/ui/api/v1/charts/1': () => chart(1, 'Load time', { spec }),
      '/ui/api/v1/charts/validate': () => ({
        well_formed: true, previewable: true,
        valid: false,
        problems: [{ node: 'sort', setting: 'by', message: 'sort needs at least one key' }],
        nodes: shapes,
      }),
    })
    const user = userEvent.setup()
    renderApp('/charts/1/edit')
    await select(user, 'stats')
    await add(user, 'Sort')
    expect(await screen.findByText('sort needs at least one key')).toBeInTheDocument()
  })

  it('renames a variable with the settings it stands for', async () => {
    const user = open()
    await select(user, 'runs')
    await user.click(await screen.findByRole('switch', { name: 'Use a variable for Metric' }))
    await user.click(screen.getByRole('tab', { name: /^Variables/ }))
    const name = screen.getByLabelText('Name of variable 1')
    await user.clear(name)
    // A name another variable has is not taken.
    await user.type(name, 'along{Enter}')
    expect(screen.getByText('Another variable has this name.')).toBeInTheDocument()
    await user.clear(name)
    await user.type(name, 'metric{Enter}')
    const shown = await shownSpec(user)
    expect(shown.variables[0]).toMatchObject({ name: 'metric' })
    expect(shown.nodes[0]).toMatchObject({ metric: { var: 'metric' } })
  })

  it('shows the default of the right variable after one is removed', async () => {
    const two = {
      ...spec,
      variables: [
        { name: 'a', type: 'text', default: 'main' },
        { name: 'b', type: 'text', default: 'dev' },
      ],
    }
    mockApi({
      '/ui/api/v1/charts/1': () => chart(1, 'Load time', { spec: two }),
      '/ui/api/v1/charts/validate': () => ({ well_formed: true, previewable: true, valid: true, problems: [], nodes: shapes }),
    })
    const user = userEvent.setup()
    renderApp('/charts/1/edit')
    await user.click(await screen.findByRole('tab', { name: /^Variables/ }))
    expect(await screen.findByLabelText('Default of a')).toHaveValue('main')
    await user.click(screen.getByRole('button', { name: 'Remove variable a' }))
    // `b` moves into the first row and shows its own default.
    expect(screen.getByLabelText('Name of variable 1')).toHaveValue('b')
    expect(screen.getByLabelText('Default of b')).toHaveValue('dev')
  })

  it('offers only nodes as input that make no cycle', async () => {
    const user = open()
    await select(user, 'runs')
    // A source reads nothing.
    expect(screen.queryByRole('combobox', { name: 'Input' })).not.toBeInTheDocument()
    await select(user, 'stats')
    await user.click(await screen.findByRole('combobox', { name: 'Input' }))
    expect(screen.getByRole('option', { name: 'runs (Source)' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /^chart/ })).not.toBeInTheDocument()
  })

  it('declares variables with a type and a default', async () => {
    const user = open()
    await user.click(await screen.findByRole('tab', { name: /^Variables/ }))
    expect(await screen.findByRole('link', { name: 'Help: Variables' })).toHaveAttribute(
      'href',
      '/help/charts/variables',
    )
    await user.click(await screen.findByRole('button', { name: 'Add variable' }))
    const name = screen.getByLabelText('Name of variable 3')
    await user.clear(name)
    await user.type(name, 'branch{Enter}')
    await enterText(user, screen.getByLabelText('Default of branch'), 'main')
    expect((await shownSpec(user)).variables.at(-1)).toEqual({
      name: 'branch',
      type: 'text',
      default: 'main',
    })
    await user.click(screen.getByRole('checkbox', { name: 'Optional (branch)' }))
    expect((await shownSpec(user)).variables.at(-1)).toEqual({
      name: 'branch',
      type: 'text',
      optional: true,
    })
  })
})
