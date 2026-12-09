import { usePersisted } from '@/composables/usePersisted'

/** How many pages "Recently viewed" keeps. */
export const RECENT_MAX = 6

// Only the pages students come back to: a subject or a major/course page.
const RECENT_PATH = /^(subject\/[A-Z]{4}\d{5}|majors\/[a-z0-9-]+)$/

/** The list with `path` moved to the front, once, at most RECENT_MAX long. Exported for tests. */
export function addRecent(list: readonly string[], path: string): string[] {
  if (!RECENT_PATH.test(path)) return [...list]
  return [path, ...list.filter((p) => p !== path)].slice(0, RECENT_MAX)
}

/** The page address a route stands for in the list, or null for pages it doesn't keep. */
export function recentPath(view: string, param: string): string | null {
  const path = view === 'subject' ? `subject/${param.toUpperCase()}` : view === 'majors' && param ? `majors/${param}` : ''
  return RECENT_PATH.test(path) ? path : null
}

const clean = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((p): p is string => typeof p === 'string' && RECENT_PATH.test(p)).slice(0, RECENT_MAX) : [])

/**
 * Subject and course pages the student opened lately, newest first, for the search's empty state.
 * Kept in this browser only.
 */
export function useRecentPages() {
  const recent = usePersisted<string[]>('sc:recent', [], clean)
  function remember(view: string, param: string): void {
    const path = recentPath(view, param)
    if (path && recent.value[0] !== path) recent.value = addRecent(recent.value, path)
  }
  return { recent, remember }
}
