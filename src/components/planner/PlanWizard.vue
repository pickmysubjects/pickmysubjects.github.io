<script setup lang="ts">
import { isMasterCourse, useStudyLevel } from '@/composables/useStudyLevel'
import { thisYear as calendarYear } from '@/engine/dataYear'
import { link } from '@/composables/useView'
import { computed, onMounted, shallowRef, watch } from 'vue'
import { trackEvent } from '@/utils/analytics'
import { ArrowLeft, ArrowRight, Check, Search } from 'lucide-vue-next'
import { STUDY_LOADS, entryAdvice, streamSpecialisations, canEnterIn, cannotCombine, componentCourse, findCourse, nextEntry, diplomaClash, heldAsMinor, majorClash, maxMajors, minorClash, type Component, type Course, type Period } from '@/engine'
import { useDataset } from '@/composables/useDataset'
import type { PlanSetup } from '@/composables/usePlan'
import MajorPicker from './MajorPicker.vue'
import BackgroundPicker from './BackgroundPicker.vue'
import InfoTip from '@/components/InfoTip.vue'
import { useI18n } from '@/i18n'
import { useBachelorRecord, useProfile } from '@/composables/useProfile'
import { termLabel } from '@/i18n/format'

/**
 * Three plain questions, one at a time, then "Build my plan". `startAt` opens it at a later
 * question (trying another major starts at the major), with `lead` saying why above it.
 */
const props = withDefaults(
  defineProps<{ setup: PlanSetup; courses: Course[]; components: Component[]; cancellable?: boolean; startAt?: number; lead?: string }>(),
  { cancellable: true, startAt: 0, lead: '' },
)
const emit = defineEmits<{ done: [setup: PlanSetup]; cancel: [] }>()
const { t } = useI18n()
const { data } = useDataset()

const { profile } = useProfile()

// The earliest semester on My record: you started no later than that. A summer or winter term
// counts as the semester it sits before.
const ORDER: Record<Period, number> = { summer: 0, 'semester-1': 1, winter: 2, 'semester-2': 3 }
const fromRecord = computed(() => {
  const dated = profile.value.results.filter((r) => r.year && r.period)
  if (!dated.length) return null
  const first = dated.reduce((a, b) => ((a.year as number) * 10 + ORDER[a.period as Period] <= (b.year as number) * 10 + ORDER[b.period as Period] ? a : b))
  const period: Period = first.period === 'summer' || first.period === 'semester-1' ? 'semester-1' : 'semester-2'
  return { year: first.year as number, period }
})
const key = (y: number, p: Period) => y * 10 + ORDER[p]

// The record wins when it says you started earlier than the saved answer (it can't be later).
const start0 =
  fromRecord.value && key(fromRecord.value.year, fromRecord.value.period) < key(props.setup.startYear, props.setup.startPeriod)
    ? { startYear: fromRecord.value.year, startPeriod: fromRecord.value.period }
    : {}
