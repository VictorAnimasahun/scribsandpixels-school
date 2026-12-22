import type { Profile } from '../domain/learner.ts'
import { requireSupabase } from './supabase.ts'

/*
 * Learner data that isn't part of the synced progress: wins, job applications and settings.
 * Progress itself (ticks, study days, checkpoints, week quizzes, start dates, daily logs) is
 * mirrored by src/viewer/sync.ts. Sign-in lives there too.
 *
 * Row level security scopes every query to the signed-in user. Reads still filter by user_id:
 * an admin can read some tables for every learner, and "mine" must stay "mine".
 */

function check<T>(result: { data?: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message)
  return result.data as T
}

async function userId(): Promise<string> {
  const { data } = await requireSupabase().auth.getUser()
  if (!data.user) throw new Error('Not signed in')
  return data.user.id
}

// Running notes ---------------------------------------------------------------

export type Win = { id: string; note: string; createdAt: string }

export async function listWins(): Promise<Win[]> {
  const rows = check(await requireSupabase().from('wins').select('id, note, created_at').eq('user_id', await userId()).order('created_at', { ascending: false })) as { id: string; note: string; created_at: string }[]
  return rows.map((r) => ({ id: r.id, note: r.note, createdAt: r.created_at }))
}

export async function addWin(note: string, courseSlug?: string) {
  check(await requireSupabase().from('wins').insert({ user_id: await userId(), note, course_slug: courseSlug ?? null }))
}

export type ApplicationStatus = 'applied' | 'interviewing' | 'offer' | 'rejected' | 'no-response' | 'withdrawn'
export type JobApplication = {
  id: string; appliedOn: string; company: string; role: string; platform: string; status: ApplicationStatus; notes: string
}
type ApplicationRow = { id: string; applied_on: string; company: string; role: string; platform: string; status: ApplicationStatus; notes: string }
const toApplication = (r: ApplicationRow): JobApplication => ({
  id: r.id, appliedOn: r.applied_on, company: r.company, role: r.role, platform: r.platform, status: r.status, notes: r.notes,
})

export async function listApplications(): Promise<JobApplication[]> {
  const rows = check(await requireSupabase().from('job_applications').select('*').eq('user_id', await userId()).order('applied_on', { ascending: false })) as ApplicationRow[]
  return rows.map(toApplication)
}

export async function saveApplication(app: Omit<JobApplication, 'id'> & { id?: string }): Promise<JobApplication> {
  const row = {
    ...(app.id ? { id: app.id } : {}), user_id: await userId(),
    applied_on: app.appliedOn, company: app.company, role: app.role, platform: app.platform, status: app.status, notes: app.notes,
  }
  return toApplication(check(await requireSupabase().from('job_applications').upsert(row).select().single()) as ApplicationRow)
}

export async function deleteApplication(id: string) {
  check(await requireSupabase().from('job_applications').delete().eq('id', id))
}

// Settings ----------------------------------------------------------------

type ProfileRow = { id: string; email: string; display_name: string | null; timezone: string; email_nudges: boolean; nudge_hour: number }

export async function getProfile(): Promise<Profile> {
  // By id: an admin can read every profile, so "the one row I can see" isn't enough.
  const uid = await userId()
  const r = check(await requireSupabase().from('profiles').select('id, email, display_name, timezone, email_nudges, nudge_hour').eq('id', uid).single()) as ProfileRow
  // Asked separately: before the Nudge migration is on the server this column doesn't exist, and
  // that mustn't stop the rest of the details loading.
  const share = await requireSupabase().from('profiles').select('share_life_with_admin').eq('id', uid).single()
  const shareLife = share.error ? null : !!(share.data as { share_life_with_admin: boolean }).share_life_with_admin
  return { id: r.id, email: r.email, displayName: r.display_name, timezone: r.timezone, emailNudges: r.email_nudges, nudgeHour: r.nudge_hour, shareLife }
}

export async function updateProfile(changes: Partial<Pick<Profile, 'displayName' | 'timezone' | 'emailNudges' | 'nudgeHour' | 'shareLife'>>) {
  check(
    await requireSupabase()
      .from('profiles')
      .update({
        ...(changes.displayName !== undefined ? { display_name: changes.displayName } : {}),
        ...(changes.timezone !== undefined ? { timezone: changes.timezone } : {}),
        ...(changes.emailNudges !== undefined ? { email_nudges: changes.emailNudges } : {}),
        ...(changes.nudgeHour !== undefined ? { nudge_hour: changes.nudgeHour } : {}),
        ...(changes.shareLife !== undefined && changes.shareLife !== null ? { share_life_with_admin: changes.shareLife } : {}),
      })
      .eq('id', await userId()),
  )
}
