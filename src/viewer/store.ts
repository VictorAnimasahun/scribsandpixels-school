import { useSyncExternalStore } from 'react'

/*
 * Progress lives here, in this browser's localStorage. Without an account nothing leaves the
 * device; once the learner signs in, sync.ts mirrors it to their account (see syncModel.ts).
 */

export type GateRecord = {
  /** When the gate popped up; from then on the app is locked until it's passed. */
  triggeredAt: number
  attempts: { finishedAt: number; passed: boolean; score: number }[]
  /** Question ids shown so far, oldest first (so retries get new questions). */
  seen: string[]
}

/** A day's log, in the learner's own words. */
export type LogNote = {
  learned: string
  confused: string
  review: string
  /** When the learner said the confusion is clear now (ms); null while it still confuses them. */
  resolvedAt: number | null
  updatedAt: number
}

/** The most a log answer keeps: a few paragraphs, not a novel (and a hand edit can't fill storage). */
export const LOG_MAX = 2000

export type State = {
  learnerId: string
  checked: Record<string, true>
  /** Best score (0–1) per quiz key. */
  bestScores: Record<string, number>
  gates: Record<string, GateRecord>
  /** Course slug → enrolment date (calendar pacing starts the following Monday). */
  startedOn: Record<string, string>
  /** "slug:week" → week-quiz attempts (same record shape as a gate). */
  weekQuizzes: Record<string, GateRecord>
  /** Local dates ('YYYY-MM-DD') on which at least one block was ticked: the streak is built from these. */
  studied: Record<string, true>
  /** The course Today shows; the last one opened. */
  activeCourse: string | null
  /** 'slug:week:day' → that day's log (day 7 = the Sunday review). */
  logs: Record<string, LogNote>
}

const KEY = 'snp-test-state-v1'

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

const isGate = (g: unknown): g is GateRecord =>
  isObject(g) && typeof g.triggeredAt === 'number' && Array.isArray(g.seen) &&
  Array.isArray(g.attempts) && g.attempts.every((a) => isObject(a) && typeof a.finishedAt === 'number' && typeof a.passed === 'boolean' && typeof a.score === 'number')

export const LOG_KEY = /^[a-z0-9-]+:([1-9][0-9]?):[1-7]$/

const isLog = (n: unknown): n is LogNote =>
  isObject(n) && typeof n.learned === 'string' && typeof n.confused === 'string' && typeof n.review === 'string' &&
  (n.resolvedAt === null || typeof n.resolvedAt === 'number') && typeof n.updatedAt === 'number'

const cleanLog = (n: LogNote): LogNote => ({
  learned: n.learned.slice(0, LOG_MAX), confused: n.confused.slice(0, LOG_MAX), review: n.review.slice(0, LOG_MAX),
  resolvedAt: n.resolvedAt, updatedAt: n.updatedAt,
})

/** Saved state is untrusted (an old version, a half-written save, or a hand edit): keep only the
 *  parts with the right shape, so bad data can never crash or lock the app. */
export function sanitise(raw: unknown): State {
  const v = isObject(raw) ? raw : {}
  const pick = <T,>(o: unknown, ok: (x: unknown) => x is T) =>
    Object.fromEntries(Object.entries(isObject(o) ? o : {}).filter(([, x]) => ok(x))) as Record<string, T>
  return {
    learnerId: typeof v.learnerId === 'string' && v.learnerId ? v.learnerId : Math.random().toString(36).slice(2, 10),
    checked: pick(v.checked, (x): x is true => x === true),
    bestScores: pick(v.bestScores, (x): x is number => typeof x === 'number' && x >= 0 && x <= 1),
    gates: pick(v.gates, isGate),
    startedOn: pick(v.startedOn, (x): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)),
    weekQuizzes: pick(v.weekQuizzes, isGate),
    studied: Object.fromEntries(Object.entries(pick(v.studied, (x): x is true => x === true)).filter(([d]) => /^\d{4}-\d{2}-\d{2}$/.test(d))),
    activeCourse: typeof v.activeCourse === 'string' && v.activeCourse ? v.activeCourse : null,
    logs: Object.fromEntries(Object.entries(pick(v.logs, isLog)).filter(([k]) => LOG_KEY.test(k)).map(([k, n]) => [k, cleanLog(n)])),
  }
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return sanitise(JSON.parse(raw))
  } catch {
    // storage unavailable or unreadable: fall through to a fresh state
  }
  return sanitise(null)
}

let state: State = load()
const listeners = new Set<() => void>()

// Another tab saved progress: pick it up, so two open tabs don't overwrite each other's ticks.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return
    state = load()
    listeners.forEach((l) => l())
  })
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // ignore: progress just won't persist
  }
}

export function update(change: (draft: State) => State) {
  state = change(state)
  save()
  listeners.forEach((l) => l())
}

export const getState = () => state

/** Called on every change (from this tab or another one). */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Signing out: nothing of the last learner stays in this browser. */
export function clearAll() {
  update(() => sanitise(null))
}

export function resetProgress() {
  update((s) => ({ learnerId: s.learnerId, checked: {}, bestScores: {}, gates: {}, startedOn: {}, weekQuizzes: {}, studied: {}, activeCourse: s.activeCourse, logs: {} }))
}

export function useStore(): State {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )
}

export const dayKey = (course: string, week: number, day: number) => `${course}:${week}:${day}`
