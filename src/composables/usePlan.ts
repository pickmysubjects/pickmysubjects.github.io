import { offerInstall } from '@/utils/install'
import { trackEvent } from '@/utils/analytics'
import { computed } from 'vue'
import {
  checkCourse,
  checkTerms,
  chosenLoad,
  componentCourse,
  findCourse,
  latestCourse,
  generatePlan,
  offeredIn,
  recordedLoads,
  fitsLoad,
  termShare,
  referencedSubjects,
  passedCodes, retakeCodes,
  marksForConditions,
  exactWam,
  planStart,
  upcomingStart,
  isUpcoming,
  isFail,
  termKey,
  standardTerms,
  type Dataset,
  type Period,
  type Plan,
  type PlanTerm,
  type Note,
  defaultCourse,
  type Relief,
  type Profile,
} from '@/engine'
import { activePlan, books, commencementYear, type PlanSetup, type PlanState, type SavedPlan } from './planStore'
import { bookOf, planBody } from '@/utils/planBook'
import { useDataset } from './useDataset'
import { useBachelorRecord, useProfile } from './useProfile'
import { isDone, recordMarks, unstaleRecord } from '@/utils/pastTerms'
import { usePersisted } from './usePersisted'
import { cloneJson } from '@/utils/clone'
import { defaultState } from './planDefaults'

export { defaultState } from './planDefaults'
import { majorGroupOf } from '@/utils/majorGroups'

export type { PlanSetup } from './planStore'


/** Points a semester: full-time unless the student chose part-time. */
const FULL_LOAD = 50

/**
 * A master's plan by a UniMelb graduate: the bachelor's passed subjects, which meet prerequisites
 * and non-allowed lists but never count towards the master's. Undefined otherwise (the bachelor's
 * side never records a background).
 */
export function priorStudyFor(setup: PlanSetup, passed: string[] | undefined): string[] | undefined {
  return setup.background?.where === 'unimelb' && passed?.length ? passed : undefined
}

/** A saved plan as the engine reads it, with the student's record (shared by every plan). */
export function planFor(state: PlanState, profile: Profile, data: Dataset, priorStudy?: string[]): Plan {
  return {
    course: state.setup.course,
    courseYear: commencementYear(state.setup, profile.results),
    major: state.setup.major || undefined,
    // A second major only alongside a first.
    major2: (state.setup.major && state.setup.major2) || undefined,
    specialisation: state.setup.specialisation || undefined,
    minors: state.setup.minors ?? [],
    diploma: state.setup.diploma || undefined,
    diplomaStream: (state.setup.diploma && state.setup.diplomaStream) || undefined,
    // Done only: a graded subject on the record with no mark isn't (see isDone).
    completed: passedCodes(profile.results, data.subjects),
    retakes: retakeCodes(profile.results, data.subjects),
    ...(profile.credit?.length ? { credit: profile.credit } : {}),
    ...(priorStudy?.length ? { priorStudy } : {}),
    terms: state.terms,
    international: state.setup.international === true,
    ...(state.setup.load !== undefined ? { load: state.setup.load } : {}),
    confirmed: profile.confirmed ?? [],
    recordedLoad: recordedLoads(profile.results, data),
    marks: marksForConditions(profile.results, data),
    wam: exactWam(profile.results, data),
    ...(state.countsAs && Object.keys(state.countsAs).length ? { countsAs: state.countsAs } : {}),
  }
}

// Set once the record was cleaned of the old build's unmarked copies (see unstaleRecord).
const unstaled = usePersisted<boolean>('sc:record-unstaled', false)

