/**
 * Where on the screen a comment was made (n_ycyesy), so the web button and the
 * phones can show it there again, and say so when the screen changed since.
 * The web button, iOS and Android record the same fields:
 *
 * - `box`: the element's box `[x, y, w, h]`, page pixels on the web, window points or dp on a phone
 * - `view`: the page's or window's `[width, height]` then
 * - `area`: a framed area ("Your area") relative to the element's box, as fractions `[x, y, w, h]`
 * - `look`: the screen's look, up to 40 short hashes of its texts and ids (`lookHash`), never the words
 * - `dialog`: made inside an open modal dialog (web)
 * - `tag`: the element's tag name (web)
 */
export interface Place {
  box?: number[]
  view?: number[]
  area?: number[]
  look?: string
  dialog?: true
  tag?: string
}

/** One text or id as the look keeps it: lowercase, spaces joined, digits as `#` (as the phones' `Snapshots.look`). */
export const lookText = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim().replace(/[0-9]+/g, '#')

/* A look hash is the first 8 hex characters of SHA-256 of `lookText(s)` in UTF-8, the same on the web, iOS and
   Android (test/place.test.ts holds the vectors each platform checks against). The server only checks the form. */

const nums = (v: unknown, n: number, max: number): number[] | undefined => {
  if (!Array.isArray(v) || v.length !== n) return undefined
  const out = v.map((x) => (typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= max ? Math.round(x * 1000) / 1000 : NaN))
  return out.some(Number.isNaN) ? undefined : out
}

/** What a device sent as `place`, checked: numbers only, hex only, short. Anything else is dropped. */
export function parsePlace(raw: unknown): Place | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const box = nums(r.box, 4, 1_000_000)?.map(Math.round)
  const view = nums(r.view, 2, 100_000)?.map(Math.round)
  const area = nums(r.area, 4, 100)
  const hashes = (Array.isArray(r.look) ? r.look : typeof r.look === 'string' ? r.look.split(' ') : []).filter((h): h is string => typeof h === 'string' && /^[0-9a-f]{8}$/.test(h))
  const look = [...new Set(hashes)].slice(0, 40).join(' ')
  const tag = typeof r.tag === 'string' && /^[a-z][a-z0-9-]{0,30}$/.test(r.tag) ? r.tag : undefined
  const place: Place = {
    ...(box && box[2] >= 0 && box[3] >= 0 ? { box } : {}),
    ...(view && view[0] > 0 && view[1] > 0 ? { view } : {}),
    ...(area ? { area } : {}),
    ...(look ? { look } : {}),
    ...(r.dialog === true ? { dialog: true as const } : {}),
    ...(tag ? { tag } : {}),
  }
  return Object.keys(place).length ? place : undefined
}

/** A place read back from a card's header, written by `parsePlace` or by hand: checked again. */
export const placeOf = (extra: Record<string, unknown> | undefined): Place | undefined => parsePlace(extra?.place)
