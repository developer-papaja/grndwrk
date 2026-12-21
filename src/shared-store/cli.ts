import { createInterface } from 'node:readline/promises'
import { basename, join } from 'node:path'
import { type CheckResult, checkStore } from './check.js'
import { adapterSettings, adapterState, allowAdapter, knownHost, loadAdapter, openStore, projectName, readStoreConfig, saveToken, type StoreConfig, storeIdentity, tokenFor, writeStoreConfig } from './config.js'
import { FIREBASE_ADAPTER } from './firebase-setup.js'
import { HttpStore } from './http.js'
import { writePageAssets } from './page.js'

export const STORE_HELP = `Usage:
  grndwrk store use <url | adapter.mjs> [--token <t>]
                         keep this project's map in your team's store from now
                         on (writes .grndwrk/store.json); grndwrk start syncs
                         .grndwrk/ with it while it runs
  grndwrk store firebase keep this project's map in Firebase: asks for the
                         Firebase project's id, copies the store into
                         tools/grndwrk-firebase, installs it, logs you in with
                         Google when needed, and starts syncing
  grndwrk store sync     sync .grndwrk/ with the store once, and stop
      --allow-deletes    let this pass delete many files here, when the store
                         really lost them (otherwise grndwrk stops and asks)
  grndwrk store leave    stop using the store; .grndwrk/ stays as it is
  grndwrk store check <url | adapter.mjs> [--token <t>]
                         run the store protocol's rules against a store, yours
                         or one you are building (docs/store-protocol.md); it
                         writes a few files under nodes/n_check... and removes them
  grndwrk store login [--token <t>]
                         keep your token for the project's store (.grndwrk/store.json)
                         on this machine, never in the project
  grndwrk store allow    allow the project's store adapter as it is now, on this
                         machine; asked again whenever the file changes
  grndwrk store assets <dir>
                         write what a store hosts into <dir>: the page that lets
                         colleagues read the map and answer in a browser, and the
                         Comment button for a staging site; copy it to your store
`

async function ask(question: string): Promise<string> {
  if (!process.stdin.isTTY) return ''
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return (await rl.question(question)).trim()
  } finally {
    rl.close()
  }
}

export async function storeCommand(args: string[], root: string | null, token?: string, options: { allowDeletes?: boolean } = {}): Promise<void> {
  const [sub, target] = args
  const gwDir = root ? join(root, '.grndwrk') : null

  if (sub === 'check') {
    if (!target) return void console.error('Usage: grndwrk store check <url | adapter.mjs> [--token <t>]')
    let results: CheckResult[]
    if (/\.mjs$/.test(target)) {
      if (!root) return void console.error('An adapter is checked from inside its project.')
      if ((await adapterState(root, target)) !== 'allowed') {
        console.log(`Checking runs ${target}. Read it first; allowing it here is the same as grndwrk store allow.`)
        if ((await ask('Allow and run it? [y/N] ')).toLowerCase() !== 'y') return void console.log('Not run.')
        await allowAdapter(root, target)
      }
      results = await checkStore(await loadAdapter(root, target, gwDir ? await projectName(root, gwDir) : basename(root)))
    } else {
      const t = token ?? (await tokenFor(target).catch(() => null)) ?? (await ask('Token for this store (it may write): '))
      if (!t) return void console.error('A token is needed: --token <t>')
      results = await checkStore(new HttpStore(target, t), { url: target, token: t })
    }
    for (const r of results) console.log(`${r.ok ? '  ok  ' : '  FAIL'} ${r.rule}${r.detail ? `\n         ${r.detail}` : ''}`)
    const failed = results.filter((r) => !r.ok).length
    console.log(failed ? `\n${failed} of ${results.length} rules failed. docs/store-protocol.md says what each one means.` : `\nAll ${results.length} rules kept. This store speaks the protocol.`)
    return void (process.exitCode = failed ? 1 : 0)
  }

  if (sub === 'assets') {
    if (!target) return void console.error('Usage: grndwrk store assets <dir>')
    try {
      const names = await writePageAssets(target)
      console.log(`Wrote ${names.length} files to ${target}: the page (index.html, assets/), ${names.filter((n) => !n.startsWith('assets/') && n !== 'index.html').join(', ')}.`)
      console.log('Your store serves this folder at each project\'s address, <store>/<project>/ (see its README and docs/store-protocol.md, The page).')
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err))
      process.exitCode = 1
    }
    return
  }

  if (!root || !gwDir) return void console.error('Run this inside a project with a .grndwrk folder.')
  const config = await readStoreConfig(gwDir)

  if (sub === 'use') {
    if (!target) return void console.error('Usage: grndwrk store use <url | adapter.mjs> [--token <t>]')
    return void (await useStore(root, target, token))
  }

  if (sub === 'firebase') {
    // The same as init's "Set one up on Firebase", for a project set up before (n_htewko).
    const { setupFirebase } = await import('./firebase-setup.js')
    if (!process.stdin.isTTY) return void console.error('grndwrk store firebase asks a few questions: run it in a terminal.')
    const chosen = await setupFirebase(root, ask, { existing: config && 'adapter' in config && config.adapter === FIREBASE_ADAPTER ? config.settings : undefined })
    if (!chosen) return
    console.log('')
    const used = await useStore(root, chosen)
    if (used && (await adapterState(root, FIREBASE_ADAPTER)) === 'allowed') await syncOnce(root, gwDir)
    return
  }

  if (sub === 'login') {
    if (!config || !('url' in config)) return void console.error('.grndwrk/store.json names no store address ("url").')
    return void (await login(config.url, token))
  }

  if (sub === 'allow') {
    if (!config || !('adapter' in config)) return void console.error('.grndwrk/store.json names no adapter.')
    return void (await allow(root, config.adapter))
  }

  if (sub === 'sync') {
    if (!config) return void console.error('This project keeps its map in .grndwrk only: there is no store.json. Run grndwrk store use <url | adapter.mjs> first.')
    return void (await syncOnce(root, gwDir, { allowDeletes: options.allowDeletes }))
  }

  if (sub === 'leave') {
    if (!config) return void console.log('This project uses no store. Nothing to leave.')
    await writeStoreConfig(gwDir, null)
    const { rm } = await import('../store/fs.js')
    await rm(join(gwDir, 'store-sync.json'), { force: true })
    return void console.log(`This project no longer uses the store at ${'url' in config ? config.url : config.adapter}. The map stays in .grndwrk as it is; a grndwrk running now stops syncing at its next round.`)
  }

  console.log(STORE_HELP)
}

