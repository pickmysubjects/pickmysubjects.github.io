<script setup lang="ts">
import { AWARDS, awardOf, type Award } from '@/utils/award'
import { isMasterCourse, useStudyLevel } from '@/composables/useStudyLevel'
import { pickText } from '@/utils/majorPick'
import { starterYear } from '@/engine/dataYear'
import BrowseHero from '@/components/browse/BrowseHero.vue'
import { computed, shallowRef, watch } from 'vue'
import { BadgeCheck, ChevronRight, Search, SearchX } from 'lucide-vue-next'
import { componentCareers, type Component as Major, latestCourse } from '@/engine'
import { link, replaceAddress, useView } from '@/composables/useView'
import { useDataset } from '@/composables/useDataset'
import { isCourseCard, withCourseCards } from '@/engine/courseCards'
import { usePlan } from '@/composables/usePlan'
import { useI18n } from '@/i18n'
import { FACULTIES, facultyOf, type Faculty } from '@/content/faculties'
import { groupMajors, majorGroupOf } from '@/utils/majorGroups'
import { MAJOR_KINDS, majorsAddress, majorsFromQuery, rememberMajorsList, type MajorKind as Kind, type MajorsChoice } from '@/utils/majorsAddress'

/**
 * Every major, minor and specialisation, found fast: the search (across every degree), the
 * degree (the student's own first), the kind, and for majors the field. Each card says what it
 * asks for in numbers and names a few of its compulsory subjects.
 */
const { data: rawData } = useDataset()
// Courses with no specialisations get a card built from their rules (browsing only; courseCards.ts).
const data = computed(() => withCourseCards(rawData.value))
const plan = usePlan()
const { t } = useI18n()
const { query: address } = useView()

const kindOf = (c: Major): Kind => (c.informal ? 'informal' : c.kind === 'minor' ? 'minor' : c.kind === 'specialisation' ? 'specialisation' : 'major')

// Closed to new students: not listed (their pages still open from an existing plan).
// Only this side's: a bachelor's majors and minors, or a master's specialisations.
const open = computed(() => data.value.components.filter((c) => (c.closedFrom === undefined || starterYear() < c.closedFrom) && isMasterCourse(c.course) === isMaster.value))
// The degrees that have majors; a degree based on another (B-SCIEXTD) shows that one's.
const baseOf = (code: string) => latestCourse(data.value, code)?.basedOn ?? code
const courseTitle = (code: string) => latestCourse(data.value, code)?.title ?? code
// A master's entry programs (MC-IT 200/150/100) from the longest down, as in the setup.
const rank = (title: string) => (/^Graduate Diploma/.test(title) ? 1 : /^Graduate Certificate/.test(title) ? 2 : 0)
const degrees = computed(() =>
  [...new Set(open.value.map((c) => c.course))]
    .map((code) => ({ code, title: courseTitle(code), points: latestCourse(data.value, code)?.totalPoints ?? 0 }))
    // Master's degrees first, so the default pick is one; then graduate diplomas and certificates.
    .sort((a, b) => rank(a.title) - rank(b.title) || a.title.replace(/\s*\(.*\)$/, '').localeCompare(b.title.replace(/\s*\(.*\)$/, ''), 'en') || b.points - a.points),
)

