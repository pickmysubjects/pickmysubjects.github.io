import { evaluateField, referencedSubjects } from './expr'
import { componentCourse, findCourse } from './courseRules'
import { isGraduateCode } from './graduateCourses'
import type { Dataset } from './schema'

/** How a subject matters to a major or specialisation. */
export interface SubjectRole {
  component: string
  title: string
  kind: 'major' | 'specialisation' | 'minor'
  /** core: compulsory; option: one of a list to choose from; pathway: a prerequisite on the way to a core or option subject. */
  role: 'core' | 'option' | 'pathway' | 'route'
  /** pathway: can't be skipped on the way to `via`; route: one of several ways to it. */
  via?: string
}

const PATHWAY_DEPTH = 3

/**
 * Majors and specialisations of `course` that list this subject, or need it
 * (through up to three prerequisite steps) before one of their subjects.
 */
export function subjectRoles(data: Dataset, code: string, course: string): SubjectRole[] {
  const out: SubjectRole[] = []
  for (const sets of componentSets(data, course)) {
    const role = roleIn(data, code, course, sets)
    if (role) out.push(role)
  }
  return out
}

/** Majors and specialisations of `course` that list this subject outright: compulsory, or one of a choice. */
export function directRoles(data: Dataset, code: string, course: string): SubjectRole[] {
  return componentSets(data, course).flatMap(({ c, core, options }): SubjectRole[] => {
    const base = { component: c.id, title: c.title, kind: c.kind }
    return core.has(code) ? [{ ...base, role: 'core' as const }] : options.has(code) ? [{ ...base, role: 'option' as const }] : []
  })
}

/**
 * Every master's course's specialisations that take this subject outright, an entry program's
 * copies (MC-IT 200/150/100) once, named with their course ("Information Technology: Artificial
 * Intelligence"). Compulsory wins over a choice when the copies differ.
 */
export function masterRoles(data: Dataset, code: string): SubjectRole[] {
  const seen = new Map<string, SubjectRole>()
  const courses = [...new Set(data.courses.map((c) => c.code).filter(isGraduateCode))].sort((a, b) => b.localeCompare(a))
  for (const course of courses) {
    const name = (data.courses.find((c) => c.code === course)?.title ?? course).replace(/\s*\(.*\)$/, '').replace(/^Master of /, '')
    for (const role of directRoles(data, code, course)) {
      const title = `${name}: ${role.title}`
      const had = seen.get(title)
      if (!had || (had.role === 'option' && role.role === 'core')) seen.set(title, { ...role, title })
    }
  }
  return [...seen.values()]
}

/** The subject's role in one component (as subjectRoles gives it), if any. */
function roleIn(data: Dataset, code: string, course: string, { c, core, options, all }: ComponentSets): SubjectRole | undefined {
  const base = { component: c.id, title: c.title, kind: c.kind }
  if (core.has(code)) return { ...base, role: 'core' }
  if (options.has(code)) return { ...base, role: 'option' }
  const blocked = blockedWithout(data, code, course)
  // Prefer leading to a compulsory subject over an option.
  const needed = all.filter((x) => blocked.has(x)).sort()
  const via = needed.find((x) => core.has(x)) ?? needed[0]
  if (via) return { ...base, role: 'pathway', via }
  const route = leadsTo(data, code, [...core]) ?? leadsTo(data, code, [...options])
  if (route) return { ...base, role: 'route', via: route }
  return undefined
}

type ComponentSets = { c: Dataset['components'][number]; core: Set<string>; options: Set<string>; all: string[] }
const COMPONENT_SETS = new WeakMap<Dataset, Map<string, ComponentSets[]>>()
/** Each of the course's components with its core (every route needs it) and option subjects, once per dataset. */
function componentSets(data: Dataset, course: string): ComponentSets[] {
  let cache = COMPONENT_SETS.get(data)
  if (!cache) COMPONENT_SETS.set(data, (cache = new Map()))
  const hit = cache.get(course)
  if (hit) return hit
  const out: ComponentSets[] = []
  for (const c of data.components) {
    if (c.course !== componentCourse(data, course) || c.requirements === 'unknown') continue
    // Across every route: core if every route needs it, otherwise one way through.
    const lists = c.routes ? c.routes.map((r) => r.requirements) : [c.requirements]
    const allOf = (reqs: typeof c.requirements & unknown[]) => new Set(reqs.flatMap((r) => ('all' in r ? r.all : [])))
    const cores = lists.map(allOf)
    const core = new Set([...cores[0]!].filter((x) => cores.every((q) => q.has(x))))
    const options = new Set(lists.flatMap((reqs) => reqs.flatMap((r) => ('all' in r ? r.all : r.choose.from))).filter((x) => !core.has(x)))
    out.push({ c, core, options, all: [...core, ...options] })
  }
  cache.set(course, out)
  return out
}

