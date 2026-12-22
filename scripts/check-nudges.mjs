// End-to-end test of the send-nudges job: the real handler (supabase/functions/send-nudges),
// run under Deno with a fixed clock, against the local Supabase stand-in (PGlite with every
// migration + PostgREST, scripts/lib/local-supabase.mjs) and a fake Resend that records what
// would have been emailed. Proves who gets which email, when, and that nothing goes out twice.
//
// Usage: npm run check:nudges            (DEBUG=1 to print each run's results)
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { freePort, startLocalSupabase } from './lib/local-supabase.mjs'

const root = new URL('..', import.meta.url).pathname
const DEBUG = !!process.env.DEBUG
const local = await startLocalSupabase({ debug: DEBUG })
const { sql, jwt, restUrl } = local

// ─── The gateway (Supabase's /rest/v1 in front of PostgREST) and a fake Resend ──────────

const readBody = (req) => new Promise((resolve) => { const parts = []; req.on('data', (d) => parts.push(d)); req.on('end', () => resolve(Buffer.concat(parts))) })
const GATEWAY_PORT = await freePort(), RESEND_PORT = await freePort()
const gateway = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  if (!url.pathname.startsWith('/rest/v1/')) { res.writeHead(404); return res.end() }
  const raw = await readBody(req)
  const headers = { ...req.headers }
  delete headers.host
  delete headers['content-length']
  const upstream = await fetch(`${restUrl}${url.pathname.slice('/rest/v1'.length)}${url.search}`, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : raw })
  const keep = {}
  for (const h of ['content-type', 'content-range', 'preference-applied']) if (upstream.headers.get(h)) keep[h] = upstream.headers.get(h)
  res.writeHead(upstream.status, keep)
  res.end(Buffer.from(await upstream.arrayBuffer()))
}).listen(GATEWAY_PORT, '127.0.0.1')

let outbox = []
let failNext = 0
const resend = http.createServer(async (req, res) => {
  const body = JSON.parse((await readBody(req)).toString())
  if (req.headers.authorization !== 'Bearer re_test_key') { res.writeHead(401); return res.end('{"message":"bad key"}') }
  if (failNext > 0) { failNext--; res.writeHead(500, { 'content-type': 'application/json' }); return res.end('{"message":"Resend is down"}') }
  outbox.push(body)
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ id: `re_${outbox.length}` }))
}).listen(RESEND_PORT, '127.0.0.1')

// ─── Running the job ──────────────────────────────────────────────────────────────────────

const CRON_SECRET = 'cron-secret-for-tests'
const env = {
  ...process.env,
  SUPABASE_URL: `http://127.0.0.1:${GATEWAY_PORT}`,
  SUPABASE_SERVICE_ROLE_KEY: jwt({ role: 'service_role', iss: 'supabase', exp: Math.floor(Date.now() / 1000) + 86_400 }),
  RESEND_API_KEY: 're_test_key',
  RESEND_API_URL: `http://127.0.0.1:${RESEND_PORT}/emails`,
  EMAIL_FROM: 'Scribs & Pixels <school@example.com>',
  APP_URL: 'https://school.example.com/', // trailing slash on purpose: links mustn't get "//#"
  CRON_SECRET,
  NO_COLOR: '1',
}
const run = promisify(execFile)
/** One run of the job at `instant`; returns { status, body }. */
async function job(instant, query = '', secret = CRON_SECRET) {
  const { stdout } = await run('npx', ['--yes', 'deno', 'run', '--allow-net', '--allow-env', '--allow-read', '--quiet', 'scripts/nudges-harness.ts', new Date(instant).toISOString(), query, secret], { cwd: root, env, maxBuffer: 1 << 24 })
  const out = JSON.parse(stdout.trim().split('\n').pop())
  if (DEBUG) console.log(`  [${new Date(instant).toISOString()}${query}]`, JSON.stringify(out.body))
  return out
}
const statuses = (out, userId) => out.body.results.filter((r) => !userId || r.userId === userId).map((r) => `${r.kind ?? '-'}: ${r.status}`)