// A master's course is one chip whatever its entry programs (MC-IT 200/150/100, or a course with
// codes of its own per length); its programs are picked in a row of their own. Bachelor's stay one
// chip each.
const plainTitle = (title: string) => title.replace(/\s*\(\d+[-\s]point.*\)\s*$/i, '')
const degreeGroups = computed(() => {
  const groups = new Map<string, { title: string; codes: string[]; points: number[] }>()
  for (const d of degrees.value) {
    const k = isMaster.value ? plainTitle(d.title) : d.code
    const g = groups.get(k) ?? { title: isMaster.value ? plainTitle(d.title) : d.title, codes: [], points: [] }
    g.codes.push(d.code)
    g.points.push(d.points)
    groups.set(k, g)
  }
  return [...groups.values()]
})
const chosenGroup = computed(() => degreeGroups.value.find((g) => g.codes.includes(degree.value)))
// Master's degrees, graduate diplomas and graduate certificates, told apart by their title.
const award = shallowRef<Award>('master')
const awardsShown = computed(() => (isMaster.value ? AWARDS.filter((a) => degreeGroups.value.some((g) => awardOf(g.title) === a)) : []))
function pickAward(a: Award) {
  award.value = a
  browseAll.value = true
  faculty.value = ''
  const first = degreeGroups.value.find((g) => awardOf(g.title) === a)
  if (first && chosenGroup.value && awardOf(chosenGroup.value.title) !== a) setDegree(first.codes[0]!)
}
// Master's courses can be narrowed to one faculty ('' = all); the chosen course always stays.
const faculty = shallowRef<Faculty | ''>('')
const facultiesShown = computed(() => (isMaster.value ? FACULTIES.filter((f) => awardGroups.value.some((g) => facultyOf(g.codes[0]!) === f)) : []))
const awardGroups = computed(() => (isMaster.value ? degreeGroups.value.filter((g) => awardOf(g.title) === award.value || g === chosenGroup.value) : degreeGroups.value))
const facultyGroups = computed(() =>
  !faculty.value || !isMaster.value ? awardGroups.value : awardGroups.value.filter((g) => facultyOf(g.codes[0]!) === faculty.value || g === chosenGroup.value),
)
// The first courses and the chosen one, until the student asks for all.
const DEGREE_PREVIEW = 12
const allDegrees = shallowRef(false)
function pickFaculty(f: Faculty) {
  faculty.value = f
  browseAll.value = true
  if (facultyOf(degree.value) === f) return
  const first = awardGroups.value.find((g) => facultyOf(g.codes[0]!) === f)
  if (first) setDegree(first.codes[0]!)
}
const shownGroups = computed(() =>
  allDegrees.value || facultyGroups.value.length <= DEGREE_PREVIEW + 4 ? facultyGroups.value : facultyGroups.value.filter((g, i) => i < DEGREE_PREVIEW || g === chosenGroup.value),
)
// A program's button: its points, and its letter or code when two programs share them.
const programLabel = (code: string, g: { codes: string[]; points: number[] }) => {
  const i = g.codes.indexOf(code)
  // A lettered program (100A, 100B) keeps its letter, as in the plan setup.
  const letter = /-\d{3}([A-Z])$/.exec(code)?.[1] ?? ''
  const base = t.value('wizard.entryPoints', { n: g.points[i] ?? 0 }) + (letter ? ` ${letter}` : '')
  return !letter && g.points.filter((p) => p === g.points[i]).length > 1 ? `${base} · ${code}` : base
}

// Degree, kind, field and search are kept in the address (see majorsAddress): what it names when
// that's on offer, else the defaults (the student's own degree, majors first, any field).
const wanted = computed(() => majorsFromQuery(address.value))
const hasKind = (course: string, k: string) => open.value.some((c) => c.course === course && kindOf(c) === k)
// The student's own degree, unless a kind is asked for that it doesn't have (/majors/?kind=minor
// with no minors in Science): then the first degree that has it.
function defaultDegreeFor(k: string): string {
  const own = baseOf(plan.setup.value.course || (isMaster.value ? (degrees.value[0]?.code ?? '') : 'B-SCI'))
  const ok = (code: string) => !k || hasKind(code, k)
  if (degrees.value.some((d) => d.code === own) && ok(own)) return own
  return degrees.value.find((d) => ok(d.code))?.code ?? (degrees.value.some((d) => d.code === own) ? own : (degrees.value[0]?.code ?? ''))
}
const defaultDegree = computed(() => defaultDegreeFor(wanted.value.kind))
const degree = computed(() => (degrees.value.some((d) => d.code === wanted.value.degree) ? wanted.value.degree : defaultDegree.value))
const inDegree = computed(() => open.value.filter((c) => c.course === degree.value))
const kinds = computed(() => MAJOR_KINDS.map((k) => ({ k, n: inDegree.value.filter((c) => kindOf(c) === k).length })).filter((x) => x.n > 0))
const kind = computed<Kind>(() => kinds.value.find((x) => x.k === wanted.value.kind)?.k ?? kinds.value[0]?.k ?? 'major')

