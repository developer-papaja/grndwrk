import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { PACKAGE_ROOT } from '../root.js'
import type { StoreConfig } from './config.js'

/**
 * Keeping the map in Firebase from `grndwrk init`, asking only for the
 * project's id (n_htewko). The person makes the Firebase project and turns on
 * Firestore in the console, and logs in with Google once; grndwrk does the
 * rest: copies the store that comes with it into tools/grndwrk-firebase,
 * installs it there, and keeps the project id, bucket and map in store.json
 * (plain values, never secrets), so nothing has to be set in the shell. The
 * Google login stays gcloud's: grndwrk never sees or keeps credentials.
 */

export const FIREBASE_ADAPTER = 'tools/grndwrk-firebase/adapter.mjs'
const FOLDER = join('tools', 'grndwrk-firebase')

/** Runs a program with the terminal attached; resolves its exit code, or null when it cannot start. */
type Run = (cmd: string, args: string[], o: { cwd?: string; quiet?: boolean }) => Promise<{ code: number | null; out: string }>

const run: Run = (cmd, args, o) =>
  new Promise((done) => {
    let out = ''
    const child = spawn(cmd, args, { cwd: o.cwd, stdio: o.quiet ? ['ignore', 'pipe', 'ignore'] : 'inherit', shell: process.platform === 'win32' })
    child.stdout?.on('data', (d) => {
      out += d
    })
    child.on('error', () => done({ code: null, out }))
    child.on('close', (code) => done({ code, out }))
  })

export const PROJECT_ID = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/

export function mapName(projectRoot: string): string {
  return basename(projectRoot).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'map'
}

/** Where gcloud keeps the login that libraries use (Application Default Credentials). Only whether it is there is looked at. */
function hasGoogleLogin(home: string): boolean {
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) return true
  const config = process.env.CLOUDSDK_CONFIG || (process.platform === 'win32' ? join(process.env.APPDATA || home, 'gcloud') : join(home, '.config', 'gcloud'))
  return existsSync(join(config, 'application_default_credentials.json'))
}

/**
 * `existing`: the settings store.json already gives this adapter. Its map is
 * kept, never replaced by the folder's name: a team whose map has another id
 * would otherwise get a new, empty map of its own (found 2026-12-21). Its
 * project id is the one proposed.
 */
export async function setupFirebase(projectRoot: string, prompt: (q: string) => Promise<string>, o: { run?: Run; home?: string; source?: string; existing?: Record<string, string> } = {}): Promise<StoreConfig | null> {
  const exec = o.run ?? run
  const home = o.home ?? homedir()
  const before = o.existing ?? {}
  const gcloud = await exec('gcloud', ['config', 'get-value', 'project'], { quiet: true })
  const known = PROJECT_ID.test(before.projectId ?? '') ? before.projectId! : gcloud.code === 0 ? gcloud.out.trim() : ''
  const proposed = PROJECT_ID.test(known) ? known : ''

  console.log("  You need a Firebase project with Firestore turned on (console.firebase.google.com: add a project,\n  then Firestore Database, Create database). Its id is under Project settings.\n")
  let id = ''
  for (let tries = 0; tries < 3 && !id; tries++) {
    const given = (await prompt(`Your Firebase project's id${proposed ? ` [${proposed}]` : ''}: `)).trim() || proposed
    if (!given) break
    if (PROJECT_ID.test(given)) id = given
    else console.log('  A project id is 6 to 30 lowercase letters, digits and dashes, like vet-clinic-4f2a.\n')
  }
  if (!id) return void console.log('  No project id, so the map is kept in this repository. Run grndwrk init again when you have one.\n'), null

  const folder = join(projectRoot, FOLDER)
  if (existsSync(join(folder, 'adapter.mjs'))) console.log(`  Using the store already in ${FOLDER}.`)
  else {
    // Only the store's own files: never node_modules or a page someone built in grndwrk's copy.
    await cp(o.source ?? join(PACKAGE_ROOT, 'stores', 'firebase'), folder, { recursive: true, filter: (src) => !/[\\/](node_modules|page)([\\/]|$)/.test(src) })
    console.log(`  Copied the Firebase store into ${FOLDER}. Commit it with the project.`)
  }
  if (!existsSync(join(folder, 'node_modules', 'firebase-admin'))) {
    console.log(`  Installing it there (npm ci in ${FOLDER})...\n`)
    const npm = await exec('npm', ['ci', '--no-audit', '--no-fund'], { cwd: folder })
    if (npm.code !== 0) return void console.log(`\n  Installing did not work. Run npm ci in ${FOLDER}, then grndwrk init again.\n`), null
  }
  let gcloudThere = gcloud.code !== null
  if (!hasGoogleLogin(home)) {
    console.log(`\n${LOGIN_HELP}\n`)
    const login = await exec('gcloud', ['auth', 'application-default', 'login'], {})
    if (login.code === null) {
      gcloudThere = false
      console.log('\n  The Google Cloud CLI is not installed. Install it (brew install --cask google-cloud-sdk),\n  then run: gcloud auth application-default login\n')
    } else if (login.code !== 0) console.log("\n  The login did not finish. Run it again when you are ready, and tick every box on Google's page:\n    gcloud auth application-default login\n")
  }
  // Firestore's API and its database: the two things a new Firebase project often lacks. Checked, and made when the person says yes.
  if (gcloudThere) await readyFirestore(id, prompt, exec)
  // What store.json said stays, for the same Firebase project: its map above all, and any other setting.
  const same = before.projectId === id
  const map = (same || !before.projectId) && before.map ? before.map : mapName(projectRoot)
  if (before.map && map === before.map) console.log(`  Keeping the map store.json names: ${map}.`)
  return { adapter: FIREBASE_ADAPTER, settings: { ...(same ? before : {}), projectId: id, bucket: same && before.bucket ? before.bucket : `${id}.firebasestorage.app`, map } }
}

