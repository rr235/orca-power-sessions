// Quick actions in the panel: a card per action with Run, Stop, Show and Open, and the form that
// adds or edits one, with a row per step.
import { Box, Button, Checkbox, Code, IconButton, Input, plugin, RadioGroup, read, Select, set, shell, Text, Textarea, update } from 'orca'
import type { ActionLayout, ActionStatus, Project, QuickActionInput } from '../protocol'
import { actionInputs, actionsJson, isOneCharacter, layoutOf, normalUrl, runCommand } from '../shared'
import { startingActions } from './quick-action-polling'
import { DOT_PX } from './sessions'
import { ACTIONS_JSON, act, actionError, busy, closeForm, draft, editing, formError, jsonDraft, load, NEW_ACTION, startAction } from './state'
import type { Draft } from './state'

// Both open in the default browser; Orca allows it only from the press itself.
const openAction = (action: ActionStatus) => void shell.openExternal(action.url as string)
const stopAction = (action: ActionStatus) =>
  act(`run:${action.id}`, () => plugin.request('server.stop', { id: action.id }), `Could not stop ${action.name}.`)

/** Opens the form for an action, or for a new one. */
export function editAction(action: ActionStatus | null): void {
  set(draft, { name: action?.name ?? '', steps: action?.steps ?? [''], projectId: action?.projectId ?? '', url: action?.url ?? '', icon: action?.icon ?? '', layout: layoutOf(action ?? {}), newTab: Boolean(action?.newTab) })
  set(formError, null)
  set(editing, action?.id ?? NEW_ACTION)
}

/** What is missing before the form can be saved, or null. */
export function draftProblem(d: Draft): string | null {
  if (!d.projectId) {
    return 'Choose a project.'
  }
  if (!d.name.trim()) {
    return 'Give it a name.'
  }
  if (!d.steps.some((step) => step.trim())) {
    return 'Give it a command.'
  }
  if (d.icon.trim() && !isOneCharacter(d.icon.trim())) {
    return 'Use one character or emoji as the icon.'
  }
  // The address is optional: empty, it is read from the server's output at the next Run.
  return !d.url.trim() || normalUrl(d.url) ? null : 'Give it a web address, such as localhost:3000.'
}

async function saveDraft(id: string | null): Promise<void> {
  const d = read(draft)
  const problem = draftProblem(d)
  if (problem) {
    set(formError, problem)
    return
  }
  const steps = d.steps.map((step) => step.trim()).filter(Boolean)
  const input: QuickActionInput = { name: d.name, steps, projectId: d.projectId, url: d.url, icon: d.icon, layout: d.layout, newTab: d.newTab, ...(id ? { id } : {}) }
  await act('action:save', () => plugin.request('action.save', input), `Could not save ${d.name.trim()}.`)
  if (!read(actionError)) {
    closeForm()
  }
}

async function deleteAction(id: string, name: string): Promise<void> {
  await act('action:delete', () => plugin.request('action.delete', { id }), `Could not delete ${name}.`)
  if (!read(actionError)) {
    closeForm()
  }
}

