<script setup lang="ts">
import MasterFacts from './MasterFacts.vue'
import { isGraduateCode } from '@/engine/graduateCourses'
import { lastMajorsList } from '@/utils/majorsAddress'
import { starterYear } from '@/engine/dataYear'
import { pickText } from '@/utils/majorPick'
import { viewYear } from '@/engine/dataYear'
import { computed, shallowRef } from 'vue'
import { ExternalLink, Route } from 'lucide-vue-next'
import MajorCareers from './MajorCareers.vue'
import MajorHonours from './MajorHonours.vue'
import { honoursStream } from '@/content/honours'
import MajorStructure from './MajorStructure.vue'
import DetailHero from '@/components/browse/DetailHero.vue'
import GuideToc from '@/components/guide/GuideToc.vue'
import SubjectSection from '@/components/subject/SubjectSection.vue'
import { closeComponents, componentCareers, componentCourse, heldAsMinor, majorOverview, minorClash, sharedSubjects, latestCourse } from '@/engine'
import { go, link } from '@/composables/useView'
import { useDataset } from '@/composables/useDataset'
import { isCourseCard, withCourseCards } from '@/engine/courseCards'
import { usePlan } from '@/composables/usePlan'
import { useI18n } from '@/i18n'
import { isMasterCourse, useOwnSide } from '@/composables/useStudyLevel'

/**
 * One major, minor or specialisation, laid out like a subject page: the hero with what it adds
 * up to and what to do with it, "On this page" on the left, then its structure by level with the
 * prerequisite links on it, where it leads and a comparison with another.
 */
const props = defineProps<{ id: string }>()
const { data: rawData } = useDataset()
// Courses with no specialisations get a card built from their rules (browsing only; courseCards.ts).
const data = computed(() => withCourseCards(rawData.value))
const plan = usePlan()
const { t } = useI18n()

const major = computed(() => data.value.components.find((c) => c.id === props.id))
// A master's course or specialisation shows on the master's side, a bachelor's major on the bachelor's.
useOwnSide(computed(() => (major.value ? (isMasterCourse(major.value.course) ? 'master' : 'bachelor') : null)), 'majors/')
// Not found (a mistyped or shortened address): the closest by name, to go on from.
const close = computed(() => (major.value ? [] : closeComponents(data.value.components, props.id)))
const overview = computed(() => (major.value ? majorOverview(data.value, major.value.id, major.value.course) : null))
const year = computed(() => viewYear(plan.terms.value[0]?.year))
const courseTitle = computed(() => latestCourse(data.value, major.value?.course)?.title ?? major.value?.course ?? '')

const pathwayCount = computed(() => overview.value?.pathway.length ?? 0)
const kind = computed(() => {
  const m = major.value
  if (!m) return ''
  if (isCourseCard(m.id)) return t.value('majors.courseKind')
  return m.informal ? t.value('majors.informalKind') : m.kind === 'minor' ? t.value('majors.minorKind') : m.kind === 'specialisation' ? t.value('majors.specKind') : t.value('majors.majorKind')
})
// What it adds up to, said once at the top of the structure: compulsory, picks, what comes first.
const structureShort = computed(() => {
  const o = overview.value
  if (!o) return ''
  const sep = t.value('listSep')
  return [
    o.core.length ? t.value('majors.sumCore', { n: o.core.length }) : '',
    ...o.choices.map((c) => pickText(t.value, 'majors.sumPick', c, data.value.subjects)),
    o.pathway.length ? t.value('majors.sumFirst', { n: o.pathway.length }) : '',
  ]
    .filter(Boolean)
    .join(sep)
})
const hasHonours = computed(() => !!major.value && !!honoursStream(major.value.id, major.value.course))
const hasCareers = computed(() => !!componentCareers(data.value.careers, props.id))
const tocArt = () => import('@/components/browse/art/MiniMajor.vue')
const heroArt = () => import('@/components/browse/art/ArtMajor.vue')
// Comparing with another major: what the two share.
const otherId = shallowRef('')
const others = computed(() =>
  data.value.components
    .filter((c) => c.course === major.value?.course && c.kind === major.value?.kind && c.informal === major.value?.informal && c.id !== props.id)
    // Closed to new students: not something to weigh this one against (the list hides them too).
    .filter((c) => c.closedFrom === undefined || starterYear() < c.closedFrom)
    .sort((a, b) => a.title.localeCompare(b.title)),
)
const shared = computed(() => {
  const o = overview.value
  const other = otherId.value ? majorOverview(data.value, otherId.value, major.value?.course ?? '') : null
  return o && other ? sharedSubjects(o, other) : null
})