const LOGIN_HELP = [
  '  Logging in with Google, for grndwrk to reach Firestore as you. A browser window opens.',
  "  On Google's page, tick every box (the one about your Google Cloud data is needed), then Continue.",
  '  If it opens the wrong browser, copy the address it prints into the right one while this waits.',
].join('\n')

const LOCATIONS = 'eur3 (Europe), nam5 (United States), or a region such as europe-west1'

/** Turns on Firestore's API and makes its database, each only after a yes. Says what to do when gcloud cannot. */
async function readyFirestore(id: string, prompt: (q: string) => Promise<string>, exec: Run): Promise<void> {
  const enabled = await exec('gcloud', ['services', 'list', '--enabled', `--project=${id}`, '--filter=config.name=firestore.googleapis.com', '--format=value(config.name)'], { quiet: true })
  if (enabled.code === 0 && !enabled.out.includes('firestore.googleapis.com')) {
    if ((await prompt(`Firestore's API is not turned on in ${id}. Turn it on now? [Y/n] `)).trim().toLowerCase() !== 'n') {
      const on = await exec('gcloud', ['services', 'enable', 'firestore.googleapis.com', `--project=${id}`], {})
      if (on.code !== 0) return void console.log(`  ${fixLine(ENABLE(id))}`)
    } else return void console.log(`  ${fixLine(ENABLE(id))}`)
  }
  const db = await exec('gcloud', ['firestore', 'databases', 'describe', '--database=(default)', `--project=${id}`, '--format=value(name)'], { quiet: true })
  if (db.code === 0 && db.out.trim()) return
  if (enabled.code !== 0) return // No answer from gcloud about this project (no access, or offline): the first sync will say what is wrong.
  const where = (await prompt(`${id} has no Firestore database yet. Where should it be? ${LOCATIONS} [eur3]: `)).trim() || 'eur3'
  if (!/^[a-z0-9-]{3,30}$/.test(where)) return void console.log(`  ${fixLine(CREATE(id))}`)
  const made = await exec('gcloud', ['firestore', 'databases', 'create', `--location=${where}`, `--project=${id}`], {})
  if (made.code !== 0) console.log(`  ${fixLine(CREATE(id, where))}`)
}

// What a sync error from Firebase means, in plain words, and the command that fixes it (n_htewko).

export interface Advice {
  say: string
  /** A gcloud command that fixes it, offered to run at a terminal. */
  fix?: string[]
}

const ENABLE = (id: string) => ['gcloud', 'services', 'enable', 'firestore.googleapis.com', `--project=${id}`]
const CREATE = (id: string, where = 'eur3') => ['gcloud', 'firestore', 'databases', 'create', `--location=${where}`, `--project=${id}`]
const LOGIN = ['gcloud', 'auth', 'application-default', 'login']
const fixLine = (cmd: string[]) => `Run: ${cmd.join(' ')}`

export function firebaseAdvice(message: string, projectId = '<project id>'): Advice | null {
  const m = message
  if (/Cloud Firestore API has not been used|SERVICE_DISABLED|firestore\.googleapis\.com[^.]*(disabled|not enabled)/i.test(m))
    return { say: `Firestore's API is not turned on in ${projectId}. Turn it on, wait a minute, and sync again.`, fix: ENABLE(projectId) }
  if (/^\s*5 NOT_FOUND:?\s*$/.test(m) || /database \(default\) does not exist|NOT_FOUND:.*database/i.test(m))
    return { say: `${projectId} has no Firestore database yet. Create one (${LOCATIONS}), wait a minute, and sync again.`, fix: CREATE(projectId) }
  if (/Could not load the default credentials|client_email|invalid_grant|invalid_rapt|reauth|Getting metadata from plugin failed|Could not refresh access token/i.test(m))
    return { say: "grndwrk has no Google login to reach Firestore with, or it ran out. Log in, and tick every box on Google's page.", fix: LOGIN }
  if (/PERMISSION_DENIED|403/.test(m))
    return { say: `Your Google login may not use Firestore in ${projectId}. Check the project id in .grndwrk/store.json, or ask whoever owns the project to give you the role Cloud Datastore User.` }
  if (/bucket does not exist|specified bucket/i.test(m))
    return { say: 'Storage is not turned on in the Firebase project. Only files over 900 KB need it: turn it on in the console (Storage, Get started) when you have such files.' }
  return null
}

/** The advice for an error from a store configured as Firebase by init, or null for any other store or error. */
export function adviceFor(config: StoreConfig | null, err: unknown): Advice | null {
  if (!config || !('adapter' in config) || config.adapter !== FIREBASE_ADAPTER) return null
  return firebaseAdvice(err instanceof Error ? err.message : String(err), config.settings?.projectId)
}

/** Says the advice, and at a terminal offers to run its fix. True when the fix ran and worked, so the caller can try again. */
export async function offerFix(advice: Advice, prompt?: (q: string) => Promise<string>, exec: Run = run): Promise<boolean> {
  console.log(`  ${advice.say}`)
  if (!advice.fix) return false
  if (!prompt) return void console.log(`  ${fixLine(advice.fix)}`), false
  if ((await prompt(`  Run ${advice.fix.join(' ')} now? [Y/n] `)).trim().toLowerCase() === 'n') return void console.log(`  ${fixLine(advice.fix)}`), false
  if (advice.fix === LOGIN || advice.fix[1] === 'auth') console.log(`\n${LOGIN_HELP}\n`)
  const done = await exec(advice.fix[0], advice.fix.slice(1), {})
  return done.code === 0
}