export function usePlan() {
  const { name, data } = useDataset()
  const { profile, setResults } = useProfile()

  // The open plan (Plan A, B…); the others wait in the book.
  const current = computed<SavedPlan | undefined>(() => activePlan(books.value[name.value]))
  // No plan yet: the empty terms start where the default setup does (the next semester).
  const state = computed<PlanState>(() => current.value ?? defaultState(data.value))

  const bachelor = useBachelorRecord()
  const priorStudy = computed(() => priorStudyFor(state.value.setup, bachelor.value?.passed))
  const plan = computed<Plan>(() => planFor(state.value, profile.value, data.value, priorStudy.value))

  const course = computed(() => findCourse(data.value, plan.value.course, plan.value.courseYear))
  // Points a semester this plan is built for: the student's part-time choice, else the course's standard.
  const load = computed(() => chosenLoad(state.value.setup.load, course.value))
  const termIssues = computed(() => checkTerms(plan.value, data.value, course.value?.standardLoad))
  const courseCheck = computed(() => checkCourse(plan.value, data.value))
  const plannedCodes = computed(() => state.value.terms.flatMap((t) => t.subjects))
  const isEmpty = computed(() => plannedCodes.value.length === 0)
  // Answered the questions, or built a plan with them before this was recorded (it left notes).
  const setupChosen = computed(() => state.value.setup.confirmed === true || state.value.notes.length > 0)
  // The degree alone is known: picked on its own (Find subjects asks for it), or with the rest.
  const courseChosen = computed(() => setupChosen.value || current.value !== undefined)

  /** Write the open plan (its body, and the plans for other degrees it keeps aside). */
  function put(body: PlanState, kept = current.value?.kept): void {
    const book = books.value[name.value] ?? bookOf(state.value)
    const id = activePlan(book)!.id
    const plans = book.plans.map((p) => {
      if (p.id !== id) return p
      // countsAs lives in the body: dropped here too, or an override the student removed would survive.
      const { kept: _old, countsAs: _counts, ...meta } = p
      return { ...meta, ...planBody(body), ...(kept && Object.keys(kept).length ? { kept } : {}) }
    })
    books.value = { ...books.value, [name.value]: { active: id, plans } }
  }

  function save(change: (s: PlanState) => PlanState): void {
    const before = state.value.terms
    const next = change(cloneJson(planBody(state.value)))
    // A semester that has begun, changed by the student: a rebuild keeps it as it is.
    for (const term of next.terms) {
      const old = before.find((x) => x.year === term.year && x.period === term.period)
      if (!isUpcoming(term) && old?.subjects.join() !== term.subjects.join()) term.edited = true
    }
    put(next)
  }

  /**
   * Done: the subject goes to My record (with its mark), in the semester it was planned for, and
   * leaves the plan. Already on the record: its mark changes. The record is the one place that
   * says what is done; nothing else writes to it.
   */
  function markDone(code: string, mark: number | undefined): void {
    const results = profile.value.results
    const term = state.value.terms.find((x) => x.subjects.includes(code))
    if (term) {
      setResults(recordMarks(results, term, [{ code, ...(mark === undefined ? {} : { mark }) }]))
      save((s) => ({ ...s, terms: s.terms.map((x) => ({ ...x, subjects: x.subjects.filter((c) => c !== code) })) }))
      return
    }
    // The latest attempt (a pass or a fail) takes the new mark; earlier fails stay as they were.
    const r = [...results].reverse().find((x) => x.code === code)
    if (!r || mark === undefined) return
    // The mark decides pass or fail from now on.
    const { failed: _failed, ...rest } = r
    setResults(results.map((x) => (x === r ? { ...rest, mark } : x)))
  }

  /**
   * Not done after all: the latest attempt (pass or fail) leaves My record (earlier fails stay)
   * and goes back into its semester as planned, unless it is already planned somewhere else.
   */
  function markUndone(code: string): void {
    const results = profile.value.results
    const r = [...results].reverse().find((x) => x.code === code)
    if (!r) return
    setResults(results.filter((x) => x !== r))
    const planned = state.value.terms.some((x) => x.subjects.includes(code))
    if (!planned && r.year !== undefined && r.period !== undefined) addSubjectAt(r.year, r.period as Period, code)
  }

  /**
   * Answers to the setup questions. Switching degree keeps the old degree's plan aside, so going
   * back finds it again: true when that plan was put back as it was (no rebuild needed).
   */
  function updateSetup(setup: PlanSetup): boolean {
    const old = planBody(state.value)
    if (setup.course !== old.setup.course) {
      const built = (p: PlanState | undefined) => p !== undefined && p.terms.some((t) => t.subjects.length > 0)
      // Only a plan that was actually built is worth keeping (not the untouched default).
      const kept = { ...(current.value?.kept ?? {}), ...(built(old) ? { [old.setup.course]: cloneJson(old) } : {}) }
      const back = kept[setup.course]
      delete kept[setup.course]
      const same = (a: PlanSetup, b: PlanSetup) =>
        a.courseYear === b.courseYear &&
        a.major === b.major &&
        (a.major2 ?? '') === (b.major2 ?? '') &&
        a.specialisation === b.specialisation &&
        (a.minors ?? []).join(',') === (b.minors ?? []).join(',') &&
        (a.field ?? '') === (b.field ?? '') &&
        (a.diploma ?? '') === (b.diploma ?? '') &&
        (a.diplomaStream ?? '') === (b.diplomaStream ?? '') &&
        a.startYear === b.startYear &&
        a.startPeriod === b.startPeriod &&
        (a.international === true) === (b.international === true) &&
        (a.load ?? FULL_LOAD) === (b.load ?? FULL_LOAD)
      if (back && built(back) && same(back.setup, setup)) {
        put({ ...back, setup: { ...setup, confirmed: true } }, kept)
        return true
      }
      put(old, kept)
    }
    save((s) => ({ ...s, setup: { ...setup, confirmed: true } }))
    return false
  }

  /**
   * Just the degree, before any plan (Find subjects asks for it first). The rest of the questions
   * stay unanswered, so the plan page still asks them, starting from this degree.
   */
  function chooseCourse(code: string): void {
    if (current.value !== undefined && setupChosen.value) return
    const c = latestCourse(data.value, code)
    if (!c) return
    save((s) => ({ ...s, setup: { ...s.setup, course: c.code, courseYear: s.setup.startYear, major: '', major2: '', specialisation: '', minors: [], diploma: '', diplomaStream: '' } }))
  }

  // A part-done semester on the record is carried on in (its done subjects share the column).
  function startFill() {
    return {
      // Enrolled points, a fail included: the semester was that full either way.
      pointsOf: (c: string) => data.value.subjects[c]?.points ?? 12.5,
      load: load.value,
    }
  }

  /** Once per browser: put the old build's unmarked record copies back into their semesters, planned. */
  function unstale(): void {
    if (unstaled.value) return
    unstaled.value = true
    const moved = unstaleRecord(profile.value.results, state.value.terms, data.value.subjects)
    if (!moved) return
    setResults(moved.results)
    put({ ...cloneJson(planBody(state.value)), terms: moved.terms })
  }

  // The record as the planner reads it: done subjects and fails (an unmarked graded entry isn't done).
  const record = () => profile.value.results.filter((r) => isFail(r) || isDone(r, data.value.subjects))

  function generate(): void {
    const { setup } = state.value
    // The whole degree from the entry term, every subject planned (only the student marks one
    // done). A rebuild keeps My record and the begun semesters the student changed.
    // Subjects on the record with no semester: we can't tell which semesters they filled, so
    // planning starts after the record, from the next semester ahead.
    const entry = { year: setup.startYear, period: setup.startPeriod }
    const results = record()
    const undated = results.some((r) => r.year === undefined || r.period === undefined)
    const start = undated ? upcomingStart(planStart(entry, results, startFill())) : entry
    const kept = state.value.terms.filter((x) => x.edited && !isUpcoming(x))
    const asTaken = kept.flatMap((x) => x.subjects.map((code) => ({ code, year: x.year, period: x.period, planned: true })))
    const result = generatePlan({
      data: data.value,
      // Kept semesters are planned around, as if taken.
      profile: { ...profile.value, results: [...results, ...asTaken] },
      fixedTerms: kept.map((x) => ({ year: x.year, period: x.period })),
      course: setup.course,
      courseYear: commencementYear(setup, results),
      major: setup.major || undefined,
      major2: (setup.major && setup.major2) || undefined,
      specialisation: setup.specialisation || undefined,
      minors: setup.minors ?? [],
      diploma: setup.diploma || undefined,
      diplomaStream: (setup.diploma && setup.diplomaStream) || undefined,
      startYear: start.year,
      startPeriod: start.period,
      ...(setup.load !== undefined ? { load: setup.load } : {}),
      ...(state.value.countsAs ? { countsAs: state.value.countsAs } : {}),
      ...(priorStudy.value ? { priorStudy: priorStudy.value } : {}),
      keepOpen: !setup.major && setup.field
        ? data.value.components.filter((c) => c.kind === 'major' && c.course === componentCourse(data.value, setup.course) && majorGroupOf(c.id) === setup.field && (c.closedFrom === undefined || start.year < c.closedFrom)).map((c) => c.id)
        : undefined,
    })
    const same = (x: PlanTerm) => kept.find((k) => k.year === x.year && k.period === x.period)
    const terms = result.plan.terms.map((x) => (same(x) ? cloneJson(same(x)!) : x))
    put({ ...cloneJson(planBody(state.value)), terms, notes: result.notes, unplaced: result.unplaced })
    trackEvent('plan-generate')
    offerInstall()
  }

  /** How a subject counts in this plan: a category, or undefined to go back to the Handbook's. */
  function setCountsAs(code: string, category: string | undefined): void {
    save((s) => {
      const next = { ...(s.countsAs ?? {}) }
      if (category) next[code] = category
      else delete next[code]
      if (Object.keys(next).length) s.countsAs = next
      else delete s.countsAs
      return s
    })
  }

  function clearCountsAs(): void {
    save((s) => {
      delete s.countsAs
      return s
    })
  }

  function startEmpty(): void {
    const { setup } = state.value
    const start = upcomingStart(planStart({ year: setup.startYear, period: setup.startPeriod }, record(), startFill()))
    save((s) => ({ ...s, terms: standardTerms(start.year, start.period, 6), notes: [], unplaced: [] }))
  }

  function addSubject(termIndex: number, code: string): void {
    save((s) => {
      const term = s.terms[termIndex]
      if (term && !term.subjects.includes(code)) term.subjects.push(code)
      return s
    })
  }

  /** Add to the plan's term for that year and period, creating it (e.g. a summer term) in order if needed. */
  function addSubjectAt(year: number, period: Period, code: string): void {
    save((s) => {
      let term = s.terms.find((t) => t.year === year && t.period === period)
      if (!term) {
        term = { year, period, subjects: [] }
        const at = s.terms.findIndex((t) => termKey(t.year, t.period) > termKey(year, period))
        s.terms.splice(at < 0 ? s.terms.length : at, 0, term)
      }
      if (!term.subjects.includes(code)) term.subjects.push(code)
      return s
    })
  }

  /**
   * Take `to` instead of `from` (two subjects that stand in for each other). Where `to` runs and
   * there's room, before every planned subject that needs it: `from`'s own term first, then the
   * nearest. A full term can trade one of its free electives into `from`'s old place, if that
   * elective runs there. Returns where `to` went, or null if nowhere works.
   */
  function swapSubject(from: string, to: string): { year: number; period: Period } | null {
    const terms = state.value.terms
    const at = terms.findIndex((t) => t.subjects.includes(from))
    const subject = data.value.subjects[to]
    if (at < 0 || !subject) return null
    const pts = (c: string) => data.value.subjects[c]?.points ?? 12.5
    const cap = load.value
    // It has to come before anything planned that lists `from` or `to` as a prerequisite.
    const needers = terms.flatMap((t, i) =>
      t.subjects.filter((c) => {
        const refs = referencedSubjects(data.value.subjects[c]?.prerequisites ?? 'none')
        return refs.includes(from) || refs.includes(to)
      }).map(() => i),
    )
    const deadline = needers.length ? Math.min(...needers) : terms.length
    // Free to trade: not needed before something else in the plan.
    const free = (c: string) => !terms.some((t) => t.subjects.some((x) => referencedSubjects(data.value.subjects[x]?.prerequisites ?? 'none').includes(c)))
    const order = terms.map((_, i) => i).filter((i) => i < deadline).sort((x, y) => Math.abs(x - at) - Math.abs(y - at) || x - y)
    for (const i of order) {
      const t = terms[i]!
      if (offeredIn(subject, t.year, t.period).status === 'fail') continue
      const others = t.subjects.filter((c) => c !== from && c !== to)
      // Year-long subjects put half their points on each of their semesters (and need room in Semester 2).
      const without = terms.map((x, j) => ({ ...x, subjects: j === i ? others : x.subjects.filter((c) => c !== from && c !== to) }))
      let trade: string | undefined
      if (!fitsLoad(without, i, to, data.value, cap)) {
        const home = terms[at]!
        trade = others.find((c) => free(c) && termShare(data.value.subjects[c]) === termShare(subject) && !data.value.subjects[c]?.yearLong && !subject.yearLong && data.value.subjects[c] && offeredIn(data.value.subjects[c]!, home.year, home.period).status !== 'fail')
        if (!trade) continue
      }
      save((s) => {
        const target = s.terms[i]!
        const home = s.terms[at]!
        for (const x of s.terms) if (x !== target) x.subjects = x.subjects.filter((c) => c !== to)
        if (target === home) target.subjects = target.subjects.filter((c) => c !== to).map((c) => (c === from ? to : c))
        else {
          home.subjects = home.subjects.map((c) => (c === from ? (trade ?? '') : c)).filter(Boolean)
          target.subjects = target.subjects.map((c) => (c === trade ? to : c))
          if (!trade) target.subjects.push(to)
        }
        return s
      })
      return { year: t.year, period: t.period }
    }
    return null
  }

  /** Put the plan's terms back as they were (Undo after a change on the board). */
  function restoreTerms(terms: PlanTerm[]): void {
    save((s) => ({ ...s, terms: cloneJson(terms) }))
  }

  /** Put `to` in `from`'s place, in the same term (the card menu's Swap). */
  function replaceSubject(termIndex: number, from: string, to: string): void {
    save((s) => {
      const term = s.terms[termIndex]
      if (!term || !term.subjects.includes(from)) return s
      for (const x of s.terms) if (x !== term) x.subjects = x.subjects.filter((c) => c !== to)
      term.subjects = term.subjects.filter((c) => c !== to).map((c) => (c === from ? to : c))
      return s
    })
  }

  function removeSubject(termIndex: number, code: string): void {
    save((s) => {
      const term = s.terms[termIndex]
      if (term) term.subjects = term.subjects.filter((c) => c !== code)
      // A summer or winter term left empty goes too: it was there for that subject.
      if (term && term.subjects.length === 0 && (term.period === 'summer' || term.period === 'winter')) s.terms.splice(termIndex, 1)
      return s
    })
  }

  function moveSubject(code: string, from: number, to: number): void {
    if (from === to) return
    save((s) => {
      const source = s.terms[from]
      const target = s.terms[to]
      if (!source || !target || !source.subjects.includes(code)) return s
      source.subjects = source.subjects.filter((c) => c !== code)
      if (!target.subjects.includes(code)) target.subjects.push(code)
      return s
    })
  }

  function addTerm(): void {
    save((s) => {
      // Summer/winter terms sit between semesters; the next one follows the last semester.
      const last = [...s.terms].reverse().find((t) => t.period === 'semester-1' || t.period === 'semester-2')
      const next = last
        ? standardTerms(last.year, last.period, 2)[1]
        : (() => {
            // No semesters yet: the one after the record (or the start of study).
            const from = upcomingStart(planStart({ year: s.setup.startYear, period: s.setup.startPeriod }, record(), startFill()))
            return standardTerms(from.year, from.period, 1)[0]
          })()
      if (next) s.terms.push({ ...next, subjects: [] })
      return s
    })
  }

  /** Insert an empty term (e.g. a summer or winter term) in date order. */
  function addTermAt(year: number, period: Period): void {
    save((s) => {
      if (s.terms.some((t) => t.year === year && t.period === period)) return s
      const at = s.terms.findIndex((t) => termKey(t.year, t.period) > termKey(year, period))
      s.terms.splice(at < 0 ? s.terms.length : at, 0, { year, period, subjects: [] })
      return s
    })
  }

  /** Remove a term, only if it's empty. */
  function removeTerm(index: number): void {
    save((s) => {
      if ((s.terms[index]?.subjects.length ?? 1) === 0 && s.terms.length > 1) s.terms.splice(index, 1)
      return s
    })
  }

  /** Make a heavy semester lighter: take the spread-out arrangement, or move one subject to a summer/winter term. */
  function applyRelief(termIndex: number, relief: Relief): void {
    save((s) => {
      if (relief.kind === 'spread' || relief.kind === 'replace') {
        s.terms = cloneJson(relief.terms)
        return s
      }
      const from = s.terms[termIndex]
      if (!from) return s
      from.subjects = from.subjects.filter((c) => c !== relief.code)
      let term = s.terms.find((t) => t.year === relief.year && t.period === relief.period)
      if (!term) {
        term = { year: relief.year, period: relief.period, subjects: [] }
        const at = s.terms.findIndex((t) => termKey(t.year, t.period) > termKey(relief.year, relief.period))
        s.terms.splice(at < 0 ? s.terms.length : at, 0, term)
      }
      term.subjects.push(relief.code)
      return s
    })
  }

  function removeLastTerm(): void {
    save((s) => {
      // Any empty last term, even the only one (a finished degree needs none).
      if (s.terms.length > 0 && (s.terms.at(-1)?.subjects.length ?? 1) === 0) s.terms.pop()
      return s
    })
  }

  return {
    // courseYear as the rules see it: the year the student started.
    setup: computed<PlanSetup>(() => ({ ...state.value.setup, courseYear: plan.value.courseYear })),
    terms: computed(() => state.value.terms),
    notes: computed(() => state.value.notes),
    unplaced: computed(() => state.value.unplaced),
    countsAs: computed(() => state.value.countsAs ?? {}),
    plan,
    course,
    load,
    termIssues,
    courseCheck,
    plannedCodes,
    isEmpty,
    setupChosen,
    courseChosen,
    chooseCourse,
    updateSetup,
    generate,
    startEmpty,
    setCountsAs,
    clearCountsAs,
    addSubject,
    addSubjectAt,
    removeSubject,
    swapSubject,
    replaceSubject,
    restoreTerms,
    moveSubject,
    addTerm,
    addTermAt,
    removeTerm,
    markDone,
    markUndone,
    unstale,
    removeLastTerm,
    applyRelief,
  }
}
