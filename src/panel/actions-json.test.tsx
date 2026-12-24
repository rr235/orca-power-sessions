import { assert, mockHost, mount, test } from 'orca/testing'
import { DEMO } from '../fixtures'
import * as panel from '../panel'
import { replaceActions } from '../actions/rules'
import { actionsJson as actionsJsonOf } from '../shared'
import type { QuickAction } from '../protocol'

test('saving an open JSON editor preserves a running action added elsewhere', async () => {
  const project = DEMO.projects.find((p) => p.path)!
  const action = { id: 'old', name: 'Old', steps: ['bun run dev'], command: 'bun run dev', projectId: project.id, path: project.path!, url: null }
  let actions: QuickAction[] = [action]
  const host = mockHost({ requests: {
    'overview.load': () => ({ ...DEMO, sessions: [], servers: actions.map((a) => ({ ...a, up: a.id === 'new', terminal: null })) }),
    'session.selected': () => null,
    'action.replaceAll': ({ actions: inputs, shown }) => {
      actions = replaceActions(actions, inputs, [project], () => 'unused', shown).list
      return null
    }
  } })
  const view = await mount(panel, { host })
  try {
    await view.press({ label: 'Edit actions as JSON' })
    actions.push({ ...action, id: 'new', name: 'New' })
    // The second report from the same workspace reloads the panel.
    await view.emit('workspace.changed', { context: { workspaceId: 'wt_a', branch: 'main', displayName: 'Workspace A', terminals: [] } })
    await view.emit('workspace.changed', { context: { workspaceId: 'wt_a', branch: 'main', displayName: 'Workspace A', terminals: [] } })
    assert.ok(view.find({ type: 'Text', text: 'New' }), 'the panel reloaded')
    await view.press({ type: 'Button', text: 'Save' })
    assert.equal(view.find({ type: 'Textarea', label: 'Quick actions JSON' }), null)
    assert.deepEqual(actions.map((a) => a.id), ['old', 'new'])
  } finally {
    await view.unmount()
  }
})

test('the settings button beside Add action edits every action as JSON', async () => {
  const project = DEMO.projects.find((p) => p.id === 'github:rr235/blog')!
  const stored = (id: string, name: string) => ({ id, name, steps: [`bun run ${id}`], command: `bun run ${id}`, projectId: project.id, path: project.path as string, url: null })
  let actions: QuickAction[] = [stored('docs', 'Docs'), stored('blog', 'Blog')]
  const saved: unknown[] = []
  const host = mockHost({
    requests: {
      'overview.load': () => ({ ...DEMO, sessions: [], servers: actions.map((a) => ({ ...a, up: a.id === 'blog', terminal: a.id === 'blog' ? 'term_blog' : null })) }),
      'session.selected': () => null,
      'action.replaceAll': ({ actions: list, shown }) => {
        saved.push(list)
        actions = replaceActions(actions, list, DEMO.projects, () => 'unused', shown).list
        return null
      }
    }
  })
  const view = await mount(panel, { host })
  const editor = { type: 'Textarea', label: 'Quick actions JSON' }
  const text = () => String(view.find(editor)?.props.value)
  try {
    await view.press({ label: 'Edit actions as JSON' })
    assert.deepEqual(JSON.parse(text()).map((a: { id: string }) => a.id), ['docs', 'blog'])

    await view.type(editor, '[', { replace: true })
    await view.press({ type: 'Button', text: 'Save' })
    assert.ok(view.find({ text: /^Not valid JSON/ }), 'broken JSON never reaches the worker')
    const [docs, blog] = JSON.parse(actionsJsonOf(actions))
    await view.type(editor, JSON.stringify([blog, { ...docs, projectId: 'nowhere' }]), { replace: true })
    await view.press({ type: 'Button', text: 'Save' })
    assert.ok(view.find({ text: 'Action 2 (Docs): Choose a project with a main checkout.' }), 'the worker names the wrong entry')
    assert.ok(view.find(editor), 'the editor stays open with the text')
    assert.equal(saved.length, 1)

    await view.type(editor, JSON.stringify([blog, { ...docs, name: 'Documentation', steps: ['bun run build'], url: 'localhost:5555' }]), { replace: true })
    await view.press({ type: 'Button', text: 'Save' })
    assert.equal(view.find(editor), null, 'closes once saved')
    assert.deepEqual(actions.map((a) => a.id), ['blog', 'docs'])
    assert.deepEqual([actions[1].name, actions[1].steps, actions[1].url], ['Documentation', ['bun run build'], 'http://localhost:5555'])
    // The settings button closes the editor too, and an action's form replaces it.
    await view.press({ label: 'Edit actions as JSON' })
    await view.press({ label: 'Close actions JSON' })
    assert.equal(view.find(editor), null)
    await view.press({ label: 'Edit actions as JSON' })
    await view.press({ label: 'Edit Documentation' })
    assert.equal(view.find(editor), null)
    assert.ok(view.find({ type: 'Input', label: 'Name' }))
    await view.press({ label: 'Edit actions as JSON' })
    await view.press({ type: 'Button', text: 'Cancel' })
    assert.equal(view.find(editor), null)
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})

test('the JSON editor saves its text unedited, with running and unlinked actions', async () => {
  const saved: unknown[] = []
  const host = mockHost({
    requests: {
      'overview.load': () => ({ ...DEMO, sessions: [] }),
      'session.selected': () => null,
      'action.replaceAll': (input) => {
        saved.push(input)
        return null
      }
    }
  })
  const view = await mount(panel, { host })
  try {
    await view.press({ label: 'Edit actions as JSON' })
    await view.submit({ type: 'Textarea', label: 'Quick actions JSON' })
    assert.equal(view.find({ type: 'Textarea', label: 'Quick actions JSON' } as never), null, 'saved and closed')
    assert.deepEqual(saved, [{ actions: JSON.parse(actionsJsonOf(DEMO.servers)), shown: DEMO.servers.map((a) => a.id) }])
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})
