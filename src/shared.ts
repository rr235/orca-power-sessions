// Pure helpers both the panel and the worker use. No Node imports: the panel bundles this file.
import type { ActionLayout, ActionStatus, QuickActionInput } from './protocol'

/** The command a terminal runs for an action's steps: each after the one before succeeds. One step
 *  is its command as typed. */
export const runCommand = (steps: readonly string[]): string => steps.join(' && ')

/** An action's layout: side by side unless it is stored as stacked. */
export const layoutOf = (action: { layout?: ActionLayout }): ActionLayout => (action.layout === 'stacked' ? 'stacked' : 'side-by-side')

export const isLayout = (value: unknown): value is ActionLayout => value === 'side-by-side' || value === 'stacked'

/** Whether `text` is one visible character, such as `K` or an emoji like 👍🏽 or 🇮🇳 that spans several code points. */
export function isOneCharacter(text: string): boolean {
  return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].length === 1
}

/**
 * A typed quick action address as the panel stores it: `localhost:3000` becomes `http://localhost:3000`,
 * and a trailing slash goes. Null when it is not an http or https address. Shared by the panel,
 * which checks the form, and the worker, which saves it.
 */
export function normalUrl(raw: string): string | null {
  const text = raw.trim()
  if (!text) {
    return null
  }
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `http://${text}`)
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname) {
      return null
    }
    const path = url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '')
    return `${url.origin}${path}${url.search}`
  } catch {
    return null
  }
}

/** The quick actions as the JSON editor shows them, in their order: an empty icon or URL is "". */
export function actionsJson(actions: readonly Pick<ActionStatus, 'id' | 'name' | 'icon' | 'projectId' | 'steps' | 'url' | 'layout' | 'newTab'>[]): string {
  const shown = actions.map((a) => ({ id: a.id, name: a.name, icon: a.icon ?? '', projectId: a.projectId ?? '', steps: a.steps, url: a.url ?? '', layout: layoutOf(a), newTab: Boolean(a.newTab) }))
  return JSON.stringify(shown, null, 2)
}

const isText = (value: unknown): value is string => typeof value === 'string'
const isAbsent = (value: unknown) => value === undefined || value === null

/**
 * The list the JSON editor holds, as one save input per action in its order, or what is wrong with
 * it. An entry without `id` is a new action. A missing icon or URL is empty: the action has none.
 * A missing layout is side by side, and a missing newTab false.
 */
export function actionInputs(value: unknown): QuickActionInput[] | string {
  if (!Array.isArray(value)) {
    return 'The JSON is a list of actions: [ { ... } ].'
  }
  const ids = new Set<string>()
  const inputs: QuickActionInput[] = []
  for (const [i, entry] of value.entries()) {
    const at = `Action ${i + 1}`
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return `${at} is not an object.`
    }
    const { id, name, icon, projectId, steps, url, layout, newTab } = entry as Record<string, unknown>
    if (!isAbsent(id) && !(isText(id) && id)) {
      return `${at}: id is text. Leave it out for a new action.`
    }
    if (!isText(name)) {
      return `${at}: name is text.`
    }
    if (!isText(projectId)) {
      return `${at}: projectId is text.`
    }
    if (!Array.isArray(steps) || !steps.every(isText)) {
      return `${at}: steps is a list of commands.`
    }
    if (!isAbsent(icon) && !isText(icon)) {
      return `${at}: icon is text.`
    }
    if (!isAbsent(url) && !isText(url)) {
      return `${at}: url is text.`
    }
    if (!isAbsent(layout) && !isLayout(layout)) {
      return `${at}: layout is "side-by-side" or "stacked".`
    }
    if (!isAbsent(newTab) && typeof newTab !== 'boolean') {
      return `${at}: newTab is true or false.`
    }
    if (isText(id)) {
      if (ids.has(id)) {
        return `${at}: id ${id} is used twice.`
      }
      ids.add(id)
    }
    inputs.push({ ...(isText(id) ? { id } : {}), name, steps, projectId, url: isText(url) ? url : '', icon: isText(icon) ? icon : '', layout: isLayout(layout) ? layout : 'side-by-side', newTab: newTab === true })
  }
  return inputs
}
