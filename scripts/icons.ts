// Draws the panel's icons, from Lucide or drawn here, as PNGs in assets/icons/, one per colour scheme: panel images
// must be plugin PNGs, and a PNG keeps the colour it was drawn in. Run `bun scripts/icons.ts` after
// changing ICONS, DRAWINGS or a colour. Needs Google Chrome, which draws the SVGs. Lucide is installed in a
// temporary folder for the run: a plugin folder holds at most 2000 files and no node_modules.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Asset name -> Lucide icon name (lucide.dev/icons); `filled` fills its outline too. */
const ICONS: Record<string, { icon: string; filled?: boolean }> = {
  worktree: { icon: 'folder' },
  star: { icon: 'star' },
  'star-filled': { icon: 'star', filled: true }
}

const row = (y: number) => `<circle cx="4" cy="${y}" r="2" fill="currentColor" stroke="none"/><path d="M10 ${y}h11"/>`

/** Asset name -> our own drawing, on Lucide's 24px grid and with its stroke. Each also gets a `-selected` version. */
const DRAWINGS: Record<string, string> = {
  // Every row of the list.
  'projects-all': row(6) + row(12) + row(18),
  // One row stands out between two faded ones.
  'projects-active':
    '<circle cx="4" cy="12" r="3.25" fill="currentColor" stroke="none"/><path d="M11 12h10"/><g opacity=".4"><path d="M11 5h10M11 19h10"/></g>'
}

/** The icons' colour per Orca colour scheme, close to Orca's muted text. */
const COLORS = { light: '#6b6b76', dark: '#9a9aa2' }

/** A selected icon's colour, close to Orca's normal text: some themes barely tint a selected row. */
const SELECTED_COLORS = { light: '#18181b', dark: '#f4f4f5' }

// Drawn at 64px so they stay sharp at the panel's 12px.
const SIZE = 64
const LUCIDE = 'lucide-static@1.70.0'
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const root = join(import.meta.dir, '..')
const out = join(root, 'assets', 'icons')
const work = mkdtempSync(join(tmpdir(), 'lucide-'))
const lucide = join(work, 'node_modules', 'lucide-static')

try {
  writeFileSync(join(work, 'package.json'), '{"private":true}')
  execFileSync('bun', ['add', LUCIDE], { cwd: work, stdio: 'ignore' })
  // Keep the previous icons until every replacement has rendered successfully.
  const glyphs = [
    ...Object.entries(ICONS).map(([asset, { icon, filled }]) => {
      const svg = readFileSync(join(lucide, 'icons', `${icon}.svg`), 'utf8')
        .replace(/<!--[\s\S]*?-->/, '')
        .replace(/width="24"/, `width="${SIZE}"`)
        .replace(/height="24"/, `height="${SIZE}"`)
      return { asset, colors: COLORS, svg: filled ? svg.replace('fill="none"', 'fill="currentColor"') : svg }
    }),
    ...Object.entries(DRAWINGS).flatMap(([asset, body]) => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
      return [
        { asset, colors: COLORS, svg },
        { asset: `${asset}-selected`, colors: SELECTED_COLORS, svg }
      ]
    })
  ]
  for (const { asset, colors, svg } of glyphs) {
    for (const [scheme, color] of Object.entries(colors)) {
      const page = join(work, `${asset}-${scheme}.html`)
      writeFileSync(page, `<!doctype html><body style="margin:0;background:transparent;color:${color}">${svg}</body>`)
      execFileSync(
        CHROME,
        [
          '--headless',
          '--disable-gpu',
          '--hide-scrollbars',
          '--default-background-color=00000000',
          `--window-size=${SIZE},${SIZE}`,
          `--screenshot=${join(work, `${asset}-${scheme}.png`)}`,
          `file://${page}`
        ],
        { stdio: 'ignore' }
      )
    }
    console.log(asset)
  }
  // Read every expected file before changing any output; Chrome can exit without writing an image.
  const rendered = glyphs.flatMap(({ asset }) =>
    Object.keys(COLORS).map((scheme) => {
      const name = `${asset}-${scheme}.png`
      return { name, png: readFileSync(join(work, name)) }
    })
  )
  for (const { name, png } of rendered) {
    writeFileSync(join(out, name), png)
  }
  // Remove icons taken out of ICONS or DRAWINGS only after all replacements are ready.
  for (const file of readdirSync(out).filter((name) => name.endsWith('.png') && !rendered.some((image) => image.name === name))) {
    rmSync(join(out, file))
  }
  // ISC asks that the notice travel with copies of the icons.
  copyFileSync(join(lucide, 'LICENSE'), join(out, 'LICENSE'))
} finally {
  rmSync(work, { recursive: true, force: true })
}