export function ActionCard({ action }: { action: ActionStatus }) {
  const pending = Boolean(read(busy)[`run:${action.id}`])
  const ours = Boolean(action.terminal)
  const editingThis = read(editing) === action.id
  // A running action edits once stopped; only a row with a Stop button can say to press it.
  const runningTip = ours ? 'Stop to edit' : 'Edit once it stops'
  // Run and Stop share the last slot; an action with no Orca terminal to close, such as a dev server under pm2 or an agent, has nothing to stop.
  // Between Run and the action showing as running, Stop shows disabled.
  const control = !action.up && read(startingActions)[action.id] ? (
    <IconButton icon="stop" label={`Stop ${action.name}`} tooltip="Starting" size="xs" variant="ghost" disabled onPress={() => undefined} />
  ) : !action.up ? (
    <IconButton
      icon="play"
      label={`Run ${action.name}`}
      tooltip={`Run: ${runCommand(action.steps)}`}
      size="xs"
      variant="ghost"
      tone="accent"
      disabled={pending}
      onPress={() => startAction(action)}
    />
  ) : ours ? (
    <IconButton icon="stop" label={`Stop ${action.name}`} size="xs" variant="ghost" disabled={pending} onPress={() => stopAction(action)} />
  ) : null
  return (
    <Box direction="row" align="center" gap="xs">
      {/* The edit button, whose form opens under the row and which then closes it. A running action shows it
          disabled, and says to stop it first only when the row has a Stop button. An action with an icon shows
          its icon in place of the edit one, except while its form is open. */}
      <Box direction="row" align="center" justify="center" width={SLOT_PX} minWidth={SLOT_PX} shrink={false}>
        {action.icon && !editingThis ? (
          <Button
            size="xs"
            variant="ghost"
            tooltip={action.up ? runningTip : `Edit ${action.name}`}
            disabled={action.up}
            onPress={() => editAction(action)}
          >
            {action.icon}
          </Button>
        ) : action.up ? (
          <IconButton icon="edit" label={`Edit ${action.name}`} tooltip={runningTip} size="xs" variant="ghost" disabled onPress={() => undefined} />
        ) : (
          <IconButton
            icon={editingThis ? 'close' : 'edit'}
            label={editingThis ? `Close ${action.name}` : `Edit ${action.name}`}
            tooltip={editingThis ? 'Close edit action' : undefined}
            size="xs"
            variant="ghost"
            onPress={() => (editingThis ? closeForm() : editAction(action))}
          />
        )}
      </Box>
      {/* The name takes the free space, so the other buttons sit at the right edge. */}
      <Box grow minWidth={0}>
        <Text size="xs" muted truncate>
          {action.name}
        </Text>
      </Box>
      {/* Reserve optional controls so starting, stopping, or learning a URL never changes the name's space. */}
      <Box direction="row" align="center" justify="center" width={SLOT_PX} minWidth={SLOT_PX} shrink={false}>
        {action.up && ours ? (
          <IconButton icon="terminal" label={`Show ${action.name} terminal`} size="xs" variant="ghost" disabled={pending} onPress={() => startAction(action)} />
        ) : null}
      </Box>
      {/* Before the server printed its address there is nothing to open yet. */}
      <Box direction="row" align="center" justify="center" width={SLOT_PX} minWidth={SLOT_PX} shrink={false}>
        {action.up && action.url ? (
          <IconButton
            icon="open-external"
            label={`Open ${action.name}`}
            tooltip={ours ? `Open ${action.url}` : `Open ${action.url} (no terminal to stop)`}
            size="xs"
            variant="ghost"
            onPress={() => openAction(action)}
          />
        ) : null}
      </Box>
      {/* A running action shows the green dot of a working session, just before the Stop slot (empty when
          there is no Orca terminal to close). */}
      <Box direction="row" align="center" justify="center" width={DOT_PX} minWidth={DOT_PX} shrink={false}>
        {action.up ? (
          <Text size="xs" tone="success">
            ●
          </Text>
        ) : null}
      </Box>
      <Box direction="row" align="center" justify="center" width={SLOT_PX} minWidth={SLOT_PX} shrink={false}>
        {control}
      </Box>
    </Box>
  )
}

// Button slots stay the same width whether occupied or empty.
const SLOT_PX = 24
// How an action's terminal splits the tab its project's actions share: horizontal puts it to the right, vertical below.
const LAYOUTS: { value: ActionLayout; label: string }[] = [
  { value: 'side-by-side', label: 'Horizontal split pane' },
  { value: 'stacked', label: 'Vertical split pane' }
]
// The icon field, in pixels: room for one emoji and the input's padding.
const ICON_FIELD_PX = 40

/** A muted label with its icon button right after it, on a line of its own. */
export function LabelledButton({ text, icon, tooltip, onPress }: { text: string; icon: 'add' | 'close'; tooltip?: string; onPress: () => void }) {
  return (
    <Box direction="row" align="center" gap="xs">
      <Box minWidth={0}>
        <Text size="xs" muted truncate>
          {text}
        </Text>
      </Box>
      <IconButton icon={icon} label={text} tooltip={tooltip} size="xs" variant="ghost" onPress={onPress} />
    </Box>
  )
}

/**
 * An action's commands, a row each in the order they run. With more than one, each row can be
 * removed; Add step adds an empty row at the end.
 */
function StepRows({ steps, onChange }: { steps: string[]; onChange: (steps: string[]) => void }) {
  const several = steps.length > 1
  return (
    <Box gap="xs">
      {steps.map((step, i) => {
        const field = {
          label: `Step ${i + 1}`,
          labelHidden: true,
          value: step,
          placeholder: i === 0 ? 'npm run dev' : 'Next command',
          onChange: (value: string) => onChange(steps.map((s, j) => (j === i ? value : s)))
        }
        return (
          <Box key={i} direction="row" align="center" gap="xs">
            <Box grow minWidth={0}>
              {step.includes('\n') ? <Textarea {...field} rows={2} /> : <Input {...field} />}
            </Box>
            {several ? (
              <IconButton icon="close" label={`Remove step ${i + 1}`} size="xs" variant="ghost" onPress={() => onChange(steps.filter((_, j) => j !== i))} />
            ) : null}
          </Box>
        )
      })}
      <Box direction="row">
        <Button variant="ghost" size="xs" tooltip="Add a command to run after the last one" onPress={() => onChange([...steps, ''])}>
          Add step +
        </Button>
      </Box>
    </Box>
  )
}

