// Draws the panel's Lucide icons as PNGs in assets/icons/, one per colour scheme: panel images
// must be plugin PNGs, and a PNG keeps the colour it was drawn in. Run `bun scripts/icons.ts` after
// changing ICONS or COLORS. Needs Google Chrome, which draws the SVGs. Lucide is installed in a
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

/** The icons' colour per Orca colour scheme, close to Orca's muted text. */
const COLORS = { light: '#6b6b76', dark: '#9a9aa2' }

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
  for (const [asset, { icon, filled }] of Object.entries(ICONS)) {
    const svg = readFileSync(join(lucide, 'icons', `${icon}.svg`), 'utf8')
      .replace(/<!--[\s\S]*?-->/, '')
      .replace(/width="24"/, `width="${SIZE}"`)
      .replace(/height="24"/, `height="${SIZE}"`)
    for (const [scheme, color] of Object.entries(COLORS)) {
      const page = join(work, `${asset}-${scheme}.html`)
      const glyph = svg.replace('stroke="currentColor"', `stroke="${color}"`).replace('fill="none"', `fill="${filled ? color : 'none'}"`)
      writeFileSync(page, `<!doctype html><body style="margin:0;background:transparent">${glyph}</body>`)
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
    console.log(`${asset}  (${icon})`)
  }
  // Read every expected file before changing any output; Chrome can exit without writing an image.
  const rendered = Object.keys(ICONS).flatMap((asset) =>
    Object.keys(COLORS).map((scheme) => {
      const name = `${asset}-${scheme}.png`
      return { name, png: readFileSync(join(work, name)) }
    })
  )
  for (const { name, png } of rendered) {
    writeFileSync(join(out, name), png)
  }
  // Remove icons taken out of ICONS only after all replacements are ready.
  for (const file of readdirSync(out).filter((name) => name.endsWith('.png') && !rendered.some((image) => image.name === name))) {
    rmSync(join(out, file))
  }
  // ISC asks that the notice travel with copies of the icons.
  copyFileSync(join(lucide, 'LICENSE'), join(out, 'LICENSE'))
} finally {
  rmSync(work, { recursive: true, force: true })
}