// The page's sections in order, for "On this page" (ids are anchors other pages link to).
const sections = computed(() =>
  [
    { id: 'm-core', title: t.value('majors.structureTitle'), show: !!overview.value },
    { id: 'm-compare', title: t.value('majors.compareTitle'), show: !!overview.value && others.value.length > 0 },
    { id: 'm-honours', title: t.value('honours.streamTitle'), show: hasHonours.value },
    { id: 'm-careers', title: t.value('careers.title'), show: hasCareers.value },
  ]
    .filter((x) => x.show)
    .map(({ id, title }) => ({ id, title, sub: false })),
)

function planWithIt(): void {
  const m = major.value
  if (!m) return
  // A course's own structure card: plan that course (it has no specialisations to pick).
  if (isCourseCard(m.id)) {
    if (!plan.updateSetup({ ...plan.setup.value, course: m.course, major: '', major2: '', specialisation: '', minors: [] })) plan.generate()
    go('plan')
    return
  }
  // A course based on this one (B-SCIEXTD on B-SCI) keeps its own degree.
  const own = componentCourse(data.value, plan.setup.value.course) === m.course
  const course = own ? plan.setup.value.course : m.course
  // A minor joins the plan's own major (same degree), unless it's that major's own discipline.
  if (heldAsMinor(m)) {
    const setup = plan.setup.value
    const sameCourse = own
    const major = sameCourse && !minorClash(data.value, setup.major, m.id) ? setup.major : ''
    const major2 = major && setup.major2 && !minorClash(data.value, setup.major2, m.id) ? setup.major2 : ''
    const next = sameCourse ? { ...setup, major, major2, minors: [m.id] } : { ...setup, course, major: '', major2: '', specialisation: '', field: '', minors: [m.id] }
    if (!plan.updateSetup(next)) plan.generate()
    go('plan')
    return
  }
  // A specialisation goes with a major that allows it: the plan's own major when it does,
  // else the first one that does.
  if (m.kind === 'specialisation') {
    const setup = plan.setup.value
    const keep = own && (m.requiresMajor.length === 0 || m.requiresMajor.includes(setup.major))
    const major = keep ? setup.major : (m.requiresMajor[0] ?? '')
    const next = { ...setup, course, major, major2: keep ? setup.major2 : '', specialisation: m.id, minors: keep ? setup.minors : [] }
    if (!plan.updateSetup(next)) plan.generate()
    go('plan')
    return
  }
  if (!plan.updateSetup({ ...plan.setup.value, course, major: m.id, major2: '', specialisation: '', minors: [] })) plan.generate()
  go('plan')
}
</script>

