import { join, relative } from 'node:path'
import { entryKind, handsOverTest, ruleOf } from './shared/entries.js'
import { testEntryIndex, testSteps } from './shared/feedback.js'
import { appendEntry, splitBody, splitQuestions } from './shared/thread.js'
import { readdir, readFile } from './store/fs.js'
import { readMatter } from './store/matter.js'
import { entryFileTime } from './store/threads.js'

/**
 * `grndwrk check`: reads every file in `.grndwrk/` the way the map does and
 * says what does not read, what only reads because the map is lenient, and
 * two slips that hide questions without any error. Read only. Agents run it
 * after writing map files, so a broken header is fixed while it is fresh,
 * instead of showing up later as a card with only its id.
 */
export interface Finding {
  file: string
  kind: 'error' | 'fix' | 'question' | 'disguised'
  message: string
}

const MATTER_DIRS = ['nodes', 'stories', 'screens', 'personas', 'segments', 'features', 'releases']
const ENTRY_FILE = /^\d{9,13}-[a-z0-9]{2}\.md$/

export async function checkMap(gwDir: string): Promise<Finding[]> {
  const findings: Finding[] = []
  const rel = (path: string) => relative(gwDir, path).split('\\').join('/')
  const list = async (dir: string) => (await readdir(dir).catch(() => [] as string[])).sort()

  const read = async (path: string) => {
    let raw: string
    try {
      raw = await readFile(path, 'utf8')
    } catch (err) {
      findings.push({ file: rel(path), kind: 'error', message: (err as Error).message })
      return undefined
    }
    try {
      const m = readMatter(raw)
      for (const fix of m.repaired ?? []) findings.push({ file: rel(path), kind: 'fix', message: `Reads only leniently. ${fix}.` })
      return m
    } catch (err) {
      findings.push({ file: rel(path), kind: 'error', message: `The header does not read. ${(err as Error).message}` })
      return undefined
    }
  }

  await read(join(gwDir, 'project.md')).catch(() => undefined)
  for (const dir of MATTER_DIRS) {
    for (const file of await list(join(gwDir, dir))) {
      if (!file.endsWith('.md')) continue
      const m = await read(join(gwDir, dir, file))
      if (dir === 'nodes' && m) {
        // A question written as a checkbox in the notes never shows as a question.
        const boxes = m.content.split('\n').filter((l) => /^\s*[-*] \[[ xX]\] .*\?\s*$/.test(l))
        if (boxes.length) findings.push({ file: rel(join(gwDir, dir, file)), kind: 'question', message: `${boxes.length} question${boxes.length > 1 ? 's' : ''} written as checkboxes in the notes, which the map does not show as questions. Write each as a claude-asks entry in threads/${file.slice(0, -3)}/.` })
      }
    }
  }

  for (const owner of await list(join(gwDir, 'threads'))) {
    let open = 0
    const files = await list(join(gwDir, 'threads', owner))
    // A name the map does not take is an entry nobody sees: say so, with the name it should have (n_3a54rv).
    for (const file of files) {
      if (file.startsWith('.') || ENTRY_FILE.test(file)) continue
      const at = rel(join(gwDir, 'threads', owner, file))
      const noDash = /^(\d{13})([a-z0-9]{2})\.md$/.exec(file)
      if (noDash) findings.push({ file: at, kind: 'fix', message: `Named without the dash before the last two characters. The map reads it, but rename it to ${noDash[1]}-${noDash[2]}.md.` })
      else findings.push({ file: at, kind: 'error', message: `Not named like a thread entry, so the map leaves it out. Name it <Unix time in milliseconds>-<two lowercase letters or digits>.md, such as ${Date.now()}-a7.md, with the time it was written.` })
    }
    const entries = files.filter((f) => entryFileTime(f) !== null).sort((a, b) => (entryFileTime(a) ?? 0) - (entryFileTime(b) ?? 0) || (a < b ? -1 : 1))
    // The thread as the map reads it, to know which questions are still open.
    let body = ''
    const asks: { at: string; text: string; n: number }[] = []
    for (const file of entries) {
      const m = await read(join(gwDir, 'threads', owner, file))
      const who = String(m?.data.who ?? '').trim().toLowerCase()
      const at = rel(join(gwDir, 'threads', owner, file))
      if (who !== 'you' && who !== 'claude' && who !== 'claude-asks') continue
      const text = m?.content ?? ''
      if (text.trim()) {
        body = appendEntry(body, who, text, String(m?.data.date ?? ''))
        if (who === 'claude-asks') asks.push({ at, text, n: splitBody(body).entries.length - 1 })
      }
      // What each kind does comes from one table, the one the rules give agents (src/shared/entries.ts).
      const kind = entryKind(who, text)
      if (kind === 'asks') open++
      else if (kind === 'answer' || kind === 'remark') open = 0
      else if (ruleOf(kind).closes === 'all' && open) {
        findings.push({ file: at, kind: 'question', message: `A plain claude entry right after ${open} open question${open > 1 ? 's' : ''} closes ${open > 1 ? 'them' : 'it'}. If ${open > 1 ? 'they are' : 'it is'} still open, make this entry claude-asks or put it in the question.` })
        open = 0
      }
    }
    // A disguise matters while the person still has to read it: history that was answered stays as it is.
    const read2 = splitBody(body).entries
    // A hand-over written as a question, while it is the round to test now.
    const round = testEntryIndex(read2)
    for (const a of asks) if (read2[a.n]?.open || a.n === round) findings.push(...disguised(a.at, a.text))
  }
  return findings
}

