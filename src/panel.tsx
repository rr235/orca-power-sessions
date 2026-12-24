// The Power Sessions panel: Favourites, then every Orca project with its live agent sessions under
// it, and quick actions pinned to the bottom. No build step: Orca strips the types and compiles the
// JSX when it loads. Its state is in panel/state.ts, the session and quick action components beside
// it in panel/.
import { Box, Callout, List, ListItem, on, read, Select, Skeleton, Stack, Text, type PanelContext } from 'orca'
import { ActionCard, ActionForm, ActionsJsonButton, ActionsJsonEditor, editAction, LabelledButton } from './panel/actions'
import { ICON_INSET_PX, NoActionsNote, NoProjectsNote, SectionDescription } from './panel/section-notes'
import { groups, ProjectGroup, SessionRow } from './panel/sessions'
import {
  ACTIONS_JSON,
  actionError,
  closeForm,
  editing,
  endPanelRun,
  load,
  loadError,
  loadSelected,
  loadSoon,
  NEW_ACTION,
  overview,
  pinned,
  projectsWithSessionsOnly,
  REFRESH_MS,
  sections,
  SELECTED_MS,
  showProjects,
  toggleActions,
  toggleFavourites,
  toggleSessions,
  watchActions,
  workspaceChanged
} from './panel/state'

// The All / Active dropdown's width, in pixels: room for its longer option and the arrow.
const FILTER_PX = 96

// How much of the panel Quick actions can take, so sessions keep some room while a form is open.
const ACTIONS_MAX_HEIGHT = '60%'

export function setup(ctx: PanelContext): () => void {
  const polling = watchActions(ctx)
  ctx.subscriptions.push(
    on('agent.status.changed', loadSoon),
    on('workspace.created', loadSoon),
    on('workspace.removed', loadSoon),
    on('workspace.changed', workspaceChanged)
  )
  const timer = setInterval(() => {
    if (read(ctx.visible)) {
      void load()
    }
  }, REFRESH_MS)
  const selectedTimer = setInterval(() => {
    if (read(ctx.visible)) {
      void loadSelected()
    }
  }, SELECTED_MS)
  void load()
  void loadSelected()
  return () => {
    clearInterval(timer)
    clearInterval(selectedTimer)
    polling.dispose()
    endPanelRun()
  }
}

