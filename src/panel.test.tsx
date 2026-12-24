// `orca plugin test .` runs this in Node with the same runtime and checks Orca uses.
import { assert, mockHost, mount, test, type TreeSnapshot } from 'orca/testing'
import { storage } from 'orca'
import { mock } from 'node:test'
import { DEMO, DEMO_WORKTREES } from './fixtures'
import * as panel from './panel'
import { byWorktree } from './panel/sessions'
import { saveAction, storedActions } from './actions/rules'

const SESSION = 'Onboarding checklist for new tenants'
const FAVOURITES_NOTE = 'Press the star beside a session to add it here.'

type View = Awaited<ReturnType<typeof mount>>

/** The dropdown beside Sessions. */
const FILTER = { type: 'Select', label: 'Projects to show' } as const

/** Every star's image, in the order on screen: its alt says what pressing it does. */
const starImages = (view: View) => view.findAll({ type: 'Image' }).filter((image) => /\/star(-filled)?-(dark|light)\.png$/.test(String(image.props.src)))

/** The pressable stars that add this session to Favourites (`Add`) or take it out (`Remove`), in the order on screen. */
function stars(view: View, does: 'Add' | 'Remove', title: string) {
  const alt = does === 'Add' ? `Add ${title} to Favourites` : `Remove ${title} from Favourites`
  const rows = view.findAll({ type: 'ListItem' })
  return starImages(view)
    .filter((image) => image.props.alt === alt)
    .map((image) => ({ row: rows.find((row) => image.path.startsWith(row.path))!, src: String(image.props.src) }))
}

test('single-line steps keep Input rows while legacy multiline commands save unchanged', async () => {
  const project = DEMO.projects.find((p) => p.id === 'github:rr235/blog')!
  const command = 'if true; then\n  bun run dev\nfi'
  let actions = storedActions([{ id: 'legacy', name: 'Legacy', command, projectId: project.id, path: project.path, url: 'http://localhost:4000' }])!
  actions.push({ ...actions[0], id: 'single', name: 'Single', command: 'bun run dev', steps: ['bun run dev'] })
  const host = mockHost({
    requests: {
      'overview.load': () => ({ ...DEMO, sessions: [], servers: actions.map((a) => ({ ...a, up: false, terminal: null })) }),
      'session.selected': () => null,
      'action.save': (input) => {
        actions = saveAction(actions, input, [project], 'unused')
        return null
      }
    }
  })
  const view = await mount(panel, { host })
  try {
    await view.press({ label: 'Edit Single' })
    assert.equal(view.find({ type: 'Input', label: 'Step 1' } as never)?.props.value, 'bun run dev')
    assert.equal(view.find({ type: 'Textarea', label: 'Step 1' } as never), null)
    await view.press({ label: 'Edit Legacy' })
    assert.equal(view.find({ type: 'Textarea', label: 'Step 1' } as never)?.props.value, command)
    assert.equal(view.find({ type: 'Textarea', label: 'Step 1' } as never)?.props.rows, 2)
    assert.equal(view.find({ type: 'Input', label: 'Step 1' } as never), null)
    assert.equal(view.find({ label: 'Step 2' }), null)
    await view.type({ type: 'Input', label: 'Name' } as never, 'Renamed', { replace: true })
    await view.press({ type: 'Button', text: 'Save' })
    assert.deepEqual([actions[0].name, actions[0].command, actions[0].steps, actions[0].url], ['Renamed', command, [command], 'http://localhost:4000'])
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})

test('a closed session disappears on a workspace report before any timer advances', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  let sessions = DEMO.sessions
  const host = mockHost({ requests: {
    'overview.load': () => ({ ...DEMO, sessions }),
    'session.selected': () => null
  } })
  const view = await mount(panel, { host })
  const report = { context: { workspaceId: 'wt_a', branch: 'main', displayName: 'Workspace A', terminals: [{ id: 't1' }] } }
  try {
    await view.emit('workspace.changed', report)
    assert.ok(view.find({ text: sessions[0].title }))
    sessions = sessions.slice(1)
    await view.emit('workspace.changed', report)
    assert.equal(view.find({ text: DEMO.sessions[0].title }), null, 'the close can still list the terminal')
  } finally {
    await view.unmount()
    mock.timers.reset()
  }
})

test('a slow command refresh completes without overlapping polls', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  let loads = 0
  const action = { id: 'sync', name: 'Sync', steps: ['bun build'], projectId: null, url: null, terminal: 'term_sync' }
  const host = mockHost({ requests: {
    'overview.load': async () => {
      const first = ++loads === 1
      if (!first) await new Promise((resolve) => setTimeout(resolve, 2300))
      return { ...DEMO, sessions: [], servers: [{ ...action, up: first }] }
    },
    'session.selected': () => null
  } })
  const view = await mount(panel, { host })
  try {
    mock.timers.tick(2000)
    await new Promise((resolve) => setImmediate(resolve))
    mock.timers.tick(2000)
    assert.equal(loads, 2, 'one overview request stays in flight')
    mock.timers.tick(300)
    await view.settled()
    assert.ok(view.find({ label: 'Run Sync' }))
  } finally {
    await view.unmount()
    mock.timers.reset()
  }
})