// Long degree lists get a filter; the chosen degree always stays visible.
const courseQuery = shallowRef('')
const shownCourses = computed(() => {
  const q = courseQuery.value.trim().toLowerCase()
  // In alphabetical order, so a degree is where a student looks for it.
  // By name; a master's entry programs (200/150/100 points) from the longest down.
  const name = (c: Course) => c.title.replace(/\s*\(.*\)$/, '')
  const sorted = [...props.courses].sort((a, b) => name(a).localeCompare(name(b), 'en') || b.totalPoints - a.totalPoints)
  return q ? sorted.filter((c) => c.title.toLowerCase().includes(q) || c.code.toLowerCase().includes(q) || c.code === draft.value.course) : sorted
})
// A master's entry programs (200/150/100 points) are one course: one card, with the points to pick
// inside it, so the list isn't three near-identical cards per course.
const plainTitle = (c: Course) => c.title.replace(/\s*\(\d+[-\s]point.*\)\s*$/i, '')
// A points button: the points, a lettered program's letter (100A, 100B), and the code when two
// programs in the card would still read the same.
const pointsLabel = (c: Course, g: Course[]) => {
  const base = t.value('wizard.entryPoints', { n: c.totalPoints }) + (entryLetter(c) ? ` ${entryLetter(c)}` : '')
  return g.some((o) => o !== c && o.totalPoints === c.totalPoints && entryLetter(o) === entryLetter(c)) ? `${base} · ${c.code}` : base
}
// A lettered program (100A, 100B) keeps its letter on its points button.
const entryLetter = (c: Course) => /-\d{3}([A-Z])$/.exec(c.code)?.[1] ?? ''
const courseGroups = computed(() => {
  const groups = new Map<string, Course[]>()
  for (const c of shownCourses.value) {
    // By name too: one course can have codes of its own per length (Applied Econometrics is
    // MC-APPECON at 200 points and MC-AEMTRCS at 150), and a student looks for the name.
    const k = `${plainTitle(c)}-${c.year}`
    groups.set(k, [...(groups.get(k) ?? []), c])
  }
  return [...groups.values()]
})
// Without a search, a long list shows its first cards and the one(s) that matter (chosen, advised).
const COURSE_PREVIEW = 16
const showAllCourses = shallowRef(false)
const visibleGroups = computed(() => {
  if (courseQuery.value.trim() || showAllCourses.value || courseGroups.value.length <= COURSE_PREVIEW + 4) return courseGroups.value
  return courseGroups.value.filter((g, i) => i < COURSE_PREVIEW || g.some((c) => isChosen(c) || adviceFor(c.code)))
})
/** The program a group's card stands for: the chosen one, else the one the background points to, else the longest. */
const groupLead = (g: Course[]) => g.find(isChosen) ?? g.find((c) => adviceFor(c.code)) ?? g[0]!
const draft = shallowRef<PlanSetup>({ ...props.setup, ...start0 })
const step = shallowRef(Math.min(Math.max(props.startAt, 0), 2))
// Each step counted once per opening (anonymous, no answers), to see where students stop.
const counted = new Set<number>()
function countStep(n: number): void {
  if (counted.has(n)) return
  counted.add(n)
  trackEvent(n === 0 ? 'plan-step-1' : n === 1 ? 'plan-step-2' : 'plan-step-3')
}
onMounted(() => countStep(step.value))
watch(step, countStep)
const thisYear = calendarYear()
// A saved start older than the usual range stays offered, so opening the wizard doesn't lose it.
const firstYear = Math.min(thisYear - 2, fromRecord.value?.year ?? thisYear, draft.value.startYear || thisYear)
const years = Array.from({ length: thisYear + 1 - firstYear + 1 }, (_, i) => firstYear + i)
const startFromRecord = computed(
  () => fromRecord.value !== null && draft.value.startYear === fromRecord.value.year && draft.value.startPeriod === fromRecord.value.period,
)
const course = computed(() => findCourse(data.value, draft.value.course, draft.value.courseYear))
// A new start only in the periods the course takes new students in; a student whose record shows
// they've started already isn't held to that, and a saved start stays offered (with a note).
const startOk = computed(() => fromRecord.value !== null || canEnterIn(course.value, draft.value.startPeriod))
const periods: Period[] = ['semester-1', 'semester-2']
const showPeriod = (y: number, p: Period) => fromRecord.value !== null || canEnterIn(course.value, p) || (y === draft.value.startYear && p === draft.value.startPeriod)

// A major closed to new students stays only for those who started before it closed (or already chose it).
const majors = computed(() =>
  props.components.filter(
    (c) =>
      c.course === componentCourse(data.value, draft.value.course) &&
      c.kind === 'major' &&
      (c.closedFrom === undefined || draft.value.startYear < c.closedFrom || c.id === draft.value.major),
  ),
)
// A second major: only in a course that allows two, once a first is picked. Not the same one
// again, nor one the Handbook rules out with it.
const majors2 = computed(() => {
  const first = draft.value.major
  if (!first || maxMajors(data.value, draft.value.course, draft.value.courseYear) < 2) return []
  return majors.value.filter((c) => !majorClash(data.value, first, c.id)).sort((a, b) => a.title.localeCompare(b.title))
})
const chosenMajors = computed(() => [draft.value.major, majors2.value.some((m) => m.id === draft.value.major2) ? draft.value.major2 : ''].filter(Boolean) as string[])

