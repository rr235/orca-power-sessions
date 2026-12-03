# Development

## Code structure

The code is grouped by what it does:

- `src/worker.ts` registers the request handlers; `src/panel.tsx` holds the panel's setup and root.
- `src/protocol.ts` is the contract between them; `src/shared.ts` holds the pure helpers both use.
- `src/orca/` reaches Orca; `src/sessions/` and `src/actions/` are the worker side of sessions and quick actions; `src/panel/` holds the panel's state and components.

### Rules

Four rules, guarded by `src/structure.test.ts`:

1. Only `src/orca/` knows how to reach Orca, through its CLI and plugin host API; nothing reads Orca's own files or calls its runtime client. `gh`, `lsof` and `ps` run through `src/cli.ts` from the feature that needs them.
2. `src/sessions/` and `src/actions/` never import each other; `src/worker.ts` composes them.
3. Panel code imports only `orca`, `src/protocol.ts`, `src/shared.ts` and itself.
4. One name: quick action.

### Where new code goes

A new Orca call goes in `src/orca/`. A new request is a type in `src/protocol.ts` plus one handler line in `src/worker.ts`.

## Images

Two scripts redraw generated images. Both need Google Chrome.

- `bun scripts/icons.ts` draws the [Lucide](https://lucide.dev/icons) icons in `assets/details/`, under the [ISC licence](../assets/details/LICENSE).
- `bun scripts/plugin-page.ts` draws the plugin page screenshots in `assets/plugin-page/` from the captures in `assets/screenshots/`.

Agent icons in `assets/agents/` use Orca’s Claude mark and the Codex mark from the Codex desktop
app (`ChatGPT.app`).

## What it reads and runs

Power Sessions runs code on the user's machine, so Orca asks for approval. It:

- reads projects, workspaces, sessions and terminals with the Orca CLI
- reads local Claude and Codex transcripts, found by the session ids Orca's plugin API gives, or by the agent's last reply
- reads Claude Code's settings files and its list of running sessions, and the command line of those processes, for the model, effort and context window
- looks up pull requests with `gh`, signed in as the user
- runs and closes quick-action terminals, reads their output and checks local ports
- finds the terminal a quick action's server or command runs in from `ORCA_PANE_KEY` and `ORCA_TERMINAL_HANDLE`, read with `ps` from the server's process and its parents, or from commands in the foreground of a terminal; `ps` returns each one's whole environment, and only those two variables are kept
- opens URLs and pull requests in the browser when their controls are pressed

## How the panel behaves

- **Context size.** Codex records its window. For Claude it is worked out as Claude Code does: the model's window, capped by an auto-compact window set in Claude Code's settings, `--autocompact` or `CLAUDE_CODE_AUTO_COMPACT_WINDOW`.
- **Chats.** Orca names the workspace on screen but not its tab, so a chat opens its workspace, and the session last opened from the panel stays marked while its workspace is on screen.
- **Refresh.** While visible, the panel reloads every 15 seconds. Agent status changes, workspace creation or removal, and any change in the focused workspace, such as a terminal closing, also trigger a reload.
- **Projects.** Clicking a project that is awake and has no open tabs starts the default agent there, as a chat or a terminal per the Orca settings. A sleeping project just opens. Apart from that, Power Sessions does not create sessions or worktrees.
