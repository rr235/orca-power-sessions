import { assert, test } from 'orca/testing'
import { orderLikeSidebar, parseProjects, parseSessions, workspaceRanks } from './list'

const PROJECTS = JSON.stringify({
  result: {
    projects: [
      { id: 'github:rr235/blog', displayName: 'Personal Blog', providerIdentity: { owner: 'rr235', repo: 'blog' }, sourceRepoIds: ['r-blog'] },
      { id: 'github:acme/x', displayName: 'Acme', providerIdentity: { owner: 'acme', repo: 'x' }, sourceRepoIds: ['r-x'] }
    ]
  }
})
const REPOS = JSON.stringify({ result: { repos: [{ id: 'r-blog', path: '/c/blog' }] } })
const PS = JSON.stringify({
  result: {
    worktrees: [
      {
        worktreeId: 'r-blog::/c/blog',
        repoId: 'r-blog',
        displayName: 'main',
        status: 'active',
        agents: [
          { paneKey: 'a', agentType: 'claude', state: 'done', hasLivePty: true, conversationName: 'Old' },
          { paneKey: 'b', agentType: 'codex', state: 'working', hasLivePty: null, prompt: 'Fix   the build' },
          { paneKey: 'c', agentType: 'claude', state: 'done', hasLivePty: false }
        ]
      },
      { worktreeId: 'r-x::/c/x', repoId: 'r-x', displayName: 'feat', status: 'inactive', agents: [{ paneKey: 'd', agentType: 'claude', state: 'done', conversationName: 'Sleeping chat' }] },
      {
        worktreeId: 'folder:bot',
        repoId: 'folder-workspace:bot',
        repo: 'Bots',
        bot: 'Dependencies sweeper',
        botHome: true,
        displayName: 'Dependencies sweeper',
        agents: [{ paneKey: 'e', agentType: 'claude', state: 'done', displayName: 'Dependencies sweeper' }]
      }
    ]
  }
})

test('lists live sessions by title, sleeping workspaces included and bot workspaces left out', () => {
  const sessions = parseSessions(PS, PROJECTS)
  assert.deepEqual(
    sessions.map((s) => [s.key, s.title, s.state, s.agentIcon]),
    [
      ['b', 'Fix the build', 'working', 'assets/agents/codex.png'],
      ['a', 'Old', 'done', 'assets/agents/claude.png'],
      ['d', 'Sleeping chat', 'done', 'assets/agents/claude.png']
    ]
  )
})

test('orders sessions like Orca\'s sidebar, by workspace, its sessions in the order given', () => {
  const sessions = parseSessions(PS, PROJECTS)
  assert.deepEqual(orderLikeSidebar(sessions, new Map()).map((s) => s.key), ['b', 'a', 'd'])
  // The newer workspace comes first, its sessions together.
  const ranks = new Map([['r-x::/c/x', 0], ['r-blog::/c/blog', 1]])
  assert.deepEqual(orderLikeSidebar(sessions, ranks).map((s) => s.key), ['d', 'b', 'a'])
  // The highest manual order, else sort order, first; a tie by name; a workspace with neither last.
  const ps = JSON.stringify({
    result: {
      worktrees: [
        { worktreeId: 'old', displayName: 'old', sortOrder: 10 },
        { worktreeId: 'none', displayName: 'none' },
        { worktreeId: 'manual', displayName: 'manual', manualOrder: 15, sortOrder: 99 },
        { worktreeId: 'new', displayName: 'new', sortOrder: 20 },
        { worktreeId: 'also-new', displayName: 'also-new', sortOrder: 20 }
      ]
    }
  })
  assert.deepEqual([...workspaceRanks(ps).keys()], ['also-new', 'new', 'manual', 'old', 'none'])
})

test('lists projects in Orca order with paths and live agent counts', () => {
  const projects = parseProjects(PROJECTS, REPOS, parseSessions(PS, PROJECTS))
  assert.deepEqual(
    projects.map((p) => [p.name, p.path, p.repoIds, p.agents]),
    [
      ['Personal Blog', '/c/blog', ['r-blog'], 2],
      ['Acme', null, ['r-x'], 1]
    ]
  )
})