// The search box writes the address as it's typed; Back puts the old text back.
const query = shallowRef(wanted.value.q)
watch(
  () => wanted.value.q,
  (q) => {
    if (q !== query.value) query.value = q
  },
)
watch(query, (q) => {
  if (q !== wanted.value.q) choose({ q })
})
function choose(next: Partial<MajorsChoice>): void {
  // The field is kept while searching (the search hides it), so clearing the search brings it back.
  const now: MajorsChoice = { degree: degree.value, kind: kind.value, field: wanted.value.field, q: query.value }
  const c = { ...now, ...next }
  // Left out of the address: whatever the list would choose by itself for the rest.
  const firstKind = MAJOR_KINDS.find((k) => hasKind(c.degree, k)) ?? 'major'
  const to = majorsAddress(c, { degree: defaultDegreeFor(c.kind), kind: firstKind })
  rememberMajorsList(to)
  replaceAddress(to)
}
// Another degree or kind starts from any field.
const setDegree = (d: string) => choose({ degree: d, kind: '', field: '' })
const setKind = (k: Kind) => choose({ kind: k, field: '' })
// A course's own structure card (no specialisations): named as that, not as a specialisation.
const kindName = (k: Kind) => (inDegree.value.length && inDegree.value.every((c) => isCourseCard(c.id)) ? t.value('majors.courseKind') : t.value(`majors.kinds.${k}`))
const cardKind = (m: Major) => (isCourseCard(m.id) ? t.value('majors.courseKind') : t.value(`majors.kinds.${kindOf(m)}`))
const setField = (f: string) => choose({ field: f })

// A search looks across every degree and kind (by name or field); otherwise the chosen degree,
// kind and field.
const q = computed(() => query.value.trim().toLowerCase())
const matches = (c: Major) => c.title.toLowerCase().includes(q.value) || t.value(`majorGroup.${majorGroupOf(c.id)}`).toLowerCase().includes(q.value)
// Postgraduate courses are listed whole (the chosen award and faculty) until the student picks one:
// most have no specialisations, so picking one first would show a single card and hide the rest.
// A course with specialisations is one card that opens them. Certificates and diplomas never have
// any, so they are always listed. A course named in the address opens straight away.
const browseAll = shallowRef(!wanted.value.degree)
const listAll = computed(() => isMaster.value && (award.value !== 'master' || browseAll.value))
const listGroups = computed(() => degreeGroups.value.filter((g) => awardOf(g.title) === award.value && (!faculty.value || facultyOf(g.codes[0]!) === faculty.value)))
const listCodes = computed(() => new Set(listGroups.value.flatMap((g) => g.codes)))
const hasSpecs = (code: string) => open.value.some((c) => c.course === code && !isCourseCard(c.id))
const specCourses = computed(() =>
  !listAll.value || q.value
    ? []
    : listGroups.value
        .filter((g) => hasSpecs(g.codes[0]!))
        .map((g) => ({ title: g.title, code: g.codes[0]!, n: open.value.filter((c) => c.course === g.codes[0] && !isCourseCard(c.id)).length }))
        .sort((a, b) => a.title.localeCompare(b.title, 'en')),
)
// By name without "Master of" or "Graduate Certificate in", the same order as the course chips.
const sortName = (title: string) => title.replace(/^(Bachelor|Master) of |^Graduate (Certificate|Diploma) in /, '')
// The browse-all view: course cards and courses with specialisations in one list, by name.
type ListItem = { kind: 'card'; m: Major; title: string } | { kind: 'specs'; code: string; n: number; title: string }
const listItems = computed<ListItem[]>(() =>
  [...pool.value.map((m): ListItem => ({ kind: 'card', m, title: m.title })), ...specCourses.value.map((c): ListItem => ({ kind: 'specs', ...c }))].sort((a, b) =>
    sortName(a.title).localeCompare(sortName(b.title), 'en'),
  ),
)
function openCourse(code: string): void {
  browseAll.value = false
  setDegree(code)
}
const pool = computed(() =>
  q.value
    ? open.value.filter(matches)
    : listAll.value
      ? open.value.filter((c) => listCodes.value.has(c.course) && isCourseCard(c.id))
      : inDegree.value.filter((c) => kindOf(c) === kind.value),
)
const byField = computed(() => !q.value && !listAll.value && kind.value === 'major')
const fields = computed(() => (byField.value ? groupMajors(pool.value) : []))
const field = computed(() => (fields.value.some((g) => g.id === wanted.value.field) ? wanted.value.field : ''))
const shown = computed(() => {
  // One field only (a degree whose majors aren't sorted into fields): one plain list, no heading.
  const groups = fields.value.length > 1 ? fields.value : [{ id: '', majors: [...pool.value].sort((a, b) => a.title.localeCompare(b.title)) }]
  return groups.filter((g) => !field.value || g.id === field.value)
})
const count = computed(() => shown.value.reduce((n, g) => n + g.majors.length, 0))

