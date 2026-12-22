/*
 * A course without a course.ts (French, Excel, Machine Learning) describes its phases in its
 * overview.md, in the table under "## … Phases at a Glance". Read here for the app (today.ts:
 * ledger, course length) and for the email job (scripts/sync-functions.ts), so both agree.
 */

export type OverviewPhase = { number: number; title: string; firstWeek: number; lastWeek: number; milestone: string }

const clean = (s: string) => s.replace(/\*\*/g, '').trim()

/** The course's title: the overview's first "# " heading. */
export const titleFromOverview = (overview: string) => overview.match(/^# (.+)$/m)?.[1]

export function phasesFromOverview(overview: string): OverviewPhase[] {
  const at = overview.search(/^## .*Phases at a Glance/m)
  if (at < 0) return []
  // The first table after the heading: consecutive lines starting with '|'.
  const lines = overview.slice(at).split('\n')
  const start = lines.findIndex((l) => l.startsWith('|'))
  const end = lines.findIndex((l, i) => i > start && !l.startsWith('|'))
  const rows = start < 0 ? [] : lines.slice(start, end < 0 ? undefined : end)
  if (rows.length < 3) return []
  const cells = (row: string) => row.split('|').slice(1, -1).map((c) => c.trim())
  const head = cells(rows[0]).map((h) => h.toLowerCase())
  const col = (name: string) => head.indexOf(name)
  const phases: OverviewPhase[] = []
  for (const row of rows.slice(2)) {
    const c = cells(row)
    // "1–8", "22-24", or a phase of one week: "10".
    const weeks = c[col('weeks')]?.match(/^(\d+)(?:\s*[–-]\s*(\d+))?$/)
    if (!weeks) continue
    const name = col('level') >= 0 ? c[col('level')] : (c[col('focus')] ?? '').split(':')[0]
    phases.push({
      number: Number(c[col('phase')]) || phases.length + 1,
      title: clean(name),
      firstWeek: Number(weeks[1]),
      lastWeek: Number(weeks[2] ?? weeks[1]),
      milestone: clean(c[col('milestone')] ?? ''),
    })
  }
  return phases
}

/** How many weeks the course runs: its last phase's last week, or the last written week if later. */
export function lengthFromOverview(overview: string, lastWrittenWeek: number): number {
  return Math.max(phasesFromOverview(overview).at(-1)?.lastWeek ?? 0, lastWrittenWeek)
}
