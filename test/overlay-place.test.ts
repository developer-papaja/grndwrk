import { createHash } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'

// The web button's rules for where a comment was made (n_ycyesy), from overlay/feedback.js:
// the same vectors and rules as src/shared/place.ts and the phones' Place.classify.
interface Found { box?: number[]; label?: string; role?: string; strong?: boolean }
interface Comment { label?: string; role?: string; state?: string; place?: Record<string, unknown> }
interface PlaceLogic {
  lookText(s: string): string
  lookHash(s: string): Promise<string>
  lookHashes(t: string[], max?: number): Promise<string[]>
  sha256Plain(b: Uint8Array): string
  jaccard(a: unknown, b: unknown): number
  kept(a: unknown, b: unknown): number
  classify(found: Found | null, c: Comment, now?: Record<string, unknown>): { kind: string; lines: string[] }
  pickByWords(cands: Found[], c: Comment, lookAlike: boolean): number
}
let P: PlaceLogic
beforeAll(async () => {
  await import('../overlay/feedback.js')
  P = (globalThis as unknown as { __grndwrkPlace: PlaceLogic }).__grndwrkPlace
})

describe('the web button keeps where a comment was made (n_ycyesy)', () => {
  it('hashes the look as every platform does, with and without crypto.subtle', async () => {
    expect(P.lookText('  Book   a VISIT 12 ')).toBe('book a visit #')
    expect(await P.lookHash('Patients')).toBe('9f9c7cfd')
    expect(await P.lookHash('Luna, 3 years')).toBe('2504cdd7')
    expect(await P.lookHash('luna, 7 years')).toBe('2504cdd7')
    expect(await P.lookHash('Book a visit')).toBe('e3fb75ae')
    expect(await P.lookHash('ÅSA  Öberg')).toBe('6892935c')
    // The plain JavaScript SHA-256, for a page that is no secure context, against Node's.
    for (const s of ['', 'a', 'x'.repeat(55), 'y'.repeat(56), 'z'.repeat(64), 'Åsa Öberg · Vaccination'.repeat(9)]) {
      expect(P.sha256Plain(new TextEncoder().encode(s))).toBe(createHash('sha256').update(s, 'utf8').digest('hex'))
    }
  })

  it('keeps at most 40 distinct hashes, in order, and leaves empty texts out', async () => {
    const texts = ['Patients', 'patients', '  ', ...Array.from({ length: 60 }, (_, i) => `Row ${String.fromCharCode(97 + (i % 26))}${i >= 26 ? 'x' : ''}${i >= 52 ? 'y' : ''}`)]
    const hashes = await P.lookHashes(texts)
    expect(hashes).toHaveLength(40)
    expect(hashes[0]).toBe('9f9c7cfd')
    expect(new Set(hashes).size).toBe(40)
  })

  it('says whether the place still looks as it did: the first rule that holds wins', () => {
    const place = { box: [100, 200, 80, 30], view: [1280, 800], look: 'aaaaaaaa bbbbbbbb cccccccc dddddddd' }
    const c = { label: 'Book', role: 'button', state: 'incoming', place }
    const now = { view: [1280, 800], lookView: ['aaaaaaaa', 'bbbbbbbb', 'cccccccc'], lookPage: [] }
    // Found by id, same words, same place: it matches.
    expect(P.classify({ box: [102, 205, 82, 30], label: 'Book', role: 'button', strong: true }, c, now)).toEqual({ kind: 'matches', lines: [] })
    // Found by id, other words: changed, and for a fix ready to test, maybe the fix.
    expect(P.classify({ box: [100, 200, 80, 30], label: 'Book a visit', role: 'button', strong: true }, c, now).lines).toEqual(['Changed since the comment. It said “Book”, now “Book a visit”.'])
    expect(P.classify({ box: [100, 200, 80, 30], label: 'Book a visit', role: 'button', strong: true }, { ...c, state: 'ready' }, now).lines).toEqual([
      'Changed since the comment. It said “Book”, now “Book a visit”.',
      'That may be the fix.',
    ])
    // Words that differ only in case, spaces or numbers are the same words.
    expect(P.classify({ box: [100, 200, 80, 30], label: 'BOOK ', role: 'button', strong: true }, c, now).kind).toBe('matches')
    // Found by words alone: never "changed".
    expect(P.classify({ box: [100, 200, 80, 30], label: 'Other', role: 'link', strong: false }, c, now).kind).toBe('matches')
    // Resized by more than a quarter, or moved with the same width of window: moved.
    expect(P.classify({ box: [100, 200, 120, 30], label: 'Book', role: 'button', strong: true }, c, now)).toEqual({ kind: 'moved', lines: ['Moved or resized since the comment.'] })
    expect(P.classify({ box: [100, 260, 80, 30], label: 'Book', role: 'button', strong: true }, c, now).kind).toBe('moved')
    // A window of another width moves things around: not counted as moved.
    expect(P.classify({ box: [100, 260, 80, 30], label: 'Book', role: 'button', strong: true }, c, { ...now, view: [800, 800] }).kind).toBe('matches')
    // Not found, the page still alike: not in view; in a dialog that is closed now, it says so.
    expect(P.classify(null, c, now)).toEqual({ kind: 'notInView', lines: ['Not on this page now. It may be further down, in a dialog or a tab, or gone.'] })
    expect(P.classify(null, { ...c, place: { ...place, dialog: true } }, now).lines).toEqual(['It was in a dialog. Open it to see it.'])
    expect(P.classify(null, { ...c, place: { ...place, dialog: true } }, { ...now, dialogOpen: true }).kind).toBe('notInView')
    // Less than half of the look left: the screen changed.
    expect(P.classify(null, c, { ...now, lookView: ['eeeeeeee', 'aaaaaaaa'] }).kind).toBe('screenChanged')
    // Still on the page, only scrolled away: alike.
    expect(P.classify(null, c, { ...now, lookView: ['eeeeeeee'], lookPage: ['aaaaaaaa', 'bbbbbbbb', 'cccccccc', 'ffffffff'] }).kind).toBe('notInView')
  })

  it('never says moved or the screen changed for an old comment without a place', () => {
    const old = { label: 'Book', role: 'button', state: 'proposed' }
    expect(P.classify({ box: [900, 900, 10, 10], label: 'Book', role: 'button', strong: true }, old, { view: [1280, 800] }).kind).toBe('matches')
    expect(P.classify(null, old, { lookView: ['eeeeeeee'] }).kind).toBe('notInView')
  })

  it('draws an area from its element and checks that element only', () => {
    const c = { label: 'Bella · Vaccination', role: 'area', state: 'incoming', place: { box: [0, 0, 400, 100], view: [1280, 800], area: [0.1, 0.2, 0.5, 0.5] } }
    // The element under the area has other words than the area's texts: not "changed".
    expect(P.classify({ box: [0, 0, 400, 100], label: 'Mon 9:00 Bella Vaccination', role: 'row', strong: true }, c, { view: [1280, 800] }).kind).toBe('matches')
  })

  it('finds by words only one element, or the one near where it was when the page is alike; never a guess', () => {
    const c = { label: 'Book', role: 'button', place: { box: [100, 200, 80, 30] } }
    const one = [{ box: [0, 0, 80, 30], label: 'Book', role: 'button' }, { box: [0, 50, 80, 30], label: 'Cancel', role: 'button' }]
    expect(P.pickByWords(one, c, false)).toBe(0)
    const rows = [{ box: [100, 100, 80, 30], label: 'Book', role: 'button' }, { box: [104, 210, 80, 30], label: 'book', role: 'button' }, { box: [100, 300, 80, 30], label: 'Book', role: 'button' }]
    expect(P.pickByWords(rows, c, true)).toBe(1)
    expect(P.pickByWords(rows, c, false)).toBe(-1)
    expect(P.pickByWords(rows, { label: 'Book', role: 'button' }, true)).toBe(-1)
    expect(P.pickByWords(rows.map((r) => ({ ...r, box: [r.box[0], r.box[1] + 60, 80, 30] })), c, true)).toBe(-1)
    // Another kind of element with the same words is not it.
    expect(P.pickByWords([{ box: [0, 0, 1, 1], label: 'Book', role: 'link' }], c, true)).toBe(-1)
    expect(P.pickByWords(one, { role: 'button' }, true)).toBe(-1)
  })

  it('measures how much two looks share', () => {
    expect(P.jaccard('aaaaaaaa bbbbbbbb', ['aaaaaaaa', 'bbbbbbbb'])).toBe(1)
    expect(P.jaccard(['aaaaaaaa', 'bbbbbbbb'], ['aaaaaaaa', 'cccccccc'])).toBeCloseTo(1 / 3)
    expect(P.kept('aaaaaaaa bbbbbbbb', ['aaaaaaaa', 'cccccccc', 'dddddddd'])).toBe(0.5)
  })
})