/** The first of `targets` whose prerequisites reach `code` within a few steps. */
/** The target this subject reaches in the fewest prerequisite steps (COMP20003 → COMP30023). */
function leadsTo(data: Dataset, code: string, targets: string[]): string | undefined {
  let best: { target: string; steps: number } | undefined
  for (const target of [...targets].sort()) {
    const steps = ancestors(data, target).get(code)
    if (steps !== undefined && (!best || steps < best.steps)) best = { target, steps }
  }
  return best?.target
}

const REFS = new WeakMap<Dataset, Map<string, string[]>>()
/** Subjects named in a subject's prerequisites, worked out once per dataset. */
function prereqRefs(data: Dataset, code: string): string[] {
  let cache = REFS.get(data)
  if (!cache) REFS.set(data, (cache = new Map()))
  let out = cache.get(code)
  if (!out) {
    const s = data.subjects[code]
    cache.set(code, (out = s ? referencedSubjects(s.prerequisites) : []))
  }
  return out
}

const ANCESTORS = new WeakMap<Dataset, Map<string, Map<string, number>>>()
/** Everything within PATHWAY_DEPTH prerequisite steps of a subject, with how many steps (cached). */
function ancestors(data: Dataset, target: string): Map<string, number> {
  let cache = ANCESTORS.get(data)
  if (!cache) ANCESTORS.set(data, (cache = new Map()))
  let seen = cache.get(target)
  if (seen) return seen
  seen = new Map([[target, 0]])
  let frontier = [target]
  for (let depth = 0; depth < PATHWAY_DEPTH && frontier.length; depth++) {
    const next: string[] = []
    for (const c of frontier) {
      for (const r of prereqRefs(data, c)) {
        if (!seen.has(r)) {
          seen.set(r, depth + 1)
          next.push(r)
        }
      }
    }
    frontier = next
  }
  seen.delete(target)
  cache.set(target, seen)
  return seen
}

const DEPENDENTS = new WeakMap<Dataset, Map<string, string[]>>()
/** Subjects whose prerequisites name `code` (the reverse of prereqRefs), built once per dataset. */
function dependents(data: Dataset, code: string): string[] {
  let index = DEPENDENTS.get(data)
  if (!index) {
    index = new Map()
    for (const c of Object.keys(data.subjects)) for (const r of prereqRefs(data, c)) index.set(r, [...(index.get(r) ?? []), c])
    DEPENDENTS.set(data, index)
  }
  return index.get(code) ?? []
}

const BLOCKED = new WeakMap<Dataset, Map<string, Set<string>>>()

/**
 * Subjects that can't be taken at all without `code`: their prerequisites fail
 * when it (and anything that itself needs it) is missing. Unknown or manual
 * conditions count as passable, so this errs towards "not required".
 */
function blockedWithout(data: Dataset, code: string, course: string): Set<string> {
  // Worked out once per dataset, subject and course: every major's overview asks again for the
  // same earlier subjects, and the stress check reads every major of two courses (seconds, uncached).
  let cache = BLOCKED.get(data)
  if (!cache) BLOCKED.set(data, (cache = new Map()))
  const key = `${course}|${code}`
  const hit = cache.get(key)
  if (hit) return hit
  // Only subjects whose prerequisites name a blocked one can fail, so walk out from `code` through
  // the subjects that name it (worked out once per dataset), re-checking each as its references
  // drop out, instead of rescanning every subject until nothing changes. Same result, far less work.
  const blocked = new Set([code])
  const completed = new Set(Object.keys(data.subjects))
  completed.delete(code)
  const queue = [code]
  while (queue.length) {
    const gone = queue.pop()!
    for (const d of dependents(data, gone)) {
      if (blocked.has(d)) continue
      const s = data.subjects[d]
      if (!s) continue
      if (evaluateField(s.prerequisites, { completed, subjects: data.subjects, admittedCourse: course }).status === 'fail') {
        blocked.add(d)
        completed.delete(d)
        queue.push(d)
      }
    }
  }
  blocked.delete(code)
  cache.set(key, blocked)
  return blocked
}

export interface MajorOverview {
  /** Level-3 subjects every student of the major takes. */
  core: string[]
  /** Pick `points` from `from`. */
  choices: { points: number; from: string[] }[]
  /** Earlier subjects the major can't be done without, with one subject each leads to. */
  pathway: { code: string; via: string }[]
  /** Earlier subjects that are one of several ways in. */
  routes: { code: string; via: string }[]
  /** A major with entry points: their names, the first being the one shown. */
  entryRoutes: { title: string; note?: string }[]
  /** Some listed subject, or a subject its prerequisites name, isn't in our data (or its prerequisites aren't recorded). */
  gaps: boolean
}

const OVERVIEWS = new WeakMap<Dataset, Map<string, MajorOverview | null>>()