let failures = 0
const expect = (cond, message) => { if (!cond) throw new Error(message) }
async function check(name, fn) {
  try { await fn(); console.log(`✓ ${name}`) } catch (e) { failures++; console.log(`✗ ${name}\n    ${e.message}`) }
}
const take = () => { const sent = outbox; outbox = []; return sent }

// ─── Learners ─────────────────────────────────────────────────────────────────────────────

// Nudge emails start off for everyone: the reminder checks run on the real clock, and a daily
// nudge whose hour happened to come round mid-check would muddle them. Section 2 switches them on.
const wantsNudges = []
async function learner(email, { name = null, timezone = 'Africa/Lagos', hour = 19, nudges = true, course = 'fullstack-ml' } = {}) {
  const [{ id }] = await sql('insert into auth.users (id, email) values (gen_random_uuid(), $1) returning id', [email])
  await sql('update profiles set display_name = $2, timezone = $3, nudge_hour = $4, email_nudges = false where id = $1', [id, name, timezone, hour])
  if (nudges) wantsNudges.push(id)
  await sql("insert into enrollments (user_id, course_slug, started_on) values ($1, $2, '2026-12-07')", [id, course])
  return id
}
const victor = await learner('victor@example.com', { name: 'Victor <V>' }) // Lagos, 19:00
const tunde = await learner('tunde@example.com', { name: 'Tunde', timezone: 'America/Toronto', hour: 13 }) // 13:00 Toronto = 18:00 UTC in December
const studious = await learner('studious@example.com', { name: 'Ada' }) // studied today: no nudge
await sql("insert into study_days (user_id, studied_on) values ($1, '2026-12-22')", [studious])
const quiet = await learner('quiet@example.com', { nudges: false }) // switched nudge emails off
await learner('amaka@example.com', { name: 'Amaka', course: 'french' })
const bisi = await learner('bisi@example.com', { name: 'Bisi', course: 'machine-learning' })
// Bisi has finished and passed every written ML week (1–5): next is Week 6, not written yet.
for (let w = 1; w <= 5; w++) {
  await sql("insert into checkpoints (user_id, kind, key) values ($1, 'week', $2)", [bisi, `machine-learning:${w}`])
  await sql("insert into checkpoint_attempts (user_id, kind, key, attempt, finished_at, passed, score) values ($1, 'week', $2, 1, now(), true, 0.9)", [bisi, `machine-learning:${w}`])
  for (let d = 1; d <= 6; d++) await sql("insert into day_progress (user_id, course_slug, week, day) values ($1, 'machine-learning', $2, $3)", [bisi, w, d])
}

/** A reminder asked for as the learner (through RLS and the trigger), as the app does. */
async function askReminder(userId, slug, week, day) {
  await sql('begin')
  try {
    await sql('set local role authenticated')
    await sql("select set_config('request.jwt.claim.sub', $1, true)", [userId])
    const [r] = await sql('insert into reminders (course_slug, week, day) values ($1, $2, $3) returning id, due_at', [slug, week, day])
    await sql('commit')
    return { id: r.id, due: new Date(r.due_at).getTime() }
  } catch (e) { await sql('rollback'); throw e }
}
const reminder = async (id) => (await sql('select done_at, outcome, resend_id from reminders where id = $1', [id]))[0]
const MIN = 60_000
const courses = JSON.parse(readFileSync(join(root, 'supabase/functions/_shared/courses.json'), 'utf8'))
const fullstackDay1 = courses.find((c) => c.slug === 'fullstack-ml').weeks[0].days[0]

// ─── Checks ───────────────────────────────────────────────────────────────────────────────

await check('a request without the cron secret is refused (401) and sends nothing', async () => {
  const out = await job(Date.now(), '', 'wrong')
  expect(out.status === 401, `status ${out.status}`)
  expect(take().length === 0, 'emails went out')
})