// Specialisations that go with the chosen major(s) (an extra, optional choice).
const specs = computed(() =>
  props.components.filter(
    (c) =>
      c.course === componentCourse(data.value, draft.value.course) &&
      c.kind === 'specialisation' &&
      !c.informal &&
      (c.requiresMajor.length === 0 || chosenMajors.value.some((m) => c.requiresMajor.includes(m))) &&
      // Not one the major's own subjects rule out (Mechatronics with a computing specialisation).
      !chosenMajors.value.some((m) => cannotCombine(data.value, m, c.id)) &&
      // MC-DATASC: only the specialisations the student's background stream may complete.
      (!adviceFor(draft.value.course)?.stream || streamSpecialisations(adviceFor(draft.value.course)!.stream!).includes(c.id)),
  ),
)

// Minors of the course (an optional extra, shown only when the course has any), open to new
// students and not the major's own discipline. In B-DES these are its informal specialisations.
const minors = computed(() =>
  props.components
    .filter(
      (c) =>
        c.course === componentCourse(data.value, draft.value.course) &&
        heldAsMinor(c) &&
        (c.closedFrom === undefined || draft.value.startYear < c.closedFrom || draft.value.minors?.includes(c.id)) &&
        !minorClash(data.value, chosenMajors.value, c.id),
    )
    .sort((a, b) => a.title.localeCompare(b.title)),
)
const minor = computed(() => draft.value.minors?.[0] ?? '')
const informal = computed(() => minors.value.some((c) => c.informal))

// A concurrent diploma (optional): the ones the chosen majors don't rule out, and its streams
// that aren't already the major or minor.
const diplomas = computed(() => (data.value.diplomas ?? []).filter((d) => !diplomaClash(data.value, d, { course: draft.value.course, major: draft.value.major, major2: chosenMajors.value[1], specialisation: draft.value.specialisation })))
const diploma = computed(() => diplomas.value.find((d) => d.code === draft.value.diploma))
const streams = computed(() =>
  (diploma.value?.streams ?? [])
    .map((id) => props.components.find((c) => c.id === id))
    .filter((c): c is Component => !!c && !diplomaClash(data.value, diploma.value!, { major: draft.value.major, major2: chosenMajors.value[1], minors: draft.value.minors, diplomaStream: c.id }))
    .sort((a, b) => a.title.localeCompare(b.title)),
)

function set(patch: Partial<PlanSetup>): void {
  draft.value = { ...draft.value, ...patch }
}

const FULL_LOAD = 50
// Full-time is the default, so it isn't stored.
function setLoad(load: number): void {
  const { load: _old, ...rest } = draft.value
  draft.value = load < FULL_LOAD ? { ...rest, load } : rest
}

// A specialisation that doesn't go with the final major choice is dropped.
function finish(): void {
  const spec = specs.value.some((sp) => sp.id === draft.value.specialisation) ? draft.value.specialisation : ''
  // Likewise a minor the final major rules out.
  const kept = (draft.value.minors ?? []).filter((id) => minors.value.some((m) => m.id === id))
  // And a second major that doesn't go with the first (or the course allows only one).
  const major2 = majors2.value.some((m) => m.id === draft.value.major2) ? (draft.value.major2 ?? '') : ''
  // And a diploma (or stream) the final choices rule out.
  const dip = diploma.value?.code ?? ''
  const stream = dip && streams.value.some((s) => s.id === draft.value.diplomaStream) ? (draft.value.diplomaStream ?? '') : ''
  emit('done', { ...draft.value, courseYear: draft.value.startYear, commencementYear: draft.value.startYear, major2, specialisation: spec, minors: kept, diploma: dip, diplomaStream: stream })
}

