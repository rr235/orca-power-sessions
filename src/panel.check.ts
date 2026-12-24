// `orca plugin check` and `orca plugin shot --scenario` render the panel once per scenario, with
// every worker request stubbed so no real session reaches the image.
import { defineCheck } from 'orca/testing'
import { DEMO, DEMO_WORKTREES } from './fixtures'

const requests = {
  'overview.load': () => DEMO,
  'server.start': () => null,
  'server.stop': () => null,
  'action.save': () => null,
  'action.delete': () => null,
  'project.open': () => null
}

export default defineCheck({
  demo: { requests },
  pinned: { requests, storage: { pinned: ['p1', 'p3'] } },
  worktrees: { requests: { ...requests, 'overview.load': () => DEMO_WORKTREES } },
  empty: { requests: { ...requests, 'overview.load': () => ({ ...DEMO, sessions: [] }) } },
  noProjects: { requests: { ...requests, 'overview.load': () => ({ ...DEMO, projects: [], sessions: [] }) } },
  noActions: { requests: { ...requests, 'overview.load': () => ({ ...DEMO, servers: [] }) } }
})
