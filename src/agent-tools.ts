import { execFile } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * Can the agent try the product itself? The map's rules ask it to go through
 * its steps to test in the real product before handing them over (n_1da3ew,
 * n_tst7e2), which it can only do with a way to run and look at the product.
 * init checks for one per kind of product the project holds and says what is
 * missing and how to add it. It never installs anything, and never prints
 * what it read: only whether a tool is there.
 */

export type Kind = 'web' | 'ios' | 'android'
export interface ToolCheck {
  kind: Kind
  ok: boolean
  /** What was found, or what is missing and how to add it. */
  lines: string[]
}

type Run = (cmd: string, args: string[]) => Promise<string | null>

const run: Run = (cmd, args) =>
  new Promise((done) => execFile(cmd, args, { timeout: 8000, maxBuffer: 4 * 1024 * 1024 }, (err, out) => done(err ? null : String(out))))

/** The kinds of product in the project's folder, from the files that build them, two folders deep. */
export async function productKinds(projectRoot: string): Promise<Kind[]> {
  const names = await namesBelow(projectRoot, 5)
  const kinds: Kind[] = []
  const pkg = await readJson(join(projectRoot, 'package.json'))
  const deps = { ...(pkg?.dependencies as object), ...(pkg?.devDependencies as object) }
  const webDeps = /^(vite|next|nuxt|react|vue|svelte|@sveltejs\/kit|astro|@angular\/core|remix|@remix-run\/react|solid-js|express)$/
  if (Object.keys(deps).some((d) => webDeps.test(d)) || names.some((n) => /^(artisan|manage\.py|Gemfile|((public|web|src|app)\/)?index\.html)$/.test(n))) kinds.push('web')
  if (names.some((n) => /\.(xcodeproj|xcworkspace)$/.test(n))) kinds.push('ios')
  if (names.some((n) => /(^|\/)src\/main\/AndroidManifest\.xml$/.test(n))) kinds.push('android')
  return kinds
}

/** Checks each kind of product the project holds. `o` is for tests. */
export async function checkAgentTools(projectRoot: string, o: { run?: Run; home?: string; platform?: string; kinds?: Kind[] } = {}): Promise<ToolCheck[]> {
  const exec = o.run ?? run
  const kinds = o.kinds ?? (await productKinds(projectRoot))
  const out: ToolCheck[] = []
  for (const kind of kinds) {
    if (kind === 'web') out.push(await web(projectRoot, o.home ?? homedir()))
    if (kind === 'ios') out.push(await ios(projectRoot, exec, o.platform ?? process.platform))
    if (kind === 'android') out.push(await android(projectRoot, exec))
  }
  return out
}

async function web(projectRoot: string, home: string): Promise<ToolCheck> {
  const pkg = await readJson(join(projectRoot, 'package.json'))
  const deps = { ...(pkg?.dependencies as object), ...(pkg?.devDependencies as object) }
  if (await hasPlaywrightServer(projectRoot, home)) return { kind: 'web', ok: true, lines: ['A browser tool for the agent (Playwright MCP).'] }
  if ('@playwright/test' in deps || 'playwright' in deps) return { kind: 'web', ok: true, lines: ['Playwright, for tests the agent writes and runs.'] }
  return {
    kind: 'web',
    ok: false,
    lines: ['No browser tool for the agent. Add Playwright MCP, so it can open the product and click through it:', '  claude mcp add playwright -- npx @playwright/mcp@latest', '  (Codex and Cursor: add the same server in their MCP settings.)'],
  }
}

/** A Playwright MCP server in the project's MCP files, or in Claude Code's own settings for this project or the user. Only names and commands are looked at. */
async function hasPlaywrightServer(projectRoot: string, home: string): Promise<boolean> {
  const servers: unknown[] = []
  for (const f of [join(projectRoot, '.mcp.json'), join(projectRoot, '.cursor', 'mcp.json')]) servers.push((await readJson(f))?.mcpServers)
  const claude = await readJson(join(home, '.claude.json'))
  servers.push(claude?.mcpServers)
  const projects = claude?.projects as Record<string, { mcpServers?: unknown }> | undefined
  servers.push(projects?.[projectRoot]?.mcpServers)
  const codex = await readFile(join(projectRoot, '.codex', 'config.toml'), 'utf8').catch(() => '')
  if (/\[mcp_servers\.[^\]]*playwright/i.test(codex)) return true
  return servers.some((s) => {
    if (!s || typeof s !== 'object') return false
    return Object.entries(s).some(([name, v]) => /playwright/i.test(name) || /playwright/i.test(JSON.stringify([(v as { command?: unknown })?.command, (v as { args?: unknown })?.args])))
  })
}

