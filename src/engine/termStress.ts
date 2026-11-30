import type { Profile } from './recommend'
import { componentCourse } from './courseRules'
import { discussionVerdict, type Dataset, type Skill, type Subject } from './schema'
import { prerequisiteRoute } from './expr'
import { planRoles } from './roles'
import { MARKING_SKILLS, skillsOf, WEAK_MARK } from './skills'

import { termsWithCarried } from './yearLong'
import type { PlanTerm } from './plan'

export { skillsOf }

/**
 * How hard one semester's subjects are to carry together.
 *
 * Credit points say little about workload (Pardos & Borchers, "Credit hours is not enough",
 * 2023), so a semester is checked against a few plain rules, each one something a student
 * would recognise and each said back to them in one sentence:
 *
 * - your weak spot: two or more subjects leaning on a skill the student is weak at (their
 *   own rating, or low past marks); three or more counts twice;
 * - busy weeks: 20+ class hours a week, or two subjects students rate as a heavy workload;
 * - busy all semester: three or more subjects marked mostly on coursework (assignments due
 *   week after week);
 * - exam crunch: three or more subjects decided mostly by the final exam;
 * - many deadlines: 18+ assessment tasks across the semester (most have about 14). The number of
 *   assignments, and how bunched they are, predicts felt workload better than credit points do
 *   (Pardos, Borchers & Yu 2023, "Credit hours is not enough");
 * - project pile-up: three or more programming subjects each with a sizeable project or
 *   assignment (20%+), so from about week 4 there is always code due;
 * - rated hard: two or more subjects students rate hard.
 *
 * "Students say": our own ratings once three people have given them, else what the public
 * review summary says (heavy workload / hard), so a semester can be judged before anyone rates.
 *
 * One rule is a heavy semester, two a very heavy one. A subject can be light week to week and
 * brutal at exam time, or the other way round; the rules keep the two apart. Where we don't
 * know something (no ratings, no assessment), the rule stays quiet rather than guessing.
 *
 * Class hours alone aren't treated as workload: a lab subject has more of them, but the
 * University expects about ten hours a week per subject either way.
 */

export type StressLevel = 'ok' | 'heavy' | 'veryHeavy'

export interface StressReason {
  /** i18n key under `stress.` */
  key: 'stackWeak' | 'stackStruggle' | 'stackMarks' | 'hours' | 'hoursWork' | 'workload' | 'coursework' | 'exams' | 'deadlines' | 'projects' | 'hard'
  params: Record<string, string | number>
}

export interface TermStress {
  level: StressLevel
  reasons: StressReason[]
  /**
   * How close the semester is to tripping each rule (1 is the line on any one), added up.
   * For comparing semesters (balancing), not for showing.
   */
  score: number
}

/** Skills that wear you down when two subjects lean on them in the same semester. */
const STACKING: Skill[] = ['maths', 'programming', 'statistics', 'writing', 'lab']

/**
 * A past average below WEAK_MARK (skills.ts, shared with My page's levels) in a skill's subjects
 * counts as a weakness — from two or more marks; a single mark only when it's clearly low (one
 * bad semester says little).
 */
export { WEAK_MARK }
const WEAK_SINGLE_MARK = 55
/** Typical weekly class hours when a subject's aren't recorded. */
const DEFAULT_HOURS = 3.5
/** Weekly class hours that make busy weeks (most full-time semesters have 14–17). */
const HOURS_RULE = 20
/** How much an hour of work or other fixed commitments weighs against an hour of class. */
const WORK_SHARE = 0.5
/**
 * Hours of paid work a week that don't count at all: a usual casual job. Students with one and a
 * normal semester told us (stress-hint feedback, Oct 2026) that "heavy" was wrong for them.
 */