/** Keep the token for a store on this machine, after it answered with it. True when kept. */
async function login(url: string, token?: string): Promise<boolean> {
  // store.json comes through git: a pull request could name someone else's server and wait for a token.
  if (!(await knownHost(url))) console.log(`\n  This machine has not used a store at ${new URL(url).host} before. Give a token only if that is your team's store.\n`)
  const t = token ?? (await ask(`Token for ${url}: `))
  if (!t) {
    console.error('No token given. Run grndwrk store login when you have one.')
    return false
  }
  const store = new HttpStore(url, t)
  const hello = await store.hello()
  await saveToken(url, t)
  console.log(`Kept on this machine. ${hello.project || 'The store'} answers${hello.writable ? '' : ', for reading only'}.`)
  return true
}

/** Allow the adapter as it is now, asked of a person at a terminal. True when allowed. */
async function allow(root: string, adapter: string): Promise<boolean> {
  const state = await adapterState(root, adapter)
  if (state === 'allowed') {
    console.log(`${adapter} is allowed as it is.`)
    return true
  }
  console.log(`${adapter} runs on this machine with your rights each time grndwrk syncs. ${state === 'changed' ? 'It, or its settings in .grndwrk/store.json, changed since you allowed it: read the change (git diff) first.' : 'Read it first.'}`)
  // What it will reach with your credentials, so a changed project or map is seen before it is allowed.
  const settings = await adapterSettings(root, adapter)
  const names = Object.keys(settings).sort()
  if (names.length) console.log(`With these settings from .grndwrk/store.json:\n${names.map((k) => `  ${k}: ${settings[k].replace(/[\p{Cc}\p{Cf}]/gu, '')}`).join('\n')}`)
  // Only a person at a terminal allows code to run: never an agent or a script.
  if (!process.stdin.isTTY) {
    console.error('Run grndwrk store allow yourself, in a terminal.')
    return false
  }
  if ((await ask('Allow it? [y/N] ')).toLowerCase() !== 'y') {
    console.log('Not allowed.')
    return false
  }
  await allowAdapter(root, adapter)
  console.log('Allowed on this machine, as it is now. If it changes, grndwrk asks again.')
  return true
}

/**
 * `grndwrk store use`: the project's map is kept in this store from now on.
 * store.json is written once the address or file is valid; the token (or
 * allowing the adapter) follows, and can be done later.
 */