async function ios(projectRoot: string, exec: Run, platform: string): Promise<ToolCheck> {
  if (platform !== 'darwin') return { kind: 'ios', ok: false, lines: ['The iOS app can only be tried on a Mac, with Xcode and its Simulator.'] }
  const lines: string[] = []
  let ok = true
  if ((await exec('xcrun', ['--find', 'xcodebuild'])) === null) {
    ok = false
    lines.push('No xcodebuild. Install Xcode, then run: sudo xcode-select -s /Applications/Xcode.app')
  } else {
    const sims = await exec('xcrun', ['simctl', 'list', 'devices', 'available'])
    if (!sims || !/iPhone/.test(sims)) {
      ok = false
      lines.push('No iPhone Simulator. Add one in Xcode, Settings, Components.')
    } else lines.push('Xcode and an iPhone Simulator.')
  }
  if (await hasUiTests(projectRoot)) lines.push('A UI test target, so the agent can try each step in a UI test with a screenshot.')
  else {
    ok = false
    lines.push(
      'No UI test target. The surest way for the agent to try its work: a UI Testing Bundle in Xcode (File, New, Target),',
      '  one test per change, a named step (XCTContext.runActivity) with a screenshot per step to test,',
      '  run with xcodebuild test on the Simulator. Tapping the Simulator window by hand is flaky.',
    )
  }
  return { kind: 'ios', ok, lines }
}

async function hasUiTests(projectRoot: string): Promise<boolean> {
  for (const n of await namesBelow(projectRoot, 2)) {
    if (/UITests$/.test(n.split('/').pop()!)) return true
    if (n.endsWith('.xcodeproj')) {
      const pbx = await readFile(join(projectRoot, n, 'project.pbxproj'), 'utf8').catch(() => '')
      if (pbx.includes('com.apple.product-type.bundle.ui-testing')) return true
    }
  }
  return false
}

async function android(projectRoot: string, exec: Run): Promise<ToolCheck> {
  const lines: string[] = []
  let ok = true
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(homedir(), 'Library', 'Android', 'sdk')
  let adb = 'adb'
  let devices = await exec(adb, ['devices'])
  if (devices === null) {
    adb = join(sdk, 'platform-tools', 'adb')
    devices = await exec(adb, ['devices'])
  }
  if (devices === null) {
    ok = false
    lines.push("No adb. Install Android Studio's platform tools and put platform-tools on the PATH.")
  } else {
    lines.push('adb, to install the app and read and tap the screen.')
    if (!/\n\S+\s+device\b/.test(devices)) lines.push('No phone or emulator answers right now: start one before the agent tries its work.')
  }
  const names = await namesBelow(projectRoot, 3)
  if (names.some((n) => /(^|\/)src\/androidTest$/.test(n))) lines.push('Instrumented tests (src/androidTest), for steps the agent tries in a test.')
  else
    lines.push(
      'No instrumented tests. Without them the agent drives the app through adb: read the screen with',
      '  adb shell uiautomator dump, tap by label, and take a screenshot with adb exec-out screencap -p.',
      '  A small script for that, kept in the project, makes it reliable.',
    )
  return { kind: 'android', ok, lines }
}

/** What init prints: one section per kind of product, or nothing when there is none. */
export function toolsReport(checks: ToolCheck[]): string | null {
  if (!checks.length) return null
  const title: Record<Kind, string> = { web: 'Web', ios: 'iOS', android: 'Android' }
  const parts = checks.map((c) => `  ${title[c.kind]}: ${c.ok ? 'ready' : 'missing something'}\n${c.lines.map((l) => `    ${l}`).join('\n')}`)
  const missing = checks.some((c) => !c.ok)
  return `Can your agent try the product itself? The map's rules ask it to go through its steps to test before handing them to you.\n${parts.join('\n')}${missing ? "\n  Without these it tries what it can and hands you the rest, saying which steps and why. grndwrk installs none of it." : ''}`
}

const SKIP = new Set(['node_modules', '.git', '.grndwrk', 'build', 'dist', 'Pods', 'DerivedData', '.gradle', 'vendor', '.build'])

async function namesBelow(dir: string, depth: number, prefix = ''): Promise<string[]> {
  const entries = await readdir(join(dir, prefix), { withFileTypes: true }).catch(() => [])
  const out: string[] = []
  for (const e of entries) {
    if (SKIP.has(e.name)) continue
    const name = prefix ? `${prefix}/${e.name}` : e.name
    out.push(name)
    if (e.isDirectory() && !e.isSymbolicLink() && depth > 1 && !/\.(xcodeproj|xcworkspace)$/.test(e.name)) out.push(...(await namesBelow(dir, depth - 1, name)))
  }
  return out
}

async function readJson(path: string): Promise<Record<string, unknown> | null> {
  try {
    const v = JSON.parse(await readFile(path, 'utf8'))
    return v && typeof v === 'object' ? v : null
  } catch {
    return null
  }
}
