# Power Sessions

> [!IMPORTANT]
> **Deprecated.** Power Sessions is no longer supported. Existing versions will continue to work, but no new versions will be released. Use [Task Radar](https://github.com/rr235/orca-task-launcher) (previously Task Launcher) instead.

A minimal view for your open Claude and Codex sessions and your quick actions, in one Orca side panel.
Keep the sessions you follow in Favourites, above the list, and run several commands as one quick
action.

**[Power Sessions on the Orca plugin page](https://orca.dev/plugins/rr235/orca-power-sessions)**

![Power Sessions: the Orca side panel with Favourites, Claude and Codex sessions by project, and quick actions](assets/cover.png)

## Features

### Sessions

- **One short list.** Every open Claude and Codex session, grouped by project and workspace. A green dot marks an agent that is working.
- **Jump to a session.** Click a session to show its terminal tab, or a chat’s workspace. Click a project to open its main checkout.
- **Favourites.** Press the star beside a session to keep it above the list too.
- **Hide empty projects.** Choose **Active projects** to list only the projects that have a session.

<img src="assets/screenshots/favourites-dark.png" alt="Two sessions with a filled star under Favourites, above the Sessions list" width="413">

### Quick actions

- **Several commands, one press.** Save the commands you run often in a project, such as `git pull`, `bun install` and `bun run build`, as one action. They run in order in one terminal.
- **Run, stop and open.** Start and stop an action, show its terminal and open its URL. A green dot marks a running action.
- **One tab per project.** Actions of a project open in the same tab, in a horizontal or vertical split, or each in its own tab.
- **An icon each.** Give an action an emoji, so you find it faster.

| Quick actions | Add an action |
| --- | --- |
| ![Quick actions with two running actions and four stopped ones](assets/screenshots/quick-actions-dark.png) | ![The Add new action form with a project, icon, name, three steps, a URL and the split pane choice](assets/screenshots/add-action-dark.png) |

More detail on each feature: [docs/features.md](docs/features.md).

## Get started

Requires **Orca 1.4.268+** with its CLI, on macOS.

Install it from the [Orca plugin page](https://orca.dev/plugins/rr235/orca-power-sessions): press
**Open in Orca** and install it there. Or use Orca’s CLI:

```sh
orca plugin install rr235/orca-power-sessions
```

Review the access request, then approve it.

1. Open **Power Sessions**, the lightning-bolt panel in Orca’s right sidebar. Your projects and sessions appear on their own.
2. Click a session to show its terminal, or the workspace of a chat.
3. Click a project to open its main checkout. If the project is awake and has no open tabs, your default agent starts there.
4. Press the star beside a session to add it to **Favourites**. Press it again to remove the session.
5. Beside **Sessions**, press **Active projects** (the icon with one bright row) to show only projects with sessions, or **All projects** (the list icon) to show every project.

The panel reloads on its own.

Click **Favourites**, **Sessions** or **Quick actions** to collapse or expand that section.

## Quick actions

1. Press the **+** beside **Add action**, below the session list.
2. Pick a project, then enter a name and a command, such as `bun run dev`. For more steps, such as
   `bun install` first, press **Add step +**.
3. Optionally, add a URL if it differs from the one the server prints, and an icon, such as 🚀, to
   show instead of the edit icon.
4. Optionally, choose how it joins the tab of the project's other actions: **Horizontal split pane**
   (to the right) or **Vertical split pane** (below). Or check **Open a new tab**.
5. Press **Add +**, then the action’s **Run** button.

The steps run in order in the project’s main checkout, in one terminal. A green dot marks a running
action. Its controls show that terminal, stop it and open its URL. Edit or delete an action while
it is stopped.

To reorder actions, or change several at once, press the settings button at the right of **Add
action**. Edit the JSON, then press **Save**.

## Access

Power Sessions runs code on your machine, so Orca asks you to approve it. It reads your Orca
projects, sessions and terminals, and runs your quick actions in Orca terminals.
The full list is in [docs/development.md](docs/development.md#what-it-reads-and-runs).

## Development

```sh
orca plugin validate .
orca plugin test .
orca plugin check .
orca plugin dev load .
```

How the code is organised, where new code goes and how the images are made is in [docs/development.md](docs/development.md).

## License

[MIT](LICENSE). The Lucide icons keep their ISC licence, and the agent marks belong to their owners.