/** What a major or specialisation asks for, including the earlier subjects on the way in. */
export function majorOverview(data: Dataset, id: string, course: string): MajorOverview | null {
  // Read by every suggestion list (the major's nudge), the plan's stress check and the plan
  // builder: worked out once per dataset. Callers only read it.
  let cache = OVERVIEWS.get(data)
  if (!cache) OVERVIEWS.set(data, (cache = new Map()))
  const key = `${course}|${id}`
  if (!cache.has(key)) cache.set(key, overviewOf(data, id, course))
  return cache.get(key)!
}

function overviewOf(data: Dataset, id: string, course: string): MajorOverview | null {
  const c = data.components.find((x) => x.id === id && x.course === componentCourse(data, course))
  if (!c || c.requirements === 'unknown') return null
  const core = [...new Set(c.requirements.flatMap((r) => ('all' in r ? r.all : [])))].sort()
  const choices = c.requirements.flatMap((r) => ('choose' in r ? [{ points: r.choose.points, from: [...r.choose.from].sort() }] : []))
  const listed = new Set([...core, ...choices.flatMap((x) => x.from)])
  const pathway: MajorOverview['pathway'] = []
  const routes: MajorOverview['routes'] = []
  // Cheap test first: only subjects some listed subject's prerequisites reach (within the pathway
  // depth) are worth the full check; gathered once instead of asking per subject.
  const mine = componentSets(data, course).filter((x) => x.c.id === id)
  const reach = new Set<string>()
  for (const target of listed) for (const code of ancestors(data, target).keys()) reach.add(code)
  for (const s of Object.values(data.subjects)) {
    if (listed.has(s.code) || !reach.has(s.code)) continue
    // Only this component's role: the same as subjectRoles(...).find for it, without working out
    // every other major's (the stress check reads every Science major's overview).
    let role: SubjectRole | undefined
    for (const sets of mine) if ((role = roleIn(data, s.code, course, sets))) break
    if (role?.role === 'pathway' && role.via) pathway.push({ code: s.code, via: role.via })
    else if (role?.role === 'route' && role.via) routes.push({ code: s.code, via: role.via })
  }
  const byCode = (a: { code: string }, b: { code: string }) => a.code.localeCompare(b.code)
  const known = (code: string) => !!data.subjects[code] && data.subjects[code]!.prerequisites !== 'unknown'
  const gaps = [...listed].some((code) => !known(code) || prereqRefs(data, code).some((ref) => !data.subjects[ref]))
  return { core, choices, pathway: pathway.sort(byCode), routes: routes.sort(byCode), entryRoutes: (c.routes ?? []).map((r) => ({ title: r.title, note: r.note })), gaps }
}

/** Subjects two majors share anywhere in their overview (core, choices or pathway). */
export function sharedSubjects(a: MajorOverview, b: MajorOverview): string[] {
  const all = (o: MajorOverview) =>
    new Set([...o.core, ...o.choices.flatMap((c) => c.from), ...o.pathway.map((p) => p.code)])
  const bs = all(b)
  return [...all(a)].filter((x) => bs.has(x)).sort()
}

/**
 * Which subjects a plan must have, and which are picks from a major's lists: the course's
 * compulsory subjects, plus the core and unavoidable earlier subjects of the chosen major
 * and specialisation.
 */
export function planRoles(
  data: Dataset,
  course: string,
  courseYear: number,
  components: string[],
): { required: Set<string>; options: Set<string> } {
  const required = new Set<string>()
  const options = new Set<string>()
  const c = findCourse(data, course, courseYear)
  for (const rule of c?.rules ?? []) if (rule.kind === 'compulsory') rule.subjects.forEach((s) => required.add(s))
  for (const id of components.filter(Boolean)) {
    const o = majorOverview(data, id, course)
    if (!o) continue
    o.core.forEach((s) => required.add(s))
    o.pathway.forEach((p) => required.add(p.code))
    o.choices.flatMap((x) => x.from).forEach((s) => options.add(s))
  }
  for (const s of required) options.delete(s)
  return { required, options }
}

/**
 * Majors, minors and specialisations whose id or title shares a word with `id`, best first: what a
 * mistyped or shortened address (/majors/chemistry) most likely meant. Empty when nothing shares one.
 */
export function closeComponents<T extends { id: string; title: string }>(components: readonly T[], id: string, limit = 6): T[] {
  const words = (x: string) => x.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2)
  const want = new Set(words(id))
  if (!want.size) return []
  return components
    .map((c) => {
      const have = new Set([...words(c.id), ...words(c.title)])
      return { c, n: [...want].filter((w) => have.has(w)).length }
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.c.id.length - b.c.id.length || a.c.title.localeCompare(b.c.title))
    .slice(0, limit)
    .map((x) => x.c)
}