/** An id with nothing else: `n_k2m4ab`, `(p_k2m4)`, `` `s_q6fool` ``. */
const ID_ONLY = /^[\s(`*_"']*(?:n|p|pe|s|f|r|sg|v)_[a-z0-9]{4,12}[\s)`*_"'.]*$/i

/**
 * One kind of entry dressed as another (n_d4yjtm): a question that holds
 * steps to test (work handed over, which only shows as Ready to test as a
 * plain claude entry), a question that asks nothing, an option that names
 * something only by its id, which the person cannot read.
 */
export function disguised(file: string, text: string): Finding[] {
  const out: Finding[] = []
  if (handsOverTest(text) || testSteps(text).steps.length) out.push({ file, kind: 'disguised', message: 'A question that holds steps to test. Work handed over is a claude entry (who: claude) with the To test: list, so it shows under Ready to test and closes nothing. If two rules seemed to ask for this, write a claude entry starting "Rules do not fit:" instead, naming them.' })
  // A disguised hand-over is no question at all: said once, above.
  const handOver = out.length > 0
  splitQuestions(handOver ? testSteps(text).fix : text).forEach((q, i, all) => {
    const which = all.length > 1 ? `Question ${i + 1}` : 'The question'
    if (!handOver && q.question.trim() && !q.question.includes('?')) out.push({ file, kind: 'disguised', message: `${which} asks nothing: it has no "?". Write it as a question the person can answer, or as a claude entry if it only tells them something.` })
    const bare = q.options.filter((o) => ID_ONLY.test(o))
    if (bare.length) out.push({ file, kind: 'disguised', message: `${which} has ${bare.length === 1 ? 'an option' : `${bare.length} options`} naming something only by its id (${bare.map((o) => o.trim()).join(', ')}). Name it in words; the id may follow.` })
  })
  return out
}

export function formatFindings(findings: Finding[]): string {
  if (!findings.length) return 'Every file in the map reads.'
  const label = { error: 'Does not read', fix: 'Fix', question: 'Hidden question', disguised: 'Disguised entry' }
  // Messages quote the files, which can come from anyone through git: no control characters reach the terminal.
  // Newlines too: a file name holding one could print a line of its own that reads as grndwrk's (an Update line agents act on).
  const plain = (t: string) => t.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, ' ')
  // A path with anything unusual is printed quoted and escaped, so it is plainly a name, never words of grndwrk's.
  const path = (p: string) => (/^[A-Za-z0-9._@+/-]+$/.test(p) ? p : JSON.stringify(p))
  return findings.map((f) => `${label[f.kind]}: ${path(f.file)}\n  ${plain(f.message)}`).join('\n')
}