// The picked degree as resolved (code and Handbook year), so only one listed version shows as chosen.
const isChosen = (c: Course) => course.value?.code === c.code && course.value?.year === c.year
function chooseCourse(c: Course): void {
  // A new student's start moves to the next term the course takes new students in.
  const start = fromRecord.value ? { year: draft.value.startYear, period: draft.value.startPeriod } : nextEntry(c, { year: draft.value.startYear, period: draft.value.startPeriod })
  set({ course: c.code, courseYear: start.year, startYear: start.year, startPeriod: start.period, major: '', major2: '', specialisation: '', minors: [], field: '', diploma: '', diplomaStream: '' })
}
const { isMaster } = useStudyLevel()
// A coursework master's: no majors, minors or diplomas; one specialisation is required.
const masterCourse = computed(() => isMasterCourse(draft.value.course))
// What the student's bachelor's points to (an entry program, a Data Science stream): a hint only.
const bachelor = useBachelorRecord()
const advice = computed(() => (isMaster.value && draft.value.background ? entryAdvice(data.value, draft.value.background, bachelor.value ?? undefined) : []))
const adviceFor = (code: string) => advice.value.find((a) => a.course === code)
</script>

<template>
  <section class="wizard surface">
    <header class="wizard-head">
      <p class="eyebrow">{{ t('wizard.step', { n: step + 1 }) }}</p>
      <span class="dots" aria-hidden="true">
        <span v-for="n in 3" :key="n" class="dot" :class="{ 'dot-on': n - 1 <= step }" />
      </span>
    </header>
    <p v-if="lead" class="lead">{{ lead }}</p>

    <div v-if="step === 0" class="q">
      <h2 class="q-title">{{ t(isMaster ? 'wizard.qCourseMaster' : 'wizard.qCourse') }}</h2>
      <BackgroundPicker v-if="isMaster" :model-value="draft.background" :record="bachelor" @update:model-value="set({ background: $event })" />
      <label v-if="courses.length > 8" class="course-search">
        <Search :size="18" aria-hidden="true" class="course-search-icon" />
        <input v-model="courseQuery" type="search" class="course-search-input" :placeholder="t(isMaster ? 'wizard.searchCourseMaster' : 'wizard.searchCourse')" :aria-label="t(isMaster ? 'wizard.searchCourseMaster' : 'wizard.searchCourse')" />
      </label>
      <div class="options options-courses">
        <div v-for="g in visibleGroups" :key="`${g[0]!.code}-${g[0]!.year}`" class="option option-course" :aria-pressed="g.some(isChosen)">
          <button type="button" class="option-main" :aria-pressed="g.some(isChosen)" @click="chooseCourse(groupLead(g))">
            <span>
              <!-- An entry program the background points to gets the tag; a Data Science stream is a line only. -->
              <span v-if="adviceFor(groupLead(g).code) && !adviceFor(groupLead(g).code)!.stream && !adviceFor(groupLead(g).code)!.info" class="likely">{{ t('entryAdvice.likely') }}</span>
              {{ g.length > 1 ? plainTitle(groupLead(g)) : groupLead(g).title }}
              <span v-if="adviceFor(groupLead(g).code)" class="intl-hint likely-why">{{ t(`entryAdvice.${adviceFor(groupLead(g).code)!.reason}`) }}</span>
              <!-- The entry conditions, unless the line above already says why this one. -->
              <span v-else-if="groupLead(g).entryNote" class="intl-hint">{{ t(`entry.${groupLead(g).entryNote}`) }}</span>
            </span>
            <Check v-if="g.some(isChosen)" :size="18" aria-hidden="true" />
          </button>
          <span v-if="g.length > 1" class="entry-points">
            <button
              v-for="c in g"
              :key="c.code"
              type="button"
              class="entry-point"
              :aria-pressed="isChosen(c)"
              @click="chooseCourse(c)"
            >
              {{ pointsLabel(c, g) }}
            </button>
          </span>
        </div>
      </div>
      <button v-if="visibleGroups.length < courseGroups.length" type="button" class="button show-all-courses" @click="showAllCourses = true">
        {{ t('wizard.showAllCourses', { n: courseGroups.length }) }}
      </button>
      <p v-if="isMaster" class="scope-note">{{ t('wizard.scopeMaster') }}</p>
      <template v-else>
        <p class="scope-note">{{ t('wizard.scopeShort') }}<InfoTip :text="t('wizard.scope')" /></p>
        <p class="scope-note">{{ t('wizard.doubleShort') }}<InfoTip :text="t('wizard.double')" /></p>
      </template>
    </div>

    <div v-else-if="step === 1" class="q">
      <h2 class="q-title">{{ t('wizard.qStart') }}</h2>
      <p v-if="startFromRecord && fromRecord" class="from-record">{{ t('wizard.startFromRecord', { term: termLabel(t, fromRecord) }) }}</p>
      <p v-if="!startOk" class="from-record">{{ t('wizard.entryOnlyS1') }}</p>
      <div class="options options-grid">
        <template v-for="y in years" :key="y">
          <button
            v-for="p in periods.filter((q) => showPeriod(y, q))"
            :key="`${y}-${p}`"
            type="button"
            class="option option-small"
            :aria-pressed="draft.startYear === y && draft.startPeriod === p"
            @click="set({ startYear: y, startPeriod: p })"
          >
            {{ y }} · {{ t(`period.${p}`) }}
          </button>
        </template>
      </div>
      <label class="intl">
        <input type="checkbox" :checked="draft.international === true" @change="set({ international: ($event.target as HTMLInputElement).checked })" />
        <span>
          {{ t('wizard.international') }}
          <span class="intl-hint">{{ t('wizard.internationalHint') }}</span>
        </span>
      </label>
      <!-- Part-time (optional): the plan then runs over more semesters. -->
      <label class="minor">
        <span class="spec-title">{{ t('wizard.load') }}</span>
        <select class="select-glass minor-select" data-testid="load-select" :value="draft.load ?? FULL_LOAD" @change="setLoad(Number(($event.target as HTMLSelectElement).value))">
          <option v-for="l in [...STUDY_LOADS].reverse()" :key="l" :value="l">{{ t(l === FULL_LOAD ? 'wizard.loadFull' : 'wizard.loadPart', { n: l }) }}</option>
        </select>
        <span class="intl-hint">{{ t('wizard.loadHint') }}</span>
      </label>
      <p v-if="draft.international && draft.load !== undefined && draft.load < FULL_LOAD" class="visa-note" role="note" data-testid="load-visa">
        {{ t('wizard.loadVisaShort') }}<InfoTip>{{ t('guide.rsl8202') }} {{ t('guide.rslUnder') }} <a :href="link('guide/international/#rsl')">{{ t('guide.rslTitle') }}</a></InfoTip>
      </p>
    </div>

    <div v-else-if="masterCourse" class="q">
      <h2 class="q-title">{{ t('wizard.qSpecMaster') }}</h2>
      <p v-if="!specs.length" class="scope-note">{{ t('wizard.noSpecsMaster') }}</p>
      <div v-else class="spec-chips" role="group" :aria-label="t('wizard.qSpecMaster')">
        <button
          v-for="sp in specs"
          :key="sp.id"
          type="button"
          class="chip spec-chip"
          :aria-pressed="draft.specialisation === sp.id"
          @click="set({ specialisation: sp.id })"
        >
          {{ sp.title }}
        </button>
      </div>
    </div>

    <div v-else class="q">
      <h2 class="q-title">{{ t('wizard.qMajor') }}</h2>
      <MajorPicker
        :majors="majors"
        :model-value="draft.major"
        :field="draft.field ?? ''"
        @update:model-value="set({ major: $event })"
        @update:field="set({ field: $event })"
      />
      <a class="majors-link" :href="link('majors')" target="_blank" rel="noopener">{{ t('wizard.majorsLink') }}</a>
      <label v-if="majors2.length" class="minor">
        <span class="spec-title">{{ t('wizard.qMajor2') }}</span>
        <select
          class="select-glass minor-select"
          data-testid="major2-select"
          :value="chosenMajors[1] ?? ''"
          @change="set({ major2: ($event.target as HTMLSelectElement).value })"
        >
          <option value="">{{ t('wizard.noMajor2') }}</option>
          <option v-for="m in majors2" :key="m.id" :value="m.id">{{ m.title }}</option>
        </select>
      </label>
      <div v-if="specs.length" class="spec">
        <p class="spec-title">{{ t('wizard.qSpec') }}</p>
        <div class="spec-chips" role="group" :aria-label="t('wizard.qSpec')">
          <button type="button" class="chip spec-chip" :aria-pressed="!draft.specialisation" @click="set({ specialisation: '' })">
            {{ t('wizard.noSpec') }}
          </button>
          <button
            v-for="sp in specs"
            :key="sp.id"
            type="button"
            class="chip spec-chip"
            :aria-pressed="draft.specialisation === sp.id"
            @click="set({ specialisation: sp.id })"
          >
            {{ sp.title }}
          </button>
        </div>
      </div>
      <label v-if="minors.length" class="minor">
        <span class="spec-title">{{ t(informal ? 'wizard.qInformal' : 'wizard.qMinor') }}</span>
        <select class="select-glass minor-select" :value="minor" @change="set({ minors: ($event.target as HTMLSelectElement).value ? [($event.target as HTMLSelectElement).value] : [] })">
          <option value="">{{ t(informal ? 'wizard.noInformal' : 'wizard.noMinor') }}</option>
          <option v-for="m in minors" :key="m.id" :value="m.id">{{ m.title }}</option>
        </select>
      </label>
      <label v-if="diplomas.length" class="minor">
        <span class="spec-title">{{ t('wizard.qDiploma') }}</span>
        <select
          class="select-glass minor-select"
          data-testid="diploma-select"
          :value="diploma?.code ?? ''"
          @change="set({ diploma: ($event.target as HTMLSelectElement).value, diplomaStream: '' })"
        >
          <option value="">{{ t('wizard.noDiploma') }}</option>
          <option v-for="d in diplomas" :key="d.code" :value="d.code">{{ d.title }}</option>
        </select>
        <span class="intl-hint">{{ t('wizard.diplomaHint') }}</span>
        <span v-if="diploma?.entryNote" class="intl-hint">{{ t(`entry.${diploma.entryNote}`) }}</span>
      </label>
      <label v-if="streams.length" class="minor">
        <span class="spec-title">{{ t('wizard.qStream') }}</span>
        <select
          class="select-glass minor-select"
          data-testid="diploma-stream-select"
          :value="draft.diplomaStream ?? ''"
          @change="set({ diplomaStream: ($event.target as HTMLSelectElement).value })"
        >
          <option value="">{{ t('wizard.notSure') }}</option>
          <option v-for="s in streams" :key="s.id" :value="s.id">{{ s.title }}</option>
        </select>
      </label>
    </div>

    <footer class="wizard-foot">
      <!-- Opened part-way (trying another major): Cancel stays, and Back can still change the degree. -->
      <span v-if="lead && cancellable && step > 0" class="foot-left">
        <button class="button button-quiet" type="button" @click="emit('cancel')">{{ t('rating.cancel') }}</button>
        <button class="button button-quiet" type="button" @click="step--"><ArrowLeft :size="16" aria-hidden="true" /> {{ t('wizard.back') }}</button>
      </span>
      <button v-else-if="step > 0" class="button button-quiet" type="button" @click="step--">
        <ArrowLeft :size="16" aria-hidden="true" /> {{ t('wizard.back') }}
      </button>
      <button v-else-if="cancellable" class="button button-quiet" type="button" @click="emit('cancel')">{{ t('rating.cancel') }}</button>
      <!-- Nothing to go back to on a first visit: keep "Next" on the right. -->
      <span v-else aria-hidden="true" />
      <button v-if="step < 2" class="button button-accent" type="button" :disabled="step === 0 && !draft.course" @click="step++">
        {{ t('wizard.next') }} <ArrowRight :size="16" aria-hidden="true" />
      </button>
      <button v-else class="button button-accent" type="button" :disabled="masterCourse && specs.length > 0 && !draft.specialisation" @click="finish">
        {{ t('wizard.build') }}
      </button>
    </footer>
  </section>