<template>
  <div v-if="major" class="detail">
    <DetailHero :back="{ href: link(lastMajorsList()), label: t('majors.all') }" :eyebrow="`${courseTitle} · ${kind}`" :title="major.title" :art="heroArt">
      <dl class="facts">
        <div class="fact">
          <dt>{{ t('majors.factTotal') }}</dt>
          <dd>{{ major.points }}</dd>
        </div>
        <template v-if="overview">
          <div v-if="overview.core.length" class="fact">
            <dt>{{ t('majors.tagCore') }}</dt>
            <dd>{{ t('majors.statCount', { n: overview.core.length }) }}</dd>
          </div>
          <div v-for="(c, i) in overview.choices" :key="i" class="fact">
            <dt>{{ overview.choices.length > 1 ? t('majors.factPickN', { g: String.fromCharCode(65 + i) }) : t('majors.factPick') }}</dt>
            <dd>{{ pickText(t, 'majors.statPick', c, data.subjects) }}</dd>
          </div>
          <div v-if="pathwayCount" class="fact">
            <dt>{{ t('majors.tagFirst') }}</dt>
            <dd>{{ t('majors.statCount', { n: pathwayCount }) }}</dd>
          </div>
        </template>
      </dl>
      <div class="actions">
        <button class="button button-accent" type="button" @click="planWithIt">
          <Route :size="16" aria-hidden="true" /> {{ isCourseCard(major.id) ? t('majors.planCourse') : major.informal || major.kind === 'specialisation' ? t('majors.planInformal') : major.kind === 'minor' ? t('majors.planMinor') : t('majors.planIt') }}
        </button>
        <a v-if="major.handbook" class="button button-quiet" :href="major.handbook" target="_blank" rel="noopener">
          {{ t('subject.handbook') }} <ExternalLink :size="15" aria-hidden="true" />
        </a>
      </div>
    </DetailHero>

    <div class="article" :class="{ 'no-toc': sections.length < 2 }">
      <div v-if="sections.length >= 2" class="article-toc">
        <GuideToc :items="sections" :art="tocArt" />
      </div>

      <div class="body">
        <MasterFacts v-if="isGraduateCode(major.course)" :id="major.id" :course="major.course" />
        <p v-if="!overview" class="note surface">{{ t('majors.notCurated') }}</p>

        <template v-else>
          <SubjectSection id="m-core" :title="t('majors.structureTitle')" :short="structureShort">
            <!-- The old addresses of the pathway and the route land here: both are in this view now. -->
            <span id="m-pathway" class="anchor" aria-hidden="true" />
            <span id="m-route" class="anchor" aria-hidden="true" />
            <!-- Entry points (a language major): the first is shown; the plan follows the student's. -->
            <p v-if="overview.entryRoutes.length" class="note-line">
              {{ t('majors.entryRoutes', { n: overview.entryRoutes.length, first: overview.entryRoutes[0]?.title ?? '' }) }}
              <span class="route-names">{{ overview.entryRoutes.map((r) => r.title).join(' · ') }}</span>
            </p>
            <MajorStructure :overview="overview" :year="year" :course="major.course" />
            <p v-if="overview.gaps" class="note-line">{{ t('majors.noPathway') }}</p>
          </SubjectSection>
        </template>

        <!-- Short, and about the structure above: before the longer careers part. -->
        <SubjectSection v-if="overview && others.length" id="m-compare" :title="t('majors.compareTitle')">
          <label class="compare-pick">
            <span class="visually-hidden">{{ t('majors.comparePick') }}</span>
            <select v-model="otherId" class="select-glass">
              <option value="">{{ t('majors.comparePick') }}</option>
              <option v-for="o in others" :key="o.id" :value="o.id">{{ o.title }}</option>
            </select>
          </label>
          <template v-if="shared">
            <p class="compare-result">
              {{ shared.length ? t('majors.compareShared', { n: shared.length }) : t('majors.compareNone') }}
            </p>
            <p v-if="shared.length" class="chips">
              <a v-for="c in shared" :key="c" class="chip code" :href="link(`subject/${c}`)">{{ c }}</a>
            </p>
            <a class="compare-open" :href="link(`majors/${otherId}`)">{{ t('majors.compareOpen') }}</a>
          </template>
        </SubjectSection>

        <SubjectSection v-if="hasHonours" id="m-honours" :title="t('honours.streamTitle')">
          <MajorHonours :id="major.id" :course="major.course" />
        </SubjectSection>

        <div v-if="hasCareers" id="m-careers" class="card surface">
          <MajorCareers :id="major.id" :course="major.course" :title="major.title" />
        </div>

        <p class="foot">{{ t('majors.source') }}</p>
      </div>
    </div>
  </div>

  <div v-else class="detail">
    <DetailHero :back="{ href: link(lastMajorsList()), label: t('majors.all') }" :title="t('majors.notFound')" :art="heroArt" />
    <nav v-if="close.length" class="close surface" :aria-label="t('majors.didYouMean')">
      <p class="close-title">{{ t('majors.didYouMean') }}</p>
      <ul class="close-list">
        <li v-for="c in close" :key="c.id"><a :href="link(`majors/${c.id}`)">{{ c.title }}</a></li>
      </ul>
    </nav>
  </div>