const WORK_FREE = 10
/** A subject is decided by the exam from this final-exam share, and by coursework up to COURSEWORK_EXAM. */
const EXAM_HEAVY = 70
const COURSEWORK_EXAM = 40
/** How many exam-decided (or coursework-decided) subjects make a crunch. */
const CRUNCH_RULE = 3
/** Assessment tasks in one semester that make for many deadlines (the median semester has 14, the 95th percentile 17). */
const DEADLINES_RULE = 18
/** A project or assignment worth this much makes a subject's weeks busy; this many of them in code is a pile-up. */
const PROJECT_SHARE = 20
const PROJECTS_RULE = 3
/** A 1–5 rating that counts as hard / heavy, and how many such subjects trip the rule. */
const HIGH_RATING = 4
const RATED_RULE = 2
/** Ratings from fewer students than this are left out. */
const MIN_REVIEWS = 3

export interface StressOptions {
  /**
   * Per skill, the most subjects a semester can have on it before it counts as stacked
   * (default 1). planStress raises it when the plan can't spread them any thinner.
   */
  stackFloor?: Partial<Record<Skill, number>>
  /**
   * The student's course: a semester is judged against what is usual there, so a Design
   * student's studio semester isn't "heavy" just because a Science one would be.
   */
  course?: string
}

/** The course whose usual load the rule lines above are set for. */
const REFERENCE_COURSE = 'B-SCI'
/** No course is judged harsher than the reference, nor more than this much more leniently. */
const MAX_COURSE_FACTOR = 1.7

/** How much a course's own subjects carry, per rule: the average per subject. */
interface CourseLoad {
  hours: number
  tasks: number
  coursework: number
  exams: number
  projects: number
  workload: number
  hard: number
}
type CourseFactors = CourseLoad

const NO_FACTORS: CourseFactors = { hours: 1, tasks: 1, coursework: 1, exams: 1, projects: 1, workload: 1, hard: 1 }

/**
 * What a course's students typically take: its compulsory subjects and every major's core and
 * listed options (falling back to the subjects it counts as its own, outside breadth), then
 * per subject the average class hours, assessment tasks, and share that trips each rule.
 */
function courseLoad(data: Dataset, course: string): CourseLoad | null {
  const codes = new Set<string>()
  for (const m of data.components.filter((c) => c.kind === 'major' && c.course === componentCourse(data, course))) {
    const roles = planRoles(data, course, m.year, [m.id])
    for (const c of [...roles.required, ...roles.options]) codes.add(c)
  }
  let subjects = [...codes].map((c) => data.subjects[c]).filter((s): s is Subject => s !== undefined)
  if (!subjects.length)
    subjects = Object.values(data.subjects).filter((s) => {
      const c = s.categories[course]
      return c !== undefined && c !== 'breadth' && c !== 'core'
    })
  if (!subjects.length) return null
  const recorded = subjects.filter((s) => s.assessment)
  const share = (xs: Subject[], test: (s: Subject) => boolean) => (xs.length ? xs.filter(test).length / xs.length : 0)
  const rated = (s: Subject) => (s.signals && s.signals.reviews >= MIN_REVIEWS ? s.signals : undefined)
  return {
    hours: subjects.reduce((a, s) => a + (s.weeklyContactHours ?? DEFAULT_HOURS), 0) / subjects.length,
    tasks: recorded.length ? recorded.reduce((a, s) => a + (s.assessment?.length ?? 0), 0) / recorded.length : 0,
    coursework: share(recorded, (s) => examShare(s) <= COURSEWORK_EXAM),
    exams: share(recorded, (s) => examShare(s) >= EXAM_HEAVY),
    projects: share(recorded, (s) => skillsOf(s, data).includes('programming') && bigProject(s)),
    workload: share(subjects, (s) => heavyWorkload(s, rated(s))),
    hard: share(subjects, (s) => ratedHard(s, rated(s))),
  }
}