/** Opens the JSON editor with every quick action, in their order. */
export function editActionsJson(actions: ActionStatus[]): void {
  set(jsonDraft, { text: actionsJson(actions), shown: actions.map((a) => a.id) })
  set(formError, null)
  set(editing, ACTIONS_JSON)
}

/** The settings button at the right edge of Add action's row: opens the JSON editor, then closes it. */
export function ActionsJsonButton({ actions }: { actions: ActionStatus[] }) {
  const open = read(editing) === ACTIONS_JSON
  return (
    <Box direction="row" align="center" justify="center" width={SLOT_PX} minWidth={SLOT_PX} shrink={false}>
      <IconButton
        icon={open ? 'close' : 'settings'}
        label={open ? 'Close actions JSON' : 'Edit actions as JSON'}
        tooltip={open ? 'Close actions JSON' : 'Edit, reorder, add or remove actions as JSON'}
        size="xs"
        variant="ghost"
        onPress={() => (open ? closeForm() : editActionsJson(actions))}
      />
    </Box>
  )
}

/** The JSON editor's entries, or its parse and shape error. The worker checks live run state. */
function jsonProblem(text: string): string | QuickActionInput[] {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    return `Not valid JSON: ${error instanceof Error ? error.message : String(error)}`
  }
  return actionInputs(value)
}

async function saveJson(): Promise<void> {
  const { text, shown } = read(jsonDraft)
  const checked = jsonProblem(text)
  if (typeof checked === 'string') {
    set(formError, checked)
    return
  }
  if (read(busy)['action:save']) {
    return
  }
  update(busy, (b) => ({ ...b, 'action:save': true }))
  try {
    await plugin.request('action.replaceAll', { actions: checked, shown })
    closeForm()
  } catch (error) {
    // The worker checks each entry again and names the first wrong one, such as an unknown project;
    // Orca puts the plugin and request before its message.
    const message = error instanceof Error ? error.message.replace(/^.*? with invalid_params: /, '') : ''
    set(formError, message || 'Could not save the actions.')
  } finally {
    update(busy, ({ 'action:save': _, ...rest }) => rest)
  }
  await load()
}

// The JSON editor's height in lines: the whole list up to Orca's limit.
const JSON_ROWS = { min: 6, max: 20 }

/** Every quick action as JSON, to reorder, edit, add or remove them in one save. */
export function ActionsJsonEditor() {
  const { text } = read(jsonDraft)
  const problem = read(formError)
  const saving = Boolean(read(busy)['action:save'])
  const rows = Math.min(JSON_ROWS.max, Math.max(JSON_ROWS.min, text.split('\n').length))
  return (
    <Box background="accent" radius="lg" padding="sm" gap="md" margin="xs">
      <Box gap="xs">
        <Text size="sm">Edit actions as JSON</Text>
        <Text size="xs" muted>
          Move an entry to reorder. Leave out an entry to remove it, or its id to add a new action with a projectId from another one.
        </Text>
      </Box>
      <Textarea
        label="Quick actions JSON"
        labelHidden
        value={text}
        rows={rows}
        invalid={Boolean(problem)}
        onChange={(value) => {
          update(jsonDraft, (current) => ({ ...current, text: value }))
          set(formError, null)
        }}
        onSubmit={() => void saveJson()}
      />
      {problem ? (
        <Text size="xs" tone="danger">
          {problem}
        </Text>
      ) : null}
      <Box direction="row" align="center" justify="end" gap="xs">
        <Button variant="ghost" size="xs" disabled={saving} onPress={closeForm}>
          Cancel
        </Button>
        <Button variant="solid" tone="neutral" size="xs" disabled={saving} onPress={() => void saveJson()}>
          Save
        </Button>
      </Box>
    </Box>
  )
}

