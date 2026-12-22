import { useEffect, useId, useState } from 'react'
import type { CatalogCourse } from '../content/catalog.ts'
import { logComplete, saveLog, setConfusionClear, type LogAnswers } from './actions.ts'
import { href } from './router.ts'
import { LOG_MAX, useStore, type LogNote } from './store.ts'

/*
 * The daily log (three questions) and the list it feeds on Today. The learner's own words are
 * shown in handwriting (docs/design: the school's own text never is).
 */

const answersOf = (note: LogNote | undefined): LogAnswers => ({ learned: note?.learned ?? '', confused: note?.confused ?? '', review: note?.review ?? '' })
const same = (a: LogAnswers, b: LogAnswers) => a.learned.trim() === b.learned.trim() && a.confused.trim() === b.confused.trim() && a.review.trim() === b.review.trim()

const QUESTIONS: { field: keyof LogAnswers; label: string; note?: string }[] = [
  { field: 'learned', label: 'What did you learn today?', note: "In your own words. Today's question above is a good place to start." },
  { field: 'confused', label: 'What confused you?', note: "Leave it empty if nothing did. Whatever you write stays on your Today page until you say it's clear." },
  { field: 'review', label: 'What will you review tomorrow?' },
]

export function LogForm({ slug, week, day, blockKey: logBlock }: { slug: string; week: number; day: number; blockKey: string | null }) {
  const { logs } = useStore()
  const saved = logs[`${slug}:${week}:${day}`]
  const [draft, setDraft] = useState<LogAnswers>(() => answersOf(saved))
  const [tried, setTried] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const id = useId()

  // The log changed elsewhere (another tab, or another device through sync) while nothing was typed here.
  const savedAnswers = answersOf(saved)
  const savedSig = JSON.stringify(savedAnswers)
  const [lastSig, setLastSig] = useState(savedSig)
  if (savedSig !== lastSig) {
    setLastSig(savedSig)
    if (same(draft, answersOf(JSON.parse(lastSig)))) setDraft(savedAnswers)
  }

  useEffect(() => {
    if (!justSaved) return
    const t = setTimeout(() => setJustSaved(false), 2500)
    return () => clearTimeout(t)
  }, [justSaved])

  const unchanged = saved !== undefined && same(draft, savedAnswers)
  const complete = logComplete(draft)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!complete) return
    saveLog(slug, week, day, logBlock, draft)
    setTried(false)
    setJustSaved(true)
  }

  return (
    <form className="log-form" onSubmit={submit} noValidate>
      {QUESTIONS.map((q) => {
        const missing = tried && q.field !== 'confused' && draft[q.field].trim() === ''
        return (
          <div key={q.field} className="field log-field">
            <label htmlFor={`${id}-${q.field}`}>{q.label}</label>
            {q.note && <span className="field-note" id={`${id}-${q.field}-note`}>{q.note}</span>}
            <textarea
              id={`${id}-${q.field}`}
              className="hand-input"
              rows={q.field === 'learned' ? 3 : 2}
              maxLength={LOG_MAX}
              value={draft[q.field]}
              aria-invalid={missing || undefined}
              aria-describedby={q.note ? `${id}-${q.field}-note` : undefined}
              onChange={(e) => { setDraft({ ...draft, [q.field]: e.target.value }); setJustSaved(false) }}
            />
            {missing && <span className="field-error">Write a sentence here to finish the log.</span>}
          </div>
        )
      })}
      <div className="log-actions">
        <button type="submit" className="btn primary" disabled={unchanged && !tried}>{saved ? 'Update log' : 'Save log'}</button>
        <span className="small muted-2" role="status">{justSaved ? 'Saved.' : unchanged ? 'Saved on this device.' : ''}</span>
      </div>
    </form>
  )
}

/** Today's card: confusions from the logs that the learner hasn't marked clear yet, newest first. */
export function StillConfusing({ course }: { course: CatalogCourse }) {
  const { logs } = useStore()
  const [undo, setUndo] = useState<{ key: string; text: string } | null>(null)
  const open = Object.entries(logs)
    .filter(([key, n]) => key.startsWith(`${course.slug}:`) && n.confused.trim() !== '' && n.resolvedAt === null)
    .map(([key, n]) => { const [, w, d] = key.split(':').map(Number); return { key, week: w, day: d, text: n.confused } })
    .sort((a, b) => b.week - a.week || b.day - a.day)
  if (!open.length && !undo) return null

  const when = (week: number, day: number) => {
    const weekday = course.weeks.find((w) => w.number === week)?.days.find((d) => d.number === day)?.weekday
    return `Week ${week}, ${day === 7 ? 'Sunday review' : weekday ?? `Day ${day}`}`
  }

  return (
    <section className="confusions" aria-label="Still confusing you">
      <div className="split">
        <strong>Still confusing you</strong>
        <span className="small muted-2">from your logs</span>
      </div>
      {open.length === 0 && <p className="small muted-2">Nothing left on the list.</p>}
      <ul>
        {open.map((c) => (
          <li key={c.key}>
            <span className="hand">{c.text}</span>
            <span className="confusion-foot">
              <a className="small" href={href.day(course.slug, c.week, c.day)}>{when(c.week, c.day)}</a>
              <button type="button" className="chip small-chip" onClick={() => { setConfusionClear(c.key, true); setUndo({ key: c.key, text: c.text }) }}>It's clear now</button>
            </span>
          </li>
        ))}
      </ul>
      {undo && (
        <p className="small muted-2 undo-line" role="status">
          Marked clear. <button type="button" className="link" onClick={() => { setConfusionClear(undo.key, false); setUndo(null) }}>Undo</button>
        </p>
      )}
    </section>
  )
}