const factorCache = new WeakMap<Dataset['subjects'], Map<string, CourseFactors>>()
// The reference course's load is the same whichever course is being planned: a plan's own copy of
// the dataset (its assumed and credited subjects) keeps the same components, so it is worked out
// once per set of components, not once per copy (every Science major's overview, seconds).
const referenceCache = new WeakMap<Dataset['components'], CourseLoad | null>()
function referenceLoad(data: Dataset): CourseLoad | null {
  if (!referenceCache.has(data.components)) referenceCache.set(data.components, courseLoad(data, REFERENCE_COURSE))
  return referenceCache.get(data.components) ?? null
}


/**
 * Per rule, how much more a course's own subjects carry than the reference course's: that
 * rule's line moves up by as much, so "heavy" means heavy for that degree (an Arts semester of
 * essays is the norm there, not a crunch). Never below 1, so no degree is judged harsher than
 * Science, and at most MAX_COURSE_FACTOR. Weak-skill stacks are about the student and don't move.
 */
export function courseStressFactors(data: Dataset, course?: string): CourseFactors {
  // A course built on another (an extended Science) takes the same subjects: it is judged as that one.
  if (course) course = componentCourse(data, course)
  if (!course || course === REFERENCE_COURSE) return NO_FACTORS
  let byCourse = factorCache.get(data.subjects)
  if (!byCourse) factorCache.set(data.subjects, (byCourse = new Map()))
  let f = byCourse.get(course)
  if (!f) {
    const own = courseLoad(data, course)
    const ref = referenceLoad(data)
    if (!own || !ref) f = NO_FACTORS
    else {
      const ratio = (k: keyof CourseLoad) => (ref[k] > 0 ? Math.round(Math.min(MAX_COURSE_FACTOR, Math.max(1, own[k] / ref[k])) * 1000) / 1000 : 1)
      f = {
        hours: ratio('hours'),
        tasks: ratio('tasks'),
        coursework: ratio('coursework'),
        exams: ratio('exams'),
        projects: ratio('projects'),
        workload: ratio('workload'),
        hard: ratio('hard'),
      }
    }
    byCourse.set(course, f)
  }
  return f
}

/**
 * A rule's line in a course: the reference line scaled by the course's factor, rounded to a
 * whole count. The counts it is compared with are whole, so an unrounded 3 × 1.003 would need
 * a fourth subject; a course barely different from the reference keeps the reference's line.
 */
function line(rule: number, factor: number): number {
  return Math.round(rule * factor)
}

function bigProject(s: Subject): boolean {
  return (s.assessment ?? []).some((t) => (t.kind === 'project' || t.kind === 'assignment') && t.weight >= PROJECT_SHARE)
}

function heavyWorkload(s: Subject, r: Subject['signals'] | undefined): boolean {
  return r?.workload !== undefined ? r.workload >= HIGH_RATING : discussionVerdict(s.discussions, 'workload')?.value === 'heavy'
}

function ratedHard(s: Subject, r: Subject['signals'] | undefined): boolean {
  return r?.difficulty !== undefined ? r.difficulty >= HIGH_RATING : discussionVerdict(s.discussions, 'difficulty')?.value === 'hard'
}