test('shows quick actions, sessions and projects, and starts an action', async () => {
  const started: string[] = []
  const focused: string[] = []
  const host = mockHost({
    requests: {
      'overview.load': () => DEMO,
      'server.start': ({ id }) => {
        started.push(id)
        return null
      },
      'session.focus': ({ key, path }) => {
        focused.push(`${key} ${path}`)
        return null
      },
      'session.selected': () => ({ worktreeId: 'r2::/w/kb', key: 'p2' })
    }
  })
  const view = await mount(panel, { host })
  const browsed = () => host.callsOf('shell.openExternal').map((params) => (params as { url: string }).url)
  try {
    for (const text of ['Platform', 'Primer', 'Website', 'KB', 'Blog', 'Onboarding checklist for new tenants', 'Planner', 'CRM']) {
      assert.ok(view.find({ text }), `shows ${text}`)
    }
    await view.press(view.find({ label: 'Run Primer' }) as never)
    assert.deepEqual(started, ['primer'])
    // A running action ends with its terminal, then open, then a green dot; open goes to the default browser.
    const terminal = view.find({ label: 'Show Platform terminal' })
    const open = view.find({ label: 'Open Platform' })
    assert.ok(terminal && open && terminal.path < open.path, `terminal before open: ${terminal?.path} ${open?.path}`)
    const dots = view.findAll({ type: 'Text', text: '●' }).filter((d) => d.props.tone === 'success')
    assert.ok(dots.some((d) => d.path > (open?.path ?? '')), 'a green dot after open')
    await view.press(view.find({ label: 'Open Platform' }) as never)
    assert.deepEqual(browsed(), ['http://demo.localhost:3100'])

    const row = (title: string) => ({ type: 'ListItem', text: new RegExp(title) }) as const
    // Orca shows the chat's tab, so its title is in normal text.
    const title = (text: string) => view.find({ type: 'Text', text })?.props.muted
    assert.equal(title('Review search ranking change'), false, 'the tab Orca shows')
    assert.equal(title('Draft post layout'), true, 'a tab Orca does not show')
    // The workspace Orca shows names its project in normal text, here the group outside every project.
    const project = (text: string) => view.findAll({ type: 'Text', text }).find((n) => n.props.size === 'xs')?.props.muted
    assert.equal(project('knowledge-base'), false, 'the project Orca shows')
    assert.equal(project('Platform'), true, 'a project Orca does not show')
    // A session is one row: its title, then its star.
    const line = view.find(row(SESSION))
    const star = stars(view, 'Add', SESSION)[0]?.row
    assert.ok(line && star && line.path < star.path && !star.path.startsWith(line.path), 'a star after the title, outside the row that is pressed')
    await view.press(row(SESSION))
    assert.deepEqual(focused, ['p1 /w/platform'], 'the title shows its tab in Orca')
    assert.equal(title('Review search ranking change'), true, 'the pressed session is the one shown now')
    assert.equal(title(SESSION), false)
    assert.equal(project('Platform'), false, 'and its project')
    assert.equal(project('knowledge-base'), true)
    assert.equal(view.find({ type: 'Text', text: SESSION })?.props.truncate, true, 'a title stays one line')
    assert.ok(!view.find(row(SESSION))?.props.current, 'and has no background')
    assert.deepEqual(host.refusals, [], 'Orca allows the link, since it comes from a press')
    // Orca draws what it accepts: a dropped component or prop would show up as a warning.
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    assert.deepEqual(view.errors, [])
  } finally {
    // Always unmount: a failed assertion would otherwise leave the panel running and the run hanging.
    await view.unmount()
  }
})

test('a session\'s star adds it to Favourites above Sessions, and removes it', async () => {
  const focused: string[] = []
  const host = mockHost({
    requests: {
      'overview.load': () => DEMO,
      'session.focus': ({ key }) => {
        focused.push(key)
        return null
      }
    }
  })
  const view = await mount(panel, { host })
  const note = () => view.find({ type: 'Text', text: FAVOURITES_NOTE })
  const headers = () => {
    const favourites = view.find({ type: 'Text', text: 'Favourites' })
    const sessions = view.find({ type: 'Text', text: 'Sessions' })
    assert.ok(favourites && sessions && favourites.path < sessions.path, 'Favourites sits above Sessions')
    return { favourites: favourites.path, sessions: sessions.path }
  }
  try {
    await view.settled()
    headers()
    assert.ok(note(), 'an empty Favourites says how to add one')
    await view.press({ type: 'ListItem', text: /^Favourites$/ })
    assert.equal(note(), null, 'the line shows only while Favourites is open')
    await view.press({ type: 'ListItem', text: /^Favourites$/ })
    assert.ok(note(), 'and returns when it opens')

    const add = stars(view, 'Add', SESSION)
    assert.equal(add.length, 1)
    assert.match(add[0].src, /\/star-(dark|light)\.png$/, 'an outline')
    await view.press(add[0].row as never)
    await view.settled()
    assert.deepEqual(host.data().storage.pinned, ['p1'], 'the favourite is stored for every panel')
    assert.equal(note(), null, 'the line hides once there is a favourite')
    assert.equal(stars(view, 'Add', SESSION).length, 0)

    // The session shows in Favourites and stays in its project, with a filled star in both places.
    const remove = stars(view, 'Remove', SESSION)
    const at = headers()
    assert.equal(remove.length, 2)
    assert.ok(remove[0].row.path > at.favourites && remove[0].row.path < at.sessions && remove[1].row.path > at.sessions, 'one in Favourites, one in its project')
    for (const star of remove) {
      assert.match(star.src, /\/star-filled-(dark|light)\.png$/, 'filled while a favourite')
    }
    assert.equal(view.findAll({ type: 'Text', text: SESSION }).length, 2)
    assert.deepEqual(focused, [], 'a star leaves Orca on its tab')
    await view.press({ type: 'ListItem', text: new RegExp(SESSION) })
    assert.deepEqual(focused, ['p1'], 'a favourite\'s title shows its tab')

    // Either star removes it.
    await view.press(stars(view, 'Remove', SESSION)[0].row as never)
    await view.settled()
    assert.deepEqual(host.data().storage.pinned, [], 'the star in Favourites removes it')
    assert.ok(note(), 'and how to add one returns')
    await view.press(stars(view, 'Add', SESSION)[0].row as never)
    await view.press(stars(view, 'Remove', SESSION)[1].row as never)
    await view.settled()
    assert.deepEqual(host.data().storage.pinned, [], 'and so does the star in its project')
    assert.equal(view.findAll({ type: 'Text', text: SESSION }).length, 1, 'the session stays in its project')
    assert.deepEqual([view.warnings, view.errors], [[], []])
  } finally {
    await view.unmount()
  }
})

