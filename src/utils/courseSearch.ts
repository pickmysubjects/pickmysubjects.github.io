import { fold } from '@/components/layout/featureIndex'
import type { StudyLevel } from '@/composables/useStudyLevel'

/**
 * Majors, minors, specialisations and courses for the site search. Each item carries its name,
 * the line under it (the degree or course it belongs to) and extra words that say what it is
 * (bachelor's or master's, major or minor, graduate certificate…), in the page's language and
 * English, so "data science", "硕士" or "graduate certificate" all find something.
 */
export interface CourseItem {
  /** The page under majors/. */
  id: string
  name: string
  line: string
  side: StudyLevel
  extra: readonly string[]
}

/**
 * The items matching a query, best first: every word must appear in the name, the line or the
 * extra words. A name that is or starts with the query ranks first, and this side's items come
 * before the other side's (opening one switches the site to its side).
 */
export function searchCourses(items: readonly CourseItem[], query: string, side: StudyLevel, limit = 5): CourseItem[] {
  const q = fold(query)
  if (!q) return []
  const words = q.split(' ')
  const hits: { item: CourseItem; score: number }[] = []
  for (const item of items) {
    const name = fold(item.name)
    const line = fold(item.line)
    const all = [name, line, ...item.extra.map(fold)].join(' | ')
    if (!words.every((w) => all.includes(w))) continue
    let score = name === q ? 100 : name.startsWith(q) ? 80 : name.includes(q) ? 60 : line.includes(q) ? 40 : 20
    if (item.side === side) score += 50
    hits.push({ item, score })
  }
  // One row per name and course: a master's entry programs (MC-IT 200, 150, 100) share both.
  const seen = new Set<string>()
  return hits
    .sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name, 'en'))
    .filter(({ item }) => {
      const key = `${fold(item.name)}|${fold(item.line)}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, limit)
    .map((h) => h.item)
}
