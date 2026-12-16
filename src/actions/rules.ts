// The quick actions: dev servers the panel starts. Each runs `command` in a terminal at `path`, the
// main checkout of an Orca project. There are none built in: the person adds them in the panel, and
// the worker keeps them in plugin storage. Each action is watched in one Orca terminal and counts as
// running only while the process on its port was started in it (`runState`). Unless typed, the
// address is learned again from what the server prints at each start.
import { lastTerminalOf, terminalAlive, terminalByTitle } from '../orca/terminals'
import type { Project, QuickAction, QuickActionInput } from '../protocol'
import { actionInputs, isLayout, isOneCharacter, layoutOf, normalUrl, runCommand } from '../shared'

/** The terminal title a quick action's terminal gets, so it is found again after a worker restart. The
 *  prefix keeps it apart from agent terminals, which take their conversation's name. */
export const terminalTitle = (action: Pick<QuickAction, 'id' | 'name'>): string => `⚡ ${action.name} server (${action.id})`

/**
 * Each action's own terminal in `orca terminal list --json`: the one the panel started it in
 * (`known`, by handle) while it is open in the action's folder, else one with its title. A closed
 * or disconnected watched terminal stays null; an action never watched has no entry. Actions share
 * a tab, so a terminal another action was started in is never found by title.
 */
export function actionTerminals(
  actions: readonly Pick<QuickAction, 'id' | 'name' | 'path'>[],
  terminalsJson: string,
  known: Readonly<Record<string, string>>
): Record<string, string | null> {
  return Object.fromEntries(
    actions.flatMap((a) => {
      const handle = known[a.id]
      const live = handle && terminalAlive(terminalsJson, handle, a.path) ? handle : terminalByTitle(terminalsJson, terminalTitle(a), a.path, othersTerminals(known, a.id))
      return handle || live ? [[a.id, live]] : []
    })
  )
}

const othersTerminals = (known: Readonly<Record<string, string>>, id: string) => new Set(Object.entries(known).flatMap(([other, handle]) => (other === id ? [] : [handle])))

/**
 * The open terminal a new one for `action` joins: the last one of another action in its checkout, or
 * null. An action with `newTab` joins none, and none joins it.
 */
export function neighbourTerminal(
  action: Pick<QuickAction, 'id' | 'path' | 'newTab'>,
  actions: readonly Pick<QuickAction, 'id' | 'name' | 'path' | 'newTab'>[],
  terminalsJson: string,
  known: Readonly<Record<string, string>>
): string | null {
  if (action.newTab) {
    return null
  }
  const others = actions.filter((a) => a.id !== action.id && a.path === action.path && !a.newTab)
  const open = Object.values(actionTerminals(others, terminalsJson, known)).filter((handle) => handle !== null)
  return lastTerminalOf(terminalsJson, new Set(open))
}

/** The port an address points at, or null for one that is not a local http address. */
export function portOf(url: string | null): number | null {
  if (!url) {
    return null
  }
  try {
    const parsed = new URL(url)
    const host = parsed.hostname
    if (!['http:', 'https:'].includes(parsed.protocol) ||
      !(host === 'localhost' || host.endsWith('.localhost') || ['127.0.0.1', '0.0.0.0', '[::1]', '[::]'].includes(host))) {
      return null
    }
    return parsed.port ? Number(parsed.port) : parsed.protocol === 'https:' ? 443 : 80
  } catch {
    return null
  }
}