export function termStress(codes: string[], data: Dataset, profile?: Profile, opts: StressOptions = {}): TermStress {
  const subjects = codes.map((c) => data.subjects[c]).filter((s): s is Subject => s !== undefined)
  const reasons: StressReason[] = []
  // Fewer than three subjects is a light (or part-time) semester.
  if (subjects.length < 3) return { level: 'ok', reasons, score: 0 }
  const list = (xs: Subject[]) => xs.map((s) => s.code).join(', ')
  let points = 0
  let score = 0
  // The lines below, moved to what is usual in the student's degree.
  const f = courseStressFactors(data, opts.course)

  // Your weak spot: subjects stacked on a skill the student is weak at.
  for (const skill of STACKING) {
    const on = subjects.filter((s) => skillsOf(s, data).includes(skill))
    if (on.length < 2) continue
    const self = profile?.skills[skill]
    const marks = self === undefined ? weakAverage(skill, data, profile) : null
    const params = { skill, codes: list(on), n: on.length }
    // "I struggle with it" (1) weighs more than "weaker" (2): two such subjects is already a lot.
    if (self === 1) reasons.push({ key: 'stackStruggle', params })
    else if (self !== undefined && self <= 2) reasons.push({ key: 'stackWeak', params })
    else if (marks !== null) reasons.push({ key: 'stackMarks', params: { ...params, mark: marks } })
    else continue
    // Balancing still sees every stack; only the label skips one the plan can't avoid.
    score += on.length - 1
    if (on.length <= (opts.stackFloor?.[skill] ?? 1)) reasons.pop()
    else points += on.length >= 3 || self === 1 ? 2 : 1
  }

  // Busy weeks: class hours, or students saying the workload is heavy.
  const hours = Math.round(subjects.reduce((a, s) => a + (s.weeklyContactHours ?? DEFAULT_HOURS), 0))
  const rated = (s: Subject) => (s.signals && s.signals.reviews >= MIN_REVIEWS ? s.signals : undefined)
  const heavyWork = subjects.filter((s) => heavyWorkload(s, rated(s)))
  // Paid work or other fixed hours take from the same week. Each hour counts as half a class hour:
  // a judgement, not a published rate, so a full-time-ish job tips a busy semester, not every one.
  const work = profile?.workHours ?? 0
  const workLoad = Math.max(0, work - WORK_FREE) * WORK_SHARE
  if (hours + workLoad >= line(HOURS_RULE, f.hours)) {
    points++
    // Ranked the way the total counts them: a subject without its hours counts the usual amount.
    const most = [...subjects].sort((a, b) => (b.weeklyContactHours ?? DEFAULT_HOURS) - (a.weeklyContactHours ?? DEFAULT_HOURS)).slice(0, 2)
    if (work > 0) reasons.push({ key: 'hoursWork', params: { hours, work, codes: list(most) } })
    else reasons.push({ key: 'hours', params: { hours, codes: list(most) } })
  } else if (heavyWork.length >= line(RATED_RULE, f.workload)) {
    points++
    reasons.push({ key: 'workload', params: { n: heavyWork.length, codes: list(heavyWork) } })
  }
  score += Math.max(0, (hours + workLoad - 16) / (HOURS_RULE - 16)) + heavyWork.length / RATED_RULE

  // Busy all semester, or all at the end.
  const recorded = subjects.filter((s) => s.assessment)
  const coursework = recorded.filter((s) => examShare(s) <= COURSEWORK_EXAM)
  const exams = recorded.filter((s) => examShare(s) >= EXAM_HEAVY)
  if (coursework.length >= line(CRUNCH_RULE, f.coursework)) {
    points++
    reasons.push({ key: 'coursework', params: { n: coursework.length, codes: list(coursework) } })
  }
  if (exams.length >= line(CRUNCH_RULE, f.exams)) {
    points++
    reasons.push({ key: 'exams', params: { n: exams.length, codes: list(exams) } })
  }
  score += coursework.length / CRUNCH_RULE + exams.length / CRUNCH_RULE

  // Many deadlines: every task is a date to meet, whatever it's worth.
  // A year-long subject's tasks are spread over both its semesters: half fall in each.
  const taskCount = (s: Subject) => (s.assessment?.length ?? 0) * (s.yearLong ? 0.5 : 1)
  const exact = recorded.reduce((n, s) => n + taskCount(s), 0)
  const tasks = Math.round(exact)
  const deadlineLine = line(DEADLINES_RULE, f.tasks)
  if (tasks >= deadlineLine) {
    points++
    // The subjects to move first: any one of these alone takes the semester under the line,
    // else the two with the most tasks.
    const byTasks = [...recorded].sort((a, b) => taskCount(b) - taskCount(a))
    const enough = byTasks.filter((s) => Math.round(exact - taskCount(s)) < deadlineLine)
    reasons.push({ key: 'deadlines', params: { n: tasks, codes: list(enough.length ? enough : byTasks.slice(0, 2)) } })
  }
  score += Math.max(0, (tasks - 14) / (DEADLINES_RULE - 14))

  // Project pile-up: deadlines from several coding subjects landing in the same weeks.
  const projects = recorded.filter((s) => skillsOf(s, data).includes('programming') && bigProject(s))
  // Someone strong at programming (5) takes one more coding project in their stride.
  const projectLine = PROJECTS_RULE + (profile?.skills.programming === 5 ? 1 : 0)
  if (projects.length >= line(projectLine, f.projects)) {
    points++
    reasons.push({ key: 'projects', params: { n: projects.length, codes: list(projects) } })
  }
  score += projects.length / projectLine

  // Rated hard, unless the student says they're strong at what the subject leans on.
  const strong = (s: Subject) => {
    // How it's marked only counts once the student has said how they do with exams or group work.
    const own = skillsOf(s, data)
      .filter((k) => !MARKING_SKILLS.includes(k) || profile?.skills[k] !== undefined)
      .map((k) => profile?.skills[k])
    return own.length > 0 && own.every((x) => x !== undefined && x >= 4)
  }
  const hard = subjects.filter((s) => ratedHard(s, rated(s)) && !strong(s))
  if (hard.length >= line(RATED_RULE, f.hard)) {
    points++
    reasons.push({ key: 'hard', params: { n: hard.length, codes: list(hard) } })
  }
  score += hard.length / RATED_RULE

  const level: StressLevel = points >= 2 ? 'veryHeavy' : points === 1 ? 'heavy' : 'ok'
  return { level, reasons, score: Math.round(score * 1000) / 1000 }
}

