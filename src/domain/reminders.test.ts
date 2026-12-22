import { describe, expect, it } from 'vitest'
import { expectedSendTime, reminderFate, trackersToRemind } from './reminders.ts'

const at = (hhmmss: string) => new Date(`2026-12-22T${hhmmss}Z`)

describe('one-off reminders', () => {
  it('wait until (nearly) due, send for an hour after, then expire', () => {
    const due = at('19:07:00')
    expect(reminderFate(due, at('19:00:00'))).toBe('wait')
    expect(reminderFate(due, at('19:04:59'))).toBe('wait')
    expect(reminderFate(due, at('19:05:00'))).toBe('send') // 2 minutes early is close enough
    expect(reminderFate(due, at('19:15:00'))).toBe('send')
    expect(reminderFate(due, at('20:07:00'))).toBe('send')
    expect(reminderFate(due, at('20:07:01'))).toBe('expire')
  })
  it('a reminder due just after a run is sent by that run (pg_cron fires on the minute)', () => {
    expect(reminderFate(at('19:00:00.400'), at('19:00:00.100'))).toBe('send')
  })
  it('says when the email arrives: the first quarter-hour run that sends it', () => {
    expect(expectedSendTime(at('19:07:00')).toISOString()).toBe(at('19:15:00').toISOString())
    expect(expectedSendTime(at('19:01:30')).toISOString()).toBe(at('19:00:00').toISOString())
    expect(expectedSendTime(at('19:02:00')).toISOString()).toBe(at('19:00:00').toISOString())
    expect(expectedSendTime(at('19:02:01')).toISOString()).toBe(at('19:15:00').toISOString())
    expect(expectedSendTime(at('19:44:59')).toISOString()).toBe(at('19:45:00').toISOString())
  })
  it('the promised time is always a run that sends it (checked minute by minute over a day)', () => {
    for (let m = 0; m < 24 * 60; m += 1) {
      const due = new Date(at('00:00:17').getTime() + m * 60_000)
      const run = expectedSendTime(due)
      expect(reminderFate(due, run)).toBe('send')
      // …and the run before it doesn't.
      expect(reminderFate(due, new Date(run.getTime() - 15 * 60_000))).toBe('wait')
      expect(run.getTime() - due.getTime()).toBeLessThan(15 * 60_000)
    }
  })
})

describe('tracker reminders', () => {
  const t = (trackerId: string, reminderHour: number | null, enabled = true) => ({ trackerId, name: trackerId, enabled, reminderHour })
  it('lists switched-on trackers set to this hour that are not logged today', () => {
    const trackers = [t('water', 20), t('sleep', 20), t('mood', 21), t('steps', 20, false), t('word', null)]
    expect(trackersToRemind(trackers, new Set(['sleep']), 20).map((x) => x.trackerId)).toEqual(['water'])
    expect(trackersToRemind(trackers, new Set(), 21).map((x) => x.trackerId)).toEqual(['mood'])
    expect(trackersToRemind(trackers, new Set(['water', 'sleep']), 20)).toEqual([])
    expect(trackersToRemind(trackers, new Set(), 7)).toEqual([])
  })
})