// 1. "Remind me in an hour"
const r1 = await askReminder(victor, 'machine-learning', 5, 2)
await check('a reminder is not sent before it is due', async () => {
  const out = await job(r1.due - 10 * MIN)
  expect(!statuses(out, victor).length, statuses(out, victor).join('; '))
  expect(take().length === 0 && (await reminder(r1.id)).done_at === null, 'sent early')
})
await check('a dry run says what it would send and changes nothing', async () => {
  const out = await job(r1.due, '?dry-run')
  expect(statuses(out, victor).some((s) => s.startsWith('reminder: would send: Your reminder: Week 5')), statuses(out, victor).join('; '))
  expect(take().length === 0 && (await reminder(r1.id)).done_at === null, 'a dry run sent or claimed it')
})
await check('a due reminder is emailed once, to the learner, with a link to that day', async () => {
  const out = await job(r1.due + 3 * MIN)
  expect(statuses(out, victor).includes('reminder: sent'), statuses(out, victor).join('; '))
  const [mail, ...more] = take()
  expect(mail && !more.length, `${more.length + (mail ? 1 : 0)} emails`)
  expect(mail.to === 'victor@example.com' && mail.from === 'Scribs & Pixels <school@example.com>', `${mail.to} from ${mail.from}`)
  const mlDay = courses.find((c) => c.slug === 'machine-learning').weeks[4].days[1]
  expect(mail.subject === `Your reminder: Week 5, ${mlDay.weekday} — ${mlDay.topic}`, mail.subject)
  expect(mail.html.includes('href="https://school.example.com/#/c/machine-learning/w/5/d/2"'), 'no link to the day')
  expect(mail.html.includes('Hi Victor &lt;V&gt;,'), 'the name is not escaped')
  const r = await reminder(r1.id)
  expect(r.outcome === 'sent' && r.resend_id === 're_1' && r.done_at, JSON.stringify(r))
})
await check('the next runs leave it alone (no second email)', async () => {
  await job(r1.due + 15 * MIN)
  await job(r1.due + 30 * MIN)
  expect(take().length === 0, 'sent again')
})
await check("a reminder for a course the email knows names the day's topic", async () => {
  const r = await askReminder(victor, 'fullstack-ml', 1, 1)
  await job(r.due)
  const [mail] = take()
  expect(mail?.subject === `Your reminder: Week 1, ${fullstackDay1.weekday} — ${fullstackDay1.topic}`, mail?.subject)
})
await check('a reminder for a day finished since asking is dropped, not sent', async () => {
  const r = await askReminder(victor, 'fullstack-ml', 1, 2)
  await sql("insert into day_progress (user_id, course_slug, week, day) values ($1, 'fullstack-ml', 1, 2)", [victor])
  const out = await job(r.due)
  expect(statuses(out, victor).includes('reminder: skipped: the day was finished since'), statuses(out, victor).join('; '))
  expect(take().length === 0 && (await reminder(r.id)).outcome === 'skipped', 'sent anyway')
})
await check('if Resend fails, the reminder waits for the next run and is sent then', async () => {
  const r = await askReminder(victor, 'fullstack-ml', 1, 3)
  failNext = 1
  const out = await job(r.due)
  expect(statuses(out, victor).some((s) => s.startsWith('reminder: error: Resend 500')), statuses(out, victor).join('; '))
  expect((await reminder(r.id)).done_at === null, 'it was marked done although nothing was sent')
  await job(r.due + 15 * MIN)
  expect(take().length === 1 && (await reminder(r.id)).outcome === 'sent', 'not sent on the retry')
})
await check('a reminder more than an hour late is dropped (expired), not sent', async () => {
  const r = await askReminder(victor, 'fullstack-ml', 1, 4)
  const out = await job(r.due + 61 * MIN)
  expect(statuses(out, victor).includes('reminder: expired'), statuses(out, victor).join('; '))
  expect(take().length === 0 && (await reminder(r.id)).outcome === 'expired', 'sent late')
})
await check('a learner with nudge emails off still gets the reminder they asked for', async () => {
  const r = await askReminder(quiet, 'fullstack-ml', 1, 1)
  await job(r.due)
  const sent = take()
  expect(sent.length === 1 && sent[0].to === 'quiet@example.com', JSON.stringify(sent.map((m) => m.to)))
})