/** A weak skill the plan leans on in every semester, so no amount of moving spreads it out. */
export interface UnavoidableStack {
  skill: Skill
  /** Subjects in the plan on it. */
  total: number
  /** The fewest per full semester it can be spread to. */
  perTerm: number
}

/**
 * Every semester's load, judged as part of the whole plan: when the degree itself puts more
 * subjects on a weak skill than there are semesters (a maths major who rates maths weak), two
 * per semester is as spread as it gets — said once for the plan, not as a warning on each term.
 */
export function planStress(
  terms: string[][],
  data: Dataset,
  profile?: Profile,
  /**
   * Subjects the plan can't do without (compulsory, or picked from a major's list). Only these
   * count towards "unavoidable": a free elective on the weak skill could be swapped for another.
   */
  fixed?: Set<string>,
  /** The student's course, so each semester is judged against what is usual there. */
  course?: string,
): { terms: TermStress[]; unavoidable: UnavoidableStack[] } {
  const unavoidable = unavoidableStacks(terms, data, profile, fixed)
  const stackFloor = Object.fromEntries(unavoidable.map((u) => [u.skill, u.perTerm])) as Partial<Record<Skill, number>>
  return { terms: terms.map((t) => termStress(t, data, profile, { stackFloor, course })), unavoidable }
}

/** Weak skills the plan's fixed subjects put at two or more on every full semester (each term's subjects, carried halves included). */
export function unavoidableStacks(terms: string[][], data: Dataset, profile?: Profile, fixed?: Set<string>): UnavoidableStack[] {
  const full = terms.filter((t) => t.length >= 3)
  const weak = weakSkills(data, profile)
  const unavoidable: UnavoidableStack[] = []
  for (const skill of weak) {
    const total = full.flat().filter((c) => {
      const s = data.subjects[c]
      return s !== undefined && (!fixed || fixed.has(c)) && skillsOf(s, data).includes(skill)
    }).length
    // Seven maths subjects over six semesters puts two together once, not in every semester:
    // only when every semester must carry two (or three) is that many a given.
    const perTerm = full.length ? Math.floor(total / full.length) : 0
    if (perTerm >= 2) {
      unavoidable.push({ skill, total, perTerm })
    }
  }
  return unavoidable
}