/** The form for one quick action: its name, its commands, and the project whose checkout runs them. */
export function ActionForm({ id, actions, projects }: { id: string | null; actions: ActionStatus[]; projects: Project[] }) {
  const d = read(draft)
  const problem = read(formError)
  const saving = Boolean(read(busy)['action:save'] || read(busy)['action:delete'])
  const action = id ? actions.find((s) => s.id === id) : undefined
  // Only a project with a main checkout can run a command.
  const choices = projects.filter((p) => p.path)
  const edit = (change: Partial<Draft>) => {
    update(draft, (current) => ({ ...current, ...change }))
    set(formError, null)
  }
  return (
    // A card like the session details, so the form stands apart from the actions above it.
    <Box background="accent" radius="lg" padding="sm" gap="md" margin="xs">
      <Box gap="xs">
        <Text size="sm">{action ? 'Edit action' : 'Add new action'}</Text>
        {/* The placeholders show examples only, so the notes say what is optional. How the commands
            run is said only when adding an action. */}
        {action ? null : (
          <Text size="xs" muted>
            The commands run serially in order in the project's main checkout.
          </Text>
        )}
        {/* The emoji picker's keys, each as code, and the icon field's ✎ placeholder; wraps on a narrow panel. */}
        <Box direction="row" align="center" wrap gap="xs">
          <Text size="xs" muted>
            Icon (optional): press (
          </Text>
          <Code>⌃</Code>
          <Text size="xs" muted>
            +
          </Text>
          <Code>⌘</Code>
          <Text size="xs" muted>
            +
          </Text>
          <Code>Space</Code>
          <Text size="xs" muted>
            ) inside ✎
          </Text>
        </Box>
      </Box>
      {/* No visible labels: the placeholders name the fields, the hidden labels serve screen readers.
          Project and name share a row, half each, with the optional icon at the start of the name's half. */}
      <Box direction="row" align="center" gap="sm">
        <Box grow minWidth={0} width="50%">
          <Select
            label="Project"
            labelHidden
            value={d.projectId || undefined}
            placeholder="Project"
            options={choices.map((p) => ({ value: p.id, label: p.name }))}
            onChange={(projectId) => edit({ projectId })}
          />
        </Box>
        <Box grow minWidth={0} width="50%" direction="row" align="center" gap="xs">
          <Box width={ICON_FIELD_PX} minWidth={ICON_FIELD_PX} shrink={false}>
            <Input label="Icon" labelHidden value={d.icon} placeholder="✎" onChange={(icon) => edit({ icon })} />
          </Box>
          <Box grow minWidth={0}>
            <Input label="Name" labelHidden value={d.name} placeholder="Name" maxLength={40} onChange={(name) => edit({ name })} />
          </Box>
        </Box>
      </Box>
      {/* A wider gap under Add step, so the URL does not read as another step. */}
      <Box gap="lg">
        <StepRows steps={d.steps} onChange={(steps) => edit({ steps })} />
        {/* The URL's note sits under its field, inset to line up with the field's text. */}
        <Box gap="sm">
          <Input label="URL" labelHidden value={d.url} placeholder="URL (optional)" onChange={(url) => edit({ url })} />
          <Box paddingX="sm">
            <Text size="xs" muted>
              URL (optional): if the URL differs from the one the server prints.
            </Text>
          </Box>
        </Box>
        <Box gap="sm">
          {/* A tab of its own has nothing to split, so the checkbox disables the choice but keeps it. */}
          <RadioGroup label="Split" labelHidden value={d.layout} options={LAYOUTS} disabled={d.newTab} onChange={(layout) => edit({ layout: layout as ActionLayout })} />
          <Checkbox label="Open a new tab" checked={d.newTab} onChange={(newTab) => edit({ newTab })} />
        </Box>
      </Box>
      {problem ? (
        <Text size="xs" tone="danger">
          {problem}
        </Text>
      ) : null}
      {/* One button on the right (Orca puts a Button's icon before its text, so Add's plus is text);
          an action being edited also has a small Delete on the left. The row's button or Add
          action's closes the form. */}
      <Box direction="row" align="center" justify="between" gap="sm">
        {action ? (
          <Button variant="ghost" tone="danger" size="xs" tooltip={`Remove ${action.name} action from quick actions`} disabled={saving} onPress={() => void deleteAction(action.id, action.name)}>
            Delete
          </Button>
        ) : (
          <Box />
        )}
        <Box direction="row" align="center" gap="xs">
          <Button variant="ghost" size="xs" disabled={saving} onPress={closeForm}>
            Cancel
          </Button>
          <Button variant="solid" tone="neutral" size="xs" disabled={saving} onPress={() => void saveDraft(id)}>
            {action ? 'Save' : 'Add +'}
          </Button>
        </Box>
      </Box>
    </Box>
  )
}