// 2. Daily nudge and Sunday review (Tuesday 22 Dec 2026; 18:00 UTC = 19:00 Lagos = 13:00 Toronto)
const TUESDAY_7PM_LAGOS = Date.parse('2026-12-22T18:00:00Z')
let nudgesSent = []
await sql('update profiles set email_nudges = true where id = any($1)', [wantsNudges])
await check("at the nudge hour (each learner's own time zone), each learner who hasn't studied gets one nudge", async () => {
  const out = await job(TUESDAY_7PM_LAGOS)
  const sent = take()
  const to = sent.map((m) => m.to).sort()
  expect(JSON.stringify(to) === JSON.stringify(['amaka@example.com', 'bisi@example.com', 'tunde@example.com', 'victor@example.com']), `sent to ${to.join(', ')}`)
  nudgesSent = sent
  expect(statuses(out, studious).includes('-: nothing to send'), `studious: ${statuses(out, studious).join('; ')}`)
  expect(!statuses(out, quiet).length, 'the learner with nudges off was considered')
  const events = await sql("select count(*)::int as n from email_events where kind = 'daily-nudge' and sent_on = '2026-12-22' and slot = 0")
  expect(events[0].n === 4, `${events[0].n} email_events rows`)
})
await check('every course is known to the emails: French names its day; ML past its written weeks says the next one is being written', async () => {
  const french = courses.find((c) => c.slug === 'french').weeks[0].days[0]
  const amakaMail = nudgesSent.find((m) => m.to === 'amaka@example.com')
  expect(amakaMail?.subject === `Today's non-negotiable — Week 1, Day 1: ${french.topic}`, amakaMail?.subject)
  const bisiMail = nudgesSent.find((m) => m.to === 'bisi@example.com')
  expect(bisiMail?.subject === "Today's non-negotiable — Week 6 is being written", bisiMail?.subject)
  expect(!bisiMail.html.includes('You finished'), 'told Bisi the 10-week course is finished after 5 weeks')
})
await check('the three later runs in the same hour send nothing more', async () => {
  for (const m of [15, 30, 45]) {
    const out = await job(TUESDAY_7PM_LAGOS + m * MIN)
    expect(statuses(out, victor).includes('daily-nudge: already sent'), statuses(out, victor).join('; '))
  }
  expect(take().length === 0, 'sent twice')
})
await check('the next hour is not anyone\'s nudge hour: nothing goes out', async () => {
  await job(TUESDAY_7PM_LAGOS + 60 * MIN)
  expect(take().length === 0, 'sent outside the nudge hour')
})
await check('Sunday: the weekly review lists unresolved confusions from the logs (escaped), not cleared ones', async () => {
  await sql("insert into logs (user_id, course_slug, week, day, learned, confused, review_tomorrow) values ($1, 'fullstack-ml', 1, 1, 'x', 'why <script> runs twice', 'y'), ($1, 'fullstack-ml', 1, 2, 'x', 'git stash', 'y')", [victor])
  await sql("update logs set confusion_resolved_at = now() where user_id = $1 and confused = 'git stash'", [victor])
  await job(Date.parse('2026-12-27T18:00:00Z'))
  const mail = take().find((m) => m.to === 'victor@example.com')
  expect(mail?.subject.startsWith('Your weekly review'), mail?.subject)
  expect(mail.html.includes('<li>why &lt;script&gt; runs twice</li>') && !mail.html.includes('git stash'), 'confusions wrong')
})

