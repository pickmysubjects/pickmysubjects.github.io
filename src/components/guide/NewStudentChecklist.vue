<script setup lang="ts">
import { computed } from 'vue'
import { Check } from 'lucide-vue-next'
import { usePersisted } from '@/composables/usePersisted'
import { link } from '@/composables/useView'
import { useI18n } from '@/i18n'
import { MASTER_NEW_STUDENT_STEPS, NEW_STUDENT_STEPS } from '@/content/newStudentSteps'

/**
 * From results to the first week, in order: one line per step, each going to the page that
 * covers it. Students tick what they've done; the ticks stay in this browser only.
 */
const props = defineProps<{ master?: boolean }>()
const { t } = useI18n()
// Each side keeps its own steps and its own ticks.
const steps = props.master ? MASTER_NEW_STUDENT_STEPS : NEW_STUDENT_STEPS
const textKey = props.master ? 'guide.ns.checkM' : 'guide.ns.check'
const ids = new Set(steps.map((s) => s.id))
const done = usePersisted<string[]>(props.master ? 'sc:new-steps-master' : 'sc:new-steps', [], (raw) => (Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string' && ids.has(x)) : []))
const count = computed(() => steps.filter((s) => done.value.includes(s.id)).length)
// The first step not ticked yet: the one to do next.
const next = computed(() => steps.find((s) => !done.value.includes(s.id))?.id)

function toggle(id: string): void {
  done.value = done.value.includes(id) ? done.value.filter((x) => x !== id) : [...done.value, id]
}
</script>

<template>
  <p class="progress" role="status">{{ t('guide.ns.checkProgress', { n: count, total: steps.length }) }}</p>
  <ol class="checklist">
    <li v-for="(s, i) in steps" :key="s.id" class="step" :class="{ done: done.includes(s.id), next: next === s.id }">
      <button
        type="button"
        class="tick"
        :aria-pressed="done.includes(s.id)"
        :aria-label="t('guide.ns.checkTick', { step: t(`${textKey}.${s.id}`) })"
        @click="toggle(s.id)"
      >
        <Check v-if="done.includes(s.id)" :size="16" aria-hidden="true" />
        <span v-else aria-hidden="true">{{ i + 1 }}</span>
      </button>
      <a class="step-link" :href="link(s.to)">
        <span class="step-name">{{ t(`${textKey}.${s.id}`) }}</span>
        <span class="step-go" aria-hidden="true">→</span>
      </a>
    </li>
  </ol>
</template>

<style scoped>
.progress {
  margin: 0 0 12px;
  color: var(--ink-soft);
}

.checklist {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.step {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.tick {
  display: grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 1.5px solid var(--divider);
  border-radius: 50%;
  background: transparent;
  color: var(--ink-soft);
  font: inherit;
  font-size: 0.875rem;
  font-weight: 650;
  cursor: pointer;
}

.next .tick {
  border-color: var(--accent);
  color: var(--accent);
}

.done .tick {
  border-color: var(--accent);
  background: var(--accent);
  color: #fff;
}

.tick:focus-visible,
.step-link:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.step-link {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  min-height: 44px;
  padding: 8px 12px;
  border-radius: 12px;
  color: var(--ink);
  text-decoration: none;
}

.step-link:hover {
  background: var(--accent-soft);
}

.next .step-name {
  font-weight: 650;
}

.done .step-name {
  color: var(--ink-soft);
}

.step-go {
  flex: none;
  color: var(--accent);
}
</style>