test('a session whose pane Orca does not name has no star', async () => {
  const [first, ...rest] = DEMO.sessions
  const unnamed = { ...first, key: `${first.worktreeId}#0` }
  const host = mockHost({ requests: { 'overview.load': () => ({ ...DEMO, sessions: [unnamed, ...rest] }) } })
  const view = await mount(panel, { host })
  try {
    await view.settled()
    assert.ok(view.find({ type: 'Text', text: SESSION }), 'the session shows')
    assert.equal(stars(view, 'Add', SESSION).length, 0, 'its key changes as others end, so it could not stay a favourite')
    assert.equal(stars(view, 'Add', 'Draft post layout').length, 1)
  } finally {
    await view.unmount()
  }
})

test('the dropdown shows only active projects, then all of them again', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const host = mockHost({ requests: { 'overview.load': () => DEMO } })
  const view = await mount(panel, { host })
  const flashes = () => view.findAll({ type: 'Text', text: '●' }).filter((dot) => dot.props.muted === true)
  try {
    await view.settled()
    const filter = () => view.find(FILTER)?.props
    assert.deepEqual((filter()?.options as { label: string }[]).map((o) => o.label), ['All', 'Active'])
    assert.equal(filter()?.value, 'all')
    assert.ok(view.find({ type: 'Text', text: 'CRM' }) && view.find({ type: 'Text', text: 'Planner' }), 'all projects show at first')
    await view.select(FILTER, 'active')
    assert.equal(view.find({ type: 'Text', text: 'CRM' }), null, 'a project without sessions hides')
    assert.equal(view.find({ type: 'Text', text: 'Planner' }), null)
    assert.ok(view.find({ type: 'Text', text: 'Platform' }) && view.find({ type: 'Text', text: 'Personal Blog' }), 'projects with sessions stay')
    assert.equal(filter()?.value, 'active')
    assert.equal(view.persisted.plugin.projectsWithSessionsOnly, true, 'the choice is remembered')
    assert.equal(flashes().length, 0, 'no flash while hiding')
    await view.select(FILTER, 'all')
    assert.ok(view.find({ type: 'Text', text: 'CRM' }), 'all projects show again')
    const shown = flashes()
    assert.equal(shown.length, 2, 'a grey dot on each project shown again, and only those')
    for (const [name, key] of [['CRM', 'github:rr235/crm/'], ['Planner', 'github:rr235/planner/']]) {
      const title = view.find({ type: 'Text', text: name })
      const dot = shown.find((d) => d.path.includes(key))
      assert.ok(title && dot && title.path < dot.path, `${name}: the dot sits right after its name`)
      assert.equal(title?.props.muted, false, `${name}: in normal text while the dot shows`)
    }
    mock.timers.tick(99)
    await view.settled()
    assert.equal(flashes().length, 2, 'still there just before 100ms')
    mock.timers.tick(1)
    await view.settled()
    assert.equal(flashes().length, 0, 'gone at 100ms')
    assert.equal(view.find({ type: 'Text', text: 'CRM' })?.props.muted, true, 'and the name is muted again')
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
    mock.timers.reset()
  }
})

