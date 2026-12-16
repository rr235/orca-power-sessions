# Power Sessions features

A minimal view for your open Claude and Codex sessions and your quick actions, in one Orca side panel.
The panel has three sections: **Favourites**, **Sessions** and **Quick actions**. Click a section's
title to collapse or expand it.

## Sessions

Every open Claude and Codex session, grouped by project in the order of Orca's sidebar. When a
project's sessions run in more than one workspace, they sit under their workspace. Sessions of
Orca bots are left out.

- **Working at a glance**: a green dot marks an agent that is working.
- **Jump to a session**: click a session to show its terminal tab, or a chat's workspace. Click a project to open its main checkout.
- **Where you are**: the project, workspace and session Orca shows are in normal text, the rest muted.
- **Hide empty projects**: the activity button beside **Sessions** lists only the projects that have a session. Press it again to show every project.
- **Refresh**: the panel reloads on its own. The refresh button also collapses all details, except those in Favourites.

![Sessions grouped by project and workspace](../assets/screenshots/sessions-dark.png)

### Session details

Press the chevron beside a session to see what it is doing and how much it has used.
Usage appears where recorded in the Claude or Codex transcript.

- **Status**: active, needs input, blocked, idle, failed, cancelled or interrupted, and for how long.
- **Model and effort**: the latest recorded model and reasoning effort. Fable and Astra model names show in the warning colour.
- **Tokens**: the total tokens the session has used. Hover for the split into input, output and cached.
- **Context**: how full the context window is, as used and total size. A Claude window is the size Claude Code compacts at, from its settings.
- **Turns and tool calls**: your prompts and the agent's tool calls, since the last compaction and in total. More than 20 turns since the last compaction show in the warning colour, more than 35 in red. Before the first compaction, the colours apply to total turns.
- **Compactions**: how often the conversation has been compacted.
- **Branch**: the workspace’s current Git branch.
- **Pull requests**: pull requests linked to the session’s tab or shared by its workspace. Each one opens in your browser.

![Session details with model, tokens, context, turns, branch and pull requests](../assets/screenshots/session-details-dark.png)

| Many turns | A Fable model, and turns in red |
| --- | --- |
| ![Session details with 27 turns in the warning colour](../assets/screenshots/turns-warning-dark.png) | ![Session details with Fable 5.2 in the warning colour, and one with 38 turns in red](../assets/screenshots/model-warning-dark.png) |

### Favourites

Press the star in a session's details to keep them open under **Favourites**, above the list. The
star turns red; press it again to remove the session. A favourite stays in its project too, and
leaves Favourites when its session ends.

![The Favourites section with two sessions and their details](../assets/screenshots/favourites-dark.png)

### Compact your sessions directly

Press **Compact**, the button at the right of a terminal session's status, to compact its conversation without switching to it. Chats have no Compact button, since Orca offers plugins no way to compact one. The button is disabled while the agent is working; it does not queue a compact.

> **Use with caution.** Pressing Compact sends `/compact` to the session right away.

## Quick actions

Save the commands you run often in a project, such as a dev server or a build, and run them with one press.

- **Steps**: an action can run several commands in order in its terminal, each once the one before succeeds, such as `git pull`, `bun install`, then `bun run build`.
- **Run and stop**: start an action with one press. Each action watches one Orca terminal: the one Run opened, or, before it has watched one, a server terminal discovered in the project's folder. The association stays after the server exits or the terminal closes. Stop closes only that terminal, and Run opens a new one when it is closed.
- **Running at a glance**: a green dot marks each running action, and one beside the section title shows that something is running. An action runs only while the process on its port was started in its terminal: closing the terminal or stopping the server clears the dot, and another service on the same port never counts. A server started outside Orca, or by an agent, does not show as running.
- **URL learned at each Run**: when the server prints its URL on a different port, the action switches to it, unless you typed one.
- **Terminal and URL**: show the action’s tracked terminal, or open its URL in your browser once known.
- **One tab per project**: an action started while others of its project are open joins their tab. **Horizontal split pane**, the default, puts it to the right of the last one, and **Vertical split pane** below it. **Open a new tab** gives it a tab of its own. A change applies the next time its terminal opens. Stop closes only that action's part of the tab.
- **Icon**: give an action one character or emoji, and its row shows that in place of the edit icon. Press the icon to edit the action.
- **Edit**: change a stopped action's project, name, icon, steps, URL or split, or delete it. Remove a step with its ×.
- **Edit as JSON**: the settings button at the right of **Add action** opens every action as JSON. Move an entry to reorder, edit its fields, leave it out to remove it, or add one without an `id`, then press **Save** (or ⌘ Enter). A wrong entry is named and nothing is saved. A running action can move or be renamed, but not removed or given new steps or a new project.

![Quick actions with two running actions and four stopped ones](../assets/screenshots/quick-actions-dark.png)

To add one, press the **+** beside **Add action**, pick the project, then give it a name and the command. Press **Add step +** for another command to run after it. Add a URL only if it differs from the one the server prints. Press **Add +** to save it. The commands run in the project’s main checkout.

![The Add new action form with a project, icon, name, three steps and a URL](../assets/screenshots/add-action-dark.png)
