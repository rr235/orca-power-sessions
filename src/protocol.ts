// The panel <-> worker contract, declared once: the panel and the worker both read it.
// Quick actions were once called servers. Kept for compatibility, do not rename: the `server.start`
// and `server.stop` requests, the `servers` field of `Overview`, the storage keys `serverTerminals`
// and `serverStarts`, and the terminal title from `terminalTitle`.

/** How an action's terminal joins the tab its project's actions share: to the right of the last one, or below it. */
export type ActionLayout = 'side-by-side' | 'stacked'

/**
 * A quick action as the person edits it and the worker stores it: a dev server's `steps`, commands
 * run in order in one terminal at `path`, the main checkout of the Orca project `projectId`, each
 * after the one before succeeds. `url` is the address the server printed when it last started, or
 * the one typed (`urlTyped`), null until it is known.
 */
export type QuickAction = {
  id: string
  name: string
  steps: string[]
  /** `steps` as one command (`runCommand`), stored so a version before steps still reads the action. */
  command: string
  projectId: string | null
  path: string
  url: string | null
  /** The person typed `url`: a start never replaces it with a printed one. */
  urlTyped?: boolean
  /** One character or emoji the row shows in place of the edit icon. */
  icon?: string
  /** Stored only when `stacked`: without it, the terminal opens side by side. */
  layout?: ActionLayout
  /** Stored only when true: the terminal opens in a tab of its own, and `layout` waits unused. */
  newTab?: boolean
}

/** What the panel sends to add (no `id`) or change a quick action. */
/** `url` set (even empty) replaces the address: empty means read it from the output at the next Run.
 *  `icon` set (even empty) replaces the icon: empty removes it. Without `layout` or `newTab` it stays as it is. */
export type QuickActionInput = { id?: string; name: string; steps: string[]; projectId: string; url?: string; icon?: string; layout?: ActionLayout; newTab?: boolean }

/**
 * A quick action as the panel lists it: `up` whether its listener belongs to the watched Orca terminal
 * (before its address is known, whether a foreground command runs there). `terminal` is that
 * watched terminal while it is open. See `runState` in src/actions/rules.ts.
 */
export type ActionStatus = {
  id: string
  name: string
  steps: string[]
  projectId: string | null
  url: string | null
  /** One character or emoji shown in place of the edit icon. */
  icon?: string
  /** Absent: side by side. */
  layout?: ActionLayout
  /** Absent: in the tab its project's actions share. */
  newTab?: boolean
  up: boolean
  terminal: string | null
}

/** An Orca project, with its main checkout, how many agents run in any of its workspaces and how many workspaces it has. */
export type Project = {
  id: string
  name: string
  repo: string
  path: string | null
  /** The ids of its source repos: a workspace's worktree id starts with its repo's id, then `::`. */
  repoIds: string[]
  agents: number
}

export type AgentState = 'working' | 'blocked' | 'waiting' | 'done'

/** A live agent session in one Orca workspace. */
export type Session = {
  key: string
  worktreeId: string
  workspace: string
  /** The Orca project id, or null for a workspace outside any project. */
  projectId: string | null
  project: string
  agent: string | null
  agentIcon: string | null
  title: string
  state: AgentState
  /** Its checkout; null when Orca does not report it. */
  path: string | null
}

/**
 * The workspace Orca's window shows, by worktree id, and the session shown there, by key. Orca names
 * only the workspace, so the worker's `key` is null; the panel fills it in when a press shows a session.
 */
export type Selected = { worktreeId: string; key: string | null }

export type Overview = { servers: ActionStatus[]; projects: Project[]; sessions: Session[] }

declare module 'orca' {
  interface PluginRequests {
    /** Quick actions with their terminals, projects and live agent sessions. */
    'overview.load': { output: Overview }
    /** Runs the quick action's command, in its terminal when still open, else in a new one beside the
     *  project's other open action terminals, or in its own tab with `newTab`; when its dev server already answers, shows its terminal instead. */
    'server.start': { input: { id: string }; output: null }
    /** Stops the quick action's terminal. */
    'server.stop': { input: { id: string }; output: null }
    /** Adds a quick action, or changes the one with this `id`. */
    'action.save': { input: QuickActionInput; output: null }
    /** Replaces the quick actions with this list, in its order: an entry without `id` is added, an
     *  action of `shown` (the ones the editor opened with) left out is removed. Rejects the whole
     *  list when one entry is wrong. */
    'action.replaceAll': { input: { actions: QuickActionInput[]; shown: string[] }; output: null }
    /** Removes a quick action; a terminal it runs in stays open. */
    'action.delete': { input: { id: string }; output: null }
    /** The workspace Orca's window shows, without its tab, or null when no workspace is focused. */
    'session.selected': { output: Selected | null }
    /** Shows a session's workspace and, for a terminal session, brings its terminal to the front. */
    'session.focus': { input: { key: string; path: string }; output: null }
    /** Shows a project's main checkout in Orca. */
    'project.open': { input: { path: string }; output: null }
  }
}
