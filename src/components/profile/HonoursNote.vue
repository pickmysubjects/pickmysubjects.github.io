<script setup lang="ts">
import { computed } from 'vue'
import { ExternalLink } from 'lucide-vue-next'
import { latestCourse } from '@/engine'
import { honoursEntryUrl, honoursFor } from '@/content/honours'
import { useDataset } from '@/composables/useDataset'
import { usePlan } from '@/composables/usePlan'
import { useProfile } from '@/composables/useProfile'
import { link } from '@/composables/useView'
import { useI18n } from '@/i18n'

/**
 * The Honours year the plan's bachelor's leads to: the Handbook's minimum WAM, and the student's
 * WAM beside it as a plain fact (no colours, no chance: places also depend on supervision).
 * `guide` links to the guide topic; in the guide itself the Handbook entry page is linked instead.
 */
const props = withDefaults(defineProps<{ guide?: boolean }>(), { guide: true })
const { t } = useI18n()
const { data } = useDataset()
const plan = usePlan()
const { wam } = useProfile()
const course = computed(() => plan.setup.value.course)
// Only for a degree the student has picked, never the default one shown before that.
const honours = computed(() => (plan.setupChosen.value ? honoursFor(course.value) : null))
const degree = computed(() => (latestCourse(data.value, course.value)?.title ?? course.value).replace(/\s*\(.*\)$/, ''))
</script>

<template>
  <div v-if="honours" class="hon">
    <p class="hon-line">{{ t('honours.line', { degree, min: honours.minWam }) }}</p>
    <p class="hon-wam">{{ wam !== null ? t('honours.yourWam', { wam }) : t('honours.noWam') }}</p>
    <p class="hon-links">
      <a v-if="props.guide" :href="link('guide/basics/#honours')">{{ t('honours.more') }}</a>
      <a v-else :href="honoursEntryUrl(honours.code)" target="_blank" rel="noopener">{{ t('honours.entryPage') }}<ExternalLink :size="13" aria-hidden="true" /></a>
    </p>
  </div>
</template>

<style scoped>
.hon {
  display: grid;
  gap: 4px;
}

.hon p {
  margin: 0;
}

.hon-line {
  color: var(--ink);
}

.hon-wam {
  font-size: var(--fs-small);
  color: var(--ink-soft);
  font-variant-numeric: tabular-nums;
}

.hon-links {
  font-size: var(--fs-small);
}
</style>
