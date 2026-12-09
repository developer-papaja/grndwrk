import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NodeStore } from '../src/store/nodes.js'
import { fixRound, testedInMap, testedOnWeb, webTests } from '../src/server/feedback.js'
import { appendEntry } from '../src/shared/thread.js'
import { progressOfNode } from '../src/shared/progress.js'

let gw: string
let store: NodeStore
beforeEach(async () => {
  gw = await mkdtemp(join(tmpdir(), 'gw-test-work-'))
  store = new NodeStore(gw)
})
afterEach(async () => rm(gw, { recursive: true, force: true }))

describe('testing work on any thought', () => {
  it('is ready to test once built, done when it works, back with the note when it does not', async () => {
    const change = await store.create({ title: 'Zoom in steps of 10 %', type: 'idea' })
    const id = change.upserted[0].id
    expect(progressOfNode((await store.get(id))!)).toBe('open')
    await expect(testedInMap(store, id, { works: true })).rejects.toThrow(/built/)

    await store.update(id, { built: '2026-11-09' })
    expect(progressOfNode((await store.get(id))!)).toBe('ready')
    expect(await testedInMap(store, id, { works: false, note: 'Step 2: Fit lands on 101 %' })).toBe('incoming')
    const back = (await store.get(id))!
    expect(back.extra.built).toBeUndefined()
    expect(progressOfNode(back)).toBe('open')
    expect(back.body).toContain('Tested on the Mac: does not work yet.')
    expect(back.body).toContain('What is still wrong:\n\n> Step 2: Fit lands on 101 %')

    // A picture in the note goes below the quote, on a line of its own.
    await store.update(id, { built: '2026-11-09' })
    await testedInMap(store, id, { works: false, note: 'Still off\n![](../files/' + id + '/1794232221404.png)' })
    const pic = (await store.get(id))!.body
    expect(pic).toContain('> Still off\n\n![](../files/' + id + '/1794232221404.png)')
    expect(pic).not.toContain('> ![')

    await store.update(id, { built: '2026-11-10' })
    expect(await testedInMap(store, id, { works: true })).toBe('fixed')
    const done = (await store.get(id))!
    expect(done.status).toBe('settled')
    expect(progressOfNode(done)).toBe('done')
    await expect(testedInMap(store, id, { works: true })).rejects.toThrow(/built/)
  })
})

describe('a thought built in steps (n_f4z880)', () => {
  const thought = (body: string) => ({ id: 'n_steps1', type: 'idea', title: 't', topic: '', page: '', altitude: 3, links: [], status: 'open', created: '2026-11-30', body, extra: { built: '2026-11-30' } }) as never
  const steps = '**Claude** · 2026-11-30\nBuilt step 1.\n\nTo test:\n1. Open it.\n'
  it('is ready to test until the person tested that round, then in progress until the next steps', () => {
    expect(progressOfNode(thought(`## Thread\n\n${steps}`))).toBe('ready')
    const tested = `## Thread\n\n${steps}\n**You** · 2026-11-30\nTested on the Mac: it works. Step 1 only.\n`
    expect(progressOfNode(thought(tested))).toBe('in-progress')
    expect(progressOfNode(thought(`${tested}\n**Claude asks** · 2026-11-30\nA report.\n`))).toBe('in-progress')
    expect(progressOfNode(thought(`${tested}\n**Claude** · 2026-12-01\nBuilt step 2.\n\nTo test:\n1. Open it again.\n`))).toBe('ready')
  })
})

describe('a built thought tested in the product (n_exhy0w)', () => {
  const screen = { id: 'p_visits', title: 'Visits', parent: '', purpose: '', audience: [], tasks: [], leads_to: [], code: ['/visits', 'app/Visits.tsx'], stories: [], features: [], status: 'built', source: '', created: '', body: '' } as never
  it('is offered to the site with its steps and places, starts on the first page, and settles only its own round', async () => {
    const id = (await store.create({ title: 'Book from the list', type: 'idea' })).upserted[0].id
    const steps = 'Built.\n\nTo test:\n1. Press Book. [at: /visits/new · "Book"]\n2. Run the check. [at: terminal]'
    await store.update(id, { built: '2026-12-08', body: appendEntry('', 'claude', steps, '2026-12-08') })
    // Another allowed site, not the product, gets none of the project's built thoughts.
    expect(await webTests(store, 'http://other.localhost:3000', [screen])).toEqual([])
    const [t] = (await webTests(store, 'http://shop.localhost:7778', [screen], true)) as Record<string, unknown>[]
    expect(t).toMatchObject({ id, kind: 'thought', path: '/visits/new', steps: ['Press Book.', 'Run the check.'] })
    expect(t.places).toEqual([{ kind: 'web', path: '/visits/new', text: 'Book' }, { kind: 'terminal' }])
    // Another round's result settles nothing.
    expect(await testedOnWeb(store, 'http://shop.localhost:7778', { id, works: true, round: '0000000000000000' }, [screen], true)).toBeNull()
    await expect(testedOnWeb(store, 'http://shop.localhost:7778', { id, works: true }, [screen], true)).rejects.toThrow(/round/)
    expect(await testedOnWeb(store, 'http://other.localhost:3000', { id, works: true, round: fixRound((await store.get(id))!.body) }, [screen])).toBeNull()
    const n = (await store.get(id))!
    expect(await testedOnWeb(store, 'http://shop.localhost:7778', { id, works: true, round: fixRound(n.body) }, [screen], true)).toBe('fixed')
    const done = (await store.get(id))!
    expect(done.status).toBe('settled')
    expect(done.body).toContain('Tested in the browser: it works. Marked done.')
  })
  it('starts on its screen\'s route when no step names a page, and where the person is with neither', async () => {
    const a = (await store.create({ title: 'On a screen', type: 'idea' })).upserted[0].id
    await store.update(a, { built: '2026-12-08', screen: 'p_visits', body: appendEntry('', 'claude', 'Built.\n\nTo test:\n1. Look at it.', '2026-12-08') } as never)
    const b = (await store.create({ title: 'Nowhere', type: 'idea' })).upserted[0].id
    await store.update(b, { built: '2026-12-08', body: appendEntry('', 'claude', 'Built.\n\nTo test:\n1. Run it.', '2026-12-08') })
    const list = (await webTests(store, 'http://shop.localhost:7778', [screen], true)) as Record<string, unknown>[]
    expect(list.map((t) => [t.id, t.path]).sort()).toEqual([[a, '/visits'], [b, '']].sort())
  })
})
