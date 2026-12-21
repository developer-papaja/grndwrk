import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { adviceFor, firebaseAdvice, setupFirebase } from '../src/shared-store/firebase-setup.js'

let root: string
let home: string
let source: string
let calls: string[]
beforeEach(async () => {
  root = join(await mkdtemp(join(tmpdir(), 'gw-fb-')), 'vet-clinic')
  home = await mkdtemp(join(tmpdir(), 'gw-fb-home-'))
  source = await mkdtemp(join(tmpdir(), 'gw-fb-src-'))
  await mkdir(root)
  await writeFile(join(source, 'adapter.mjs'), 'export default async () => ({})\n')
  await mkdir(join(source, 'node_modules', 'x'), { recursive: true })
  await mkdir(join(source, 'page'))
  calls = []
  // Never this machine's own Google login: gcloud's folder is the test's, empty unless a test writes one.
  process.env.CLOUDSDK_CONFIG = join(home, 'gcloud')
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(async () => {
  vi.restoreAllMocks()
  delete process.env.CLOUDSDK_CONFIG
  for (const d of [root, home, source]) await rm(d, { recursive: true, force: true })
})

// A gcloud for tests: the project's API and database are there unless told otherwise, and turning them on works.
const run = (gcloudProject = '', firestore = { api: true, db: true }) => async (cmd: string, args: string[], o: { cwd?: string }) => {
  calls.push(`${cmd} ${args.join(' ')}${o.cwd ? ` in ${o.cwd}` : ''}`)
  if (cmd === 'gcloud' && args[0] === 'config') return { code: 0, out: `${gcloudProject}\n` }
  if (cmd === 'gcloud' && args[0] === 'services' && args[1] === 'list') return { code: 0, out: firestore.api ? 'firestore.googleapis.com\n' : '' }
  if (cmd === 'gcloud' && args[0] === 'firestore' && args[2] === 'describe') return firestore.db ? { code: 0, out: 'projects/x/databases/(default)\n' } : { code: 1, out: '' }
  if (cmd === 'npm') {
    await mkdir(join(o.cwd!, 'node_modules', 'firebase-admin'), { recursive: true })
    return { code: 0, out: '' }
  }
  return { code: 0, out: '' }
}

describe('setting up Firebase from init or grndwrk store firebase', () => {
  it('asks only for the id (proposing gcloud\'s), copies and installs the store, logs in, and keeps the settings', async () => {
    const asked: string[] = []
    const config = await setupFirebase(root, async (q) => (asked.push(q), ''), { run: run('vet-clinic-4f2a'), home, source })
    expect(asked).toEqual(["Your Firebase project's id [vet-clinic-4f2a]: "])
    expect(config).toEqual({ adapter: 'tools/grndwrk-firebase/adapter.mjs', settings: { projectId: 'vet-clinic-4f2a', bucket: 'vet-clinic-4f2a.firebasestorage.app', map: 'vet-clinic' } })
    const folder = join(root, 'tools', 'grndwrk-firebase')
    expect(existsSync(join(folder, 'adapter.mjs'))).toBe(true)
    // Never grndwrk's own installed packages or a built page.
    expect(existsSync(join(folder, 'node_modules', 'x'))).toBe(false)
    expect(existsSync(join(folder, 'page'))).toBe(false)
    expect(calls).toContain(`npm ci --no-audit --no-fund in ${folder}`)
    expect(calls).toContain('gcloud auth application-default login')
  })

  it('skips what is done: the store already there and installed, and a Google login', async () => {
    const folder = join(root, 'tools', 'grndwrk-firebase')
    await mkdir(join(folder, 'node_modules', 'firebase-admin'), { recursive: true })
    await writeFile(join(folder, 'adapter.mjs'), '// mine\n')
    await mkdir(join(home, 'gcloud'), { recursive: true })
    await writeFile(join(home, 'gcloud', 'application_default_credentials.json'), '{}')
    const config = await setupFirebase(root, async () => 'vet-clinic-4f2a', { run: run(), home, source })
    expect(config?.settings?.projectId).toBe('vet-clinic-4f2a')
    expect(calls.filter((c) => !/services list|databases describe/.test(c))).toEqual(['gcloud config get-value project'])
  })

  it('turns on Firestore\'s API and makes its database, each after a yes', async () => {
    await mkdir(join(home, 'gcloud'), { recursive: true })
    await writeFile(join(home, 'gcloud', 'application_default_credentials.json'), '{}')
    const asked: string[] = []
    const answers = ['vet-clinic-4f2a', '', 'europe-west1']
    await setupFirebase(root, async (q) => (asked.push(q), answers.shift() ?? ''), { run: run('', { api: false, db: false }), home, source })
    expect(asked[1]).toBe("Firestore's API is not turned on in vet-clinic-4f2a. Turn it on now? [Y/n] ")
    expect(asked[2]).toMatch(/has no Firestore database yet\. Where should it be\?/)
    expect(calls).toContain('gcloud services enable firestore.googleapis.com --project=vet-clinic-4f2a')
    expect(calls).toContain('gcloud firestore databases create --location=europe-west1 --project=vet-clinic-4f2a')
  })

  it('keeps the map store.json already names, and proposes its project id (grndwrk store firebase in a set-up project)', async () => {
    const asked: string[] = []
    const existing = { projectId: 'vet-clinic-4f2a', bucket: 'vet-files', map: 'clinic-team', region: 'europe-west1' }
    const config = await setupFirebase(root, async (q) => (asked.push(q), ''), { run: run('another-project'), home, source, existing })
    expect(asked[0]).toBe("Your Firebase project's id [vet-clinic-4f2a]: ")
    // Never the folder's name (vet-clinic): that would be a new, empty map beside the team's.
    expect(config?.settings).toEqual(existing)
  })

  it('takes a map from the folder name only for another Firebase project than store.json names', async () => {
    const config = await setupFirebase(root, async () => 'vet-other-4f2a', { run: run(), home, source, existing: { projectId: 'vet-clinic-4f2a', map: 'clinic-team' } })
    expect(config?.settings).toEqual({ projectId: 'vet-other-4f2a', bucket: 'vet-other-4f2a.firebasestorage.app', map: 'vet-clinic' })
  })

  it('asks again for an id that is no project id, and gives up without one', async () => {
    const answers = ['Vet Clinic', 'vc', '']
    expect(await setupFirebase(root, async () => answers.shift() ?? '', { run: run(), home, source })).toBeNull()
    expect(existsSync(join(root, 'tools'))).toBe(false)
  })
})

describe('what a Firebase sync error means', () => {
  it('says it plainly with the command that fixes it, for the errors people meet setting up', () => {
    const api = firebaseAdvice('7 PERMISSION_DENIED: Cloud Firestore API has not been used in project vet-clinic-4f2a before or it is disabled. Enable it by visiting https://console.developers.google.com/apis/api/firestore.googleapis.com/overview?project=vet-clinic-4f2a then retry.', 'vet-clinic-4f2a')
    expect(api?.say).toMatch(/API is not turned on in vet-clinic-4f2a/)
    expect(api?.fix).toEqual(['gcloud', 'services', 'enable', 'firestore.googleapis.com', '--project=vet-clinic-4f2a'])
    const db = firebaseAdvice('5 NOT_FOUND: ', 'vet-clinic-4f2a')
    expect(db?.say).toMatch(/has no Firestore database yet/)
    expect(db?.fix?.slice(0, 4)).toEqual(['gcloud', 'firestore', 'databases', 'create'])
    expect(firebaseAdvice('Unable to read the credential file specified by the GOOGLE_APPLICATION_CREDENTIALS environment variable: The incoming JSON object does not contain a client_email field')?.fix).toEqual(['gcloud', 'auth', 'application-default', 'login'])
    expect(firebaseAdvice('7 PERMISSION_DENIED: Missing or insufficient permissions.', 'vet-clinic-4f2a')?.say).toMatch(/Cloud Datastore User/)
    expect(firebaseAdvice('socket hang up')).toBeNull()
  })

  it('only for the Firebase store grndwrk set up', () => {
    const err = new Error('5 NOT_FOUND: ')
    expect(adviceFor({ adapter: 'tools/grndwrk-firebase/adapter.mjs', settings: { projectId: 'vet-clinic-4f2a' } }, err)?.say).toMatch(/vet-clinic-4f2a has no Firestore database/)
    expect(adviceFor({ adapter: 'tools/our-store.mjs' }, err)).toBeNull()
    expect(adviceFor({ url: 'https://maps.example.com/clinic/' }, err)).toBeNull()
  })
})
