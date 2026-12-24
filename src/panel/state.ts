// The panel's state: what it last read from the worker, what is open, pinned and busy, and the
// reads that keep it current. One copy per panel, so every component reads the same atoms.
import { atom, plugin, read, set, update, type OrcaEvents, type PanelContext } from 'orca'
import type { ActionLayout, ActionStatus, Overview, Selected } from '../protocol'
import { watchQuickActions } from './quick-action-polling'

export const REFRESH_MS = 15000
const EVENT_DELAY_MS = 400
// How often the panel asks which tab Orca shows; each read starts a process under Orca's Node.
export const SELECTED_MS = 2000
// After a press shows a tab, how long the panel trusts that over a read that may predate the switch.
const SELECTED_HOLD_MS = 3000

// The last overview, kept across panel runs so reopening shows it at once while it refreshes.
export const overview = atom<Overview | null>('overview', null, { persist: 'plugin', version: 8, migrate: () => null })
// Which sections are open, kept across panel runs.
export const sections = atom<{ favourites?: boolean; sessions?: boolean; actions: boolean }>('sections', { favourites: true, sessions: true, actions: true }, { persist: 'plugin' })
// Whether Sessions lists only the projects that have a session, kept across panel runs.
export const projectsWithSessionsOnly = atom<boolean>('projectsWithSessionsOnly', false, { persist: 'plugin' })
// Projects just shown again by choosing All, by project id; cleared after REVEAL_MS.
export const REVEAL_MS = 100
export const revealed = atom<string[]>([])
let revealTimer: ReturnType<typeof setTimeout> | null = null
// Pinned sessions, by session key in the order they were pinned: they show in Favourites, above
// Sessions. Kept in the plugin's storage, which keeps every panel current.
export const pinned = atom<string[]>('pinned', [], { persist: 'storage' })
// The workspace and tab Orca's window shows, so that session's title, and its workspace's and
// project's names, are in normal text.
export const selected = atom<Selected | null>(null)
let selectedHeldUntil = 0
let selectedReading = false
export const loadError = atom<string | null>(null)
export const busy = atom<Record<string, boolean>>({})
// The quick action whose form is open: its id, NEW_ACTION for a new one, or null.
export const NEW_ACTION = ':new'
export const editing = atom<string | null>(null)
export const closeForm = () => set(editing, null)
// What the form holds, apart from the overview, so a refresh never replaces what is being typed.
// `steps` holds one entry per command row, at least one.
export type Draft = { name: string; steps: string[]; projectId: string; url: string; icon: string; layout: ActionLayout; newTab: boolean }
export const draft = atom<Draft>({ name: '', steps: [''], projectId: '', url: '', icon: '', layout: 'side-by-side', newTab: false })
export const formError = atom<string | null>(null)
// `editing` while the JSON editor of every quick action is open, the text it holds, and the ids it
// opened with: only those can be removed, so an action added elsewhere meanwhile stays.
export const ACTIONS_JSON = ':json'
export const jsonDraft = atom<{ text: string; shown: string[] }>({ text: '', shown: [] })
export const actionError = atom<string | null>(null)

let loadSeq = 0
let eventTimer: ReturnType<typeof setTimeout> | null = null

export async function load(): Promise<void> {
  const seq = ++loadSeq
  try {
    const next = await plugin.request('overview.load', undefined, { timeoutMs: 30000 })
    if (seq === loadSeq) {
      set(overview, next)
      set(loadError, null)
      // Forget pinned sessions that ended.
      const live = new Set(next.sessions.map((s) => s.key))
      const pins = read(pinned).filter((key) => live.has(key))
      if (pins.length !== read(pinned).length) {
        set(pinned, pins)
      }
    }
  } catch {
    if (seq === loadSeq) {
      set(loadError, 'Could not read Orca. Check that the Orca CLI is installed.')
    }
  }
}

export function loadSoon(): void {
  if (eventTimer) {
    clearTimeout(eventTimer)
  }
  eventTimer = setTimeout(() => {
    eventTimer = null
    void load()
  }, EVENT_DELAY_MS)
}

// The focused workspace as Orca last reported it; null before the first report.
let focusedWorkspace: { id?: string } | null = null

/**
 * Reloads on any change in the focused workspace, as a terminal closing there can end a session.
 * Orca reports a close about 0.3 s after it, while the closed terminal is still listed, and again
 * about 2 s later without it, so the terminal list cannot tell a close apart. It reads at once: a
 * panel in the background can hold a timer for a second, and the later report reads again. The
 * first report and a workspace switch do not reload.
 */