// What each card says: how many compulsory subjects, what to pick, which levels, a few names.
const levelOf = (code: string) => data.value.subjects[code]?.level ?? (Number(code.match(/\d/)?.[0]) || 0)
interface Facts {
  core: number
  picks: string[]
  levels: string
  key: string[]
}
const factsOf = computed(() => {
  const out = new Map<string, Facts>()
  for (const c of pool.value) {
    const req = c.requirements === 'unknown' ? [] : c.requirements
    const core = [...new Set(req.flatMap((r) => ('all' in r ? r.all : [])))]
    const picks = req.flatMap((r) => ('choose' in r ? [pickText(t.value, 'majors.sumPick', r.choose, data.value.subjects)] : []))
    const lv = [...new Set([...core, ...req.flatMap((r) => ('choose' in r ? r.choose.from : []))].map(levelOf).filter((x) => x > 0))].sort()
    const levels = !lv.length ? '' : lv.length === 1 ? `${lv[0]}` : `${lv[0]}–${lv[lv.length - 1]}`
    out.set(c.id, { core: core.length, picks, levels, key: core.slice(0, 3) })
  }
  return out
})
const accredited = computed(() => new Set(data.value.components.filter((c) => componentCareers(data.value.careers, c.id)?.accreditation).map((c) => c.id)))
const { isMaster } = useStudyLevel()
// Follow the chosen course: a certificate picked elsewhere shows the certificates.
watch(chosenGroup, (g) => { if (g && isMaster.value) award.value = awardOf(g.title) }, { immediate: true })
</script>

