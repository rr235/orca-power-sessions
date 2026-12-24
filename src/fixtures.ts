// A made-up overview for tests, `orca plugin check` and screenshots, so no real session shows.
import type { Overview, ActionStatus } from './protocol'

const action = (id: string, name: string, steps: string[], projectId: string | null, url: string | null, up: boolean, terminal: string | null = null): ActionStatus => ({
  id,
  name,
  steps,
  projectId,
  url,
  up,
  terminal
})

const DEMO_ACTIONS: ActionStatus[] = [
  action('platform', 'Platform', ['bun run stack:up', 'bun run dev:platform'], 'github:acme/platform', 'http://demo.localhost:3100', true, 'term_demo'),
  action('primer', 'Primer', ['bun run dev:primer'], 'github:acme/platform', 'http://localhost:3200', false),
  { ...action('website', 'Website', ['bun run dev:website'], 'github:acme/platform', 'http://localhost:3300', true), icon: '🌐' },
  { ...action('knowledgebase', 'KB', ['bun run dev'], null, 'http://localhost:3400', false), icon: '📚' },
  action('blog', 'Blog', ['bun run dev'], 'github:rr235/blog', null, false)
]

export const DEMO: Overview = {
  servers: DEMO_ACTIONS,
  sessions: [
    {
      key: 'p1',
      worktreeId: 'r1::/w/platform',
      workspace: 'issue-212-onboarding',
      projectId: 'github:acme/platform',
      project: 'Platform',
      agent: 'claude',
      agentIcon: 'assets/agents/claude.png',
      title: 'Onboarding checklist for new tenants',
      state: 'working',
      path: '/w/platform'
    },
    {
      key: 'p2',
      worktreeId: 'r2::/w/kb',
      workspace: 'main',
      projectId: null,
      project: 'knowledge-base',
      agent: 'codex',
      agentIcon: 'assets/agents/codex.png',
      title: 'Review search ranking change',
      state: 'waiting',
      path: '/w/kb'
    },
    {
      key: 'p3',
      worktreeId: 'r3::/w/blog',
      workspace: 'main',
      projectId: 'github:rr235/blog',
      project: 'Personal Blog',
      agent: 'claude',
      agentIcon: 'assets/agents/claude.png',
      title: 'Draft post layout',
      state: 'done',
      path: '/w/blog'
    }
  ],
  projects: [
    { id: 'github:rr235/crm', name: 'CRM', repo: 'rr235/crm', path: '/w/crm', repoIds: ['r4'], agents: 0 },
    { id: 'github:rr235/blog', name: 'Personal Blog', repo: 'rr235/blog', path: '/w/blog', repoIds: ['r3'], agents: 1 },
    { id: 'github:acme/platform', name: 'Platform', repo: 'acme/platform', path: '/w/platform', repoIds: ['r1'], agents: 1 },
    { id: 'github:rr235/planner', name: 'Planner', repo: 'rr235/planner', path: '/w/planner', repoIds: ['r5'], agents: 0 }
  ]
}

const PLATFORM = 'github:acme/platform'

/**
 * DEMO with Platform in three workspaces, two of them with sessions: the main checkout's session
 * comes between the other workspace's two, as Orca's order can put it. Personal Blog has two
 * workspaces with a session in one.
 */
export const DEMO_WORKTREES: Overview = {
  ...DEMO,
  sessions: [
    DEMO.sessions[0],
    {
      ...DEMO.sessions[0],
      key: 'p4',
      worktreeId: 'r1::/w/platform-main',
      workspace: 'main',
      agent: 'codex',
      agentIcon: 'assets/agents/codex.png',
      title: 'Release notes for 0.4',
      state: 'done',
      path: '/w/platform-main'
    },
    { ...DEMO.sessions[0], key: 'p5', title: 'Review onboarding copy', state: 'waiting' },
    ...DEMO.sessions.slice(1)
  ],
  projects: DEMO.projects.map((p) =>
    p.id === PLATFORM ? { ...p, agents: 3 } : p
  )
}
