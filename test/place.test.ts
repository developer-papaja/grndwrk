import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NodeStore } from '../src/store/nodes.js'
import { appComments, commentPicture, createFeedback, feedbackStatus, inApp, onSite, parseFeedback, placedComment, webComments } from '../src/server/feedback.js'
import { commentRequest } from '../src/server/comments.js'
import { lookText, parsePlace } from '../src/shared/place.js'

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const hash = (s: string) => createHash('sha256').update(lookText(s), 'utf8').digest('hex').slice(0, 8)

let gw: string
let store: NodeStore
beforeEach(async () => {
  gw = await mkdtemp(join(tmpdir(), 'gw-place-'))
  store = new NodeStore(gw)
})
afterEach(async () => rm(gw, { recursive: true, force: true }))

describe('where a comment was made (n_ycyesy)', () => {
  it('hashes the look the same way on every platform', () => {
    // The vectors the web button, iOS and Android check against.
    expect(lookText('  Book   a VISIT 12 ')).toBe('book a visit #')
    expect(hash('Book a visit')).toBe(hash('book  a visit'))
    expect(hash('Patients')).toBe('9f9c7cfd')
    expect(hash('Luna, 3 years')).toBe(hash('luna, 7 years'))
    expect(hash('Luna, 3 years')).toBe('2504cdd7')
    expect(hash('Book a visit')).toBe('e3fb75ae')
    expect(hash('ÅSA  Öberg')).toBe('6892935c')
  })

  it('keeps only numbers, hex and short names from what a device sent', () => {
    expect(parsePlace({ box: [10.4, 20, 100, 40], view: [1280, 800], area: [0.1, 0, 0.5, 1], look: ['0123abcd', 'nope', '0123abcd'], dialog: true, tag: 'button' })).toEqual({
      box: [10, 20, 100, 40], view: [1280, 800], area: [0.1, 0, 0.5, 1], look: '0123abcd', dialog: true, tag: 'button',
    })
    expect(parsePlace({ box: [1, 2, 3], view: ['a', 2], tag: '<script>', look: 'x'.repeat(9) })).toBeUndefined()
    expect(parsePlace({ box: [0, 0, 1e9, 1] })).toBeUndefined()
    expect(parsePlace({ look: Array.from({ length: 60 }, (_, i) => i.toString(16).padStart(8, '0')) })?.look?.split(' ')).toHaveLength(40)
  })

  it('records the place and lists a site its own open comments, with the picture', async () => {
    const made = await createFeedback(gw, store, parseFeedback({
      text: 'The button is hard to find', platform: 'Web', screen: '/patients', url: 'http://shop.localhost:7778/patients',
      element: { label: 'Book', role: 'button', selector: 'main > button.book' }, image: PNG,
      place: { box: [10, 20, 100, 40], view: [1280, 800], look: [hash('Patients'), hash('Book')], tag: 'button' },
    }))
    expect(made.extra.place).toEqual({ box: [10, 20, 100, 40], view: [1280, 800], look: `${hash('Patients')} ${hash('Book')}`, tag: 'button' })
    // On the card's header as one line.
    const other = await createFeedback(gw, store, parseFeedback({ text: 'Elsewhere', url: 'http://other.localhost:3000/x' }))
    const phone = await createFeedback(gw, store, parseFeedback({ text: 'On the phone', platform: 'iOS', screen: 'Patients', element: { label: 'Luna', role: 'Button' } }))

    const list = await webComments(store, 'http://shop.localhost:7778')
    expect(list.map((c) => c.id)).toEqual([made.id])
    expect(list[0]).toMatchObject({ path: '/patients', selector: 'main > button.book', label: 'Book', role: 'button', state: 'incoming', picture: true, text: 'The button is hard to find' })
    expect(list[0].place?.box).toEqual([10, 20, 100, 40])

    expect(await commentPicture(gw, await placedComment(store, made.id, onSite('http://shop.localhost:7778')))).toMatch(/^data:image\/png;base64,/)
    // Another site's comment, or a phone's, is never handed to this site.
    expect(await placedComment(store, other.id, onSite('http://shop.localhost:7778'))).toBeUndefined()
    expect(await placedComment(store, phone.id, onSite('http://shop.localhost:7778'))).toBeUndefined()
  })

  it('lists a phone near the Mac the comments made in an app, and fixed ones for 30 days', async () => {
    const phone = await createFeedback(gw, store, parseFeedback({ text: 'Luna is cut off', platform: 'Android', screen: 'PatientsActivity', element: { label: 'Luna', role: 'Button', id: 'patient-row' } }))
    await createFeedback(gw, store, parseFeedback({ text: 'Web one', url: 'http://shop.localhost:7778/x' }))
    const old = await createFeedback(gw, store, parseFeedback({ text: 'Fixed long ago', platform: 'iOS', screen: 'Patients' }))
    await store.update(old.id, { fixed: '2020-01-01' })
    const recent = await createFeedback(gw, store, parseFeedback({ text: 'Fixed today', platform: 'iOS', screen: 'Patients' }))
    await store.update(recent.id, { fixed: new Date().toISOString().slice(0, 10) })

    const list = await appComments(store, [{ id: 'p_pat001', title: 'Patients', seen_as: ['Pets'] } as never])
    expect(list.map((c) => c.id).sort()).toEqual([phone.id, recent.id].sort())
    const p = list.find((c) => c.id === phone.id)!
    expect(p).toMatchObject({ platform: 'android', elementId: 'patient-row', label: 'Luna', screen: ['PatientsActivity'] })
    expect(list.find((c) => c.id === recent.id)).toMatchObject({ state: 'fixed' })
    expect(await placedComment(store, old.id, inApp)).toBeUndefined()
  })

  it('answers places and pictures only near the Mac, never through the relay or a store', async () => {
    await createFeedback(gw, store, parseFeedback({ text: 'Luna is cut off', platform: 'iOS', screen: 'Patients' }))
    const ctx = { gwDir: gw, store, nodes: { sync: async () => {} } } as never
    const near = await commentRequest('/api/feedback/places', {}, ctx)
    expect((near.body.comments as unknown[]).length).toBe(1)
    for (const via of ['relay', 'store']) {
      expect((await commentRequest('/api/feedback/places', {}, { ...(ctx as object), via } as never)).status).toBe(404)
      expect((await commentRequest('/api/feedback/picture', { id: 'n_abcdef' }, { ...(ctx as object), via } as never)).status).toBe(404)
    }
  })

  it('tells a browser through the relay where its own comment is, in every state', async () => {
    const made = await createFeedback(gw, store, parseFeedback({
      text: 'Hard to find', key: 'k'.repeat(24), screen: '/patients', url: 'https://staging.example/patients', element: { label: 'Book', selector: '#book' }, place: { box: [1, 2, 3, 4] },
    }))
    const [s] = await feedbackStatus(store, { comments: [{ id: made.id, key: 'k'.repeat(24) }] })
    expect(s.state).toBe('incoming')
    expect(s.web).toMatchObject({ path: '/patients', selector: '#book', label: 'Book', place: { box: [1, 2, 3, 4] } })
  })
})
