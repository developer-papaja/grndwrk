/**
 * Line by line difference between two texts, for Show the difference on a
 * rule file (n_d4yjtm): ' ' the same, '-' only in the first, '+' only in the
 * second. A longest common subsequence; the rule files are a few hundred
 * lines, and anything far larger is shown as all removed and all added.
 */
export interface DiffLine {
  op: ' ' | '-' | '+'
  text: string
}

const LIMIT = 4000

export function lineDiff(a: string, b: string): DiffLine[] {
  const x = a.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n')
  const y = b.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n')
  if (!a) x.length = 0
  if (!b) y.length = 0
  // The same start and end need no table.
  let start = 0
  while (start < x.length && start < y.length && x[start] === y[start]) start++
  let end = 0
  while (end < x.length - start && end < y.length - start && x[x.length - 1 - end] === y[y.length - 1 - end]) end++
  const xs = x.slice(start, x.length - end)
  const ys = y.slice(start, y.length - end)
  const head: DiffLine[] = x.slice(0, start).map((text) => ({ op: ' ', text }))
  const tail: DiffLine[] = x.slice(x.length - end).map((text) => ({ op: ' ', text }))
  if (xs.length > LIMIT || ys.length > LIMIT) return [...head, ...xs.map((text) => ({ op: '-' as const, text })), ...ys.map((text) => ({ op: '+' as const, text })), ...tail]
  const n = xs.length
  const m = ys.length
  const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) table[i][j] = xs[i] === ys[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
  const mid: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (xs[i] === ys[j]) {
      mid.push({ op: ' ', text: xs[i] })
      i++
      j++
    } else if (table[i + 1][j] >= table[i][j + 1]) mid.push({ op: '-', text: xs[i++] })
    else mid.push({ op: '+', text: ys[j++] })
  }
  while (i < n) mid.push({ op: '-', text: xs[i++] })
  while (j < m) mid.push({ op: '+', text: ys[j++] })
  return [...head, ...mid, ...tail]
}

/** The changed lines with a few lines around each, and where lines were left out between them. */
export function diffHunks(lines: DiffLine[], context = 3): (DiffLine | { op: 'gap'; count: number })[] {
  const keep = lines.map(() => false)
  lines.forEach((l, i) => {
    if (l.op === ' ') return
    for (let k = Math.max(0, i - context); k <= Math.min(lines.length - 1, i + context); k++) keep[k] = true
  })
  const out: (DiffLine | { op: 'gap'; count: number })[] = []
  let skipped = 0
  lines.forEach((l, i) => {
    if (keep[i]) {
      if (skipped) out.push({ op: 'gap', count: skipped })
      skipped = 0
      out.push(l)
    } else skipped++
  })
  if (skipped && out.length) out.push({ op: 'gap', count: skipped })
  return out
}