</template>

<style scoped>
.likely {
  display: inline-block;
  margin-right: 6px;
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--accent-fill);
  color: var(--accent-fill-ink);
  font-size: var(--fs-caption);
  font-weight: var(--fw-semibold);
  vertical-align: 2px;
}

.likely-why {
  color: var(--accent);
}

.lead {
  margin: -4px 0 0;
  color: var(--ink-soft);
}

.foot-left {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 8px;
}

.wizard {
  display: grid;
  gap: 22px;
  max-width: 680px;
  width: 100%;
  margin: 0 auto;
  padding: 28px;
}

.wizard-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.dots {
  display: flex;
  gap: 6px;
}

.dot {
  width: 28px;
  height: 5px;
  border-radius: 999px;
  background: var(--line);
}

.dot-on {
  background: var(--accent-fill);
}

.q {
  display: grid;
  gap: 16px;
}

.q-title {
  font-size: 1.5rem;
  font-weight: 700;
}

.options {
  display: grid;
  gap: 10px;
}

.options-grid {
  grid-template-columns: repeat(2, 1fr);
}

.option {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  padding: 0 18px;
  border: 1px solid var(--glass-edge);
  border-radius: var(--radius);
  background: var(--glass-fill);
  /* On the wizard's glass card: no blur of its own. */
  box-shadow: var(--glass-shadow);
  font-size: 1rem;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}

