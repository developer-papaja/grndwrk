import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { checkAgentTools, productKinds, toolsReport } from '../src/agent-tools.js'

let root: string
let home: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'gw-tools-'))
  home = await mkdtemp(join(tmpdir(), 'gw-home-'))
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
  await rm(home, { recursive: true, force: true })
})

const none = async () => null
const mac = async (cmd: string, args: string[]) => {
  if (cmd === 'xcrun' && args[0] === '--find') return '/Applications/Xcode.app/usr/bin/xcodebuild\n'
  if (cmd === 'xcrun' && args[0] === 'simctl') return '-- iOS 27.1 --\n    iPhone 18 Pro (ABC) (Shutdown)\n'
  if (cmd === 'adb') return 'List of devices attached\nemulator-5554\tdevice\n\n'
  return null
}

describe('what kinds of product a project holds', () => {
  it('finds web, iOS and Android from the files that build them', async () => {
    expect(await productKinds(root)).toEqual([])
    await writeFile(join(root, 'package.json'), JSON.stringify({ devDependencies: { vite: '7.0.0' } }))
    await mkdir(join(root, 'ios', 'Clinic.xcodeproj'), { recursive: true })
    await mkdir(join(root, 'android', 'app', 'src', 'main'), { recursive: true })
    await writeFile(join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), '<manifest/>')
    expect(await productKinds(root)).toEqual(['web', 'ios', 'android'])
  })

  it('a Flutter web app has its page in web/', async () => {
    await writeFile(join(root, 'pubspec.yaml'), 'name: clinic\n')
    await mkdir(join(root, 'web'))
    await writeFile(join(root, 'web', 'index.html'), '<html></html>')
    expect(await productKinds(root)).toEqual(['web'])
  })

  it('a package without a web framework is no web product', async () => {
    await writeFile(join(root, 'package.json'), JSON.stringify({ dependencies: { chokidar: '4.0.0' } }))
    expect(await productKinds(root)).toEqual([])
  })
})

describe('can the agent try it', () => {
  it('web: Playwright MCP in the project, in Claude Code for this project, or Playwright tests', async () => {
    let [c] = await checkAgentTools(root, { kinds: ['web'], home, run: none })
    expect(c.ok).toBe(false)
    expect(c.lines.join('\n')).toMatch(/claude mcp add playwright/)

    await writeFile(join(home, '.claude.json'), JSON.stringify({ projects: { [root]: { mcpServers: { browser: { command: 'npx', args: ['@playwright/mcp@latest'] } } } } }))
    ;[c] = await checkAgentTools(root, { kinds: ['web'], home, run: none })
    expect(c.ok).toBe(true)

    await rm(join(home, '.claude.json'))
    await writeFile(join(root, '.mcp.json'), JSON.stringify({ mcpServers: { playwright: { command: 'npx' } } }))
    ;[c] = await checkAgentTools(root, { kinds: ['web'], home, run: none })
    expect(c.ok).toBe(true)
  })

  it('iOS: Xcode, a Simulator and a UI test target; without the target it says how', async () => {
    await mkdir(join(root, 'Clinic.xcodeproj'), { recursive: true })
    let [c] = await checkAgentTools(root, { kinds: ['ios'], run: mac, platform: 'darwin' })
    expect(c.ok).toBe(false)
    expect(c.lines.join('\n')).toMatch(/UI Testing Bundle/)
    await writeFile(join(root, 'Clinic.xcodeproj', 'project.pbxproj'), 'productType = "com.apple.product-type.bundle.ui-testing";')
    ;[c] = await checkAgentTools(root, { kinds: ['ios'], run: mac, platform: 'darwin' })
    expect(c.ok).toBe(true)
    ;[c] = await checkAgentTools(root, { kinds: ['ios'], run: none, platform: 'darwin' })
    expect(c.lines.join('\n')).toMatch(/No xcodebuild/)
    ;[c] = await checkAgentTools(root, { kinds: ['ios'], run: mac, platform: 'win32' })
    expect(c.ok).toBe(false)
  })

  it('Android: adb and a device that answers, and says how to drive it without instrumented tests', async () => {
    let [c] = await checkAgentTools(root, { kinds: ['android'], run: mac })
    expect(c.ok).toBe(true)
    expect(c.lines.join('\n')).toMatch(/uiautomator dump/)
    ;[c] = await checkAgentTools(root, { kinds: ['android'], run: async (cmd, args) => (cmd.endsWith('adb') && args[0] === 'devices' ? 'List of devices attached\n\n' : null) })
    expect(c.lines.join('\n')).toMatch(/No phone or emulator answers/)
    ;[c] = await checkAgentTools(root, { kinds: ['android'], run: none })
    expect(c.ok).toBe(false)
    expect(c.lines.join('\n')).toMatch(/No adb/)
  })

  it('reports nothing for a project with no product to try, and names what is missing otherwise', async () => {
    expect(toolsReport([])).toBeNull()
    const report = toolsReport(await checkAgentTools(root, { kinds: ['web'], home, run: none }))
    expect(report).toMatch(/^Can your agent try the product itself\?/)
    expect(report).toMatch(/Web: missing something/)
    expect(report).toMatch(/grndwrk installs none of it/)
  })
})
