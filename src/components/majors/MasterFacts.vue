<script setup lang="ts">
import { computed } from 'vue'
import { latestCourse } from '@/engine'
import { graduateCareers } from '@/engine/careerPaths'
import { careerLabel } from '@/utils/careersHtml'
import { isCourseCard, withCourseCards } from '@/engine/courseCards'
import { useDataset } from '@/composables/useDataset'
import { link } from '@/composables/useView'
import { useI18n } from '@/i18n'
import { pickLocalized } from '@/i18n/localized'

/**
 * A master's course in a few lines, for its course and specialisation pages: entry (the
 * Handbook's, in our words), length, when it takes new students, the careers it leads to
 * (careers/graduate.yaml, and the overview's words in careers/masters.yaml), and its other specialisations.
 * The prerendered page (scripts/prerender.ts masterFacts) says the same.
 */
const props = defineProps<{ id: string; course: string }>()
const { t, locale } = useI18n()
const { data } = useDataset()
const course = computed(() => latestCourse(data.value, props.course))
// Whole semesters at the standard load: 225 points is five semesters, 2.5 years.
const years = computed(() => (course.value ? Math.ceil(course.value.totalPoints / course.value.standardLoad) / 2 : 0))
const starts = computed(() => ((course.value as { entryPeriods?: string[] } | undefined)?.entryPeriods ?? ['semester-1', 'semester-2']).map((p) => t.value(`period.${p}`)).join(t.value('listSep')))
const careers = computed(() => graduateCareers(data.value, props.course))
// What the Handbook overview says the course leads to (careers/masters.yaml), when it names careers.
const outcome = computed(() => {
  const s = data.value.careers?.masters?.[props.course.replace(/-(\d+[A-Z]?|MY)$/, '')]?.summary
  return s ? pickLocalized(s, locale.value) : ''
})
const siblings = computed(() => withCourseCards(data.value).components.filter((c) => c.course === props.course && c.id !== props.id && !isCourseCard(c.id)))
</script>

<template>
  <div v-if="course" class="mf surface">
    <dl>
      <div v-if="course.entryNote">
        <dt>{{ t('majors.mEntry') }}</dt>
        <dd>{{ t(`entry.${course.entryNote}`) }}</dd>
      </div>
      <div>
        <dt>{{ t('majors.mLength') }}</dt>
        <dd>{{ t('majors.mLengthValue', { points: course.totalPoints, years }) }}</dd>
      </div>
      <div>
        <dt>{{ t('majors.mStarts') }}</dt>
        <dd>{{ starts }}</dd>
      </div>
      <div v-if="careers.length || outcome">
        <dt>{{ t('majors.mCareers') }}</dt>
        <dd>
          <template v-if="outcome">{{ outcome }}<br v-if="careers.length" /></template>
          <template v-for="(c, i) in careers" :key="c.id"><a :href="link(`careers/${c.id}`)">{{ careerLabel(c.names, locale) }}</a><template v-if="i < careers.length - 1">{{ t('listSep') }}</template></template>
        </dd>
      </div>
    </dl>
    <p v-if="siblings.length" class="mf-others">
      {{ t('majors.mOthers', { course: course.title }) }}
      <template v-for="(s, i) in siblings" :key="s.id"><a :href="link(`majors/${s.id}`)">{{ s.title }}</a><template v-if="i < siblings.length - 1">, </template></template>
    </p>
  </div>
</template>

<style scoped>
.mf {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5);
  border-radius: var(--radius);
}

dl {
  display: grid;
  gap: var(--space-2);
  margin: 0;
}

dl > div {
  display: grid;
  grid-template-columns: minmax(6em, max-content) 1fr;
  gap: var(--space-3);
}

dt {
  font-weight: var(--fw-semibold);
  color: var(--ink);
}

dd {
  margin: 0;
  color: var(--ink-soft);
}

.mf-others {
  margin: 0;
  font-size: var(--fs-small);
}

@media (max-width: 520px) {
  dl > div {
    grid-template-columns: 1fr;
    gap: 2px;
  }
}
</style>
