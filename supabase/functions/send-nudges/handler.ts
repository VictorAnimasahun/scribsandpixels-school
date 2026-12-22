// The send-nudges job (pg_cron → index.ts → here), every 15 minutes. Each run sends:
//   1. one-off reminders ("Remind me in an hour" on Today) that are due,
//   2. at each learner's nudge hour, in their own time zone:
//        Mon–Sat: a daily nudge for today's day, unless they've already studied;
//        Sunday:  the weekly review digest,
//   3. Nudge tracker reminders: at a tracker's reminder hour, one email listing the trackers
//      the learner hasn't logged yet today.
// Nothing goes out twice: email_events holds one row per (learner, kind, day, hour slot) and a
// reminder row is marked done, each claimed *before* sending, so overlapping runs can't double up.
// Runs four times an hour, so the hourly kinds see the same hour four times; the claim makes
// the later runs no-ops (and retries one whose sending failed).
//
// Secrets: RESEND_API_KEY, EMAIL_FROM, APP_URL, CRON_SECRET
// (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.)
// Add ?dry-run to the request to see what would be sent without sending or claiming anything.
// RESEND_API_URL is for the tests only (scripts/check-nudges.mjs points it at a fake).

import { createClient } from 'npm:@supabase/supabase-js@2'
import coursesJson from '../_shared/courses.json' with { type: 'json' }
import type { Course } from '../_shared/src/content/types.ts'
import { currentPosition, dayKey, pace, type Position } from '../_shared/src/domain/progress.ts'
import { EARLY_MS, reminderFate, trackersToRemind } from '../_shared/src/domain/reminders.ts'
import { addDays, localDate, streak, weekday } from '../_shared/src/domain/streak.ts'

const courses = coursesJson as unknown as Course[]

function env(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`Missing secret ${name}`)
  return value
}

const supabase = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })

type Profile = { id: string; email: string; display_name: string | null; timezone: string; nudge_hour: number }
type Kind = 'daily-nudge' | 'weekly-review' | 'tracker-reminder'
type Email = { to: string; subject: string; html: string }
type Result = { userId: string; kind?: Kind | 'reminder'; status: string }

function localHour(instant: Date, timeZone: string): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(instant))
}

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

/** A page of the school: '' for the start page, or a hash route such as '#/nudge'. */
const appLink = (route = '') => `${env('APP_URL').replace(/\/+$/, '')}/${route}`

function describe(course: Course, position: Position): { headline: string; detail: string } {
  switch (position.kind) {
    case 'day': {
      const day = course.weeks.find((w) => w.number === position.week)?.days.find((d) => d.number === position.day)
      const blocks = day?.blocks.map((b) => `${b.title} ${b.minutes}m`).join(' · ') ?? ''
      return { headline: `Week ${position.week}, Day ${position.day}: ${day?.topic ?? ''}`, detail: `About ${day?.hours ?? 2.5} hours — ${blocks}` }
    }
    case 'quiz':
      return { headline: `Your Week ${position.week} quiz is waiting`, detail: 'Pass it to unlock the next week.' }
    case 'awaiting-content':
      return { headline: `Week ${position.week} is being written`, detail: 'Use today for review: re-read your log and redo a past mini-task from memory.' }
    case 'finished':
      return { headline: `You finished ${course.title}`, detail: 'Keep applying. Keep building.' }
  }
}

const STUDY_FOOTER = 'You can turn these emails off on your Account page, under Your details.'

function layout(title: string, paragraphs: string[], button = { href: appLink(), label: 'Open the school →' }, footer = STUDY_FOOTER): string {
  return `<div style="font-family:Georgia,serif;max-width:520px;margin:0 auto;padding:24px;color:#17211e">
<h1 style="font-weight:400;font-size:24px;color:#164f3b">${title}</h1>
${paragraphs.map((p) => `<p style="font-family:'Trebuchet MS',sans-serif;font-size:15px;line-height:1.6">${p}</p>`).join('\n')}
<p><a href="${button.href}" style="display:inline-block;background:#c7e85c;color:#164f3b;padding:12px 18px;text-decoration:none;font-family:'Trebuchet MS',sans-serif;font-weight:700">${button.label}</a></p>
<p style="font-family:'Trebuchet MS',sans-serif;font-size:12px;color:#77807a">${footer}</p>
</div>`
}

