import { watch } from 'chokidar'
import { basename, relative, sep } from 'node:path'
import { broadcast, type NodeSync } from './events.js'

/**
 * Watch `.grndwrk/` and push changes made by Claude Code or by hand. `onFile`
 * hears every file that changed (the store's sync sends it on).
 */
export function watchgrndwrk(gwDir: string, nodes: NodeSync, onFile?: (rel: string) => void) {
  let timer: NodeJS.Timeout | undefined
  let running = Promise.resolve()
  const scheduleSync = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      running = running.then(() => nodes.sync()).catch((err) => console.error('sync failed:', err))
    }, 40)
  }

  const watcher = watch(gwDir, {
    ignoreInitial: true,
    // Skip dotfiles, which includes our own temp files.
    ignored: (path) => path !== gwDir && basename(path).startsWith('.'),
    awaitWriteFinish: { stabilityThreshold: 60, pollInterval: 20 },
    // A link inside .grndwrk is never followed (src/store/fs.ts), so not watched through either.
    followSymlinks: false,
  })

  watcher.on('all', (event, path) => {
    if (event === 'addDir' || event === 'unlinkDir') return
    const rel = relative(gwDir, path).split(sep).join('/')
    // The store's sync state changes on every round; nothing in the map shows it.
    if (rel === 'store-sync.json' || rel === 'shared-sync.json') return
    onFile?.(rel)
    if (rel.startsWith('nodes/') && rel.endsWith('.md')) scheduleSync()
    // A thread entry in a file of its own: its card, or its screen, changed.
    else if (rel.startsWith('threads/n_')) scheduleSync()
    else if (rel.startsWith('threads/p_')) broadcast({ type: 'file:change', path: `screens/${rel.split('/')[1]}.md` })
    else if (rel.startsWith('threads/pe_')) broadcast({ type: 'file:change', path: `personas/${rel.split('/')[1]}.md` })
    else if (rel.startsWith('threads/sg_')) broadcast({ type: 'file:change', path: `segments/${rel.split('/')[1]}.md` })
    else if (rel.startsWith('threads/f_')) broadcast({ type: 'file:change', path: `features/${rel.split('/')[1]}.md` })
    else broadcast({ type: 'file:change', path: rel })
  })

  return watcher
}