</template>

<style scoped>
/* The subject page's measures: frostier cards, the hero and the article sharing their edges. */
.detail {
  --card-fill: var(--peek-fill);

  display: grid;
  gap: 24px;
  min-width: 0;
}

/* The hero's key numbers: a row of small labelled facts. */
.facts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 28px;
  margin: 6px 0 0;
}

.fact dt {
  font-size: var(--fs-caption);
  color: var(--ink-soft);
}

.fact dd {
  margin: 2px 0 0;
  font-size: 1.0625rem;
  font-weight: var(--fw-bold);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;
}

.article {
  display: grid;
  grid-template-columns: 232px minmax(0, 1fr);
  gap: 48px;
  align-items: start;
}

.article.no-toc {
  grid-template-columns: minmax(0, 1fr);
}

.article-toc {
  align-self: stretch;
}

.body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 24px;
  min-width: 0;
}

/* Parts that bring their own heading (the route, where it leads) sit in the same glass card. */
.card {
  min-width: 0;
  padding: 28px 32px 32px;
  scroll-margin-top: 96px;
}

.card :deep(.block-title) {
  padding-bottom: 12px;
  font-size: var(--fs-section);
  font-weight: var(--fw-bold);
}

/* Lists that come as their own card fold into the section: never a box in a box. */
.card :deep(.jobs.surface) {
  padding-inline: 0;
  border: 0;
  background: none;
  box-shadow: none;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}

/* Old link targets inside the structure: out of the flow, so they add no gap of their own. */
.anchor {
  position: absolute;
  scroll-margin-top: 96px;
}

.note {
  margin: 0;
  padding: 20px 24px;
  border-radius: 20px;
  color: var(--ink-soft);
}

.note-line {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--ink-soft);
}

.route-names {
  display: block;
  margin-top: 4px;
  font-size: var(--fs-meta);
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
}

.chips .chip {
  text-decoration: none;
}

.chips .chip:hover {
  color: var(--accent);
  border-color: var(--accent);
}

.compare-pick .select-glass {
  width: min(100%, 420px);
}

.compare-result {
  margin: 0;
  font-weight: var(--fw-semibold);
}

.compare-open {
  justify-self: start;
  font-size: var(--fs-small);
  font-weight: var(--fw-semibold);
  color: var(--accent);
}

/* Where the facts come from: one frosted strip at the end, never straight on the colour field. */
/* Not found: the closest majors by name. */
.close {
  display: grid;
  gap: 8px;
  padding: 16px 20px;
}

.close-title {
  margin: 0;
  font-weight: var(--fw-bold);
}

.close-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.foot {
  width: fit-content;
  max-width: 100%;
  margin: 0;
  padding: 10px 16px;
  font-size: var(--fs-small);
  color: var(--ink-soft);
  border: 1px solid var(--card-edge);
  border-radius: 14px;
  background: var(--card-fill);
}

@media (max-width: 960px) {
  .article {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }
}

@media (max-width: 640px) {
  .detail,
  .body {
    gap: 14px;
  }

  .card {
    padding: 20px 16px;
  }

  .foot {
    margin-bottom: 16px;
  }
}
</style>
