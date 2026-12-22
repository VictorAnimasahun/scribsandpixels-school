// Copies what the Supabase edge functions share with the app into
// supabase/functions/_shared: the domain logic (pacing, streaks) and a
// manifest of each course without the lesson bodies.
//
// Run after changing src/domain or course content:  npm run sync:functions

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { buildCourse } from '../src/content/buildCourse.ts'
import { fullstackMl } from '../src/content/courses/fullstack-ml/course.ts'
import { lengthFromOverview, titleFromOverview } from '../src/content/overviewPhases.ts'
import type { Course } from '../src/content/types.ts'

const root = join(import.meta.dirname, '..')
const shared = join(root, 'supabase/functions/_shared')

for (const file of ['src/content/types.ts', 'src/domain/progress.ts', 'src/domain/reminders.ts', 'src/domain/streak.ts']) {
  const target = join(shared, file)
  mkdirSync(dirname(target), { recursive: true })
  copyFileSync(join(root, file), target)
}

// Every course folder with written weeks, as the app's catalog finds them (src/content/catalog.ts).
// A course with a course.ts uses it; the others (French, Excel, Machine Learning) take their
// title and length from overview.md, which is all the emails need of them.
const withCourseTs: Record<string, Omit<Course, 'weeks'>> = { [fullstackMl.slug]: fullstackMl }
const coursesDir = join(root, 'src/content/courses')
const slugs = readdirSync(coursesDir).filter((slug) => existsSync(join(coursesDir, slug, 'weeks'))).sort()

const courses = slugs.map((slug) => {
  const weeksDir = `src/content/courses/${slug}/weeks`
  const files = Object.fromEntries(
    readdirSync(join(root, weeksDir))
      .filter((name) => name.endsWith('.md'))
      .map((name) => [join(weeksDir, name), readFileSync(join(root, weeksDir, name), 'utf8')]),
  )
  const overviewPath = join(coursesDir, slug, 'overview.md')
  const overview = existsSync(overviewPath) ? readFileSync(overviewPath, 'utf8') : ''
  const lastWeek = Math.max(0, ...Object.keys(files).map((f) => Number(f.match(/week-(\d+)\.md$/)?.[1] ?? 0)))
  const meta: Omit<Course, 'weeks'> = withCourseTs[slug] ?? {
    slug, title: titleFromOverview(overview) ?? slug, designedFor: '', goal: '',
    totalWeeks: lengthFromOverview(overview, lastWeek),
    dailyStructure: [], sunday: '', rules: [], resources: [], phases: [], outlines: [],
  }
  const course = buildCourse(meta, files)
  // Emails only need titles, topics and block names: drop lesson bodies, week resources and the
  // review questions to keep the bundle small.
  return {
    ...course,
    weeks: course.weeks.map((week) => ({
      ...week,
      resources: [],
      quiz: [],
      days: week.days.map((day) => ({ ...day, blocks: day.blocks.map((block) => ({ ...block, body: '' })) })),
    })),
  }
})

writeFileSync(join(shared, 'courses.json'), JSON.stringify(courses, null, 2) + '\n')
console.log(`Synced ${courses.length} course(s) and domain logic to supabase/functions/_shared`)