export async function useStore(root: string, target: string | StoreConfig, token?: string): Promise<StoreConfig | null> {
  const gwDir = join(root, '.grndwrk')
  const config: StoreConfig = typeof target !== 'string' ? target : /\.mjs$/.test(target) ? { adapter: target } : { url: target }
  const named = 'url' in config ? config.url : config.adapter
  await writeStoreConfig(gwDir, config)
  try {
    // Read back as start will read it: an address over http, or an adapter outside the project, is refused here.
    await readStoreConfig(gwDir)
    if ('adapter' in config) await adapterState(root, config.adapter)
  } catch (err) {
    await writeStoreConfig(gwDir, null)
    console.error(err instanceof Error ? err.message : String(err))
    return null
  }
  console.log(`This project's map is kept in ${named} from now on (.grndwrk/store.json).`)
  const ready = 'url' in config ? ((await tokenFor(config.url)) ? true : await login(config.url, token).catch((err) => (console.error(err instanceof Error ? err.message : String(err)), false))) : await allow(root, config.adapter)
  console.log(ready ? 'grndwrk start syncs .grndwrk with it while it runs; grndwrk store sync does it once now.' : 'Once that is done, grndwrk start syncs .grndwrk with it.')
  return config
}

/** One full pass, said in a line; for `grndwrk store sync` and init. */
export async function syncOnce(root: string, gwDir: string, options: { allowDeletes?: boolean } = {}) {
  // The same name grndwrk start gives, so switching between them never looks like another store.
  const project = await projectName(root, gwDir)
  let client: Awaited<ReturnType<typeof openStore>>
  try {
    client = await openStore(root, gwDir, project)
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    return void (process.exitCode = 1)
  }
  if (!client) return
  const { StoreSync, describe } = await import('./sync.js')
  const { NodeStore } = await import('../store/nodes.js')
  const { NodeSync } = await import('../server/events.js')
  const store = new NodeStore(gwDir)
  const ctx = { gwDir, store, nodes: new NodeSync(() => store.list()), project, uiUrl: '' }
  const config = await readStoreConfig(gwDir)
  const sync = new StoreSync(gwDir, client, ctx, { ...storeIdentity(config), allowManyDeletes: options.allowDeletes })
  const { adviceFor, offerFix } = await import('./firebase-setup.js')
  for (let attempt = 0; ; attempt++) {
    try {
      const c = await guarded(() => sync.fullPass())
      console.log(`Synced: ${describe(c) || 'nothing new'}.${c.conflicts ? ` Your side of each conflict is kept in ${sync.conflictsDir()}` : ''}`)
      break
    } catch (err) {
      // A Firebase store set up by grndwrk: what went wrong in plain words, and the fix offered (n_htewko).
      const advice = adviceFor(config, err)
      if (!advice) console.error(`Could not sync: ${err instanceof Error ? err.message : String(err)}`)
      else {
        console.error('Could not sync.')
        if (attempt < 2 && (await offerFix(advice, process.stdin.isTTY ? ask : undefined))) {
          console.log('  Trying again.')
          continue
        }
      }
      process.exitCode = 1
      return
    }
  }
  // The team map the store names, if any (n_f4z880): fetched into .grndwrk/shared/ here too, so an agent has it without the map running.
  const { SharedSync, storeOpener } = await import('./shared.js')
  const shared = new SharedSync(gwDir, client, storeOpener(gwDir), { log: (l) => console.log(l) })
  try {
    const c = await shared.round()
    if (shared.team) console.log(`Team map ${shared.team.name}: ${[c.fetched && `${c.fetched} fetched`, c.removed && `${c.removed} removed`].filter(Boolean).join(', ') || 'nothing new'}.`)
  } catch (err) {
    console.error(`Could not read the team map: ${err instanceof Error ? err.message : String(err)}`)
  }
}

/**
 * Runs a sync pass, turning an error a library throws outside any promise
 * (Google's login library does, on a broken login file) into this pass's
 * error instead of a crash with a stack trace.
 */
function guarded<T>(fn: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const onCrash = (err: unknown) => {
      process.removeListener('uncaughtException', onCrash)
      // The library throws the same error again on its next try: said once already, so only that one is quiet from now on.
      const said = err instanceof Error ? err.message : String(err)
      process.on('uncaughtException', (again) => {
        if ((again instanceof Error ? again.message : String(again)) === said) return void (process.exitCode = 1)
        console.error(again)
        process.exit(1)
      })
      reject(err)
    }
    process.on('uncaughtException', onCrash)
    fn().then(
      (v) => {
        process.removeListener('uncaughtException', onCrash)
        resolve(v)
      },
      (err) => {
        process.removeListener('uncaughtException', onCrash)
        reject(err)
      },
    )
  })
}
