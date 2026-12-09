<script setup lang="ts">
import { computed } from 'vue'
import { ExternalLink } from 'lucide-vue-next'
import { honoursEntryUrl, honoursStream } from '@/content/honours'
import { link } from '@/composables/useView'
import { useI18n } from '@/i18n'

/**
 * A major's Honours stream rule, only where the Handbook sets one beyond "a relevant major"
 * (honours.ts). A fact with its source, never a chance of getting in.
 */
const props = defineProps<{ id: string; course: string }>()
const { t } = useI18n()
const stream = computed(() => honoursStream(props.id, props.course))
</script>

<template>
  <div v-if="stream" class="hon">
    <p class="hon-rule">{{ t(`honours.stream.${stream.key}`) }}</p>
    <p class="hon-wam">{{ t('honours.streamWam', { min: stream.honours.minWam }) }}</p>
    <p class="hon-links">
      <a :href="honoursEntryUrl(stream.honours.code)" target="_blank" rel="noopener">{{ t('honours.entryPage') }}<ExternalLink :size="13" aria-hidden="true" /></a>
      <a :href="link('guide/basics/#honours')">{{ t('honours.more') }}</a>
    </p>
  </div>
</template>

<style scoped>
.hon {
  display: grid;
  gap: 6px;
}

.hon p {
  margin: 0;
}

.hon-wam {
  font-size: var(--fs-small);
  color: var(--ink-soft);
}

.hon-links {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  font-size: var(--fs-small);
}
</style>
