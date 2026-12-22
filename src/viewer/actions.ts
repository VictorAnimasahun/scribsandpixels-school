import type { ResourceKind } from '../content/types.ts'
import { localDate } from '../domain/streak.ts'
import { LOG_MAX, update } from './store.ts'
import { blockKey } from './today.ts'
import type { IconName } from './ui.tsx'

export const resourceIcon = (kind: ResourceKind): IconName =>
  kind === 'video' || kind === 'audio' ? 'play' : kind === 'reading' || kind === 'book' ? 'book' : kind === 'dataset' ? 'table' : 'code'

export const timeZone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Lagos' } catch { return 'Africa/Lagos' }
}

export const todayDate = () => localDate(new Date(), timeZone())

/** Tick or untick a block. Ticking also records today as a study day (the streak is built from those). */
export function setBlockDone(slug: string, week: number, day: number, block: string, done: boolean) {
  const key = blockKey(slug, week, day, block)
  update((s) => {
    const checked = { ...s.checked }
    if (done) checked[key] = true
    else delete checked[key]
    return { ...s, checked, studied: done ? { ...s.studied, [todayDate()]: true } : s.studied }
  })
}

export type LogAnswers = { learned: string; confused: string; review: string }

/** The log needs what you learned and what you'll review tomorrow; "what confused you" may honestly be nothing. */
export const logComplete = (a: LogAnswers) => a.learned.trim() !== '' && a.review.trim() !== ''

/**
 * Save a day's log. A complete log also ticks the day's Log block (and counts today as a study day),
 * so "day done" still means every block ticked. Editing the confusion brings it back to Today,
 * even if an older version was marked clear.
 */
export function saveLog(slug: string, week: number, day: number, logBlock: string | null, answers: LogAnswers) {
  const key = `${slug}:${week}:${day}`
  const clean = { learned: answers.learned.trim().slice(0, LOG_MAX), confused: answers.confused.trim().slice(0, LOG_MAX), review: answers.review.trim().slice(0, LOG_MAX) }
  update((s) => {
    const old = s.logs[key]
    const resolvedAt = old && old.confused === clean.confused ? old.resolvedAt : null
    const logs = { ...s.logs, [key]: { ...clean, resolvedAt, updatedAt: Date.now() } }
    if (!logBlock || !logComplete(clean)) return { ...s, logs }
    return { ...s, logs, checked: { ...s.checked, [blockKey(slug, week, day, logBlock)]: true }, studied: { ...s.studied, [todayDate()]: true } }
  })
}

/** "It's clear now" (or undo): takes a confusion off Today, or puts it back. */
export function setConfusionClear(key: string, clear: boolean) {
  update((s) => {
    const note = s.logs[key]
    if (!note) return s
    return { ...s, logs: { ...s.logs, [key]: { ...note, resolvedAt: clear ? Date.now() : null, updatedAt: Date.now() } } }
  })
}