// 3. Nudge tracker reminders
const tracker = (user, id, name, hour, { enabled = true, order = 0 } = {}) => sql('insert into nudge_trackers (user_id, tracker_id, name, kind, enabled, reminder_hour, sort_order) values ($1, $2, $3, $4, $5, $6, $7)', [user, id, name, 'count', enabled, hour, order])
await tracker(victor, 'water', 'Water', 20, { order: 1 })
await tracker(victor, 'sleep', 'Sleep', 20, { order: 0 })
await tracker(victor, 'reading', 'Pages & <notes>', 20, { order: 2 })
await tracker(victor, 'mood', 'Mood', 21)
await tracker(victor, 'steps', 'Steps', 20, { enabled: false })
await tracker(victor, 'word', 'Word of the day', null)
await sql("insert into nudge_entries (user_id, tracker_id, logged_on, value) values ($1, 'sleep', '2026-12-22', 7)", [victor])
const EIGHT_PM_LAGOS = Date.parse('2026-12-22T19:00:00Z')
await check("at a tracker's reminder hour: one email listing the trackers not logged today, in the learner's order", async () => {
  const out = await job(EIGHT_PM_LAGOS)
  expect(statuses(out, victor).includes('tracker-reminder: sent'), statuses(out, victor).join('; '))
  const [mail, ...more] = take()
  expect(mail && !more.length, `${more.length + 1} emails`)
  expect(mail.subject === 'Nudge: time to log Water and Pages & <notes>', mail.subject)
  expect(mail.html.includes('<li>Water</li><li>Pages &amp; &lt;notes&gt;</li>') && !mail.html.includes('Sleep') && !mail.html.includes('Steps'), 'wrong list')
  expect(mail.html.includes('href="https://school.example.com/#/nudge"'), 'no link to Nudge')
})
await check('later runs in that hour send nothing more', async () => {
  await job(EIGHT_PM_LAGOS + 15 * MIN)
  await job(EIGHT_PM_LAGOS + 45 * MIN)
  expect(take().length === 0, 'sent twice')
})
await check('another tracker an hour later gets its own email the same day', async () => {
  await job(EIGHT_PM_LAGOS + 60 * MIN)
  const [mail] = take()
  expect(mail?.subject === 'Nudge: time to log Mood', mail?.subject)
  const slots = await sql("select slot from email_events where user_id = $1 and kind = 'tracker-reminder' order by slot", [victor])
  expect(JSON.stringify(slots.map((s) => s.slot)) === '[20,21]', JSON.stringify(slots))
})
await check('everything already logged: no email', async () => {
  await tracker(tunde, 'water', 'Water', 14) // 14:00 Toronto = 19:00 UTC
  await sql("insert into nudge_entries (user_id, tracker_id, logged_on, value) values ($1, 'water', '2026-12-22', 3)", [tunde])
  const out = await job(EIGHT_PM_LAGOS + 5 * MIN)
  expect(statuses(out, tunde).includes('tracker-reminder: nothing to remind: all logged'), statuses(out, tunde).join('; '))
  expect(take().length === 0, 'sent anyway')
})
await check("'today' is the learner's own date (Toronto is still on the 22nd when Lagos is on the 23rd)", async () => {
  // 00:00 UTC on the 23rd = 19:00 on the 22nd in Toronto: Tunde's water, logged on the 22nd, counts.
  await sql('update nudge_trackers set reminder_hour = 19 where user_id = $1', [tunde])
  const out = await job(Date.parse('2026-12-23T00:00:00Z'))
  expect(statuses(out, tunde).includes('tracker-reminder: nothing to remind: all logged'), statuses(out, tunde).join('; '))
  expect(take().length === 0, 'reminded about a tracker already logged on their own today')
})

console.log(failures ? `\n${failures} nudge check(s) failing` : '\nAll nudge checks pass')
gateway.close()
resend.close()
await local.stop()
process.exit(failures ? 1 : 0)