test('says why Sessions is empty when no project has a session and the filter is on', async () => {
  const host = mockHost({ requests: { 'overview.load': () => ({ ...DEMO, sessions: [] }) } })
  const view = await mount(panel, { host })
  try {
    await view.settled()
    await view.select(FILTER, 'active')
    assert.equal(view.find({ type: 'Text', text: 'CRM' }), null)
    assert.ok(view.find({ text: /^No project has a session\./ }), 'a line says so')
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})

test('explains how to add a project while Orca has none', async () => {
  const host = mockHost({ requests: { 'overview.load': () => ({ ...DEMO, projects: [], sessions: [] }) } })
  const view = await mount(panel, { host })
  try {
    await view.settled()
    const note = view.find({ type: 'Callout', title: 'No Orca projects found' })
    const sessions = view.find({ type: 'Text', text: 'Sessions' })
    const actions = view.find({ type: 'Text', text: 'Quick actions' })
    assert.ok(note && sessions && actions && sessions.path < note.path && note.path < actions.path, 'the note sits inside Sessions')
    assert.equal(view.find({ type: 'Text', text: 'Favourites' }), null, 'Favourites hides without projects')
    assert.equal(view.find(FILTER), null, 'and so does the dropdown')
    assert.ok(view.find({ text: /^1\. Open the workspaces sidebar, click on the add project/ }) && view.find({ text: /^2\. Choose Browse folder/ }) && view.find({ text: /^3\. Start a session/ }), 'with numbered steps')
    const described = view.findAll({ type: 'Text', text: 'All sessions are grouped by Orca projects.' })
    assert.equal(described.length, 1, 'the description shows once')
    assert.ok(note && described[0].path.startsWith(note.path), 'as the note’s first line, not under the header')
    await view.press({ type: 'ListItem', text: /^Sessions$/ })
    assert.equal(view.find({ type: 'Callout', title: 'No Orca projects found' }), null, 'closed Sessions hides it')
    assert.equal(view.find({ type: 'Text', text: 'All sessions are grouped by Orca projects.' }), null, 'and the header has no description')
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})

test('explains how to add a quick action while none is saved, with examples', async () => {
  const host = mockHost({ requests: { 'overview.load': () => ({ ...DEMO, servers: [] }) } })
  const view = await mount(panel, { host })
  try {
    await view.settled()
    const note = view.find({ type: 'Callout', title: 'No quick actions yet?' })
    const header = view.find({ type: 'Text', text: 'Quick actions' })
    const add = view.find({ label: 'Add action' })
    assert.ok(note && header && add && header.path < note.path && note.path < add.path, 'the note sits between the header and Add action')
    assert.equal(note?.props.tone, 'accent')
    assert.ok(view.find({ type: 'Text', text: 'Click Add action below to add one.' }), 'with how to add one')
    assert.ok(view.find({ type: 'Text', text: '- Single command:' }) && view.find({ type: 'Text', text: '- Multiple commands:' }), 'and two examples')
    const code = view.findAll({ type: 'Code' }).filter((c) => note && c.path.startsWith(note.path))
    assert.deepEqual(code.map((c) => c.text), ['npm run dev', 'git pull', 'npm install', 'npm run build'], 'their commands as inline code')
    const described = view.findAll({ type: 'Text', text: 'One click run for commands to run within your project folder.' })
    assert.equal(described.length, 1, 'the description shows once')
    assert.ok(note && described[0].path.startsWith(note.path), 'as the note’s first line, not under the header')
    await view.press({ type: 'ListItem', text: /^Quick actions$/ })
    assert.equal(view.find({ type: 'Callout', title: 'No quick actions yet?' }), null, 'closed Quick actions hides it')
    assert.equal(view.find({ type: 'Text', text: 'One click run for commands to run within your project folder.' }), null, 'and the header has no description')
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})

test('shows no quick action note while actions are saved', async () => {
  const host = mockHost({ requests: { 'overview.load': () => DEMO } })
  const view = await mount(panel, { host })
  try {
    await view.settled()
    assert.equal(view.find({ type: 'Callout', title: 'No quick actions yet?' }), null)
  } finally {
    await view.unmount()
  }
})

test('Quick actions stay at the bottom, outside the sessions that scroll', async () => {
  const host = mockHost({ requests: { 'overview.load': () => DEMO } })
  const view = await mount(panel, { host })
  try {
    await view.settled()
    const root = view.tree() as TreeSnapshot
    const [lists, quick] = root.children as TreeSnapshot[]
    const words = (node: TreeSnapshot | string): string => (typeof node === 'string' ? node : (node.children ?? []).map(words).join(' '))
    assert.equal(lists.props?.scroll, 'y')
    assert.match(words(lists), /Favourites.*Sessions/, 'Favourites and Sessions scroll together')
    assert.ok(!/Quick actions/.test(words(lists)))
    // Below them: the header, always in view, then the actions, which scroll on their own.
    const [header, actions] = quick.children as TreeSnapshot[]
    assert.equal(quick.props?.shrink, false)
    assert.equal(quick.props?.maxHeight, '60%', 'sessions keep some room')
    assert.match(words(header), /Quick actions/)
    assert.equal(header.props?.scroll, undefined)
    assert.equal(actions.props?.scroll, 'y')
    assert.match(words(actions), /Primer.*Add action/)
    assert.deepEqual([view.warnings, view.errors], [[], []])
  } finally {
    await view.unmount()
  }
})

test('shows no project note while Orca has projects', async () => {
  const host = mockHost({ requests: { 'overview.load': () => DEMO } })
  const view = await mount(panel, { host })
  try {
    await view.settled()
    assert.equal(view.find({ type: 'Callout', title: 'No Orca projects found' }), null)
  } finally {
    await view.unmount()
  }
})

test('syncs ordered favourites across panels, including while Sessions is closed', async () => {
  const host = mockHost({ requests: { 'overview.load': () => DEMO }, storage: { pinned: ['gone', 'p2'] } })
  const view = await mount(panel, { host })
  // With Sessions closed, only Favourites has stars.
  const favourites = () => starImages(view).map((image) => image.props.alt)
  try {
    await view.settled()
    assert.equal(stars(view, 'Remove', 'Review search ranking change').length, 2, 'the stored favourite shows')
    assert.deepEqual(host.data().storage.pinned, ['p2'], 'the ended session is dropped')
    await view.press(stars(view, 'Add', SESSION)[0].row as never)
    assert.deepEqual(host.data().storage.pinned, ['p2', 'p1'], 'favourites keep the order they were added')
    await view.press({ type: 'ListItem', text: /^Sessions$/ })
    assert.equal(view.persisted.plugin.sections.sessions, false, 'the closed section is remembered')
    assert.deepEqual(favourites(), ['Remove Review search ranking change from Favourites', `Remove ${SESSION} from Favourites`])
    await view.press({ type: 'ListItem', text: /^Favourites$/ })
    assert.equal(view.persisted.plugin.sections.favourites, false, 'closed Favourites is remembered')
    assert.deepEqual(favourites(), [], 'closed Favourites hides its sessions')
    assert.ok(view.find({ type: 'Text', text: 'Favourites' }), 'and keeps its header')
    await view.press({ type: 'ListItem', text: /^Favourites$/ })
    assert.equal(favourites().length, 2, 'reopening shows them again')
    // A storage write from another panel goes through Orca's real storage synchronization.
    await storage.set('pinned', ['p3'])
    await view.settled()
    assert.deepEqual(favourites(), ['Remove Draft post layout from Favourites'], 'another panel\'s change shows here')
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})

test('opens a project when its name is pressed', async () => {
  const opened: string[] = []
  const host = mockHost({
    requests: {
      'overview.load': () => DEMO,
      'project.open': ({ path }) => {
        opened.push(path)
        return null
      }
    }
  })
  const view = await mount(panel, { host })
  try {
    await view.press({ type: 'ListItem', text: /Planner$/ })
    assert.deepEqual(opened, ['/w/planner'], 'the project row opens its main checkout')
  } finally {
    await view.unmount()
  }
})

test('shows a chat or a terminal session\'s tab from its title', async () => {
  const focused: string[] = []
  const chat = { ...DEMO.sessions[1], key: 'structured-agent-session-claude_abc:leaf-1' }
  const host = mockHost({
    requests: {
      'overview.load': () => ({ ...DEMO, sessions: [DEMO.sessions[0], chat] }),
      'session.focus': ({ key }) => {
        focused.push(key)
        return null
      }
    }
  })
  const view = await mount(panel, { host })
  try {
    await view.settled()
    await view.press({ type: 'ListItem', text: new RegExp(chat.title) })
    await view.press({ type: 'ListItem', text: new RegExp(DEMO.sessions[0].title) })
    assert.deepEqual(focused, [chat.key, DEMO.sessions[0].key], 'each title shows its tab in Orca')
    assert.equal(stars(view, 'Add', chat.title).length + stars(view, 'Add', DEMO.sessions[0].title).length, 2, 'both have a star')
  } finally {
    await view.unmount()
  }
})

test('groups a project\'s sessions by worktree when it has more than one', async () => {
  assert.deepEqual(
    byWorktree(DEMO_WORKTREES.sessions.filter((s) => s.projectId === 'github:acme/platform')).map((w) => [w.name, w.sessions.map((s) => s.key)]),
    [
      ['issue-212-onboarding', ['p1', 'p5']],
      ['main', ['p4']]
    ],
    'in the order of each worktree\'s first session'
  )
  // Orca shows a file in Platform's main checkout: its project and worktree names are in normal
  // text, and no session's title is.
  const host = mockHost({
    requests: {
      'overview.load': () => DEMO_WORKTREES,
      'session.selected': () => ({ worktreeId: 'r1::/w/platform-main', key: null })
    }
  })
  const view = await mount(panel, { host })
  try {
    await view.settled()
    const muted = (text: string, size = 'xs') => view.findAll({ type: 'Text', text }).filter((n) => n.props.size === size).map((n) => n.props.muted)
    assert.equal(muted('Platform')[0], false, 'the project Orca shows')
    assert.equal(muted('Personal Blog')[0], true)
    assert.deepEqual(muted('main'), [false], 'the main checkout Orca shows')
    assert.deepEqual(muted('issue-212-onboarding'), [true])
    assert.deepEqual(muted('Release notes for 0.4'), [true], 'a file, not the session, is on screen')
    // Paths hold keys, so the order on screen is the order findAll returns.
    const texts = view.findAll({ type: 'Text' }).map((node) => node.text)
    const order = ['issue-212-onboarding', 'Onboarding checklist for new tenants', 'Review onboarding copy', 'main', 'Release notes for 0.4', 'Planner']
    // From the Platform project, which follows Personal Blog's session.
    const platform = texts.slice(texts.indexOf('Draft post layout'))
    assert.deepEqual(platform.filter((text) => order.includes(text as string)), order,'a header per worktree with sessions, its sessions under it')
    // Personal Blog and the session outside every project each have sessions in one worktree.
    const before = (title: string) => texts[texts.indexOf(title) - 1]
    assert.equal(before('Draft post layout'), 'Personal Blog', 'no header when only one worktree has sessions')
    assert.equal(before('Review search ranking change'), 'knowledge-base', 'a project with one worktree has no header')
    // A project's name has no icon.
    assert.ok(!view.findAll({ type: 'Image' }).some((i) => String(i.props.src).includes('/project-')), 'no project icon')
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
  } finally {
    await view.unmount()
  }
})

test('edits, adds and deletes quick actions', async () => {
  const saved: unknown[] = []
  const deleted: string[] = []
  const host = mockHost({
    requests: {
      'overview.load': () => DEMO,
      'action.save': (input) => {
        saved.push(input)
        return null
      },
      'action.delete': ({ id }) => {
        deleted.push(id)
        return null
      }
    }
  })
  const view = await mount(panel, { host })
  const nameInput = () => view.find({ type: 'Input', label: 'Name' } as never)
  // Editing hides nothing: the sessions and the actions stay, under the same titles.
  const allInView = () => {
    // Sessions and Quick actions each have a pressable header of the panel's own, Quick actions at the bottom.
    assert.equal(view.find({ type: 'Collapsible' }), null)
    const sessions = view.find({ type: 'Text', text: 'Sessions' })
    const quick = view.find({ type: 'Text', text: 'Quick actions' })
    assert.ok(sessions && quick && sessions.path < quick.path, 'Sessions above Quick actions')
    assert.equal(view.findAll({ type: 'Separator' } as never).length, 0, 'no separator between the sections')
    assert.ok(view.find({ label: 'Run Primer' }), 'the actions stay')
    assert.ok(view.find({ text: 'Onboarding checklist for new tenants' }), 'the sessions stay')
  }
  try {
    allInView()
    // The arrow and the title are one pressable header.
    const header = () => view.find({ type: 'ListItem', text: /Quick actions/ })
    const headerDot = () => view.findAll({ type: 'Text', text: '●' }).find((d) => d.props.tone === 'success' && d.path > (header()?.path ?? '') && d.path < (view.find({ label: 'Stop Platform' })?.path ?? ''))
    assert.equal(header()?.props.icon, 'expand', 'open: the arrow points down')
    assert.equal(view.find({ type: 'IconButton', label: /quick actions$/ } as never), null, 'no separate arrow button')
    assert.ok(headerDot(), 'Platform runs, so the header has a green dot')
    await view.press(header() as never)
    assert.equal(header()?.props.icon, 'next', 'closed: the arrow points right')
    assert.equal(view.find({ label: 'Run Primer' }), null, 'closed: no actions')
    assert.ok(view.findAll({ type: 'Text', text: '●' }).some((d) => d.props.tone === 'success' && d.path > (header()?.path ?? '')), 'the dot stays while closed')
    await view.press(header() as never)
    allInView()
    // Sessions opens and closes the same way; its dropdown stays while closed.
    const sessionsHeader = () => view.find({ type: 'ListItem', text: /Sessions/ })
    assert.equal(sessionsHeader()?.props.icon, 'expand', 'Sessions open: the arrow points down')
    await view.press(sessionsHeader() as never)
    assert.equal(sessionsHeader()?.props.icon, 'next', 'Sessions closed: the arrow points right')
    assert.equal(view.find({ text: 'Onboarding checklist for new tenants' }), null, 'Sessions closed: no sessions')
    assert.ok(view.find(FILTER), 'the dropdown stays while closed')
    assert.ok(view.find({ label: 'Run Primer' }), 'Quick actions stay while Sessions is closed')
    await view.press(sessionsHeader() as never)
    allInView()
    // Run comes last in an action's row.
    const run = view.find({ label: 'Run Primer' })
    const primerName = view.find({ type: 'Text', text: 'Primer' })
    assert.ok(run && primerName && primerName.path < run.path, 'Run comes after the name')
    const icons = view.findAll({ type: 'Image' }).length
    // Add action sits under the actions, and opens its form right there.
    const addLine = view.find({ type: 'Text', text: 'Add action' })
    const lastAction = view.find({ label: 'Run Blog' })
    assert.ok(addLine && lastAction && lastAction.path < addLine.path, `Add action under the actions: ${lastAction?.path} ${addLine?.path}`)
    // Muted text, then its plus button.
    assert.equal(view.find({ type: 'IconButton', label: 'Add action' })?.props.icon, 'add')
    assert.equal(view.find({ type: 'Text', text: 'Add action' })?.props.muted, true)
    await view.press({ type: 'IconButton', label: 'Add action' })
    assert.equal(view.find({ type: 'IconButton', label: 'Add action' })?.props.icon, 'close', 'the same button closes the form')
    assert.equal(view.find({ type: 'IconButton', label: 'Add action' })?.props.tooltip, 'Close new action')
    allInView()
    assert.equal(nameInput()?.props.value, '', 'an empty form')
    const split = () => view.find({ type: 'RadioGroup', label: 'Split' } as never)
    const newTab = { type: 'Checkbox', label: 'Open a new tab' } as never
    assert.equal(split()?.props.value, 'side-by-side', 'a horizontal split by default')
    assert.deepEqual((split()?.props.options as { label: string }[]).map((o) => o.label), ['Horizontal split pane', 'Vertical split pane'])
    assert.equal(view.find(newTab)?.props.checked, false)
    assert.ok(!split()?.props.disabled)
    const addText = view.find({ type: 'Text', text: 'Add action' })
    assert.ok(addText && (nameInput()?.path ?? '') < addText.path, 'the form opens above Add action')
    // The new form starts with its title, in plain sm text.
    const heading = view.find({ type: 'Text', text: 'Add new action' })
    assert.ok(heading && heading.path < (view.find({ type: 'Select', label: 'Project' } as never)?.path ?? ''), 'title first in the form')
    assert.equal(heading?.props.size, 'sm')
    assert.equal(heading?.props.muted, undefined)
    assert.equal(heading?.props.tone, undefined)
    // Example placeholders, and a muted note under the title for what they leave out.
    assert.equal(view.find({ type: 'Input', label: 'Step 1' } as never)?.props.placeholder, 'npm run dev')
    assert.equal(view.find({ type: 'Textarea', label: 'Step 1' } as never), null, 'single-line steps keep Input rows')
    assert.equal(view.find({ type: 'Input', label: 'URL' } as never)?.props.placeholder, 'URL (optional)')
    // The commands note sits under the title; the URL note sits under the URL field.
    const note = view.find({ type: 'Text', text: "The commands run serially in order in the project's main checkout." })
    assert.ok(note && heading && heading.path < note.path, 'the note sits under the title')
    const urlNote = view.find({ type: 'Text', text: 'URL (optional): if the URL differs from the one the server prints.' })
    const urlField = view.find({ type: 'Input', label: 'URL' } as never)
    const addButton = view.find({ type: 'Button', text: 'Add +' })
    assert.ok(urlNote && urlField && addButton && urlField.path < urlNote.path && urlNote.path < addButton.path, 'the URL note sits under the URL field')
    assert.equal(urlNote?.props.muted, true)
    assert.equal(note?.props.muted, true)
    assert.equal(view.find({ type: 'Button', text: 'Delete' }), null, 'nothing to delete yet')
    // One button, Add with a plus, and no Save or Cancel.
    assert.equal(view.find({ type: 'Button', text: 'Add +' })?.props.icon, undefined, 'the plus is in the text, after Add')
    assert.equal(view.find({ type: 'Button', text: 'Add +' })?.props.size, 'xs')
    assert.equal(view.find({ type: 'Button', text: 'Add +' })?.props.tone, 'neutral')
    const cancel = view.find({ type: 'Button', text: 'Cancel' })
    assert.ok(cancel && cancel.path < (view.find({ type: 'Button', text: 'Add +' })?.path ?? ''), 'a ghost Cancel just before Add')
    assert.equal(cancel?.props.variant, 'ghost')
    assert.equal(cancel?.props.size, 'xs')
    assert.equal(view.find({ type: 'Button', text: 'Save' }), null)
    // It needs a name, a command and a project before it is sent.
    // No visible labels, in the order project, name, command.
    for (const label of ['Project', 'Name', 'Step 1']) {
      assert.equal(view.find({ label } as never)?.props.labelHidden, true, `${label} label hidden`)
    }
    // One step has nothing to remove.
    assert.equal(view.find({ label: 'Remove step 1' }), null)
    const form = view.find({ type: 'Select', label: 'Project' } as never)
    assert.ok(form && form.path < (nameInput()?.path ?? ''), `project before name: ${form?.path} ${nameInput()?.path}`)
    await view.press({ type: 'Button', text: 'Add +' })
    assert.ok(view.find({ text: 'Choose a project.' }))
    await view.select({ type: 'Select', label: 'Project' } as never, 'github:rr235/blog')
    await view.type({ type: 'Input', label: 'Name' } as never, 'Docs')
    await view.press({ type: 'Button', text: 'Add +' })
    assert.ok(view.find({ text: 'Give it a command.' }))
    assert.equal(saved.length, 0)
    await view.type({ type: 'Input', label: 'Step 1' } as never, 'bun run docs')
    // Add step adds a row under the last; with several, each can be removed.
    await view.press({ type: 'Button', text: 'Add step +' })
    assert.equal(view.find({ type: 'Input', label: 'Step 2' } as never)?.props.placeholder, 'Next command')
    await view.type({ type: 'Input', label: 'Step 2' } as never, 'bun run build')
    await view.press({ type: 'Button', text: 'Add step +' })
    await view.press({ label: 'Remove step 3' })
    assert.equal(view.find({ type: 'Input', label: 'Step 3' } as never), null)
    assert.equal(view.find({ type: 'Button', text: '↑' }), null, 'no reordering')
    // The URL comes under the steps, is optional, and must be a web address when given.
    const url = view.find({ type: 'Input', label: 'URL' } as never)
    const command = view.find({ type: 'Button', text: 'Add step +' })
    assert.ok(url && command && command.path < url.path, 'URL under the steps')
    assert.equal(url?.props.labelHidden, true)
    assert.equal(view.findAll({ type: 'Image' }).length, icons, 'choosing a project shows no icon in the form')
    await view.type({ type: 'Input', label: 'URL' } as never, 'ftp://x')
    await view.press({ type: 'Button', text: 'Add +' })
    assert.ok(view.find({ text: 'Give it a web address, such as localhost:3000.' }))
    assert.equal(saved.length, 0)
    await view.type({ type: 'Input', label: 'URL' } as never, 'localhost:4000', { replace: true })
    await view.press({ type: 'Button', text: 'Add +' })
    assert.deepEqual(saved, [{ name: 'Docs', steps: ['bun run docs', 'bun run build'], projectId: 'github:rr235/blog', url: 'localhost:4000', icon: '', layout: 'side-by-side', newTab: false }])
    assert.equal(nameInput(), null, 'saving closes the form')
    saved.length = 0

    // A stopped action's row starts with an edit button and ends with Run; a running one's edit button is disabled, and there is no Edit quick actions.
    assert.equal(view.find({ label: 'Edit quick actions' }), null)
    assert.equal(view.find({ label: 'Edit Platform' })?.props.disabled, true, 'Platform is running')
    assert.equal(view.find({ label: 'Edit Platform' })?.props.tooltip, 'Stop to edit', 'Platform has a Stop button')
    assert.equal(view.find({ type: 'Button', text: '🌐' })?.props.tooltip, 'Edit once it stops', 'Website has no terminal to stop')
    const editPrimer = view.find({ label: 'Edit Primer' })
    assert.ok(editPrimer && editPrimer.path < (view.find({ label: 'Run Primer' })?.path ?? ''), 'edit sits at the left of the row, run at the right')

    // Its form opens under its row, where Edit was pressed, and the row's button closes it.
    await view.press(view.find({ label: 'Edit Primer' }) as never)
    allInView()
    assert.equal(nameInput()?.props.value, 'Primer')
    const closePrimer = view.find({ label: 'Close Primer' })
    // Rows are keyed by action id, so the form shares the Primer row's group and follows its row.
    const row = closePrimer?.path ?? ''
    const group = row.slice(0, row.indexOf('/primer/') + '/primer/'.length)
    const formPath = nameInput()?.path ?? ''
    assert.ok(row && formPath.startsWith(group) && row < formPath, `the form sits under its row: ${row} ${formPath}`)
    // Titled Edit action; the line under the actions still reads Add action.
    assert.equal(view.find({ type: 'Text', text: "The commands run serially in order in the project's main checkout." }), null, 'editing leaves out how the commands run')
    const editTitles = view.findAll({ type: 'Text', text: 'Edit action' })
    assert.equal(editTitles.length, 1, 'only the title')
    assert.equal(editTitles[0].props.size, 'sm')
    assert.equal(view.find({ type: 'IconButton', label: 'Add action' })?.props.icon, 'add')
    assert.equal(closePrimer?.props.tooltip, 'Close edit action')
    // Add action switches to a new action's form.
    await view.press(view.find({ type: 'IconButton', label: 'Add action' }) as never)
    assert.equal(nameInput()?.props.value, '')
    assert.equal(view.find({ label: 'Close Primer' }), null)
    await view.press(view.find({ label: 'Edit Primer' }) as never)
    // An extra small Delete on the left; Cancel, then Save, on the right.
    const del = view.find({ type: 'Button', text: 'Delete' })
    const save = view.find({ type: 'Button', text: 'Save' })
    assert.equal(del?.props.size, 'xs')
    assert.equal(del?.props.tooltip, 'Remove Primer action from quick actions')
    assert.ok(del && save && del.path < save.path, 'Delete before Save')
    const editCancel = view.find({ type: 'Button', text: 'Cancel' })
    assert.ok(editCancel && del && save && del.path < editCancel.path && editCancel.path < save.path, 'Cancel between Delete and Save')
    await view.select({ type: 'RadioGroup', label: 'Split' } as never, 'stacked')
    await view.toggle(newTab)
    assert.equal(split()?.props.disabled, true, 'a new tab has nothing to split')
    assert.equal(split()?.props.value, 'stacked', 'the choice stays')
    await view.toggle(newTab)
    assert.ok(!split()?.props.disabled)
    await view.toggle(newTab)
    await view.type({ type: 'Input', label: 'Name' } as never, 'Primer docs', { replace: true })
    await view.select({ type: 'Select', label: 'Project' } as never, 'github:rr235/blog')
    await view.press({ type: 'Button', text: 'Save' })
    // The form starts with the address the action has.
    assert.deepEqual(saved, [{ name: 'Primer docs', steps: ['bun run dev:primer'], projectId: 'github:rr235/blog', url: 'http://localhost:3200', icon: '', layout: 'stacked', newTab: true, id: 'primer' }])
    assert.equal(nameInput(), null, 'saving closes the form')

    await view.press(view.find({ label: 'Edit Blog' }) as never)
    await view.press(view.find({ label: 'Close Blog' }) as never)
    assert.equal(nameInput(), null, 'the row closes its form')
    await view.press(view.find({ label: 'Edit Blog' }) as never)
    await view.press({ type: 'Button', text: 'Delete' })
    assert.deepEqual(deleted, ['blog'])
    assert.equal(nameInput(), null, 'deleting closes the form')
    allInView()
    // Orca draws what it accepts: a dropped component or prop would show up as a warning.
    assert.deepEqual(view.warnings, [])
    assert.deepEqual(view.refusals, [])
    assert.deepEqual(view.errors, [])
  } finally {
    await view.unmount()
  }
})