.course-search {
  position: relative;
  display: block;
}

.course-search-icon {
  position: absolute;
  top: 50%;
  left: 16px;
  color: var(--ink-soft);
  transform: translateY(-50%);
  pointer-events: none;
}

.course-search-input {
  width: 100%;
  min-height: 48px;
  padding: 0 16px 0 46px;
  border: 1px solid var(--glass-edge);
  border-radius: 999px;
  background: var(--glass-shine), var(--glass-fill);
  color: var(--ink);
  font: inherit;
  font-size: 1rem;
}

.course-search-input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 4px var(--accent-soft);
}

/* Degrees: two columns on a wide screen, so the long list doesn't run off the page. */
.options-courses {
  grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
  gap: 8px;
}

.options-courses .option {
  min-height: 52px;
  padding: 8px 16px;
}

/* A course card: the course itself, then its entry programs (points) when it has more than one. */
.option-course {
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
}

.option-main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}

.entry-points {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.entry-point {
  min-height: 34px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--glass-fill);
  color: var(--ink-soft);
  font: inherit;
  font-size: var(--fs-meta);
  cursor: pointer;
}

.entry-point[aria-pressed='true'] {
  border-color: var(--accent);
  background: var(--accent-fill);
  color: var(--accent-fill-ink);
}

