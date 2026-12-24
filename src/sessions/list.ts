// The sessions and projects the overview shows, read from the `orca` CLI. The parsing is pure, so
// the tests feed it fixtures.
import { listProjects, listRepos, listWorkspaces } from '../orca/commands'
import { result } from '../orca/json'
import type { AgentState, Project, Session } from '../protocol'

type ProjectRow = {
  id?: string
  displayName?: string
  providerIdentity?: { owner?: string; repo?: string }
  sourceRepoIds?: string[]
}
type RepoRow = { id?: string; path?: string }
type AgentRow = {
  paneKey?: string
  agentType?: string | null
  state?: string
  hasLivePty?: boolean | null
  conversationName?: string | null
  taskTitle?: string | null
  displayName?: string | null
  prompt?: string | null
}
type PsRow = {
  worktreeId?: string
  repoId?: string
  repo?: string
  displayName?: string
  status?: string
  path?: string | null
  /** The Orca bot the workspace is under, such as its home folder; the panel leaves bots out. */
  bot?: string | null
  /** The workspace's place when the sidebar is sorted manually; `manualOrder` wins when set. */
  manualOrder?: number | null
  sortOrder?: number | null
  agents?: AgentRow[]
}

// Agent icon files shipped in assets/agents/, by Orca's agent type.
const AGENT_ICONS = new Set(['claude', 'codex'])
const STATES: readonly AgentState[] = ['working', 'blocked', 'waiting', 'done']

export const agentIcon = (agent: string | null): string | null =>
  agent && AGENT_ICONS.has(agent) ? `assets/agents/${agent}.png` : null

/** A label for an agent session: its conversation name, else its task or the start of its prompt. */
function titleOf(agent: AgentRow, workspace: string): string {
  const prompt = agent.prompt?.replace(/\s+/g, ' ').trim()
  return (
    agent.conversationName?.trim() ||
    agent.taskTitle?.trim() ||
    agent.displayName?.trim() ||
    (prompt ? (prompt.length > 60 ? `${prompt.slice(0, 59)}…` : prompt) : '') ||
    workspace
  )
}

/**
 * Live agent sessions from `orca worktree ps --json`, by title, so the list holds still as agents
 * change state. Agents in a sleeping workspace (`inactive`) stay, as in Orca's sidebar; an agent
 * whose terminal is gone, or that runs in a bot's workspace, is left out.
 */
export function parseSessions(psJson: string, projectsJson: string): Session[] {
  const projects = result<{ projects?: ProjectRow[] }>(projectsJson).projects ?? []
  const byRepo = new Map<string, ProjectRow>()
  for (const project of projects) {
    for (const repoId of project.sourceRepoIds ?? []) {
      byRepo.set(repoId, project)
    }
  }
  const rows = result<{ worktrees?: PsRow[] }>(psJson).worktrees ?? []
  const sessions = rows.flatMap((row) => {
    if (!row.worktreeId || row.bot) {
      return []
    }
    const project = row.repoId ? byRepo.get(row.repoId) : undefined
    const workspace = row.displayName ?? ''
    return (row.agents ?? [])
      .filter((agent) => agent.hasLivePty !== false)
      .map((agent, index): Session => {
        const type = agent.agentType ?? null
        const state = STATES.find((s) => s === agent.state) ?? 'done'
        return {
          key: agent.paneKey ?? `${row.worktreeId}#${index}`,
          worktreeId: row.worktreeId as string,
          workspace,
          projectId: project?.id ?? null,
          project: project?.displayName?.trim() || row.repo || '',
          agent: type,
          agentIcon: agentIcon(type),
          title: titleOf(agent, workspace),
          state,
          path: row.path || null
        }
      })
  })
  return sessions.sort((a, b) => a.title.localeCompare(b.title) || a.key.localeCompare(b.key))
}

/**
 * Each workspace's place in Orca's sidebar, by worktree id, sorted manually as Orca does by default:
 * the highest rank (`manualOrder`, else `sortOrder`) first, so a new workspace comes first, then by
 * name.
 */
export function workspaceRanks(psJson: string): Map<string, number> {
  const rank = (row: PsRow) => row.manualOrder ?? row.sortOrder ?? null
  const rows = (result<{ worktrees?: PsRow[] }>(psJson).worktrees ?? []).filter((row) => row.worktreeId)
  rows.sort((a, b) => {
    const [x, y] = [rank(a), rank(b)]
    const byRank = x !== null && y !== null ? y - x : x === null ? (y === null ? 0 : 1) : -1
    return byRank || (a.displayName ?? '').localeCompare(b.displayName ?? '')
  })
  return new Map(rows.map((row, index) => [row.worktreeId as string, index]))
}

/**
 * Sessions in the order of Orca's sidebar: by their workspace's place (`ranks`), then in the order
 * given. Within a workspace the sidebar lists agents by when it first saw each, which Orca keeps in
 * its window only.
 */
export function orderLikeSidebar(sessions: Session[], ranks: Map<string, number>): Session[] {
  const place = (session: Session) => ranks.get(session.worktreeId) ?? Number.POSITIVE_INFINITY
  return sessions
    .map((session, index) => ({ session, index }))
    .sort((a, b) => place(a.session) - place(b.session) || a.index - b.index)
    .map(({ session }) => session)
}

/**
 * Orca projects with their main checkout and live agent count, in Orca's sidebar order.
 */
export function parseProjects(projectsJson: string, reposJson: string, sessions: Session[]): Project[] {
  const projects = result<{ projects?: ProjectRow[] }>(projectsJson).projects ?? []
  const paths = new Map((result<{ repos?: RepoRow[] }>(reposJson).repos ?? []).map((repo) => [repo.id, repo.path]))
  return projects
    .flatMap((project): Project[] => {
      const name = project.displayName?.trim()
      if (!project.id || !name) {
        return []
      }
      const { owner, repo } = project.providerIdentity ?? {}
      const repoId = project.sourceRepoIds?.[0]
      return [
        {
          id: project.id,
          name,
          repo: owner && repo ? `${owner}/${repo}` : '',
          path: (repoId && paths.get(repoId)) || null,
          repoIds: project.sourceRepoIds ?? [],
          agents: sessions.filter((s) => s.projectId === project.id).length
        }
      ]
    })
}

/** The `orca` CLI output the overview is built from. */
export type SessionsOutput = { projectsJson: string; reposJson: string; workspacesJson: string }

export async function readSessions(): Promise<SessionsOutput> {
  const [projectsJson, reposJson, workspacesJson] = await Promise.all([listProjects(), listRepos(), listWorkspaces()])
  return { projectsJson, reposJson, workspacesJson }
}

/** The sessions, in the order of Orca's sidebar, and the projects with their agent counts. */
export async function sessionsOf({ projectsJson, reposJson, workspacesJson }: SessionsOutput): Promise<{ sessions: Session[]; projects: Project[] }> {
  const parsed = parseSessions(workspacesJson, projectsJson)
  const sessions = orderLikeSidebar(parsed, workspaceRanks(workspacesJson))
  return { sessions, projects: parseProjects(projectsJson, reposJson, sessions) }
}

/** The projects, without agent counts. */
export async function projects(): Promise<Project[]> {
  const [projectsJson, reposJson] = await Promise.all([listProjects(), listRepos()])
  return parseProjects(projectsJson, reposJson, [])
}