<template>
  <div class="list">
    <BrowseHero :title="t(isMaster ? 'majors.titleMaster' : 'majors.title')">
      <label class="search">
        <Search :size="18" aria-hidden="true" class="search-icon" />
        <input v-model="query" class="search-input" type="search" :placeholder="t(isMaster ? 'majors.searchMaster' : 'majors.search')" :aria-label="t(isMaster ? 'majors.searchMaster' : 'majors.search')" />
      </label>
    </BrowseHero>

    <!-- Which degree, which kind, which field: one glass bar (a search looks everywhere). -->
    <div v-if="!q" class="pick surface">
      <div v-if="awardsShown.length > 1" class="pick-row" role="group" :aria-label="t('majors.award')">
        <span class="pick-label">{{ t('majors.award') }}</span>
        <button v-for="a in awardsShown" :key="a" type="button" class="opt" :aria-pressed="award === a" @click="pickAward(a)">{{ t(`majors.awards.${a}`) }}</button>
      </div>
      <div v-if="facultiesShown.length > 1" class="pick-row" role="group" :aria-label="t('majors.faculty')">
        <span class="pick-label">{{ t('majors.faculty') }}</span>
        <button type="button" class="opt" :aria-pressed="!faculty" @click="faculty = ''">{{ t('majors.allFaculties') }}</button>
        <button v-for="f in facultiesShown" :key="f" type="button" class="opt" :aria-pressed="faculty === f" @click="pickFaculty(f)">{{ t(`majors.faculties.${f}`) }}</button>
      </div>
      <div v-if="!listAll || (isMaster && award === 'master')" class="pick-row" role="group" :aria-label="t('majors.degree')">
        <span class="pick-label">{{ t('majors.degree') }}</span>
        <button v-if="isMaster" type="button" class="opt" :aria-pressed="listAll" @click="browseAll = true">{{ t('browse.any') }}</button>
        <button v-for="g in shownGroups" :key="g.codes[0]" type="button" class="opt" :aria-pressed="!listAll && g.codes.includes(degree)" @click="openCourse(g.codes[0]!)">
          {{ g.title.replace(/^(Bachelor|Master) of |^Graduate (Certificate|Diploma) in /, '') }}
        </button>
        <button v-if="shownGroups.length < facultyGroups.length" type="button" class="opt opt-more" @click="allDegrees = true">{{ t('wizard.showAllCourses', { n: facultyGroups.length }) }}</button>
      </div>
      <div v-if="!listAll && chosenGroup && chosenGroup.codes.length > 1" class="pick-row" role="group" :aria-label="t('majors.program')">
        <span class="pick-label">{{ t('majors.program') }}</span>
        <button v-for="c in chosenGroup.codes" :key="c" type="button" class="opt" :aria-pressed="degree === c" @click="setDegree(c)">{{ programLabel(c, chosenGroup) }}</button>
      </div>
      <div v-if="!listAll" class="pick-row" role="group" :aria-label="t('majors.kind')">
        <span class="pick-label">{{ t('majors.kind') }}</span>
        <button v-for="x in kinds" :key="x.k" type="button" class="opt" :aria-pressed="kind === x.k" @click="setKind(x.k)">
          {{ kindName(x.k) }} <span class="opt-n">{{ x.n }}</span>
        </button>
      </div>
      <div v-if="fields.length > 1" class="pick-row" role="group" :aria-label="t('majors.field')">
        <span class="pick-label">{{ t('majors.field') }}</span>
        <button type="button" class="opt" :aria-pressed="field === ''" @click="setField('')">{{ t('browse.any') }}</button>
        <button v-for="g in fields" :key="g.id" type="button" class="opt" :aria-pressed="field === g.id" @click="setField(g.id)">
          {{ t(`majorGroup.${g.id}`) }} <span class="opt-n">{{ g.majors.length }}</span>
        </button>
      </div>
    </div>
    <p v-else class="found surface" role="status">{{ t('majors.found', { n: count }) }}</p>

    <div v-if="!count && !specCourses.length" class="empty surface">
      <SearchX :size="28" aria-hidden="true" class="empty-icon" />
      <p>{{ t('wizard.noMajorMatch') }}</p>
      <button type="button" class="button button-quiet" @click="query = ''">{{ t('browse.clearSearch') }}</button>
    </div>

    <section v-if="listAll && !q" class="group" :aria-label="t('majors.degree')">
      <ul class="cards">
        <li v-for="x in listItems" :key="x.kind === 'card' ? x.m.id : x.code">
          <button v-if="x.kind === 'specs'" type="button" class="card card-button" @click="openCourse(x.code)">
            <span class="card-top">
              <span class="card-kind">{{ t('majors.specCount', { n: x.n }) }}</span>
            </span>
            <span class="card-title">{{ x.title }}</span>
            <ChevronRight :size="18" aria-hidden="true" class="go" />
          </button>
          <a v-else class="card" :href="link(`majors/${x.m.id}`)">
            <span class="card-top">
              <span class="card-kind">{{ cardKind(x.m) }}</span>
            </span>
            <span class="card-title">{{ x.m.title }}</span>
            <span class="card-facts">
              <span>{{ t('majors.points', { n: x.m.points }) }}</span>
              <span v-if="factsOf.get(x.m.id)?.core">{{ t('majors.sumCore', { n: factsOf.get(x.m.id)!.core }) }}</span>
              <span v-if="factsOf.get(x.m.id)?.levels">{{ t('majors.levels', { x: factsOf.get(x.m.id)!.levels }) }}</span>
            </span>
            <ChevronRight :size="18" aria-hidden="true" class="go" />
          </a>
        </li>
      </ul>
    </section>

    <template v-else>
      <section v-for="g in shown" :key="g.id || 'all'" class="group" :aria-label="g.id ? t(`majorGroup.${g.id}`) : undefined">
        <h2 v-if="g.id && !field" class="group-title">{{ t(`majorGroup.${g.id}`) }} <span class="group-count">{{ g.majors.length }}</span></h2>
        <ul class="cards">
          <li v-for="m in g.majors" :key="m.id">
            <a class="card" :href="link(`majors/${m.id}`)">
              <span class="card-top">
                <span class="card-kind">{{ cardKind(m) }}<template v-if="q"> · {{ courseTitle(m.course) }}</template></span>
                <span v-if="accredited.has(m.id)" class="acc-chip" :title="t('careers.accTitle')"><BadgeCheck :size="13" aria-hidden="true" /> {{ t('majors.accChip') }}</span>
              </span>
              <span class="card-title">{{ m.title }}</span>
              <span class="card-facts">
                <span>{{ t('majors.points', { n: m.points }) }}</span>
                <span v-if="factsOf.get(m.id)?.core">{{ t('majors.sumCore', { n: factsOf.get(m.id)!.core }) }}</span>
                <span v-for="(p, i) in factsOf.get(m.id)?.picks ?? []" :key="i">{{ p }}</span>
                <span v-if="factsOf.get(m.id)?.levels">{{ t('majors.levels', { x: factsOf.get(m.id)!.levels }) }}</span>
              </span>
              <span v-if="factsOf.get(m.id)?.key.length" class="card-key">
                <span v-for="c in factsOf.get(m.id)!.key" :key="c" class="code">{{ c }}</span>
              </span>
              <ChevronRight :size="18" aria-hidden="true" class="go" />
            </a>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

<style scoped>
.list {
  display: grid;
  gap: 16px;
}

/* The hero's search. */
.search {
  position: relative;
  display: block;
  max-width: 600px;
}