.show-all-courses {
  justify-self: center;
  margin-top: var(--space-2);
}

.option:hover {
  background: var(--glass-fill-hover);
}

.option[aria-pressed='true'] {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}

.option-small {
  min-height: 48px;
  justify-content: center;
}

.wizard-foot {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--space-2);
}

/* Each button keeps its label on one line; a long pair wraps, the forward one going right. */
.wizard-foot .button {
  white-space: nowrap;
}

.wizard-foot > :last-child {
  margin-left: auto;
}

@media (max-width: 560px) {
  .wizard {
    padding: 20px;
  }

  .options-grid {
    grid-template-columns: 1fr;
  }
}
.intl {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 16px;
  font-weight: 600;
  cursor: pointer;
}

.intl input {
  width: 18px;
  height: 18px;
  margin-top: 2px;
  accent-color: var(--accent);
}

.visa-note {
  margin: 10px 0 0;
  padding: 10px 12px;
  font-size: 0.875rem;
  color: var(--ink);
  background: var(--warn-soft);
  border-radius: var(--radius-sm);
}

.intl-hint {
  display: block;
  margin-top: 2px;
  font-size: 0.875rem;
  font-weight: 400;
  color: var(--ink-soft);
}
.spec {
  display: grid;
  gap: 8px;
  margin-top: 18px;
}

.spec-title {
  font-weight: 600;
}

.spec-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.spec-chip {
  color: var(--ink);
  cursor: pointer;
}

.spec-chip[aria-pressed='true'] {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.minor {
  display: grid;
  gap: 8px;
  margin-top: 18px;
}

.minor-select {
  width: 100%;
  max-width: 360px;
}

.majors-link {
  display: inline-block;
  margin-top: 10px;
  font-size: 0.9375rem;
  color: var(--accent);
}
.scope-note {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--ink-soft);
}

.scope-note:first-of-type {
  margin-top: 4px;
}

.from-record {
  margin: -4px 0 4px;
  font-size: 0.875rem;
  color: var(--good);
}
</style>
