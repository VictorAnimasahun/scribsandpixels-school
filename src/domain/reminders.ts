// Reminder emails: when a one-off reminder goes out, and which trackers a tracker reminder
// lists. Shared by the app (to say when the email will arrive) and the send-nudges job (to
// decide), so the two can't disagree. Copied into supabase/functions/_shared by sync:functions.

/** The job runs every 15 minutes, on the quarter hour (supabase/setup/schedule-nudges.sql). */
export const RUN_EVERY_MINUTES = 15
/** A run that starts a little before a reminder is due still sends it: pg_cron fires on the
 *  minute, and a reminder due at 19:00:00.4 shouldn't wait for 19:15 because of half a second. */
export const EARLY_MS = 2 * 60_000
/** A reminder the job couldn't send within an hour of its time is dropped: "in an hour" that
 *  arrives three hours later is noise. */
export const EXPIRE_AFTER_MS = 60 * 60_000

export type ReminderFate = 'wait' | 'send' | 'expire'

export function reminderFate(dueAt: Date, now: Date): ReminderFate {
  const early = dueAt.getTime() - now.getTime()
  if (early > EARLY_MS) return 'wait'
  if (-early > EXPIRE_AFTER_MS) return 'expire'
  return 'send'
}

/** When the email should arrive: the first quarter-hour run that will send it. */
export function expectedSendTime(dueAt: Date): Date {
  const step = RUN_EVERY_MINUTES * 60_000
  return new Date(Math.ceil((dueAt.getTime() - EARLY_MS) / step) * step)
}

export type ReminderTracker = { trackerId: string; name: string; enabled: boolean; reminderHour: number | null }

/** The trackers a reminder at `hour` lists: switched on, set to remind at that hour, and not
 *  logged yet today. Logged at all counts (two of eight cups still means "you remembered"). */
export function trackersToRemind<T extends ReminderTracker>(trackers: T[], loggedToday: ReadonlySet<string>, hour: number): T[] {
  return trackers.filter((t) => t.enabled && t.reminderHour === hour && !loggedToday.has(t.trackerId))
}