async function send(email: Email): Promise<string> {
  const response = await fetch(Deno.env.get('RESEND_API_URL') ?? 'https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env('EMAIL_FROM'), to: email.to, subject: email.subject, html: email.html }),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(`Resend ${response.status}: ${JSON.stringify(body)}`)
  return body.id
}

// ─── Claims (email_events) ───────────────────────────────────────────────────

async function alreadySent(userId: string, kind: Kind, sentOn: string, slot: number): Promise<boolean> {
  const r = await supabase.from('email_events').select('id').eq('user_id', userId).eq('kind', kind).eq('sent_on', sentOn).eq('slot', slot).maybeSingle()
  if (r.error) throw new Error(r.error.message)
  return r.data !== null
}

/** Claims the slot, sends, and records Resend's id; gives the slot back if sending fails. */
async function claimAndSend(userId: string, kind: Kind, sentOn: string, slot: number, email: Email): Promise<'sent' | 'already sent'> {
  const claim = await supabase.from('email_events').insert({ user_id: userId, kind, sent_on: sentOn, slot }).select('id').single()
  if (claim.error?.code === '23505') return 'already sent' // unique_violation: another run has it
  if (claim.error) throw new Error(claim.error.message)
  try {
    const resendId = await send(email)
    await supabase.from('email_events').update({ resend_id: resendId }).eq('id', claim.data.id)
    return 'sent'
  } catch (e) {
    await supabase.from('email_events').delete().eq('id', claim.data.id)
    throw e
  }
}

// ─── 1. One-off reminders ────────────────────────────────────────────────────

type ReminderRow = { id: string; user_id: string; course_slug: string; week: number; day: number; due_at: string }

function reminderEmail(profile: Pick<Profile, 'email' | 'display_name'>, r: ReminderRow): Email {
  const course = courses.find((c) => c.slug === r.course_slug)
  const day = course?.weeks.find((w) => w.number === r.week)?.days.find((d) => d.number === r.day)
  const when = r.day === 7 ? `Week ${r.week}, Sunday review` : `Week ${r.week}, ${day?.weekday ?? `Day ${r.day}`}`
  const name = profile.display_name ?? 'there'
  const lines = [
    `Hi ${escape(name)}, an hour ago you asked for a reminder. Here it is.`,
    `<strong>${escape(when)}${day?.topic ? `: ${escape(day.topic)}` : ''}</strong>${course ? `<br>${escape(course.title)}` : ''}`,
    "Open it and give it ten minutes. You can stop after that, and the rest of the day stays open.",
  ]
  return {
    to: profile.email,
    subject: `Your reminder: ${when}${day?.topic ? ` — ${day.topic}` : ''}`,
    html: layout('Back to it', lines, { href: appLink(`#/c/${r.course_slug}/w/${r.week}/d/${r.day}`), label: 'Open the lesson →' }, 'You asked for this one email on your Today page. It won\'t repeat.'),
  }
}

async function sendReminders(now: Date, dryRun: boolean): Promise<Result[]> {
  const due = await supabase
    .from('reminders')
    .select('id, user_id, course_slug, week, day, due_at')
    .is('done_at', null)
    .lte('due_at', new Date(now.getTime() + EARLY_MS).toISOString())
    .order('due_at')
    .limit(500)
  if (due.error) return [{ userId: '-', kind: 'reminder', status: `error: ${due.error.message}` }]
  if (!due.data.length) return []
  const rows = due.data as ReminderRow[]
  const people = await supabase.from('profiles').select('id, email, display_name').in('id', [...new Set(rows.map((r) => r.user_id))])
  if (people.error) return [{ userId: '-', kind: 'reminder', status: `error: ${people.error.message}` }]
  const byId = new Map(people.data.map((p) => [p.id as string, p as Pick<Profile, 'id' | 'email' | 'display_name'>]))

  const results: Result[] = []
  for (const r of rows) {
    const result = (status: string) => results.push({ userId: r.user_id, kind: 'reminder', status })
    try {
      const fate = reminderFate(new Date(r.due_at), now)
      if (fate === 'wait') continue
      // Finished the day since asking: the reminder has done its job without an email.
      const done = await supabase.from('day_progress').select('day').eq('user_id', r.user_id).eq('course_slug', r.course_slug).eq('week', r.week).eq('day', r.day).maybeSingle()
      if (done.error) throw new Error(done.error.message)
      const outcome = fate === 'expire' ? 'expired' : done.data ? 'skipped' : 'sent'
      const profile = byId.get(r.user_id)
      if (dryRun) { result(outcome === 'sent' ? `would send: ${profile ? reminderEmail(profile, r).subject : '(no profile)'}` : `would mark ${outcome}`); continue }
      // Take it; another run that got there first leaves nothing to take.
      const claim = await supabase.from('reminders').update({ done_at: now.toISOString(), outcome }).eq('id', r.id).is('done_at', null).select('id')
      if (claim.error) throw new Error(claim.error.message)
      if (!claim.data.length) { result('already taken'); continue }
      if (outcome !== 'sent') { result(outcome === 'skipped' ? 'skipped: the day was finished since' : 'expired'); continue }
      try {
        if (!profile) throw new Error('no profile')
        const resendId = await send(reminderEmail(profile, r))
        await supabase.from('reminders').update({ resend_id: resendId }).eq('id', r.id)
        result('sent')
      } catch (e) {
        // Give it back: the next run tries again (until it expires).
        await supabase.from('reminders').update({ done_at: null, outcome: null }).eq('id', r.id)
        throw e
      }
    } catch (e) {
      result(`error: ${(e as Error).message}`)
    }
  }
  return results
}

// ─── 2. Daily nudge and Sunday review ────────────────────────────────────────

async function buildStudyEmail(profile: Profile, now: Date): Promise<{ kind: Kind; email: Email } | null> {
  const today = localDate(now, profile.timezone)
  const isSunday = weekday(today) === 0
  const name = profile.display_name ?? 'there'

  // The same sources the app uses: a study day is any day a block was ticked (study_days, in the
  // learner's own calendar), a finished day has every block ticked (day_progress), and a week
  // is passed when its auto-marked week quiz was (checkpoint_attempts, kind 'week', key 'slug:week').
  const [enrollments, days, studyDays, weekPasses] = await Promise.all([
    supabase.from('enrollments').select('course_slug, started_on').eq('user_id', profile.id).eq('status', 'active'),
    supabase.from('day_progress').select('course_slug, week, day').eq('user_id', profile.id),
    supabase.from('study_days').select('studied_on').eq('user_id', profile.id),
    supabase.from('checkpoint_attempts').select('key').eq('user_id', profile.id).eq('kind', 'week').eq('passed', true),
  ])
  for (const r of [enrollments, days, studyDays, weekPasses]) if (r.error) throw new Error(r.error.message)

  const dates = new Set<string>(studyDays.data!.map((d) => d.studied_on))
  const { current } = streak(dates, today)
  const passed = weekPasses.data!.map((r) => { const [slug, week] = r.key.split(':'); return { slug, week: Number(week) } })
  const next = enrollments.data!.flatMap(({ course_slug, started_on }) => {
    const course = courses.find((c) => c.slug === course_slug)
    if (!course) return []
    const progress = {
      completedDays: new Set(days.data!.filter((d) => d.course_slug === course_slug).map((d) => dayKey(d.week, d.day))),
      passedWeeks: new Set(passed.filter((p) => p.slug === course_slug).map((p) => p.week)),
    }
    // Calendar pacing: missed days are owed, oldest first, before today's.
    const { behind } = pace(course, progress, started_on, today)
    return [{ course, behind: behind.length, ...describe(course, currentPosition(course, progress)) }]
  })
  if (!next.length) return null

  const nextLines = next.map((n) =>
    `<strong>${escape(n.headline)}</strong><br>${escape(n.detail)}` +
    (n.behind ? `<br><em>You're ${n.behind} study day${n.behind === 1 ? '' : 's'} behind in ${escape(n.course.title)}. Catch up in order, starting with this one.</em>` : ''))

  if (!isSunday) {
    if (dates.has(today)) return null // already showed up today
    const subject = current > 0 ? `Keep your ${current}-day streak alive — ${next[0].headline}` : `Today's non-negotiable — ${next[0].headline}`
    const opener = current > 0
      ? `Hi ${escape(name)}, you're on a ${current}-day streak. One focused session tonight keeps it going.`
      : `Hi ${escape(name)}, one focused session today keeps your future self in motion.`
    return { kind: 'daily-nudge', email: { to: profile.email, subject, html: layout("Today's non-negotiable", [opener, ...nextLines]) } }
  }

  // Sunday: rest + weekly review.
  const weekStart = addDays(today, -6)
  const showedUp = [...dates].filter((d) => d >= weekStart && d < today).length
  const logs = await supabase
    .from('logs')
    .select('confused')
    .eq('user_id', profile.id)
    .neq('confused', '')
    .is('confusion_resolved_at', null)
    .gte('created_at', new Date(now.getTime() - 7 * 86_400_000).toISOString())
  if (logs.error) throw new Error(logs.error.message)
  const confusions = logs.data.map((l) => `<li>${escape(l.confused)}</li>`).join('')

  return {
    kind: 'weekly-review',
    email: {
      to: profile.email,
      subject: `Your weekly review — you showed up ${showedUp} of 6 days`,
      html: layout('Sunday: rest + weekly review', [
        `Hi ${escape(name)}, you showed up <strong>${showedUp} of 6 days</strong> this week${current > 0 ? ` and you're on a ${current}-day streak` : ''}.`,
        'Take an hour today: read your log, then plan Monday.',
        ...(confusions ? [`Things that confused you this week — worth another look:<ul>${confusions}</ul>`] : []),
        `Up next:<br>${nextLines.join('<br><br>')}`,
      ]),
    },
  }
}

async function sendStudyEmails(now: Date, dryRun: boolean): Promise<Result[]> {
  const { data: profiles, error } = await supabase
    .from('profiles')
    .select('id, email, display_name, timezone, nudge_hour')
    .eq('email_nudges', true)
  if (error) return [{ userId: '-', status: `error: ${error.message}` }]

  const results: Result[] = []
  for (const profile of profiles as Profile[]) {
    if (localHour(now, profile.timezone) !== profile.nudge_hour) continue
    try {
      const today = localDate(now, profile.timezone)
      const kind: Kind = weekday(today) === 0 ? 'weekly-review' : 'daily-nudge'
      if (await alreadySent(profile.id, kind, today, 0)) { results.push({ userId: profile.id, kind, status: 'already sent' }); continue }
      const built = await buildStudyEmail(profile, now)
      if (!built) { results.push({ userId: profile.id, status: 'nothing to send' }); continue }
      if (dryRun) { results.push({ userId: profile.id, kind: built.kind, status: `would send: ${built.email.subject}` }); continue }
      results.push({ userId: profile.id, kind: built.kind, status: await claimAndSend(profile.id, built.kind, today, 0, built.email) })
    } catch (e) {
      results.push({ userId: profile.id, status: `error: ${(e as Error).message}` })
    }
  }
  return results
}

// ─── 3. Nudge tracker reminders ──────────────────────────────────────────────

type TrackerRow = { user_id: string; tracker_id: string; name: string; enabled: boolean; reminder_hour: number | null; sort_order: number }

function trackerEmail(profile: Pick<Profile, 'email' | 'display_name'>, names: string[]): Email {
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  return {
    to: profile.email,
    subject: `Nudge: time to log ${list}`,
    html: layout('A nudge from Nudge', [
      `Hi ${escape(profile.display_name ?? 'there')}, you haven't logged these yet today:`,
      `<ul>${names.map((n) => `<li>${escape(n)}</li>`).join('')}</ul>`,
      'It takes a few seconds, and the insights only work with the days you log.',
    ], { href: appLink('#/nudge'), label: 'Open Nudge →' }, 'You set these reminders in Nudge, on the Trackers page. Change the hour or choose "No reminder" there.'),
  }
}

async function sendTrackerReminders(now: Date, dryRun: boolean): Promise<Result[]> {
  const trackers = await supabase
    .from('nudge_trackers')
    .select('user_id, tracker_id, name, enabled, reminder_hour, sort_order')
    .eq('enabled', true)
    .not('reminder_hour', 'is', null)
  // A project without the Nudge tables has no tracker reminders to send.
  if (trackers.error) return /nudge_trackers/.test(trackers.error.message) ? [] : [{ userId: '-', kind: 'tracker-reminder', status: `error: ${trackers.error.message}` }]
  if (!trackers.data.length) return []
  const byUser = new Map<string, TrackerRow[]>()
  for (const t of trackers.data as TrackerRow[]) byUser.set(t.user_id, [...(byUser.get(t.user_id) ?? []), t])
  const people = await supabase.from('profiles').select('id, email, display_name, timezone').in('id', [...byUser.keys()])
  if (people.error) return [{ userId: '-', kind: 'tracker-reminder', status: `error: ${people.error.message}` }]

  const results: Result[] = []
  for (const profile of people.data as Pick<Profile, 'id' | 'email' | 'display_name' | 'timezone'>[]) {
    const result = (status: string) => results.push({ userId: profile.id, kind: 'tracker-reminder', status })
    try {
      const hour = localHour(now, profile.timezone)
      const mine = byUser.get(profile.id)!.map((t) => ({ ...t, trackerId: t.tracker_id, reminderHour: t.reminder_hour }))
      if (!mine.some((t) => t.reminderHour === hour)) continue
      const today = localDate(now, profile.timezone)
      if (await alreadySent(profile.id, 'tracker-reminder', today, hour)) { result('already sent'); continue }
      const entries = await supabase.from('nudge_entries').select('tracker_id').eq('user_id', profile.id).eq('logged_on', today)
      if (entries.error) throw new Error(entries.error.message)
      const due = trackersToRemind(mine, new Set(entries.data.map((e) => e.tracker_id as string)), hour).sort((a, b) => a.sort_order - b.sort_order)
      if (!due.length) { result('nothing to remind: all logged'); continue }
      const email = trackerEmail(profile, due.map((t) => t.name))
      if (dryRun) { result(`would send: ${email.subject}`); continue }
      result(await claimAndSend(profile.id, 'tracker-reminder', today, hour, email))
    } catch (e) {
      result(`error: ${(e as Error).message}`)
    }
  }
  return results
}

// ─── The request ─────────────────────────────────────────────────────────────

export async function handle(request: Request, now = new Date()): Promise<Response> {
  if (request.headers.get('authorization') !== `Bearer ${env('CRON_SECRET')}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  const dryRun = new URL(request.url).searchParams.has('dry-run')
  const results = [
    ...(await sendReminders(now, dryRun)),
    ...(await sendStudyEmails(now, dryRun)),
    ...(await sendTrackerReminders(now, dryRun)),
  ]
  return Response.json({ ranAt: now.toISOString(), dryRun, results })
}