export function workspaceChanged({ context }: OrcaEvents['workspace.changed']): void {
  if (focusedWorkspace && context && focusedWorkspace.id === context.workspaceId) {
    void load()
  }
  focusedWorkspace = context ? { id: context.workspaceId } : null
}

/** Ends this panel run's reads: a press's hold is this run's, and the next run reads Orca afresh. */
export function endPanelRun(): void {
  selectedHeldUntil = 0
  focusedWorkspace = null
  ++loadSeq
  if (eventTimer) {
    clearTimeout(eventTimer)
  }
  if (revealTimer) {
    clearTimeout(revealTimer)
    revealTimer = null
  }
  set(revealed, [])
}

/** Runs a worker action with `key` marked busy, then refreshes. */
export async function act(key: string, action: () => Promise<unknown>, failure: string): Promise<boolean> {
  if (read(busy)[key]) {
    return false
  }
  let succeeded = false
  update(busy, (b) => ({ ...b, [key]: true }))
  set(actionError, null)
  try {
    await action()
    succeeded = true
  } catch {
    set(actionError, failure)
  } finally {
    update(busy, ({ [key]: _, ...rest }) => rest)
  }
  await load()
  return succeeded
}

let actionPolling: ReturnType<typeof watchQuickActions>

/** Watches the quick actions for this panel run; dispose it when the run ends. */
export function watchActions(ctx: PanelContext): ReturnType<typeof watchQuickActions> {
  actionPolling = watchQuickActions(ctx, load, () => read(overview)?.servers ?? [])
  return actionPolling
}

export async function startAction(action: ActionStatus): Promise<void> {
  await actionPolling.start(action.id, () =>
    act(`run:${action.id}`, () => plugin.request('server.start', { id: action.id }, { timeoutMs: 40000 }), `Could not start ${action.name}.`)
  )
}

export async function loadSelected(): Promise<void> {
  // A read starts a process; one at a time, so a slow one never piles up behind the timer.
  if (selectedReading) {
    return
  }
  selectedReading = true
  try {
    const shown = await plugin.request('session.selected', undefined, { timeoutMs: 10000 })
    if (Date.now() >= selectedHeldUntil) {
      // Orca names only the workspace: the session last shown from here stays marked while it is on screen.
      const known = read(selected)
      set(selected, shown && shown.key === null && known?.worktreeId === shown.worktreeId ? known : shown)
    }
  } catch {
    // The titles keep the last known selection.
  } finally {
    selectedReading = false
  }
}

/** Shows `shown` as selected and trusts it over reads for a while, as a press just showed it. */
export function holdSelected(shown: Selected): void {
  set(selected, shown)
  selectedHeldUntil = Date.now() + SELECTED_HOLD_MS
}

/** Shows a session in Favourites, above Sessions; it stays in its project too. */
export const pinSession = (key: string) => update(pinned, (keys) => (keys.includes(key) ? keys : [...keys, key]))

/** Takes a session out of Favourites; it stays where it is in its project. */
export const unpinSession = (key: string) => update(pinned, (keys) => keys.filter((k) => k !== key))

export const toggleActions = () => update(sections, (s) => ({ ...s, actions: !s.actions }))
// Sessions stored before it could close have no flag, and stay open.
export const toggleSessions = () => update(sections, (s) => ({ ...s, sessions: s.sessions === false }))
// Favourites stored before it could close have no flag, and stay open.
export const toggleFavourites = () => update(sections, (s) => ({ ...s, favourites: s.favourites === false }))

/**
 * Shows only the active projects, those with a session, or all of them again. Showing all again marks each project
 * that comes back with a grey dot and its name in normal text for REVEAL_MS, so the eye finds what changed.
 */
export function showProjects(which: 'all' | 'active'): void {
  const wasActive = read(projectsWithSessionsOnly)
  set(projectsWithSessionsOnly, which === 'active')
  const data = read(overview)
  if (!wasActive || which === 'active' || !data) {
    return
  }
  // The projects the filter hid: no session belongs to them.
  set(revealed, data.projects.filter((p) => !data.sessions.some((s) => s.projectId === p.id)).map((p) => p.id))
  if (revealTimer) {
    clearTimeout(revealTimer)
  }
  revealTimer = setTimeout(() => {
    revealTimer = null
    set(revealed, [])
  }, REVEAL_MS)
}