export default function Panel() {
  const data = read(overview)
  const error = read(loadError)
  const failure = read(actionError)
  const open = read(sections)
  const form = read(editing)
  const sessionsOpen = open.sessions !== false
  const favouritesOpen = open.favourites !== false
  // Without projects, Sessions shows the note on adding one, and Favourites and the All / Active dropdown hide.
  const hasProjects = Boolean(data?.projects.length)
  const pins = read(pinned)
  const pinnedSessions = data ? pins.flatMap((key) => data.sessions.filter((s) => s.key === key)) : []
  const activeOnly = read(projectsWithSessionsOnly)
  const allGroups = data ? groups(data.projects, data.sessions) : []
  const shownGroups = activeOnly ? allGroups.filter((group) => group.sessions.length) : allGroups
  return (
    <Box height="100%" gap="sm">
      {error ? <Callout tone="danger">{error}</Callout> : null}
      {failure ? <Callout tone="danger">{failure}</Callout> : null}
      {!data ? (
        <Skeleton lines={6} label="Loading" />
      ) : (
        <>
          {/* Favourites and Sessions scroll together, each at its own height, in the space Quick actions leave. */}
          <Box grow minHeight={0} scroll="y" gap="lg">
            {/* Favourites come first and show whenever Orca has a project, with a header like Sessions':
                the arrow and the title open and close the section. Pinned sessions follow, one row each,
                in the order they were pinned. */}
            {hasProjects ? (
              <Box shrink={false} gap="none">
                <Box gap="none" shrink={false}>
                  <List>
                    <ListItem icon={favouritesOpen ? 'expand' : 'next'} onPress={toggleFavourites}>
                      <Text weight="medium" muted>
                        Favourites
                      </Text>
                    </ListItem>
                  </List>
                  {/* How to pin, inside the section: it shows only while Favourites is open and empty. */}
                  {favouritesOpen && !pinnedSessions.length ? <SectionDescription text="Press the star beside a session to add it here." /> : null}
                </Box>
                {favouritesOpen && pinnedSessions.length ? (
                  // Inset like a project's sessions, so titles and stars line up with theirs.
                  <Box shrink={false} gap="none" paddingX="md">
                    {pinnedSessions.map((session) => (
                      <SessionRow key={session.key} session={session} />
                    ))}
                  </Box>
                ) : null}
              </Box>
            ) : null}
            <Box shrink={false} gap="none">
              {/* One pressable header like Quick actions': the arrow and the title open and close the
                  section together. Its dropdown shows all projects, or only the active ones, which
                  have a session; with no projects it has nothing to act on. The panel reloads on its own. */}
              <Box gap="none" shrink={false}>
                <Box direction="row" align="center" justify="between" gap="sm">
                  <Box grow minWidth={0}>
                    <List>
                      <ListItem icon={sessionsOpen ? 'expand' : 'next'} onPress={toggleSessions}>
                        <Text weight="medium" muted>
                          Sessions
                        </Text>
                      </ListItem>
                    </List>
                  </Box>
                  {hasProjects ? (
                    <Box width={FILTER_PX} minWidth={FILTER_PX} shrink={false}>
                      <Select
                        label="Projects to show"
                        labelHidden
                        value={activeOnly ? 'active' : 'all'}
                        options={[
                          { value: 'all', label: 'All' },
                          { value: 'active', label: 'Active' }
                        ]}
                        onChange={(value) => showProjects(value === 'active' ? 'active' : 'all')}
                      />
                    </Box>
                  ) : null}
                </Box>
              </Box>
              {sessionsOpen ? (
                <Box shrink={false}>
                  <Stack gap="md">
                    {data.projects.length ? null : <NoProjectsNote />}
                    {hasProjects && activeOnly && !shownGroups.length ? (
                      <SectionDescription text="No project has a session. Choose All to show every project." />
                    ) : null}
                    {shownGroups.map((group) => (
                      <ProjectGroup key={group.key} group={group} />
                    ))}
                  </Stack>
                </Box>
              ) : null}
            </Box>
          </Box>
          {/* Quick actions stay at the bottom of the panel, past however many sessions; open, they take
              at most part of its height and scroll in it below their header. The header is the
              panel's own, not a Collapsible, so it can carry a green dot while an action runs, open or
              closed; its arrow points right when closed and down when open, as Orca's does. */}
          <Box shrink={false} maxHeight={ACTIONS_MAX_HEIGHT} gap="none">
            {/* One pressable header: the arrow and the title open and close the section together. The
                dot has its own row, so it gets more room than the title's gap. */}
            <Box shrink={false}>
              <List>
                <ListItem icon={open.actions ? 'expand' : 'next'} onPress={toggleActions}>
                  <Box direction="row" align="center" gap="sm">
                    <Text weight="medium" muted>
                      Quick actions
                    </Text>
                    {data.servers.some((action) => action.up) ? (
                      <Text size="xs" tone="success">
                        ●
                      </Text>
                    ) : null}
                  </Box>
                </ListItem>
              </List>
            </Box>
            {open.actions ? (
              <Box minHeight={0} scroll="y">
                <Stack gap="md">
                  {data.servers.length ? (
                    // Inset by the header's own padding, so Run sits under its arrow and the names under its title.
                    // An action's edit form opens under its row, where Edit was pressed: Orca's
                    // components cannot move focus or scroll to it.
                    <Box gap="sm" paddingX="xs">
                      {data.servers.map((action) =>
                        form === action.id ? (
                          <Stack key={action.id} gap="none">
                            <ActionCard action={action} />
                            <ActionForm key={form} id={form} actions={data.servers} projects={data.projects} />
                          </Stack>
                        ) : (
                          <ActionCard key={action.id} action={action} />
                        )
                      )}
                    </Box>
                  ) : (
                    <NoActionsNote />
                  )}
                  {/* Add action sits under the actions; the form for a new action opens between them
                      and it, and Add action's button then closes it. While an action is edited, it
                      opens the new action form instead. */}
                  <Stack gap="none">
                    {form === NEW_ACTION ? (
                      <Box paddingY="sm">
                        <ActionForm key={form} id={null} actions={data.servers} projects={data.projects} />
                      </Box>
                    ) : form === ACTIONS_JSON ? (
                      <Box paddingY="sm">
                        <ActionsJsonEditor />
                      </Box>
                    ) : null}
                    {/* Starts where the header's arrow and description do; the JSON editor's settings
                        button sits at the right edge, under the actions' Run buttons. */}
                    <Box direction="row" align="center" gap="none" paddingX="xs">
                      <Box width={ICON_INSET_PX} minWidth={ICON_INSET_PX} shrink={false} />
                      <Box grow minWidth={0}>
                        <LabelledButton
                          text="Add action"
                          icon={form === NEW_ACTION ? 'close' : 'add'}
                          tooltip={form === NEW_ACTION ? 'Close new action' : undefined}
                          onPress={() => (form === NEW_ACTION ? closeForm() : editAction(null))}
                        />
                      </Box>
                      <ActionsJsonButton actions={data.servers} />
                    </Box>
                  </Stack>
                </Stack>
              </Box>
            ) : null}
          </Box>
        </>
      )}
    </Box>
  )
}