/**
 * One term judged the way the plan shows it: with the second half of year-long subjects carried
 * into its Semester 2, and the plan's unavoidable weak-skill stacks not counted against it.
 * Everything that compares or moves subjects between terms uses this, so it never disagrees with the UI.
 */
export function termStressInPlan(
  terms: readonly Pick<PlanTerm, 'year' | 'period' | 'subjects'>[],
  index: number,
  data: Dataset,
  profile: Profile | undefined,
  ctx: { fixed?: Set<string>; course?: string },
): TermStress {
  const all = termsWithCarried(terms, data)
  const stackFloor = Object.fromEntries(unavoidableStacks(all, data, profile, ctx.fixed).map((u) => [u.skill, u.perTerm])) as Partial<Record<Skill, number>>
  return termStress(all[index] ?? [], data, profile, { stackFloor, course: ctx.course })
}

/** Every term of a plan judged as termStressInPlan does, with the plan-wide part worked out once. */
export function termStressesInPlan(
  terms: readonly Pick<PlanTerm, 'year' | 'period' | 'subjects'>[],
  data: Dataset,
  profile: Profile | undefined,
  ctx: { fixed?: Set<string>; course?: string },
): TermStress[] {
  return planStress(termsWithCarried(terms, data), data, profile, ctx.fixed, ctx.course).terms
}

function examShare(s: Subject): number {
  return (s.assessment ?? []).filter((t) => t.kind === 'exam').reduce((sum, t) => sum + t.weight, 0)
}

/** Skills the student is weak at: rated 1–2 themselves, or (unrated) a past average below WEAK_MARK. */
export function weakSkills(data: Dataset, profile?: Profile): Set<Skill> {
  const weak = new Set<Skill>()
  for (const skill of STACKING) {
    const self = profile?.skills[skill]
    if (self !== undefined ? self <= 2 : weakAverage(skill, data, profile) !== null) weak.add(skill)
  }
  return weak
}

/** The student's past average in a skill's subjects when it marks a weakness, else null. */
function weakAverage(skill: Skill, data: Dataset, profile?: Profile): number | null {
  const marks = pastMarks(skill, data, profile)
  if (!marks.length) return null
  const avg = Math.round(marks.reduce((a, b) => a + b, 0) / marks.length)
  return avg < (marks.length >= 2 ? WEAK_MARK : WEAK_SINGLE_MARK) ? avg : null
}

/**
 * The student's marks in past subjects that lean on this skill: one per subject, a retake as the
 * average of its attempts (as skillsFromMarks and the predictions read them).
 */
function pastMarks(skill: Skill, data: Dataset, profile?: Profile): number[] {
  const attempts = new Map<string, number[]>()
  for (const r of profile?.results ?? []) {
    const s = data.subjects[r.code]
    if (r.mark === undefined || s === undefined || s.passFail || !skillsOf(s, data).includes(skill)) continue
    attempts.set(r.code, [...(attempts.get(r.code) ?? []), r.mark])
  }
  return [...attempts.values()].map((ms) => ms.reduce((a, b) => a + b, 0) / ms.length)
}

/**
 * The degree's own subjects plus the planned ones on the way to them: a first-year subject a
 * required third-year one depends on is as fixed as the third-year one.
 */
export function requiredWithPrerequisites(
  fixed: Set<string>,
  planned: string[],
  subjects: Dataset['subjects'],
  course: string,
): Set<string> {
  const inPlan = new Set(planned)
  const out = new Set(fixed)
  // A planned prerequisite stops the route there, so walk on from each one found.
  const queue = [...fixed].filter((c) => inPlan.has(c))
  while (queue.length) {
    const code = queue.pop() as string
    for (const c of prerequisiteRoute(code, subjects, course, inPlan)) {
      if (inPlan.has(c) && !out.has(c)) {
        out.add(c)
        queue.push(c)
      }
    }
  }
  return out
}