.search-icon {
  position: absolute;
  top: 50%;
  left: 18px;
  color: var(--ink-faint);
  transform: translateY(-50%);
}

.search-input {
  width: 100%;
  min-height: 52px;
  padding: 12px 18px 12px 48px;
  font-size: 1rem;
  background: var(--glass-shine), var(--peek-fill);
  border: 1px solid var(--line);
  border-radius: 999px;
  box-shadow: var(--shadow-1);
}

.search-input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 4px var(--accent-soft);
}

/* Degree, kind, field: rows of options in one glass bar. */
.pick {
  display: grid;
  gap: 10px;
  padding: 14px 18px;
  border-radius: 22px;
}

.pick-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.pick-label {
  min-width: 4.5em;
  margin-right: 6px;
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
  color: var(--ink-soft);
}

.opt {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 34px;
  padding: 0 12px;
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
  color: var(--ink);
  background: color-mix(in srgb, var(--ink) 4%, transparent);
  border: 1px solid transparent;
  border-radius: 999px;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}

.opt:hover {
  border-color: color-mix(in srgb, var(--accent) 30%, transparent);
  background: var(--inset-fill);
}

.opt:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.opt[aria-pressed='true'] {
  color: var(--accent-fill-ink);
  background: var(--accent-fill);
}

.opt-n {
  font-size: var(--fs-caption);
  font-weight: var(--fw-medium);
  opacity: 0.85;
}

.found {
  width: fit-content;
  margin: 0;
  padding: 10px 16px;
  font-size: var(--fs-small);
  font-weight: var(--fw-semibold);
  border-radius: 14px;
}

.empty {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 32px 20px;
  text-align: center;
  border-radius: 22px;
}

.empty p {
  margin: 0;
  color: var(--ink-soft);
}

.empty-icon {
  color: var(--accent);
}

.group {
  display: grid;
  gap: 10px;
}

/* A field's name on its own frosted strip, never straight on the colour field. */
.group-title {
  display: flex;
  align-items: center;
  gap: 10px;
  width: fit-content;
  margin: 8px 0 0;
  padding: 6px 14px;
  font-size: 1rem;
  font-weight: 650;
  border: 1px solid var(--card-edge);
  border-radius: 14px;
  background: var(--card-fill);
}

.group-count {
  padding: 1px 9px;
  border-radius: 999px;
  background: var(--accent-soft);
  font-size: var(--fs-meta);
  color: var(--accent);
}

.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* A card: kind and badges, the name, its numbers, a few compulsory subjects; same parts, same places. */
.card-button {
  width: 100%;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.card {
  position: relative;
  display: grid;
  align-content: start;
  gap: 6px;
  height: 100%;
  padding: 14px 40px 14px 16px;
  color: var(--ink);
  text-decoration: none;
  border: 1px solid var(--card-edge);
  border-radius: 18px;
  background: var(--glass-shine), var(--card-fill);
  box-shadow: var(--glass-shadow);
  transition: border-color 0.15s;
}

.card:hover {
  border-color: var(--accent);
}

.card:hover .card-title {
  color: var(--accent);
}

.card-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
}

.card-kind {
  font-size: var(--fs-caption);
  font-weight: var(--fw-semibold);
  color: var(--ink-soft);
}

.card-title {
  font-size: 1.0625rem;
  font-weight: var(--fw-semibold);
  line-height: 1.3;
}

.card-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  font-size: var(--fs-meta);
  color: var(--ink-soft);
}

.card-key {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.card-key .code {
  padding: 1px 8px;
  font-size: var(--fs-caption);
  font-weight: 650;
  color: var(--accent);
  background: var(--accent-soft);
  border-radius: 999px;
}

.acc-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: var(--fs-caption);
  font-weight: 600;
  color: var(--accent);
  border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
}

.go {
  position: absolute;
  top: 50%;
  right: 14px;
  color: var(--ink-faint);
  transform: translateY(-50%);
}

@media (max-width: 720px) {
  .list {
    gap: 12px;
  }

  .search-input {
    min-height: 48px;
  }

  .pick {
    padding: 12px;
  }

  /* Each row scrolls sideways instead of stacking, so the cards start near the top. */
  .pick-row {
    flex-wrap: nowrap;
    margin: 0 -12px;
    padding: 0 12px 2px;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .pick-row::-webkit-scrollbar {
    display: none;
  }

  .pick-label {
    flex: none;
    min-width: 0;
  }

  .opt {
    flex: none;
    white-space: nowrap;
  }

  .opt {
    min-height: 44px;
  }
}
</style>