const LOCAL_URL = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]|[a-z0-9-]+\.localhost):\d+[^\s'"<>)\]]*/gi

/**
 * The address a dev server printed as it started: the last one on a line that says `Local` (Vite and
 * Next.js print it so), else the last local address, since a command that starts other services
 * first prints theirs earlier. The last, so a rerun in the same terminal wins over the run before.
 * `0.0.0.0` opens as `localhost`; a trailing slash or full stop is dropped.
 */
export function printedUrl(lines: readonly string[]): string | null {
  let local: string | null = null
  let last: string | null = null
  for (const line of lines) {
    const found = line.match(LOCAL_URL)
    if (!found) {
      continue
    }
    last = found[0]
    if (/\blocal\b/i.test(line)) {
      local = found[0]
    }
  }
  const url = local ?? last
  return url ? tidy(url) : null
}

const tidy = (url: string) => url.replace('://0.0.0.0', '://localhost').replace(/[/.,;:]+$/, '')

const isStep = (step: unknown): step is string => typeof step === 'string'

/** The stored list, or null when nothing valid is stored yet. An action stored with one `command`,
 *  before actions had steps, is read as that one step, as is one whose `command` a version before
 *  steps changed since. */
export function storedActions(value: unknown): QuickAction[] | null {
  if (!Array.isArray(value)) {
    return null
  }
  return value.flatMap((a) => {
    if (!a || typeof a.id !== 'string' || typeof a.name !== 'string' || typeof a.path !== 'string') {
      return []
    }
    const steps = Array.isArray(a.steps) && a.steps.length > 0 && a.steps.every(isStep) ? (a.steps as string[]) : null
    if (steps && (typeof a.command !== 'string' || runCommand(steps) === a.command)) {
      return [{ ...a, steps, command: runCommand(steps) } as QuickAction]
    }
    if (typeof a.command === 'string') {
      return [{ ...a, steps: [a.command] } as QuickAction]
    }
    return []
  })
}

/** Links each action without a project to the Orca project whose main checkout is its folder. */
export function linkProjects(actions: QuickAction[], projects: readonly Project[]): QuickAction[] {
  return actions.map((action) => {
    if (action.projectId) {
      return action
    }
    const project = projects.find((p) => p.path === action.path)
    return project ? { ...action, projectId: project.id } : action
  })
}

const invalid = (message: string) => Object.assign(new Error(message), { code: 'invalid_params' })

/**
 * The list with `input` added, or replacing the action with its id. A typed `url` is the address
 * (empty: read it at the next Run); without one, new steps or a new project forget the address the
 * server printed. Empty steps are dropped. An `icon` is one character or emoji. A `layout` is kept
 * only when stacked, `newTab` only when true.
 */
export function saveAction(actions: QuickAction[], input: QuickActionInput, projects: readonly Project[], newId: string): QuickAction[] {
  const name = input.name.trim()
  const steps = (Array.isArray(input.steps) ? input.steps : []).filter(isStep).map((step) => step.trim()).filter(Boolean)
  const project = projects.find((p) => p.id === input.projectId)
  if (!name || steps.length === 0) {
    throw invalid('A quick action needs a name and a command.')
  }
  const typed = input.url === undefined ? undefined : normalUrl(input.url)
  if (input.url?.trim() && !typed) {
    throw invalid(`Not a web address: ${input.url}`)
  }
  if (!project?.path) {
    throw invalid('Choose a project with a main checkout.')
  }
  const icon = typeof input.icon === 'string' ? input.icon.trim() : undefined
  if (icon && !isOneCharacter(icon)) {
    throw invalid('An icon is one character or emoji.')
  }
  if (input.layout !== undefined && !isLayout(input.layout)) {
    throw invalid('A layout is side-by-side or stacked.')
  }
  const existing = input.id ? actions.find((a) => a.id === input.id) : undefined
  if (input.id && !existing) {
    throw invalid(`Unknown quick action ${input.id}`)
  }
  if (!existing) {
    const added: QuickAction = { id: newId, name, steps, command: runCommand(steps), projectId: project.id, path: project.path, url: typed ?? null, urlTyped: Boolean(typed) }
    return [...actions, { ...added, ...(icon ? { icon } : {}), ...(input.layout === 'stacked' ? { layout: input.layout } : {}), ...(input.newTab === true ? { newTab: true } : {}) }]
  }
  const moved = existing.projectId !== project.id || existing.path !== project.path
  // The form sends back the address it showed: unchanged, it is still printed or typed as before.
  const typedNew = typed !== undefined && typed !== existing.url
  const keepsTyped = !typedNew && Boolean(existing.urlTyped && existing.url)
  const forgets = moved || runCommand(steps) !== runCommand(existing.steps)
  const url = typedNew ? typed : keepsTyped || !forgets ? existing.url : null
  const next: QuickAction = {
    ...existing,
    name,
    steps,
    command: runCommand(steps),
    projectId: project.id,
    path: project.path,
    url,
    urlTyped: Boolean(url) && (typedNew || keepsTyped)
  }
  // Without `icon` the action keeps its icon; an empty one removes it.
  if (icon !== undefined) {
    delete next.icon
    if (icon) {
      next.icon = icon
    }
  }
  if (input.layout !== undefined) {
    delete next.layout
    if (input.layout === 'stacked') {
      next.layout = input.layout
    }
  }
  if (input.newTab !== undefined) {
    delete next.newTab
    if (input.newTab === true) {
      next.newTab = true
    }
  }
  return actions.map((a) => (a.id === existing.id ? next : a))
}

/** Whether the JSON editor's entry shows the stored action as it is, so saving it changes nothing. */
const unchanged = (a: QuickAction, input: QuickActionInput) =>
  a.name === input.name &&
  (a.icon ?? '') === (input.icon ?? '') &&
  (a.projectId ?? '') === input.projectId &&
  (a.url ?? '') === (input.url ?? '') &&
  layoutOf(a) === layoutOf(input) &&
  Boolean(a.newTab) === Boolean(input.newTab) &&
  JSON.stringify(a.steps) === JSON.stringify(input.steps)

/** Why a running action must stop before this replacement, or null for a safe edit. */
export function runningActionProblem(action: QuickAction, next: QuickAction | undefined): string | null {
  if (!next) {
    return `Stop ${action.name} before removing it.`
  }
  if (next.projectId !== action.projectId || next.path !== action.path || runCommand(next.steps) !== runCommand(action.steps)) {
    return `Stop ${action.name} before changing its steps or project.`
  }
  return null
}

/**
 * The list the JSON editor saved, in its order: an entry left as shown kept as stored, an edited one
 * saved as `saveAction` saves one, one without `id` added, and the actions it leaves out `removed`.
 * Only actions the editor showed (`shown`) are removed: one added elsewhere meanwhile stays, last.
 * Nothing changes when one entry fails.
 */
export function replaceActions(
  actions: QuickAction[],
  value: unknown,
  projects: readonly Project[],
  newId: (name: string) => string,
  shown: readonly string[] = actions.map((a) => a.id)
): { list: QuickAction[]; removed: string[] } {
  const inputs = actionInputs(value)
  if (typeof inputs === 'string') {
    throw invalid(inputs)
  }
  const edited = inputs.map((input, i) => {
    const stored = input.id ? actions.find((a) => a.id === input.id) : undefined
    if (stored && unchanged(stored, input)) {
      return stored
    }
    try {
      const saved = saveAction(actions, input, projects, newId(input.name))
      return input.id ? (saved.find((a) => a.id === input.id) as QuickAction) : saved[saved.length - 1]
    } catch (error) {
      const name = input.name.trim()
      throw invalid(`Action ${i + 1}${name ? ` (${name})` : ''}: ${error instanceof Error ? error.message : String(error)}`)
    }
  })
  const kept = new Set(edited.map((a) => a.id))
  const left = actions.filter((a) => !kept.has(a.id))
  return { list: [...edited, ...left.filter((a) => !shown.includes(a.id))], removed: left.filter((a) => shown.includes(a.id)).map((a) => a.id) }
}

/** The process ids `lsof -t` prints, one per line. */
export function listenerPids(output: string): number[] {
  return [...new Set(output.split('\n').map((line) => Number(line.trim())).filter((pid) => Number.isInteger(pid) && pid > 1))]
}

/** Each process's working folder, from `lsof -a -d cwd -Fpn -p <pids>`: a `p<pid>` line, then `n<path>`. */
export function processFolders(output: string): Map<number, string> {
  const folders = new Map<number, string>()
  let pid: number | null = null
  for (const line of output.split('\n')) {
    if (line.startsWith('p')) {
      pid = Number(line.slice(1))
    } else if (line.startsWith('n') && pid !== null && Number.isInteger(pid)) {
      folders.set(pid, line.slice(1))
    }
  }
  return folders
}

/** Whether the processes listening on a port are the action's: each runs in its folder or below. */
export function listenersInFolder(pids: readonly number[], folders: ReadonlyMap<number, string>, path: string): boolean {
  const root = path.replace(/\/+$/, '')
  return pids.length > 0 && pids.every((pid) => {
    const folder = folders.get(pid)
    return folder !== undefined && (folder === root || folder.startsWith(`${root}/`))
  })
}

/**
 * The address to keep once a start printed `printed`: the stored one while the port is the same,
 * since an address typed before typed ones were marked (such as `demo.localhost:3100` for a server
 * printing `localhost:3100`) looks like a printed one; the printed one when the port moved.
 */
export function relearnedUrl(stored: string | null, printed: string): string {
  return stored && portOf(stored) !== null && portOf(stored) === portOf(printed) ? stored : printed
}

/** A process's parent and whether it lacks a controlling terminal, from `ps -o ppid=,tty= -p <pid>`.
 *  A daemon has none (`??` on macOS, `?` on Linux). */
export type ProcessParent = { ppid: number | null; detached: boolean }

export function processParent(output: string): ProcessParent {
  const [, ppidText, tty] = /^\s*(\d+)\s+(\S+)/.exec(output) ?? []
  const ppid = Number(ppidText)
  return { ppid: Number.isInteger(ppid) && ppid > 1 ? ppid : null, detached: !tty || /^\?+$/.test(tty) }
}

/** The Orca terminal a process was started in: Orca puts `ORCA_PANE_KEY` and `ORCA_TERMINAL_HANDLE` in a terminal's environment. */
export type OrcaVariables = { paneKey: string | null; handle: string | null }

/**
 * Each process's two Orca variables, by pid, from `ps eww -o pid=,command= -p <pids>`. macOS can only
 * hand over a process's whole environment, so each line is cut down to these two as it is read.
 */
export function orcaVariables(output: string): Map<number, OrcaVariables> {
  const found = new Map<number, OrcaVariables>()
  for (const line of output.split('\n')) {
    const pid = Number(/^\s*(\d+)\s/.exec(line)?.[1])
    if (pid) {
      found.set(pid, {
        paneKey: /\sORCA_PANE_KEY=(\S+)/.exec(line)?.[1] ?? null,
        handle: /\sORCA_TERMINAL_HANDLE=(term_\S+)/.exec(line)?.[1] ?? null
      })
    }
  }
  return found
}

/** Observations of a quick action's listener and foreground command, read by the worker. */
export type RunObservation = {
  serving: string | null
  inFolder: boolean
  commandRunning: boolean
}

/** Whether a quick action is running, and the Orca terminal it is watched in. Stop targets this terminal. */
export type RunState = { up: boolean; terminal: string | null }
type WatchedAction = Pick<QuickAction, 'id' | 'path' | 'url'>

/**
 * A known port runs only when its listener belongs to the watched terminal. Missing ownership
 * never proves that. Before a URL is known, a foreground command in that terminal is enough.
 * Only an action never watched can adopt a manually started server from its project folder.
 */
export function runState(
  a: WatchedAction,
  own: Readonly<Record<string, string | null>>,
  observed: RunObservation
): RunState {
  const mine = own[a.id] ?? null
  const stopped: RunState = { up: false, terminal: mine }
  if (!portOf(a.url)) {
    return { up: mine !== null && observed.commandRunning, terminal: mine }
  }
  if (mine) {
    return { up: observed.serving === mine, terminal: mine }
  }
  const serving = observed.serving
  if (a.id in own || !serving || Object.values(own).includes(serving) || !observed.inFolder) {
    return stopped
  }
  return { up: true, terminal: serving }
}

/** Reserve discovered terminals in action order, so two actions never adopt the same terminal. */
export function runStates(
  actions: readonly WatchedAction[],
  own: Readonly<Record<string, string | null>>,
  observations: readonly RunObservation[]
): { states: RunState[]; terminals: Record<string, string | null> } {
  const terminals = { ...own }
  const states = actions.map((a, index) => {
    const state = runState(a, terminals, observations[index])
    if (state.terminal) {
      terminals[a.id] = state.terminal
    }
    return state
  })
  return { states, terminals }
}

/**
 * What Run does: show the terminal of a running action, run the command again in its open terminal,
 * or open a new one. A terminal still running a command is only shown, so the command is never typed
 * into a server that is starting or listens on a port other than the one stored.
 */
export function startStep(state: RunState, own: string | null, commandRunning: boolean): 'show' | 'rerun' | 'create' {
  if (own) {
    return state.up || commandRunning ? 'show' : 'rerun'
  }
  return state.up ? 'show' : 'create'
}

const SHELLS = new Set(['sh', 'bash', 'zsh', 'fish', 'dash', 'ksh', 'tcsh', 'csh', 'nu', 'login'])

/**
 * The foreground processes (`+`) in a terminal, other than shells, from `ps -ax -o pid=,tty=,stat=,comm=`:
 * the commands that may run in an Orca terminal. Prompt helpers run in the background.
 */
export function foregroundCommands(psOutput: string): number[] {
  return psOutput.split('\n').flatMap((line) => {
    const [, pid, tty, stat, program] = /^\s*(\d+)\s+(\S+)\s+(\S+)\s+(.*)$/.exec(line) ?? []
    const name = program?.trim().split('/').pop()?.replace(/^-/, '') ?? ''
    return pid && stat.includes('+') && !/^\?+$/.test(tty) && name && !SHELLS.has(name) ? [Number(pid)] : []
  })
}

/**
 * Whether one of these foreground commands runs in the terminal, by its Orca variables. macOS hides
 * the environment of its own binaries, so a command such as `/bin/sleep` is not seen; dev servers
 * (node, bun, deno) are.
 */
export function commandRunning(variables: ReadonlyMap<number, OrcaVariables>, paneKey: string | null, handle: string): boolean {
  return [...variables.values()].some((v) => (paneKey !== null && v.paneKey === paneKey) || v.handle === handle)
}
